import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useTheme } from "@/hooks/useTheme";
import { EMAIL_NOT_CONFIRMED_ERROR, useAuth } from "@/store/auth";
import { peekLoginHandoff, setLoginHandoff } from "@/lib/loginHandoff";
import { ResendConfirmation } from "@/components/ResendConfirmation";
import { ArrowLeft, Brain, LockKeyhole, Mail } from "lucide-react";

const AUTH_FEEDBACK_KEY = "mindora-auth-feedback";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Entrar - Mindora" }] }),
  component: LoginPage,
});

function LoginPage() {
  const { theme } = useTheme();
  const {
    user,
    initialized,
    configured,
    configError,
    debugMessage,
    login,
    requestPasswordReset,
    init,
  } = useAuth();
  // "Esqueci minha senha" swaps the form in place instead of opening another page.
  const [recovering, setRecovering] = useState(() => peekLoginHandoff()?.recovering ?? false);
  const navigate = useNavigate();
  const [email, setEmail] = useState(() => peekLoginHandoff()?.email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [debug, setDebug] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  // Used once: coming back to the login later starts empty.
  useEffect(() => setLoginHandoff(null), []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const feedback = window.sessionStorage.getItem(AUTH_FEEDBACK_KEY);
    if (!feedback) return;

    setSuccess(feedback);
    window.sessionStorage.removeItem(AUTH_FEEDBACK_KEY);
  }, []);

  useEffect(() => {
    if (!initialized) return;
    if (!user) return;
    navigate({ to: user.role === "superadmin" || user.accessGranted ? "/dashboard" : "/activate" });
  }, [initialized, navigate, user]);

  const switchMode = (next: boolean) => {
    setRecovering(next);
    setError("");
    setSuccess("");
    setDebug("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setDebug("");
    setSubmitting(true);

    if (recovering) {
      const reset = await requestPasswordReset(email);
      setSubmitting(false);
      if (reset.ok) setSuccess(reset.message || "");
      else {
        setError(reset.error || "Erro");
        setDebug(reset.debug || "");
      }
      return;
    }

    const result = await login(email, password);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || "Erro");
      setDebug(result.debug || debugMessage || "");
      return;
    }

    const nextUser = useAuth.getState().user;
    navigate({
      to: nextUser?.role === "superadmin" || nextUser?.accessGranted ? "/dashboard" : "/activate",
    });
  };

  if (!initialized) return null;

  return (
    <div className="relative isolate min-h-dvh grid place-items-center px-4 overflow-hidden">
      {/* Background looping animation (a glowing network on black; inverted on the light theme) */}
      <div className="pointer-events-none absolute inset-0 -z-20 overflow-hidden">
        <video
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          className={`h-full w-full object-cover transition-opacity duration-700 ${
            theme === "dark" ? "opacity-60" : "opacity-45 invert hue-rotate-180 saturate-150"
          }`}
        >
          <source src={`${import.meta.env.BASE_URL}mapa_mind_one.mp4`} type="video/mp4" />
        </video>
      </div>

      {/* Atmospheric overlay to maintain contrast without hiding the animation */}
      <div
        className={`pointer-events-none absolute inset-0 -z-10 ${
          theme === "dark"
            ? "bg-slate-950/60"
            : "bg-[radial-gradient(ellipse_at_center,rgba(248,249,252,0.35)_0%,rgba(248,249,252,0.55)_50%,rgba(248,249,252,0.8)_100%)]"
        }`}
      />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,oklch(0.58_0.17_258/0.20),transparent_70%)]" />

      <div className="absolute right-4 top-4 z-10">
        <ThemeToggle compact />
      </div>
      <div className="relative z-10 w-full max-w-sm bg-card/90 backdrop-blur-xl border border-border/80 rounded-2xl p-8 shadow-2xl">
        <div className="mb-5">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
          >
            <ArrowLeft size={16} />
            Voltar para a página inicial
          </Link>
        </div>
        <div className="flex flex-col items-center gap-2 mb-6">
          <span className="w-12 h-12 rounded-xl bg-[image:var(--gradient-hero)] grid place-items-center text-primary-foreground">
            <Brain />
          </span>
          <h1 className="text-2xl font-bold">{recovering ? "Recuperar senha" : "Entrar"}</h1>
          <p className="text-sm text-muted-foreground text-center">
            {recovering
              ? "Informe o e-mail da sua conta. Enviaremos um link para criar uma nova senha."
              : "Acesse seus mapas com e-mail e senha."}
          </p>
        </div>
        {!configured && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {configError || "Auth não configurado."}
          </div>
        )}
        <form onSubmit={submit} className="space-y-3">
          <label
            htmlFor="login-email"
            className="text-xs text-muted-foreground flex items-center gap-2"
          >
            <Mail size={12} /> E-mail
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@email.com"
            className="w-full px-3 py-2.5 rounded-lg bg-input border border-border outline-none focus:ring-2 focus:ring-ring"
          />
          {!recovering && (
            <>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="login-password"
                  className="text-xs text-muted-foreground flex items-center gap-2"
                >
                  <LockKeyhole size={12} /> Senha
                </label>
                <button
                  type="button"
                  onClick={() => switchMode(true)}
                  className="text-xs font-medium text-primary hover:underline pointer-coarse:min-h-11"
                >
                  Esqueci minha senha
                </button>
              </div>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Sua senha"
                className="w-full px-3 py-2.5 rounded-lg bg-input border border-border outline-none focus:ring-2 focus:ring-ring"
              />
            </>
          )}
          {success && <p className="text-sm text-emerald-600">{success}</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {error === EMAIL_NOT_CONFIRMED_ERROR && <ResendConfirmation email={email} />}
          {import.meta.env.DEV && debug && (
            <p className="text-xs text-amber-600 break-words rounded-md bg-amber-500/10 px-2 py-1">
              Debug: {debug}
            </p>
          )}
          <button
            disabled={submitting || !configured}
            className="w-full py-2.5 rounded-lg bg-[image:var(--gradient-hero)] text-primary-foreground font-medium hover:opacity-90 transition-opacity disabled:cursor-not-allowed disabled:opacity-70"
          >
            {recovering
              ? submitting
                ? "Enviando..."
                : "Enviar link"
              : submitting
                ? "Entrando..."
                : "Entrar"}
          </button>
        </form>
        {recovering && (
          <button
            type="button"
            onClick={() => switchMode(false)}
            className="mt-3 w-full text-center text-sm text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
          >
            Voltar para o login
          </button>
        )}
        <p className="text-sm text-muted-foreground text-center mt-4">
          Primeiro acesso?{" "}
          <Link
            to="/register"
            className="text-primary hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
          >
            Criar conta
          </Link>
        </p>
      </div>
    </div>
  );
}
