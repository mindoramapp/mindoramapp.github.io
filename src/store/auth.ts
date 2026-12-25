// Managed auth store backed by Supabase Auth with role and access-code activation
import type { Session, Subscription, User as SupabaseUser } from "@supabase/supabase-js";
import { create } from "zustand";
import { validatePasswordPolicy } from "@/lib/security";
import { getAuthRedirectUrl, supabase } from "@/lib/supabase";
import { useEntitlements } from "@/features/subscriptions/useEntitlements";

// NOTE: superadmin role is determined solely by the server-side DB (user_profiles.role).
// Never hardcode privileged emails in client code.
export type UserRole = "member" | "superadmin";

export interface UserProfile {
  user_id: string;
  email: string;
  display_name: string;
  role: UserRole;
  access_granted_at: string | null;
  access_code_id: string | null;
  total_usage_seconds: number;
  last_seen_at: string | null;
  created_at: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  accessGranted: boolean;
  totalUsageSeconds: number;
  lastSeenAt: string | null;
}

interface AuthResult {
  ok: boolean;
  error?: string;
  message?: string;
  debug?: string;
}

interface AuthState {
  initialized: boolean;
  configured: boolean;
  configError: string | null;
  debugMessage: string | null;
  user: User | null;
  profile: UserProfile | null;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (name: string, email: string, password: string) => Promise<AuthResult>;
  resendConfirmation: (email: string) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (password: string) => Promise<AuthResult>;
  activateWithCode: (code: string) => Promise<AuthResult>;
  refreshProfile: () => Promise<void>;
  recordUsage: (seconds: number) => Promise<void>;
  logout: () => Promise<void>;
  init: () => Promise<void>;
}

interface ActivateCodeResponse {
  ok: boolean;
  message: string;
}

let authSubscription: Subscription | null = null;

const normalizeEmail = (email: string) => email.trim().toLowerCase();

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

const getDisplayName = (user: SupabaseUser) => {
  const metadataName =
    typeof user.user_metadata?.name === "string" ? user.user_metadata.name.trim() : "";
  if (metadataName) return metadataName;

  const email = user.email?.trim();
  if (!email) return "Usuario";

  return email.split("@")[0] || "Usuario";
};

const mapUser = (session: Session | null, profile: UserProfile | null): User | null => {
  const authUser = session?.user;
  if (!authUser?.email || !profile) return null;

  return {
    id: authUser.id,
    name: profile.display_name || getDisplayName(authUser),
    email: normalizeEmail(authUser.email),
    role: profile.role,
    accessGranted: profile.role === "superadmin" || Boolean(profile.access_granted_at),
    totalUsageSeconds: profile.total_usage_seconds || 0,
    lastSeenAt: profile.last_seen_at,
  };
};

const getConfigError = () => "Autenticação ainda não configurada para este ambiente.";

/** Login error for accounts that haven't opened the confirmation link yet (login offers a resend). */
export const EMAIL_NOT_CONFIRMED_ERROR =
  "Seu e-mail ainda não foi confirmado. Abra o link que enviamos no cadastro.";

export const normalizeAuthError = (message?: string) => {
  const normalizedMessage = message?.trim().toLowerCase() || "";

  if (!normalizedMessage) {
    return "Não foi possível autenticar agora. Tente novamente.";
  }

  if (normalizedMessage.includes("invalid login credentials")) {
    return "E-mail ou senha incorretos.";
  }

  if (normalizedMessage.includes("user already registered")) {
    return "Já existe uma conta com este email.";
  }

  if (normalizedMessage.includes("signup is disabled")) {
    return "Cadastro indisponível no momento.";
  }

  if (normalizedMessage.includes("email address") && normalizedMessage.includes("invalid")) {
    return "Este e-mail não é válido ou não pode receber mensagens. Use um endereço que você acessa.";
  }

  if (normalizedMessage.includes("should be different")) {
    return "A nova senha precisa ser diferente da atual.";
  }

  // "Error sending confirmation email" / "... recovery email": the mail server refused or failed.
  if (normalizedMessage.includes("error sending")) {
    return "Não foi possível enviar o e-mail agora. Confira o endereço e tente de novo em alguns minutos.";
  }

  // The second one is "For security purposes, you can only request this after N seconds."
  if (
    normalizedMessage.includes("rate limit") ||
    normalizedMessage.includes("only request this after")
  ) {
    return "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.";
  }

  if (normalizedMessage.includes("email not confirmed")) {
    return EMAIL_NOT_CONFIRMED_ERROR;
  }

  if (normalizedMessage.includes("network") || normalizedMessage.includes("fetch")) {
    return "Falha de conexão. Tente novamente em instantes.";
  }

  return "Não foi possível autenticar agora. Tente novamente.";
};

const buildFallbackProfile = (authUser: SupabaseUser): UserProfile => {
  // Security: always assign 'member' role in the fallback profile.
  // Superadmin status is only ever granted by the server (user_profiles.role via RLS).
  const now = new Date().toISOString();

  return {
    user_id: authUser.id,
    email: normalizeEmail(authUser.email || ""),
    display_name: getDisplayName(authUser),
    role: "member",
    access_granted_at: null,
    access_code_id: null,
    total_usage_seconds: 0,
    last_seen_at: now,
    created_at: now,
  };
};

const fetchProfile = async (
  userId: string,
  options?: { retries?: number; retryDelayMs?: number },
): Promise<UserProfile | null> => {
  if (!supabase) return null;

  const retries = options?.retries ?? 0;
  const retryDelayMs = options?.retryDelayMs ?? 120;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const { data, error } = await supabase
      .from("user_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;
    if (data) return data;
    if (attempt < retries) {
      await wait(retryDelayMs * (attempt + 1));
    }
  }

  return null;
};

const hydrateFromSession = async (
  session: Session | null,
  options?: { allowFallbackProfile?: boolean; profileRetries?: number },
) => {
  if (!session?.user || !supabase) {
    return { profile: null as UserProfile | null, user: null as User | null };
  }

  const profile =
    (await fetchProfile(session.user.id, {
      retries: options?.profileRetries ?? 0,
    })) || (options?.allowFallbackProfile ? buildFallbackProfile(session.user) : null);

  return {
    profile,
    user: mapUser(session, profile),
  };
};

// Fields that identify who the user is and what they can do. Session re-emissions (tab focus,
// token refresh) and usage counters must not produce a new `user` object, or every screen that
// depends on it would reload.
const sameUser = (a: User | null, b: User | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.id === b.id &&
    a.email === b.email &&
    a.name === b.name &&
    a.role === b.role &&
    a.accessGranted === b.accessGranted);

export const useAuth = create<AuthState>((rawSet, get) => {
  const set: typeof rawSet = (partial) =>
    rawSet((state) => {
      const next = typeof partial === "function" ? partial(state) : partial;
      if ("user" in next && next.user !== undefined && sameUser(state.user, next.user)) {
        return { ...next, user: state.user };
      }
      return next;
    });

  return {
    initialized: false,
    configured: Boolean(supabase),
    configError: supabase ? null : getConfigError(),
    debugMessage: null,
    user: null,
    profile: null,
    init: async () => {
      if (get().initialized) return;

      if (!supabase) {
        set({
          initialized: true,
          configured: false,
          configError: getConfigError(),
          debugMessage: "Supabase client ausente no ambiente atual.",
          user: null,
          profile: null,
        });
        return;
      }

      const applySession = async (session: Session | null) => {
        const { profile, user } = await hydrateFromSession(session, {
          allowFallbackProfile: true,
          profileRetries: 1,
        });
        set({
          initialized: true,
          configured: true,
          configError: null,
          debugMessage: null,
          profile,
          user,
        });
      };

      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        set({
          initialized: true,
          configured: true,
          configError: "Não foi possível verificar sua sessão agora.",
          debugMessage: `getSession: ${error.message}`,
          user: null,
          profile: null,
        });
      } else {
        await applySession(session);
      }

      if (!authSubscription) {
        const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          void applySession(nextSession);
        });
        authSubscription = data.subscription;
      }
    },
    login: async (email, password) => {
      if (!supabase) {
        return { ok: false, error: getConfigError(), debug: "Supabase client ausente." };
      }

      const normalizedEmail = normalizeEmail(email);
      const loginResult = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (loginResult.error) {
        return {
          ok: false,
          error: normalizeAuthError(loginResult.error.message),
          debug: `signInWithPassword: ${loginResult.error.message}`,
        };
      }

      const { profile, user } = await hydrateFromSession(loginResult.data.session, {
        allowFallbackProfile: true,
        profileRetries: 1,
      });
      set({
        user,
        profile,
        initialized: true,
        configured: true,
        configError: null,
        debugMessage: null,
      });

      void get().refreshProfile();

      return { ok: true };
    },
    register: async (name, email, password) => {
      if (!supabase) {
        return { ok: false, error: getConfigError(), debug: "Supabase client ausente." };
      }

      const trimmedName = name.trim();
      const normalizedEmail = normalizeEmail(email);
      const passwordPolicyError = validatePasswordPolicy(password);

      if (!trimmedName) {
        return { ok: false, error: "Nome obrigatório." };
      }

      if (passwordPolicyError) {
        return { ok: false, error: passwordPolicyError };
      }

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
          data: {
            name: trimmedName,
          },
        },
      });

      // Without a session, ok means "check your e-mail", never "account created": for an e-mail that
      // already has an account, Supabase answers with a made-up user and sends nothing. That case is
      // not told apart here, so the form can't be used to find out who has an account. (With e-mail
      // confirmation off, Supabase says it openly; same answer.)
      if (error && /user already registered/i.test(error.message)) return { ok: true };

      if (error) {
        return {
          ok: false,
          error: normalizeAuthError(error.message),
          debug: `signUp: ${error.message}`,
        };
      }

      const session = data.session;
      if (session) {
        const hydrated = await hydrateFromSession(session, {
          allowFallbackProfile: true,
          profileRetries: 1,
        });
        set({
          user: hydrated.user,
          profile: hydrated.profile,
          initialized: true,
          configured: true,
          configError: null,
          debugMessage: null,
        });

        void get().refreshProfile();
      }

      return { ok: true };
    },
    resendConfirmation: async (email) => {
      if (!supabase) {
        return { ok: false, error: getConfigError(), debug: "Supabase client ausente." };
      }

      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail) {
        return { ok: false, error: "Informe seu email para reenviar a confirmação." };
      }

      const { error } = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
        },
      });

      if (error) {
        return {
          ok: false,
          error: normalizeAuthError(error.message),
          debug: `resend: ${error.message}`,
        };
      }

      // Supabase also answers ok, sending nothing, when there is no confirmation pending.
      return {
        ok: true,
        message:
          "Pedido feito. Se ainda houver uma confirmação pendente para este e-mail, o link chega em alguns minutos. Confira também o spam.",
      };
    },
    requestPasswordReset: async (email) => {
      if (!supabase) {
        return { ok: false, error: getConfigError(), debug: "Supabase client ausente." };
      }

      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail) {
        return { ok: false, error: "Informe o e-mail da sua conta." };
      }

      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: getAuthRedirectUrl(),
      });

      if (error) {
        return {
          ok: false,
          error: normalizeAuthError(error.message),
          debug: `resetPasswordForEmail: ${error.message}`,
        };
      }

      // Same answer whether or not the account exists, so the form can't be used to probe emails.
      return {
        ok: true,
        message:
          "Se houver uma conta com esse e-mail, você vai receber um link para criar uma nova senha. Confira também a caixa de spam.",
      };
    },
    updatePassword: async (password) => {
      if (!supabase) {
        return { ok: false, error: getConfigError(), debug: "Supabase client ausente." };
      }

      const passwordPolicyError = validatePasswordPolicy(password);
      if (passwordPolicyError) {
        return { ok: false, error: passwordPolicyError };
      }

      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        return {
          ok: false,
          error: error.message.toLowerCase().includes("session")
            ? "O link de recuperação expirou. Peça um novo na tela de login."
            : normalizeAuthError(error.message),
          debug: `updateUser: ${error.message}`,
        };
      }

      return { ok: true, message: "Senha alterada." };
    },
    activateWithCode: async (code) => {
      if (!supabase) {
        return { ok: false, error: getConfigError(), debug: "Supabase client ausente." };
      }

      const { data, error } = await supabase.rpc("activate_access_code", {
        p_code: code,
      });

      if (error) {
        return {
          ok: false,
          error: "Não foi possível validar o código agora.",
          debug: `activate_access_code: ${error.message}`,
        };
      }

      const result = Array.isArray(data)
        ? (data[0] as ActivateCodeResponse | undefined)
        : undefined;
      if (!result?.ok) {
        return { ok: false, error: result?.message || "Código inválido ou expirado." };
      }

      await get().refreshProfile();

      return { ok: true, message: result.message };
    },
    refreshProfile: async () => {
      if (!supabase) return;

      const {
        data: { session },
      } = await supabase.auth.getSession();

      const { profile, user } = await hydrateFromSession(session, { profileRetries: 2 });
      set({
        profile,
        user,
        initialized: true,
        configured: true,
        configError: null,
        debugMessage: null,
      });
    },
    recordUsage: async (seconds) => {
      // Fire-and-forget: nothing on screen shows the usage counter, so there is no need to reload
      // the profile (which used to re-render every page every 30 seconds).
      if (!supabase || seconds < 1) return;
      await supabase.rpc("record_usage_seconds", { p_seconds: Math.min(seconds, 900) });
    },
    logout: async () => {
      useEntitlements.getState().reset();
      if (!supabase) {
        set({ user: null, profile: null, initialized: true });
        return;
      }

      await supabase.auth.signOut();
      set({
        user: null,
        profile: null,
        initialized: true,
        configured: true,
        configError: null,
        debugMessage: null,
      });
    },
  };
});
