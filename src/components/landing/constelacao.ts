// The constellation visitors draw at the end of the landing. Positions go from 0 to 1 inside the
// sky, so it keeps its shape when the window changes size.
export interface Star {
  x: number;
  y: number;
  /** Index of the star this one hangs from; the first has none (it is the central idea). */
  from: number | null;
}

/** With this many stars it is a map: a central idea and four branches. */
export const COMPLETE = 5;
export const MAX_STARS = 12;
/** Said next to the first stars, in the order they are lit. */
export const LABELS = ["Sua ideia", "O que é", "Por quê", "Exemplos", "Revisar"];

/** Where stars go when lit with the button, and the shape drawn before anyone touches the sky. */
export const SPOTS: readonly (readonly [number, number])[] = [
  [0.5, 0.5],
  [0.27, 0.24],
  [0.73, 0.2],
  [0.24, 0.78],
  [0.77, 0.74],
  [0.5, 0.1],
  [0.1, 0.48],
  [0.9, 0.46],
  [0.5, 0.9],
  [0.38, 0.32],
  [0.62, 0.7],
  [0.08, 0.14],
];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const inside = (x: number, y: number) => [clamp(x, 0.04, 0.96), clamp(y, 0.05, 0.92)] as const;

/** Adds a star tied to the nearest one. The same list when it is full or too close to another. */
export function lightStar(stars: Star[], x: number, y: number, width = 1, height = 1): Star[] {
  if (stars.length >= MAX_STARS) return stars;
  const [cx, cy] = inside(x, y);
  let from: number | null = null;
  let nearest = Infinity;
  stars.forEach((star, index) => {
    const distance = Math.hypot((star.x - cx) * width, (star.y - cy) * height);
    if (distance < nearest) [nearest, from] = [distance, index];
  });
  // Two taps on the same place, or a star that would sit on another's label.
  if (nearest < Math.min(width, height) * 0.09) return stars;
  return [...stars, { x: cx, y: cy, from }];
}

/** The next free spot, for the button. */
export function lightNext(stars: Star[], width = 1, height = 1): Star[] {
  for (const [x, y] of SPOTS) {
    const next = lightStar(stars, x, y, width, height);
    if (next !== stars) return next;
  }
  return stars;
}
