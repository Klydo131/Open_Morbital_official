// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up plucked strings whose exact pitch is known.

export function chance(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export type Pluck = { hz: number; seconds?: number; rate?: number; /** How stiff the string is. */ stiff?: number; /** Noise under the note, in decibels below it. */ quietNoise?: number; /** A phone's small microphone: little below about 160 Hz. */ phone?: boolean; seed?: number };

export function pluck({ hz, seconds = 0.8, rate = 48000, stiff = 0.0001, quietNoise = 30, phone = false, seed = 1 }: Pluck): Float32Array {
  const next = chance(seed), n = Math.round(seconds * rate), out = new Float32Array(n), first = hz / Math.sqrt(1 + stiff);
  for (let k = 1; k <= 24; k++) {
    const f = k * first * Math.sqrt(1 + stiff * k * k);
    if (f > rate * 0.45) break;
    // Plucked a fifth of the way along the string.
    const size = (Math.abs(Math.sin((Math.PI * k) / 5.2)) / k) * (phone ? f ** 2 / (f ** 2 + 160 ** 2) : 1) * (0.7 + 0.6 * next()), fade = 0.8 + 0.5 * k, phase = 2 * Math.PI * next();
    for (let i = 0; i < n; i++) out[i] += size * Math.exp((-fade * i) / rate) * Math.sin((2 * Math.PI * f * i) / rate + phase);
  }
  let power = 0;
  for (const v of out) power += v * v;
  const noise = Math.sqrt(power / n) * 10 ** (-quietNoise / 20) * Math.sqrt(3);
  for (let i = 0; i < n; i++) out[i] = 0.2 * (out[i] + noise * (2 * next() - 1));
  return out;
}
export const cents = (a: number, b: number) => 1200 * Math.log2(a / b);
