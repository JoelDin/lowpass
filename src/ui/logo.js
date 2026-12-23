// The LOWPASS wordmark: a jet flies through a slot cut low across the letters.
import { CAP, wordPath } from './typeface.js';

let uid = 0;

export function logo({ className = 'logo' } = {}) {
  const { d, width } = wordPath('LOWPASS', { weight: 158, tracking: 6, slant: 0.2 });
  const id = `slot${uid++}`; // masks need their own id when the logo is on screen twice
  const y = -206; // height of the flight line over the baseline
  const gap = 55;
  const end = width + 150;
  // Side view of the jet, nose to the right, centred on the flight line.
  const jet = `M${end + 430} ${y + 8}
    L${end + 330} ${y - 22} L${end + 262} ${y - 34} L${end + 228} ${y - 56} L${end + 178} ${y - 58} L${end + 128} ${y - 36}
    L${end + 74} ${y - 40} L${end - 2} ${y - 140} L${end - 62} ${y - 140} L${end - 22} ${y - 34}
    L${end - 52} ${y - 26} L${end - 52} ${y + 22} L${end + 20} ${y + 30} L${end - 26} ${y + 52} L${end + 40} ${y + 56} L${end + 190} ${y + 30} L${end + 330} ${y + 24} Z`;
  return `<svg class="${className}" viewBox="-60 ${-CAP - 10} ${end + 500} ${CAP + 20}" role="img" aria-label="LOWPASS">
    <mask id="${id}" maskUnits="userSpaceOnUse" x="-100" y="${-CAP - 50}" width="${width + 400}" height="${CAP + 100}">
      <rect x="-100" y="${-CAP - 50}" width="${width + 400}" height="${CAP + 100}" fill="#fff"/>
      <rect x="-100" y="${y - gap}" width="${width + 400}" height="${gap * 2}" fill="#000"/>
    </mask>
    <path class="logo-word" mask="url(#${id})" d="${d}"/>
    <path class="logo-trail" d="M-50 ${y + 3} L${end - 40} ${y - 17} V${y + 17} Z"/>
    <path class="logo-jet" d="${jet}"/>
  </svg>`;
}
