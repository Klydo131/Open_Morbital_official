// SPDX-License-Identifier: AGPL-3.0-or-later
// Finds the pitch of one plucked, bowed or sung note.
//
// 1. Which note: the normalised square difference function (P. McLeod and
//    G. Wyvill, "A Smarter Way to Find Pitch", ICMC 2005) compares the sound
//    with itself, moved a little. It does not need the lowest partial, which a
//    phone's microphone hardly hears on a low string.
// 2. How exactly: the frequency of each partial is read from how far its phase
//    turns between two moments. A stiff string's partials are sharper than exact
//    multiples, by f(n) = n * f * sqrt(1 + B * n * n) (H. Fletcher, 1964), so
//    the string's own pitch and its stiffness B are fitted together.

export type Pitch = { hz: number; /** 0 to 1: how much it sounds like one steady note. */ clarity: number };

/** Everything is measured at about this rate; a tuner needs nothing above 5 kHz. */
const RATE = 12000;
const LOWEST = 27, HIGHEST = 2100;
const CLEAR = 0.8;

/** Moments of sound needed for the lowest strings, in seconds. */
export const WINDOW_SECONDS = 0.34;

export function findPitch(sound: Float32Array, rate: number): Pitch | null {
  const step = Math.max(1, Math.round(rate / RATE)), x = slower(sound, step), r = rate / step;
  let energy = 0;
  for (const v of x) energy += v * v;
  if (Math.sqrt(energy / x.length) < 4e-4) return null; // quieter than a string near the microphone: mains hum
  // The last moment alone answers sooner; only low strings need the long look.
  const short = x.subarray(Math.max(0, x.length - 2048));
  let found = compare(short, r);
  if (!found || found.clarity < CLEAR || found.hz < 70) { const long = compare(x, r); if (long && (!found || long.clarity >= found.clarity || long.hz < 70)) found = long; }
  if (!found || found.clarity < CLEAR) return null;
  return { hz: refine(short, r, found.hz), clarity: found.clarity };
}

/** Fewer samples a second, with what would fold back into the range taken out first. */
function slower(x: Float32Array, step: number): Float32Array {
  if (step === 1) return x;
  const half = step * 8, taps = Float32Array.from({ length: 2 * half + 1 }, (_, i) => {
    const t = (i - half) / step, sinc = t === 0 ? 1 : Math.sin(Math.PI * t * 0.9) / (Math.PI * t * 0.9);
    return (sinc * (0.5 + 0.5 * Math.cos((Math.PI * (i - half)) / (half + 1))) * 0.9) / step;
  });
  const out = new Float32Array(Math.floor((x.length - taps.length) / step) + 1);
  for (let i = 0; i < out.length; i++) { let sum = 0; for (let k = 0, j = i * step; k < taps.length; k++) sum += taps[k] * x[j + k]; out[i] = sum; }
  return out;
}

function compare(x: Float32Array, rate: number): Pitch | null {
  const n = x.length, most = Math.min(Math.floor(rate / LOWEST) + 2, Math.floor(n * 0.6)), least = Math.floor(rate / HIGHEST);
  let size = 1;
  while (size < n + most) size *= 2;
  const re = new Float64Array(size), im = new Float64Array(size);
  let mean = 0;
  for (const v of x) mean += v / n;
  for (let i = 0; i < n; i++) re[i] = x[i] - mean;
  const y = re.slice(0, n);
  fft(re, im);
  for (let i = 0; i < size; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
  fft(re, im);
  // How alike the sound is to itself at each distance, from -1 to 1.
  const alike = new Float64Array(most + 1);
  let power = 0;
  for (const v of y) power += 2 * v * v;
  if (power <= 0) return null;
  for (let lag = 0; lag <= most; lag++) { alike[lag] = (2 * re[lag]) / size / Math.max(power, 1e-12); power -= y[lag] * y[lag] + y[n - 1 - lag] * y[n - 1 - lag]; }
  // One best place in each hill above zero, after the first.
  const tops: number[] = [];
  let lag = 1;
  while (lag <= most && alike[lag] > 0) lag++;
  for (; lag < most; lag++) {
    if (alike[lag] <= 0) continue;
    let top = lag;
    for (; lag < most && alike[lag] > 0; lag++) if (alike[lag] > alike[top]) top = lag;
    if (top >= least && top > 1 && top < most && alike[top] >= alike[top - 1] && alike[top] >= alike[top + 1]) tops.push(top);
  }
  if (!tops.length) return null;
  // The true top lies between two samples; for a high note it can be much higher
  // than either, so tops are compared by the curve through them.
  const peaks = tops.map((t) => { const [a, b, c] = [alike[t - 1], alike[t], alike[t + 1]], bend = a - 2 * b + c, off = bend < 0 ? (a - c) / (2 * bend) : 0; return { at: t + off, high: Math.min(1, b - ((a - c) * off) / 4) }; });
  const best = Math.max(...peaks.map((p) => p.high));
  // Twice the distance fits as well as once: the first good place is the note.
  const first = peaks.find((p) => p.high >= best * 0.93)!;
  return { hz: rate / first.at, clarity: first.high };
}

/** Phase and size of one frequency in a stretch of sound. */
function part(x: Float32Array, from: number, length: number, turn: number): [number, number] {
  const c = Math.cos(turn), s = Math.sin(turn), wc = Math.cos((2 * Math.PI) / length), ws = Math.sin((2 * Math.PI) / length);
  let pr = 1, pi = 0, hr = 1, hi = 0, re = 0, im = 0;
  for (let i = 0; i < length; i++) {
    const v = x[from + i] * (0.5 - 0.5 * hr);
    re += v * pr; im -= v * pi;
    const r = pr * c - pi * s; pi = pr * s + pi * c; pr = r;
    const h = hr * wc - hi * ws; hi = hr * ws + hi * wc; hr = h;
  }
  return [Math.atan2(im, re), Math.hypot(re, im) / length];
}

function refine(x: Float32Array, rate: number, hz: number): number {
  const hop = 384, length = x.length - hop, seen: { n: number; hz: number; size: number }[] = [];
  if (length < 512) return hz;
  for (let n = 1; n <= 8 && n * hz < rate * 0.42; n++) {
    const turn = (2 * Math.PI * n * hz) / rate, [p0, s0] = part(x, 0, length, turn), [p1, s1] = part(x, hop, length, turn);
    let gone = p1 - p0 - turn * hop;
    gone -= 2 * Math.PI * Math.round(gone / (2 * Math.PI));
    const at = n * hz + (gone * rate) / (2 * Math.PI * hop);
    if (Math.abs(1200 * Math.log2(at / (n * hz))) < 35) seen.push({ n, hz: at, size: Math.min(s0, s1) });
  }
  const loud = Math.max(...seen.map((p) => p.size)), good = seen.filter((p) => p.size > loud * 0.05);
  if (!good.length) return hz;
  // (f(n) / n)^2 = f^2 + f^2 * B * n^2 is a straight line in n^2.
  let w = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of good) { const k = p.size * p.size * p.n * p.n, u = p.n * p.n, v = (p.hz / p.n) ** 2; w += k; sx += k * u; sy += k * v; sxx += k * u * u; sxy += k * u * v; }
  const spread = w * sxx - sx * sx, slope = good.length >= 3 && spread > 1e-9 * w * sxx ? (w * sxy - sx * sy) / spread : 0, flat = sy / w;
  const stiff = Math.min(Math.max(0, slope), flat * 0.0012);
  return Math.sqrt(flat - (stiff * sx) / w + stiff); // the first partial: what a string is tuned by
}

/** Plain radix-2 Fourier transform, in place. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len *= 2) {
    const angle = (-2 * Math.PI) / len, c = Math.cos(angle), s = Math.sin(angle), half = len / 2;
    for (let i = 0; i < n; i += len) for (let k = 0, wr = 1, wi = 0; k < half; k++) {
      const a = i + k, b = a + half, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      const r = wr * c - wi * s; wi = wr * s + wi * c; wr = r;
    }
  }
}
