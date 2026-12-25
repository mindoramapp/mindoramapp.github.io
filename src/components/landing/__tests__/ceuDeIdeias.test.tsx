import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CeuDeIdeias } from "../CeuDeIdeias";
import { lightNext, lightStar, MAX_STARS, type Star } from "../constelacao";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

const lit = () =>
  document.querySelectorAll(".cena-mapa:not(.cena-mapa--esboco) .cena-mapa__estrela");
const button = (name: string) => screen.getByRole("button", { name });
const open = () => render(<CeuDeIdeias still={false} to="/register" callToAction="Criar conta" />);

beforeEach(() => {
  // No WebGL here: the section has to work without the lights.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 1000, 500),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("constelação", () => {
  it("cada estrela se liga à mais próxima", () => {
    let stars: Star[] = [];
    for (const [x, y] of [
      [0.5, 0.5],
      [0.2, 0.5],
      [0.1, 0.8],
    ])
      stars = lightStar(stars, x, y, 1000, 500);
    expect(stars.map((star) => star.from)).toEqual([null, 0, 1]);
  });

  it("dois toques no mesmo lugar valem um, e nada nasce fora do céu", () => {
    const one = lightStar([], 2, -1);
    expect(one).toEqual([{ x: 0.96, y: 0.05, from: null }]);
    expect(lightStar(one, 0.95, 0.06, 1000, 500)).toBe(one);
  });

  it.each([
    [1000, 500],
    [340, 380],
  ])("o botão completa o céu e para no limite (%d × %d)", (width, height) => {
    let stars: Star[] = [];
    for (let i = 0; i < MAX_STARS + 3; i++) stars = lightNext(stars, width, height);
    expect(stars).toHaveLength(MAX_STARS);
  });
});

describe("céu no fim da página inicial", () => {
  it("tocar cinco vezes monta um mapa e convida a criar a conta", () => {
    open();
    expect(lit()).toHaveLength(0);
    const sky = document.querySelector(".cena-final__toque")!;
    for (const [clientX, clientY] of [
      [500, 250],
      [200, 100],
      [800, 100],
      [200, 400],
    ])
      fireEvent.click(sky, { clientX, clientY });
    expect(lit()).toHaveLength(4);
    expect(screen.getByText("Falta só uma estrela.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(sky, { clientX: 800, clientY: 400 });
    expect(screen.getByRole("heading", { name: "Você acabou de montar um mapa." })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Criar conta" }).getAttribute("href")).toBe(
      "/register",
    );
  });

  it("o botão faz o mesmo, e recomeçar devolve o foco a ele", () => {
    open();
    expect(screen.queryByRole("button", { name: "Apagar e recomeçar" })).toBeNull();
    for (let i = 0; i < 20; i++) fireEvent.click(button("Acender uma estrela"));
    expect(lit()).toHaveLength(MAX_STARS);
    expect(button("Acender uma estrela").getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button("Apagar e recomeçar"));
    expect(lit()).toHaveLength(0);
    expect(document.activeElement).toBe(button("Acender uma estrela"));
  });
});
