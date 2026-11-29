import { describe, expect, it } from "vitest";
import { createMapFromOutline, templatePreview } from "../maps";

const owner = { id: "u1", email: "pessoa@ufba.br" };

describe("createMapFromOutline", () => {
  it("turns one line into the central idea and the map title", () => {
    const map = createMapFromOutline(owner, "  Fotossíntese  ");
    expect(map.title).toBe("Fotossíntese");
    expect(map.nodes).toHaveLength(1);
    expect(map.nodes[0].data).toMatchObject({
      label: "Fotossíntese",
      isRoot: true,
      mapTheme: "suave",
    });
  });

  it("turns a pasted list into branches under the first line", () => {
    const map = createMapFromOutline(
      owner,
      "Revolução Francesa\n- Causas\n  - Crise fiscal\n- Fases\n- Consequências",
    );
    const byLabel = new Map(map.nodes.map((node) => [node.data.label, node.id]));
    const parentOf = new Map(map.edges.map((edge) => [edge.target, edge.source]));
    expect(map.title).toBe("Revolução Francesa");
    expect(map.nodes).toHaveLength(5);
    expect(parentOf.get(byLabel.get("Causas")!)).toBe("root");
    expect(parentOf.get(byLabel.get("Crise fiscal")!)).toBe(byLabel.get("Causas"));
    expect(parentOf.get(byLabel.get("Consequências")!)).toBe("root");
  });

  it("lays branches out on both sides, with real positions", () => {
    const map = createMapFromOutline(owner, "Tema\nA\nB\nC\nD");
    const xs = map.nodes.filter((node) => !node.data.isRoot).map((node) => node.position.x);
    expect(xs.some((x) => x > 0)).toBe(true);
    expect(xs.some((x) => x < 0)).toBe(true);
  });

  it("falls back to a blank map for empty text, and honors the chosen shape", () => {
    expect(createMapFromOutline(owner, "  \n ").nodes).toHaveLength(1);
    const chart = createMapFromOutline(owner, "Tema\nA\nB", { layout: "down" });
    expect(chart.nodes.find((node) => node.data.isRoot)?.data.layout).toBe("down");
  });
});

describe("templatePreview", () => {
  it("returns a laid-out copy of a template", () => {
    const preview = templatePreview("study");
    const ys = new Set(preview.nodes.map((node) => Math.round(node.position.y)));
    expect(ys.size).toBeGreaterThan(2);
  });
});
