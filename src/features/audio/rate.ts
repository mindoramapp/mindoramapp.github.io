// Reading speed, remembered on this device.
const KEY = "mindora-audio-rate";

export const RATES = [0.75, 1, 1.25, 1.5];

export function loadRate(): number {
  try {
    const saved = Number(window.localStorage.getItem(KEY));
    return RATES.includes(saved) ? saved : 1;
  } catch {
    return 1;
  }
}

export function saveRate(rate: number) {
  try {
    window.localStorage.setItem(KEY, String(rate));
  } catch {
    // Storage blocked: the speed lasts while the player is open.
  }
}
