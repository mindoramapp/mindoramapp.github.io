import { describe, expect, it } from "vitest";
import { normalizeAuthError } from "@/store/auth";

describe("normalizeAuthError", () => {
  it("explains undeliverable email addresses instead of a generic failure", () => {
    expect(normalizeAuthError('Email address "gabriel@mindoramapp.com" is invalid')).toBe(
      "Este e-mail não é válido ou não pode receber mensagens. Use um endereço que você acessa.",
    );
  });

  it("explains rate limits", () => {
    expect(normalizeAuthError("email rate limit exceeded")).toMatch(/Aguarde alguns minutos/);
    expect(
      normalizeAuthError("For security purposes, you can only request this after 42 seconds."),
    ).toMatch(/Aguarde alguns minutos/);
  });

  it("says the e-mail could not be sent when the mail server fails", () => {
    for (const kind of ["confirmation", "recovery"])
      expect(normalizeAuthError(`Error sending ${kind} email`)).toMatch(
        /Não foi possível enviar o e-mail agora/,
      );
  });

  it("keeps the generic message for unknown errors", () => {
    expect(normalizeAuthError("something odd")).toMatch(/Tente novamente/);
  });
});
