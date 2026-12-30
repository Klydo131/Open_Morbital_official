// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { findPitch, WINDOW_SECONDS } from '../pitch';
import { cents, chance, pluck } from './strings';

// From a five-string bass's low B to the top of a violin.
const STRINGS = [30.87, 41.2, 55, 73.42, 82.41, 98, 110, 146.83, 185, 196, 246.94, 293.66, 329.63, 392, 440, 659.26, 783.99, 1318.5];

function measure(set: { phone?: boolean; quietNoise?: number }, rate = 48000) {
  const off: number[] = []; let lost = 0;
  STRINGS.forEach((base, i) => [-37, -4, 0, 21].forEach((bend, j) => {
    const hz = base * 2 ** (bend / 1200), stiff = [0.00003, 0.0001, 0.0003][(i + j) % 3];
    const sound = pluck({ hz, stiff, rate, seed: i * 7 + j, ...set }), at = Math.round(0.45 * rate), size = Math.round(WINDOW_SECONDS * rate);
    const got = findPitch(sound.subarray(at, at + size), rate);
    if (!got) lost++; else off.push(Math.abs(cents(got.hz, hz)));
  }));
  off.sort((a, b) => a - b);
  return { lost, middle: off[off.length >> 1], nearlyAll: off[Math.floor(off.length * 0.97)], worst: off[off.length - 1] };
}

describe('the pitch of a string', () => {
  for (const [name, set] of Object.entries({ 'a quiet room': {}, 'a phone, which hardly hears low notes': { phone: true }, 'a noisy room': { quietNoise: 14 }, 'a phone in a noisy room': { phone: true, quietNoise: 14 } })) it(`is found within a cent in ${name}, and never an octave off`, () => {
    const m = measure(set);
    expect(m.lost).toBe(0);
    expect(m.middle).toBeLessThan(0.5);
    expect(m.nearlyAll).toBeLessThan(2);
    expect(m.worst).toBeLessThan(4);
  });
  it('does not depend on the device’s sample rate', () => {
    for (const rate of [44100, 32000, 16000]) { const m = measure({ phone: true }, rate); expect(m.lost).toBe(0); expect(m.nearlyAll).toBeLessThan(2); }
  });
  it('says nothing when there is no note', () => {
    const next = chance(5), size = Math.round(WINDOW_SECONDS * 48000);
    let said = 0;
    for (let k = 0; k < 40; k++) if (findPitch(Float32Array.from({ length: size }, () => 0.1 * (2 * next() - 1)), 48000)) said++;
    expect(said).toBe(0);
    expect(findPitch(new Float32Array(size), 48000)).toBeNull();
    // The hum of the mains, as an amplifier or a cheap microphone gives it.
    for (const hz of [50, 60]) expect(findPitch(Float32Array.from({ length: size }, (_, i) => 0.00028 * Math.sin((2 * Math.PI * hz * i) / 48000)), 48000)).toBeNull();
  });
  it('is quick enough to run twenty times a second on a slow phone', () => {
    const sound = pluck({ hz: 82.41, seconds: 0.4 }).subarray(0, Math.round(WINDOW_SECONDS * 48000));
    for (let i = 0; i < 30; i++) findPitch(sound, 48000);
    const t = performance.now(); for (let i = 0; i < 50; i++) findPitch(sound, 48000);
    expect((performance.now() - t) / 50).toBeLessThan(8);
  });
});
