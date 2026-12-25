// The handwritten fonts, served by the app itself. The browser only downloads a file when a map
// (or the samples in "Aparência") really uses that font.
import "@fontsource/patrick-hand/latin-400.css";
import "@fontsource/kalam/latin-400.css";
import "@fontsource/kalam/latin-700.css";
import "@fontsource/caveat/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import { MAP_FONTS, type MapFont } from "./themes";

const MAX_WAIT = 1500;

/**
 * Waits for a map's font before it is drawn: balloon sizes depend on it, and the tree view would
 * otherwise arrange the map twice. Gives up quickly (offline, slow network): the map opens anyway.
 */
export async function loadMapFont(id: MapFont) {
  const family = MAP_FONTS.find((font) => font.id === id)?.family;
  if (!family || typeof document === "undefined" || !document.fonts) return;
  await Promise.race([
    // Both weights: the central idea is bold, and a late one would change its size again.
    Promise.all(
      [400, 700].map((weight) => document.fonts.load(`${weight} 16px "${family}"`)),
    ).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, MAX_WAIT)),
  ]);
}
