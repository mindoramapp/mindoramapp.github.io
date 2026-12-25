// Moves the camera only as much as needed for a balloon to be fully on screen.
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Screen {
  width: number;
  height: number;
}

/** Space taken by the bars over the map. */
const MARGIN = { side: 28, top: 110, bottom: 110 };

const shift = (start: number, end: number, min: number, max: number) => {
  // Doesn't fit: show its beginning.
  if (end - start > max - min || start < min) return min - start;
  return end > max ? max - end : 0;
};

/** The camera that shows `box`, or null when it is already in view (and large enough to read). */
export function cameraFor(box: Box, camera: Camera, screen: Screen, minZoom = 0): Camera | null {
  if (!screen.width || !screen.height) return null;
  let next = camera;
  if (camera.zoom < minZoom) {
    next = {
      zoom: minZoom,
      x: screen.width / 2 - (box.x + box.width / 2) * minZoom,
      y: screen.height / 2 - (box.y + box.height / 2) * minZoom,
    };
  }
  const left = box.x * next.zoom + next.x;
  const top = box.y * next.zoom + next.y;
  const dx = shift(left, left + box.width * next.zoom, MARGIN.side, screen.width - MARGIN.side);
  const dy = shift(top, top + box.height * next.zoom, MARGIN.top, screen.height - MARGIN.bottom);
  if (next === camera && !dx && !dy) return null;
  return { zoom: next.zoom, x: next.x + dx, y: next.y + dy };
}
