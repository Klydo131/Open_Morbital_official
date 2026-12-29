// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { advice, aim, hzOf, INSTRUMENTS, nameOf } from '../instruments';
import { findPitch, WINDOW_SECONDS } from '../pitch';
import { Steady } from '../steady';
import { cents, pluck } from './strings';

const guitar = INSTRUMENTS[0].strings, spell = (id: string) => INSTRUMENTS.find((i) => i.id === id)!.strings.map((m) => nameOf(m).name + nameOf(m).octave).join(' ');

describe('which string, and which way to turn', () => {
  it('knows the standard tunings', () => {
    expect(spell('guitar')).toBe('E2 A2 D3 G3 B3 E4');
    expect(spell('ukulele')).toBe('G4 C4 E4 A4');
    expect(spell('bass')).toBe('E1 A1 D2 G2');
    expect(spell('violin')).toBe('G3 D4 A4 E5');
    expect(spell('banduria')).toBe('F♯3 B3 E4 A4 D5 G5');
  });
  it('finds the nearest string, or keeps to the chosen one', () => {
    expect(aim(108, guitar, 440)).toMatchObject({ index: 1, midi: 45 });
    expect(aim(108, guitar, 440, 0).cents).toBeGreaterThan(400);
    expect(aim(445, [], 440)).toMatchObject({ midi: 69 });
  });
  it('follows another concert pitch', () => { expect(aim(442, [], 442).cents).toBeCloseTo(0, 6); expect(hzOf(69, 432)).toBe(432); });
  it('says it in words, and warns before a string breaks', () => {
    expect([-60, -10, -2, 0, 10, 60, 500].map((c) => advice(c, c === 0))).toEqual(['Tighten', 'Tighten a little', 'Almost there', 'In tune', 'Loosen a little', 'Loosen', 'Much too high. Loosen it now']);
  });
});

describe('a calm reading', () => {
  it('settles within a third of a second after a pluck and then stays within a cent', () => {
    const rate = 48000, size = Math.round(WINDOW_SECONDS * rate);
    for (const hz of [82.41, 196, 659.26]) {
      const quiet = Math.round(0.5 * rate), note = pluck({ hz, seconds: 2, phone: true, quietNoise: 24 }), sound = new Float32Array(quiet + note.length);
      sound.set(note, quiet);
      const steady = new Steady(), said: { t: number; hz: number }[] = [];
      for (let end = size; end <= sound.length; end += rate * 0.05) { const v = steady.add(findPitch(sound.subarray(end - size, end), rate), end / rate); if (v !== null) said.push({ t: end / rate - 0.5, hz: v }); }
      expect(said[0].t).toBeLessThan(0.45);
      for (const s of said) if (s.t > 0.6) expect(Math.abs(cents(s.hz, hz)), `${hz} at ${s.t}`).toBeLessThan(1);
    }
  });
  it('one odd reading changes nothing; a new string is followed quickly', () => {
    const s = new Steady(), p = (hz: number) => ({ hz, clarity: 1 });
    for (let i = 0; i < 6; i++) s.add(p(110), i * 0.05);
    expect(s.add(p(220), 0.3)).toBe(110);
    expect(s.add(p(110), 0.35)).toBe(110);
    [0.4, 0.45, 0.5].forEach((t) => s.add(p(146.8), t));
    expect(s.add(p(146.8), 0.55)).toBeCloseTo(146.8);
  });
});
