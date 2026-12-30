// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Pitch } from './pitch';

/** Keeps the reading calm: one odd moment changes nothing, a new note is followed at once. */
export class Steady {
  private last: { hz: number; t: number }[] = [];
  private stray: { hz: number; t: number }[] = [];

  /** `t` in seconds. Null while there is nothing sure to say. */
  add(pitch: Pitch | null, t: number): number | null {
    this.last = this.last.filter((x) => t - x.t < 0.45);
    if (pitch) {
      const now = { hz: pitch.hz, t }, middle = this.middle();
      if (middle === null || Math.abs(Math.log2(pitch.hz / middle)) < 0.05) { this.last.push(now); this.stray = []; }
      else {
        this.stray = this.stray.filter((x) => t - x.t < 0.25 && Math.abs(Math.log2(x.hz / pitch.hz)) < 0.05);
        this.stray.push(now);
        if (this.stray.length >= 3) { this.last = this.stray; this.stray = []; }
      }
    }
    return this.last.length >= 3 ? this.middle() : null;
  }
  reset() { this.last = []; this.stray = []; }
  private middle(): number | null {
    if (!this.last.length) return null;
    const s = this.last.map((x) => x.hz).sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
}
