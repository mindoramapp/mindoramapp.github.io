import { useEffect } from "react";

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * An element's box in page pixels, ignoring CSS transforms (parallax, the laptop rising): the
 * sky and the line of light are drawn once for the whole page, so they need the resting layout.
 */
export function restingBox(el: HTMLElement) {
  let left = 0;
  let top = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  return { left, top, width: el.offsetWidth, height: el.offsetHeight };
}

/**
 * One scroll listener for the whole landing scene. It reads every rect first and writes after,
 * and only writes what changed, on the element that uses it (never on the root, where each write
 * would restyle the whole page).
 * - [data-paralaxe="k"]: translateY of k × scrolled px, during the first screen (depth planes).
 * - [data-prog]: --p from 0 to 1 while it crosses the screen.
 * - [data-ler]: lights its words (.palavra) one by one (class "lida").
 * - [data-cab]: data-fase "entardecer" | "noite", from the sky behind the header.
 * - [data-entra]: gets "entrou" once, when it comes into view.
 * - [data-vivo]: gets "fora" while off screen, which pauses the animations inside it.
 * If scrolling runs slow (over 24 ms a frame on average), html gets .cena-leve: the header drops its
 * blur and the hero mist stops, the two costliest effects; the scene itself stays.
 */
export function useCena(root: React.RefObject<HTMLElement | null>, still: boolean) {
  useEffect(() => {
    const page = root.current;
    if (!page) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const parallax = [...page.querySelectorAll<HTMLElement>("[data-paralaxe]")].map((el) => ({
      el,
      k: Number(el.dataset.paralaxe),
    }));
    const progs = [...page.querySelectorAll<HTMLElement>("[data-prog]")];
    const readings = [...page.querySelectorAll<HTMLElement>("[data-ler]")].map((el) => ({
      el,
      words: [...el.querySelectorAll<HTMLElement>(".palavra")],
      lit: -1,
    }));
    const header = page.querySelector<HTMLElement>("[data-cab]");
    const night = page.querySelector<HTMLElement>("[data-ceu='noite']");
    const written = new Map<HTMLElement, Record<string, string>>();
    const write = (el: HTMLElement, name: string, value: string) => {
      const old = written.get(el) ?? written.set(el, {}).get(el)!;
      if (old[name] === value) return;
      old[name] = value;
      el.style.setProperty(name, value);
    };

    const reveal = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("entrou");
          reveal.unobserve(entry.target);
        }),
      { threshold: 0.2 },
    );
    page.querySelectorAll("[data-entra]").forEach((el) => reveal.observe(el));

    const alive = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => entry.target.classList.toggle("fora", !entry.isIntersecting)),
      { rootMargin: "100px" },
    );
    page.querySelectorAll("[data-vivo]").forEach((el) => alive.observe(el));

    // Frame times while scrolling: decide in 45 frames (or 1.5 s of scrolling).
    let before = 0;
    let sum = 0;
    let frames = 0;
    const measureFrame = (t: number) => {
      const gap = t - before;
      before = t;
      if (gap > 600 || frames < 0) return; // pause between scrolls, or already decided
      sum += gap;
      if (++frames < 45 && sum < 1500) return;
      if (sum / frames > 24) {
        document.documentElement.classList.add("cena-leve");
        frames = -1;
      } else sum = frames = 0;
    };

    let pending = 0;
    const update = (t?: number) => {
      pending = 0;
      if (t && !still) measureFrame(t);
      const height = window.innerHeight;
      const y = window.scrollY;
      const quiet = still || reduce.matches;
      const progRects = progs.map((el) => el.getBoundingClientRect());
      const readRects = readings.map(({ el }) => el.getBoundingClientRect());
      const nightTop = night?.getBoundingClientRect().top ?? Infinity;

      const lifted = quiet ? 0 : Math.min(y, height * 1.2);
      parallax.forEach(({ el, k }) =>
        write(el, "transform", lifted ? `translate3d(0, ${(lifted * k).toFixed(1)}px, 0)` : "none"),
      );
      progs.forEach((el, i) =>
        write(
          el,
          "--p",
          quiet
            ? "1"
            : clamp((height * 1.05 - progRects[i].top) / (progRects[i].height * 0.95)).toFixed(3),
        ),
      );
      readings.forEach((reading, i) => {
        const p = quiet
          ? 1
          : clamp((height * 0.8 - readRects[i].top) / (readRects[i].height + height * 0.25));
        const upTo = Math.ceil(p * reading.words.length);
        if (reading.lit === upTo) return;
        reading.lit = upTo;
        reading.words.forEach((word, k) => word.classList.toggle("lida", k < upTo));
      });
      if (header) {
        const phase = nightTop < 70 || y > height * 0.9 ? "noite" : "entardecer";
        if (header.dataset.fase !== phase) header.dataset.fase = phase;
      }
    };
    const request = () => {
      if (!pending) pending = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(request);
    resize.observe(page);
    window.addEventListener("scroll", request, { passive: true });
    reduce.addEventListener("change", request);
    update();
    return () => {
      cancelAnimationFrame(pending);
      resize.disconnect();
      reveal.disconnect();
      alive.disconnect();
      window.removeEventListener("scroll", request);
      reduce.removeEventListener("change", request);
      document.documentElement.classList.remove("cena-leve");
    };
  }, [root, still]);
}

/** The edge light follows the pointer and spills into the neighbouring cards (--gx/--gy). */
export function useLuzNaBorda(group: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = group.current;
    if (!el || !window.matchMedia("(hover: hover)").matches) return;
    const cards = [...el.querySelectorAll<HTMLElement>(".cena-no")];
    let pending = 0;
    let pos = { x: 0, y: 0 };
    const paint = () => {
      pending = 0;
      const rects = cards.map((card) => card.getBoundingClientRect());
      cards.forEach((card, i) => {
        card.style.setProperty("--gx", `${pos.x - rects[i].left}px`);
        card.style.setProperty("--gy", `${pos.y - rects[i].top}px`);
      });
    };
    const move = (event: PointerEvent) => {
      pos = { x: event.clientX, y: event.clientY };
      if (!pending) pending = requestAnimationFrame(paint);
    };
    el.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(pending);
      el.removeEventListener("pointermove", move);
    };
  }, [group]);
}
