import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPulse } from "../webgl";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("o céu só pede os quadros que desenha, e para de vez", () => {
  const frames = vi.spyOn(window, "requestAnimationFrame");
  const step = vi.fn();
  const pulse = createPulse(() => 64, step);
  pulse.start();
  vi.advanceTimersByTime(1000);
  const drawn = step.mock.calls.length;
  expect(drawn).toBeGreaterThan(10);
  expect(drawn).toBeLessThan(18);
  expect(frames.mock.calls.length - drawn).toBeLessThanOrEqual(1);
  pulse.stop();
  vi.advanceTimersByTime(1000);
  expect(step).toHaveBeenCalledTimes(drawn);
  expect(pulse.running()).toBe(false);
  frames.mockRestore();
});
