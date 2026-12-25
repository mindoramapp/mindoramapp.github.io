// Signup and resend must not tell a stranger whether an e-mail already has an account, and must
// not claim an e-mail was sent when it may not have been. With e-mail confirmation on, Supabase
// answers a signup for a confirmed account with a made-up user (no identities) and sends nothing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";

const auth = vi.hoisted(() => ({
  signUp: vi.fn(),
  resend: vi.fn(),
  resetPasswordForEmail: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({
  supabase: { auth },
  isSupabaseConfigured: true,
  getAuthRedirectUrl: () => "http://localhost/",
}));

import { useAuth } from "@/store/auth";
import { Route as LoginRoute } from "@/routes/login";
import { Route as RegisterRoute } from "@/routes/register";

const EMAIL = "pessoa@example.com";
const newAccount = {
  data: { user: { id: "u1", email: EMAIL, identities: [{ id: "i1" }] }, session: null },
  error: null,
};
const existingAccount = {
  data: { user: { id: "falso", email: EMAIL, identities: [] }, session: null },
  error: null,
};
const failure = (message: string, status: number) => ({
  data: { user: null, session: null },
  error: { message, status },
});

async function openRegister() {
  const root = createRootRoute();
  const page = (path: string, component: unknown) =>
    createRoute({ getParentRoute: () => root, path, component: component as () => null });
  const router = createRouter({
    routeTree: root.addChildren([
      page("/", () => null),
      page("/login", LoginRoute.options.component),
      page("/register", RegisterRoute.options.component),
    ]),
    history: createMemoryHistory({ initialEntries: ["/register"] }),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("heading", { name: "Criar conta" });
  return router;
}

async function signUp() {
  const router = await openRegister();
  const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill("Seu nome", "Pessoa");
  fill("E-mail", ` ${EMAIL.toUpperCase()}`);
  fill("Senha", "SenhaForte123");
  fill("Repita a senha", "SenhaForte123");
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
  return router;
}

const noticeScreen = async () => {
  await screen.findByRole("heading", { name: "Confira seu e-mail" });
  return document.body.innerHTML;
};

beforeEach(() => {
  vi.clearAllMocks();
  // jsdom has no matchMedia (used by the theme toggle).
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  useAuth.setState({ initialized: true, configured: true, user: null, profile: null });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("aviso depois do cadastro", () => {
  it("e-mail novo e e-mail já cadastrado mostram exatamente a mesma tela", async () => {
    auth.signUp.mockResolvedValueOnce(newAccount);
    await signUp();
    const forNew = await noticeScreen();
    cleanup();

    auth.signUp.mockResolvedValueOnce(existingAccount);
    await signUp();
    expect(await noticeScreen()).toBe(forNew);
    cleanup();

    // Same screen if the project ever turns e-mail confirmation off, when Supabase says it openly.
    auth.signUp.mockResolvedValueOnce(failure("User already registered", 422));
    await signUp();
    expect(await noticeScreen()).toBe(forNew);

    expect(document.body.textContent).toMatch(/Se este e-mail ainda não tem uma conta confirmada/);
    expect(document.body.textContent).not.toMatch(/Enviamos/);
  });

  it("Entrar leva o e-mail preenchido, sem passar pela URL", async () => {
    auth.signUp.mockResolvedValueOnce(existingAccount);
    const router = await signUp();
    await noticeScreen();
    fireEvent.click(screen.getByRole("link", { name: "Entrar" }));
    await screen.findByRole("heading", { name: "Entrar" });
    expect(screen.getByLabelText<HTMLInputElement>("E-mail").value).toBe(EMAIL);
    expect(router.state.location.href).toBe("/login");
  });

  it("Recuperar senha abre a recuperação com o e-mail preenchido, sem enviar nada", async () => {
    auth.signUp.mockResolvedValueOnce(existingAccount);
    const router = await signUp();
    await noticeScreen();
    fireEvent.click(screen.getByRole("link", { name: "Recuperar senha" }));
    await screen.findByRole("heading", { name: "Recuperar senha" });
    expect(screen.getByLabelText<HTMLInputElement>("E-mail").value).toBe(EMAIL);
    expect(router.state.location.href).toBe("/login");
    expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it.each([
    ["Error sending confirmation email", 500, /Não foi possível enviar o e-mail agora/],
    ["email rate limit exceeded", 429, /Muitas tentativas em pouco tempo/],
    [
      "For security purposes, you can only request this after 42 seconds.",
      429,
      /Muitas tentativas em pouco tempo/,
    ],
  ])("erro real (%s) aparece no formulário e não avança", async (message, status, expected) => {
    auth.signUp.mockResolvedValueOnce(failure(message, status));
    await signUp();
    await screen.findByText(expected);
    expect(screen.queryByRole("heading", { name: "Confira seu e-mail" })).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Seu nome").value).toBe("Pessoa");
  });
});

describe("reenvio da confirmação", () => {
  it("espera 60 s após o cadastro e não promete que algo foi enviado", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    auth.signUp.mockResolvedValueOnce(newAccount);
    auth.resend.mockResolvedValueOnce({ data: {}, error: null });
    await signUp();
    await noticeScreen();

    const waiting = screen.getByRole<HTMLButtonElement>("button", { name: /Reenviar em \d+ s/ });
    expect(waiting.disabled).toBe(true);
    for (let second = 0; second < 61; second += 1) {
      await act(() => vi.advanceTimersByTimeAsync(1000));
    }

    fireEvent.click(await screen.findByRole("button", { name: "Reenviar e-mail de confirmação" }));
    await screen.findByText(/Se ainda houver uma confirmação pendente/);
    expect(document.body.textContent).not.toMatch(/Enviamos/);
    await waitFor(() => screen.getByRole("button", { name: /Reenviar em (60|59) s/ }));
  });
});
