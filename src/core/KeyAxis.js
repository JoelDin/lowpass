/**
 * A key pushes half the stick at once and the rest within a quarter of a second, so a tap
 * is a small correction and holding it is a hard turn. Swapping sides keeps the push.
 */
export class KeyAxis {
  constructor() {
    this.push = 0;
    this.at = 0;
  }

  read(dir, now) {
    this.push = !dir ? 0 : this.push ? Math.min(1, this.push + (now - this.at) / 500) : 0.5;
    this.at = now;
    return dir * this.push;
  }
}
