// SPDX-License-Identifier: AGPL-3.0-or-later
// The microphone, only while the tuner is open. Sound is looked at for a third
// of a second and forgotten: nothing is recorded, kept or sent.
import { findPitch, WINDOW_SECONDS, type Pitch } from './pitch';

export type Listening = { stop(): void; /** Plays a note to tune by; the microphone is not listened to meanwhile. */ play(hz: number): void };

export async function listen(onPitch: (pitch: Pitch | null, seconds: number) => void, onLost: () => void): Promise<Listening> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the microphone here. Open the app over https in a current browser.');
  const context = new AudioContext();
  context.resume().catch(() => undefined);
  let stream: MediaStream;
  try {
    // Phone calls want a clean voice; a tuner wants the string as it is.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    void context.close();
    const name = e instanceof DOMException ? e.name : '';
    throw new Error(name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site in your browser’s settings, then start again.'
      : name === 'NotFoundError' ? 'No microphone was found on this device.' : 'The microphone could not be started. Another app may be using it.');
  }
  const need = Math.ceil(WINDOW_SECONDS * context.sampleRate), analyser = context.createAnalyser();
  try {
    analyser.fftSize = Math.min(32768, 2 ** Math.ceil(Math.log2(need)));
    context.createMediaStreamSource(stream).connect(analyser);
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    void context.close();
    throw new Error('The microphone could not be started. Another app may be using it.');
  }
  const all = new Float32Array(analyser.fftSize);
  let deafUntil = 0, stopped = false;
  const timer = window.setInterval(() => {
    if (context.state !== 'running') { context.resume().catch(() => undefined); onPitch(null, performance.now() / 1000); return; }
    if (context.currentTime < deafUntil) { onPitch(null, performance.now() / 1000); return; }
    analyser.getFloatTimeDomainData(all);
    onPitch(findPitch(all.subarray(Math.max(0, all.length - need)), context.sampleRate), performance.now() / 1000);
  }, 50);
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    void context.close();
  };
  stream.getAudioTracks()[0]?.addEventListener('ended', () => { if (!stopped) { stop(); onLost(); } });
  return {
    stop,
    play(hz) {
      const now = context.currentTime, out = context.createGain();
      out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(0.35, now + 0.01); out.gain.exponentialRampToValueAtTime(0.001, now + 2);
      out.connect(context.destination);
      // A small speaker cannot play a low string's base; its overtones carry the note.
      [1, 0.6, 0.35, 0.2].forEach((size, i) => { const o = context.createOscillator(), g = context.createGain(); o.frequency.value = hz * (i + 1); g.gain.value = size / 2; o.connect(g).connect(out); o.start(now); o.stop(now + 2); });
      deafUntil = now + 2.3;
    },
  };
}
