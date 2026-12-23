// SVG icons, drawn on a 24 grid with the same chamfered corners as the typeface.
const wrap = (body, extra = '') =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="miter" stroke-linecap="butt" aria-hidden="true"${extra}>${body}</svg>`;

const SHAPES = {
  // Game modes
  endless: '<path d="M12 12 8.5 8H5L2.5 10.5v3L5 16h3.5L12 12l3.5-4H19l2.5 2.5v3L19 16h-3.5Z"/>',
  race: '<path d="M8.5 6h7L20 10.5v6L15.5 21h-7L4 16.5v-6Z"/><path d="M12 14V9.5M9 2.5h6M12 2.5V6M19 5l2 2"/>',
  rockfall: '<path d="m10 11 5-1 5 4-1 5-5 2-5-3Z"/><path d="M3 3l5 5M9.5 3l3 3.5M3 9.5 6 13"/>',
  daily: '<path d="M4 5.5h16V21H4ZM4 10h16M8 2.5v5M16 2.5v5"/><path d="M12 12.5v5.5M9.250 15.250h5.5"/>',
  zen: '<path d="M2 9.5c3.300-3.200 6.700-3.200 10 0s6.700 3.200 10 0M2 16c3.300-3.200 6.700-3.200 10 0s6.700 3.200 10 0"/>',
  // Interface
  prev: '<path d="M15.5 4 7.5 12l8 8"/>',
  next: '<path d="m8.5 4 8 8-8 8"/>',
  lock: '<path d="M5 11h14v10H5ZM8 11V6l2.5-3h3L16 6v5M12 14.5v3"/>',
  check: '<path d="m4 12.5 5.5 5.5L20 6.5"/>',
  pause: '<path d="M8 4v16M16 4v16" stroke-width="3.200"/>',
  restart: '<path d="M19.5 12v4L15.5 20h-7L4.5 16V9.5l4-4H18M14.5 1.5l4 4-4 4"/>',
  coin: '<path d="M8.5 3.5h7l5 5v7l-5 5h-7l-5-5v-7Z"/><path d="M12 8v8"/>',
  radar: '<path d="M12 12 17.5 3.5 21.5 8v6Z" fill="currentColor" stroke="none"/><path d="M8 2.5h8L21.5 8v8L16 21.5H8L2.5 16V8Z"/><path d="M10 7.5 7.5 10v4l2.5 2.5h4l2.5-2.5"/>',
  missile: '<path d="M2.5 12 7 9.5h10l4.5 2.5L17 14.5H7ZM7 9.5 4 6M7 14.5 4 18M14.5 9.5v5"/>',
  boost: '<path d="m5 4 7 8-7 8M12.5 4l7 8-7 8"/>',
  roll: '<path d="M12 9.5 13.200 12l6.300 3-6.300-.5-1.200 2-1.200-2-6.300.5 6.300-3Z" fill="currentColor"/><path d="M3 10l3-5h12l3 5M21 4.5V10h-5.5"/>',
  // The jet from behind: hull points on the HUD.
  jet: '<path d="M12 5.5 14 10l8 4.5v2l-8-1.5-1 2.5h-2L10 15l-8 1.5v-2L10 10Z" fill="currentColor" stroke="none"/>',
  // Pointers
  mouseMove: '<path d="M8 3h8l3 3v12l-3 3H8l-3-3V6Z"/><path d="M12 3v7M5 10h14"/>',
  mouseLeft: '<path d="M8 3h4v7H5V6Z" fill="currentColor"/><path d="M8 3h8l3 3v12l-3 3H8l-3-3V6Z"/><path d="M12 3v7M5 10h14"/>',
  mouseRight: '<path d="M16 3h-4v7h7V6Z" fill="currentColor"/><path d="M8 3h8l3 3v12l-3 3H8l-3-3V6Z"/><path d="M12 3v7M5 10h14"/>',
  stick: '<path d="M8 3h8l5 5v8l-5 5H8l-5-5V8Z"/><path d="M9.800 8h4.400L16 9.800v4.400L14.200 16H9.800L8 14.200V9.800Z" fill="currentColor" stroke="none"/>',
};

export function icon(name, className = '') {
  const svg = wrap(SHAPES[name] ?? '');
  return className ? svg.replace('class="icon"', `class="icon ${className}"`) : svg;
}

/** Keyboard key or gamepad button drawn as a cap. */
export const key = (label, kind = 'key') => `<kbd class="${kind}">${label}</kbd>`;
