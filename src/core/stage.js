// The game is always wider than tall. A phone held upright, or lying on its side with the
// auto-rotation switched off, still gives the page a tall window: index.html then turns the
// #stage a quarter, and the functions here translate between the window and the stage.
// The same media query is used in index.html and ui.css. Its second half is for phones with a
// pen, which may say that their main pointer is a fine one.
const upright = matchMedia('(orientation: portrait) and (pointer: coarse), (orientation: portrait) and (any-pointer: coarse) and (max-width: 500px)');
const handheld = matchMedia('(pointer: coarse), (any-pointer: coarse) and (max-width: 500px)');

export const isTurned = () => upright.matches;
export const isHandheld = () => handheld.matches;

/** A point of the window (clientX, clientY) seen from the stage, in CSS pixels. */
export function toStage(x, y) {
  return isTurned() ? { x: y, y: innerWidth - x } : { x, y };
}

export function stageSize() {
  return isTurned() ? { w: innerHeight, h: innerWidth } : { w: innerWidth, h: innerHeight };
}

/** Horizontal extent of an element on the stage. */
export function stageSpan(el) {
  const box = el.getBoundingClientRect();
  return isTurned() ? { left: box.top, width: box.height } : { left: box.left, width: box.width };
}

/** Android can hold the screen sideways, but only in full screen. Elsewhere the turned stage does the job. */
export function holdLandscape() {
  if (!document.fullscreenElement || !isHandheld()) return;
  try {
    screen.orientation.lock('landscape').catch(() => {});
  } catch { /* Safari has no lock() */ }
}
