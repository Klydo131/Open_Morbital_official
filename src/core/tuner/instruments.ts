// SPDX-License-Identifier: AGPL-3.0-or-later
export type Instrument = { id: string; name: string; /** From the lowest string up, as they are strung. */ strings: number[] };

export const INSTRUMENTS: Instrument[] = [
  { id: 'guitar', name: 'Guitar', strings: [40, 45, 50, 55, 59, 64] },
  { id: 'ukulele', name: 'Ukulele', strings: [67, 60, 64, 69] },
  { id: 'bass', name: 'Bass', strings: [28, 33, 38, 43] },
  { id: 'violin', name: 'Violin', strings: [55, 62, 69, 76] },
  { id: 'banduria', name: 'Banduria', strings: [54, 59, 64, 69, 74, 79] },
  { id: 'laud', name: 'Laud, octavina', strings: [42, 47, 52, 57, 62, 67] },
  { id: 'any', name: 'Any note, to B6', strings: [] },
];
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const SPOKEN = ['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'];

export const nameOf = (midi: number) => ({ name: NAMES[midi % 12], spoken: SPOKEN[midi % 12], octave: Math.floor(midi / 12) - 1 });
export const hzOf = (midi: number, a4: number) => a4 * 2 ** ((midi - 69) / 12);
export const midiOf = (hz: number, a4: number) => 69 + 12 * Math.log2(hz / a4);

/** The string that is being tuned, and how far off it is in cents (hundredths of a semitone). */
export function aim(hz: number, strings: number[], a4: number, chosen: number | null = null): { midi: number; index: number; cents: number } {
  const at = midiOf(hz, a4);
  if (!strings.length) { const midi = Math.round(at); return { midi, index: -1, cents: (at - midi) * 100 }; }
  const index = chosen ?? strings.reduce((best, m, i) => (Math.abs(m - at) < Math.abs(strings[best] - at) ? i : best), 0);
  return { midi: strings[index], index, cents: (at - strings[index]) * 100 };
}

/** People hear about 2 to 3 cents; nearer than this is in tune. */
export const IN_TUNE = 3;
/** Farther from every string than this, it is no string: often two ringing together. Advice then could break one. */
export const STRAY = 400;
/** A string this far above its note is close to breaking. */
const DANGER = 350;

export function advice(cents: number, inTune: boolean): string {
  if (inTune) return 'In tune';
  if (Math.abs(cents) <= IN_TUNE) return 'Almost there';
  if (cents > DANGER) return 'Much too high. Loosen it now';
  const much = Math.abs(cents) > 25;
  return cents < 0 ? (much ? 'Tighten' : 'Tighten a little') : much ? 'Loosen' : 'Loosen a little';
}
