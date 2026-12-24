// The page is a mind map: a line of light is born at the cloud of the student's glasses and runs
// down the whole page. It passes through every [data-trilha="n"] anchor (in order), branches to
// every [data-ramo-de="name"] (from the anchor [data-ancora="name"]) and lights a node at each
// anchor when it comes into view. On phones it is a simple line along the left edge, which also
// marks where the reader is in the story.
import { useEffect, useRef } from "react";
import { restingBox } from "./useCena";

const NARROW = 860;
const SIDE_X = 18;

type Point = [number, number];

/** Smooth curve through the points (Catmull-Rom turned into cubic Béziers). */
function through(points: Point[]) {
  if (points.length < 2) return "";
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1: Point = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Point = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

const centerOf = (el: HTMLElement): Point => {
  const r = restingBox(el);
  return [r.left + r.width / 2, r.top + r.height / 2];
};

export function LinhaDeLuz({ still }: { still: boolean }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    const page = svg?.closest("[data-cena]");
    if (!svg || !page) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const lit = new Set<number>([0]);
    let travellers: HTMLElement[] = [];

    const draw = () => {
      const root = document.documentElement;
      const width = root.clientWidth;
      const height = root.scrollHeight;
      const narrow = width <= NARROW;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.style.height = `${height}px`;

      const start = page.querySelector<HTMLElement>("[data-cena-retrato]");
      const anchors = [...page.querySelectorAll<HTMLElement>("[data-trilha]")].sort(
        (a, b) => Number(a.dataset.trilha) - Number(b.dataset.trilha),
      );
      if (!start) return;
      const r = restingBox(start);
      // Where the cloud leaves the glasses (pixel 60 × 444 of the 768 × 1024 photo).
      const origin: Point = [r.left + r.width * (60 / 768), r.top + r.height * (444 / 1024)];
      const nodes = anchors.map(centerOf);
      let main: Point[];
      if (narrow) {
        main = [origin, [SIDE_X + 16, origin[1] + 40], [SIDE_X, origin[1] + 140]];
        nodes.forEach(([, y]) => main.push([SIDE_X, y]));
      } else {
        main = [origin, ...nodes];
      }
      const d = through(main);
      const branches = narrow
        ? []
        : [...page.querySelectorAll<HTMLElement>("[data-ramo-de]")].flatMap((target) => {
            const from = page.querySelector<HTMLElement>(
              `[data-ancora="${target.dataset.ramoDe}"]`,
            );
            if (!from) return [];
            const a = centerOf(from);
            const b = centerOf(target);
            const bend = (b[1] - a[1]) * 0.5;
            return [
              `M ${a[0]} ${a[1]} C ${a[0]} ${a[1] + bend} ${b[0]} ${b[1] - bend} ${b[0]} ${b[1]}`,
            ];
          });

      let html = "";
      for (const path of [d, ...branches]) {
        html += `<path class="cena-linha__halo" d="${path}"/><path class="cena-linha__corpo" d="${path}"/><path class="cena-linha__nucleo" d="${path}"/>`;
      }
      // Nodes at each anchor (on phones, on the side line).
      nodes.forEach(([x, y], i) => {
        const cx = narrow ? SIDE_X : x;
        html += `<g class="cena-linha__no${lit.has(i + 1) ? " aceso" : ""}" data-k="${i + 1}"><circle class="cena-linha__brilho" cx="${cx}" cy="${y}" r="11"/><circle class="cena-linha__anel" cx="${cx}" cy="${y}" r="5"/><circle class="cena-linha__ponto" cx="${cx}" cy="${y}" r="2.6"/></g>`;
      });
      svg.innerHTML = `<defs><linearGradient id="cena-linha-cor" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${height}"><stop offset="0" stop-color="#ffa27a"/><stop offset=".25" stop-color="#b48cff"/><stop offset=".7" stop-color="#5ea8ff"/><stop offset="1" stop-color="#ffa27a"/></linearGradient></defs>${html}`;

      // Small lights travelling along the line: each is its own layer, so the line never repaints.
      travellers.forEach((el) => el.remove());
      travellers = [];
      if (!still && !reduce.matches) {
        for (let i = 0; i < 5; i++) {
          const el = document.createElement("span");
          el.className = "cena-viajante";
          el.style.offsetPath = `path("${d}")`;
          el.style.animationDelay = `${-i * 7}s`;
          page.appendChild(el);
          travellers.push(el);
        }
      }
      watch(anchors);
    };

    // Each node lights when its anchor reaches the lower third of the screen, and stays lit.
    let seen: IntersectionObserver | null = null;
    const watch = (anchors: HTMLElement[]) => {
      seen?.disconnect();
      seen = new IntersectionObserver(
        (entries) =>
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const k = Number((entry.target as HTMLElement).dataset.trilha);
            lit.add(k);
            svg.querySelector(`[data-k="${k}"]`)?.classList.add("aceso");
            seen?.unobserve(entry.target);
          }),
        { rootMargin: "0px 0px -28% 0px" },
      );
      anchors.forEach((anchor) => {
        if (!lit.has(Number(anchor.dataset.trilha))) seen?.observe(anchor);
      });
    };

    let pending = 0;
    const request = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(draw);
    };
    const resize = new ResizeObserver(request);
    resize.observe(page);
    window.addEventListener("load", request);
    reduce.addEventListener("change", request);
    draw();
    return () => {
      cancelAnimationFrame(pending);
      resize.disconnect();
      seen?.disconnect();
      window.removeEventListener("load", request);
      reduce.removeEventListener("change", request);
      travellers.forEach((el) => el.remove());
    };
  }, [still]);

  return <svg ref={svgRef} className="cena-linha" aria-hidden="true" />;
}
