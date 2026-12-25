import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemePanel } from "../components/ThemePanel";
import { MAP_FONTS, mapFontOf } from "../themes";
import { createBlankMap } from "@/store/maps";

afterEach(cleanup);

describe("letra do mapa", () => {
  it("todo mapa sem letra escolhida, novo ou antigo, usa a manuscrita", () => {
    const map = createBlankMap({ id: "u1", email: "u1@example.com" }, "Mapa");
    expect(map.nodes[0].data.mapFont).toBeUndefined();
    expect(mapFontOf(map.nodes)).toBe("patrick-hand");
    expect(mapFontOf([])).toBe("patrick-hand");
  });

  it("respeita a escolha da pessoa e ignora valor desconhecido", () => {
    const root = (mapFont: unknown) => [{ data: { isRoot: true, mapFont } }];
    expect(mapFontOf(root("typed"))).toBe("typed");
    expect(mapFontOf(root("kalam"))).toBe("kalam");
    expect(mapFontOf(root("x; background:url(//mal.example)"))).toBe("patrick-hand");
  });

  it("Aparência mostra a letra atual e troca com um clique", () => {
    const onMapFont = vi.fn();
    const noop = () => {};
    render(
      <ThemePanel
        presetId="suave"
        onPreset={noop}
        edgeShape="curve"
        onEdgeShape={noop}
        layout="both"
        onLayout={noop}
        nodeStyle="text"
        onNodeStyle={noop}
        mapFont="patrick-hand"
        onMapFont={onMapFont}
        node={null}
        onNodeAppearance={noop}
        edge={null}
        onEdgeAppearance={noop}
        onDeleteEdge={noop}
        mobile={false}
      />,
    );
    const group = screen.getByRole("radiogroup", { name: "Letra do mapa" });
    expect(group.querySelectorAll('[role="radio"]')).toHaveLength(MAP_FONTS.length);
    expect(screen.getByRole("radio", { name: "Manuscrita" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("radio", { name: "Digitada" }));
    expect(onMapFont).toHaveBeenCalledWith("typed");
  });
});
