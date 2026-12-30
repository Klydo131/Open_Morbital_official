// SPDX-License-Identifier: AGPL-3.0-or-later
import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Mic, MicOff, Volume2 } from 'lucide-react';
import { advice, aim, hzOf, IN_TUNE, INSTRUMENTS, nameOf, STRAY } from '../../core/tuner/instruments';
import { listen, type Listening } from '../../core/tuner/listen';
import { Steady } from '../../core/tuner/steady';
import { getGlobalAudio } from '../../core/audio/audioRef';
import '../../styles/tuner.css';

const A4 = 440, KEPT = 'morbital-tuner';
type Reading = { midi: number; index: number; cents: number; hz: number; inTune: boolean };
type Choice = { instrument: string; a4: number };

function remembered(): Choice {
  try {
    const c = JSON.parse(localStorage.getItem(KEPT) ?? '') as Partial<Choice>;
    return { instrument: INSTRUMENTS.some((i) => i.id === c.instrument) ? c.instrument! : 'guitar', a4: typeof c.a4 === 'number' && c.a4 >= 415 && c.a4 <= 466 ? Math.round(c.a4) : A4 };
  } catch { return { instrument: 'guitar', a4: A4 }; }
}

/** Pixels for one cent: the dial opens up as the note comes near. */
const zoom = (cents: number) => 2.2 + 9 / (1 + (Math.abs(cents) / 9) ** 2);
const MARKS = Array.from({ length: 25 }, (_, i) => (i - 12) * 5);

export function TunerPanel() {
  const [choice, setChoice] = useState(remembered), { instrument: id, a4 } = choice;
  const strings = INSTRUMENTS.find((i) => i.id === id)!.strings;
  const [state, setState] = useState<'off' | 'starting' | 'on'>('off'), [problem, setProblem] = useState('');
  const [reading, setReading] = useState<Reading | null>(null), [said, setSaid] = useState('');
  const [locked, setLocked] = useState<number | null>(null), [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const [stray, setStray] = useState(false);
  const session = useRef<Listening | null>(null), alive = useRef(true), steady = useRef(new Steady());
  const now = useRef({ strings, a4, locked }); now.current = { strings, a4, locked };
  const face = useRef<HTMLDivElement>(null);
  /** Only the newest Start may keep the microphone. */
  const turn = useRef(0);
  const since = useRef<{ midi: number; from: number } | null>(null), heard = useRef(0), spoke = useRef({ text: '', t: 0 });

  useEffect(() => { try { localStorage.setItem(KEPT, JSON.stringify(choice)); } catch { /* this visit only */ } }, [choice]);

  const stop = useCallback(() => { turn.current++; spoke.current = { text: '', t: 0 }; session.current?.stop(); session.current = null; steady.current.reset(); since.current = null; if (alive.current) { setState('off'); setReading(null); setSaid(''); } }, []);
  // Leaving the tuner, or the app, always lets the microphone go.
  useEffect(() => {
    alive.current = true;
    const hidden = () => { if (document.visibilityState === 'hidden') stop(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', hidden); stop(); };
  }, [stop]);

  const start = async () => {
    const mine = ++turn.current;
    session.current?.stop(); session.current = null;
    setProblem(''); setState('starting');
    getGlobalAudio()?.pause(); // a song would be heard instead of the string
    try {
      const s = await listen((pitch, t) => {
        const hz = steady.current.add(pitch, t);
        if (hz === null) { if (t - heard.current > 1.5) { setReading(null); setStray(false); since.current = null; } return; } // the last word stays readable for a moment
        heard.current = t;
        const a = aim(hz, now.current.strings, now.current.a4, now.current.locked), off = Math.abs(a.cents);
        // Two strings ringing together sound like one far too low: no advice then.
        if (now.current.locked === null && a.index >= 0 && off > STRAY) { setStray(true); since.current = null; heard.current = t; setReading(null); return; }
        setStray(false);
        // In at 3 cents, out at 5: the words do not flicker on the edge.
        const near = off <= IN_TUNE || (since.current?.midi === a.midi && off <= IN_TUNE + 2);
        if (!near || since.current?.midi !== a.midi) since.current = near ? { midi: a.midi, from: t } : null;
        const inTune = near && since.current !== null && t - since.current.from >= 0.35;
        setReading({ ...a, hz, inTune });
        if (inTune && a.index >= 0) setDone((d) => { if (d.has(a.index)) return d; navigator.vibrate?.(40); return new Set(d).add(a.index); });
        if (a.index >= 0 && off > 10) setDone((d) => { if (!d.has(a.index)) return d; const rest = new Set(d); rest.delete(a.index); return rest; });
        // For ears instead of eyes: said when it changes, never in a rush.
        const text = `${a.index >= 0 ? `String ${now.current.strings.length - a.index}, ` : ''}${nameOf(a.midi).spoken}. ${advice(a.cents, inTune)}`;
        if (text !== spoke.current.text && t - spoke.current.t > 1.2) { spoke.current = { text, t }; setSaid(text); }
      }, () => { stop(); setProblem('The microphone was disconnected.'); });
      if (mine !== turn.current || !alive.current || document.visibilityState === 'hidden') { s.stop(); if (mine === turn.current && alive.current) setState('off'); return; }
      session.current = s; setState('on');
      face.current?.scrollIntoView({ block: 'nearest' }); // on a low screen the button hides it
    } catch (e) { if (mine === turn.current && alive.current) { setState('off'); setProblem(e instanceof Error ? e.message : 'The microphone could not be started.'); } }
  };

  const pick = (instrument: string) => { setChoice((c) => ({ ...c, instrument })); setLocked(null); setDone(new Set()); setReading(null); steady.current.reset(); };
  const tune = (a: number) => { setChoice((c) => ({ ...c, a4: Math.min(466, Math.max(415, a)) })); setDone(new Set()); };
  const note = reading ? nameOf(reading.midi) : locked !== null ? nameOf(strings[locked]) : null;
  const cents = reading ? Math.max(-60, Math.min(60, reading.cents)) : 0;
  const words = state !== 'on' ? '' : reading ? advice(reading.cents, reading.inTune) : locked !== null ? 'Play this string' : stray ? 'Play one string alone, or choose it below' : 'Play one string';

  return (
    <section className={`mb-tuner${reading?.inTune ? ' mb-tuner--in' : ''}`} aria-label="Tuner">
      <header className="mb-tuner__head">
        <h1>Tuner</h1>
        <label className="mb-tuner__pick">Instrument
          <select value={id} onChange={(e) => pick(e.target.value)}>{INSTRUMENTS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
        </label>
      </header>

      <div className="mb-tuner__face" ref={face}>
        <p className="mb-tuner__note" aria-hidden="true">{note ? <>{note.name}<sub>{note.octave}</sub></> : '–'}</p>
        <div className="mb-tuner__dial" data-cents={reading ? reading.cents.toFixed(1) : ''} aria-hidden="true">
          <svg viewBox="-160 0 320 84" preserveAspectRatio="xMidYMid slice">
            <g className="mb-tuner__tape" style={{ transform: `translateX(${(-cents * zoom(cents)).toFixed(1)}px) scaleX(${zoom(cents).toFixed(2)})`, opacity: reading ? 1 : 0.35 }}>
              <rect className="mb-tuner__goal" x={-IN_TUNE} width={2 * IN_TUNE} y="8" height="56" />
              {MARKS.map((m) => <line key={m} x1={m} x2={m} y1={m % 10 ? 40 : 28} y2="64" vectorEffect="non-scaling-stroke" className={m === 0 ? 'mb-tuner__zero' : undefined} />)}
            </g>
          </svg>
          <i className="mb-tuner__line" />
          <span className="mb-tuner__low">low</span><span className="mb-tuner__high">high</span>
        </div>
        <p className="mb-tuner__words">{reading?.inTune && <Check size={26} />}{words || (state === 'starting' ? 'Waiting for the microphone…' : ' ')}</p>
        <p className="mb-tuner__hz">{reading ? `${reading.hz.toFixed(1)} Hz · ${Math.round(reading.cents) > 0 ? '+' : ''}${Math.round(reading.cents) || 0} cents` : ' '}</p>
      </div>
      <p className="mb-tuner__spoken" role="status">{said}</p>

      {strings.length > 0 && (
        <div className="mb-tuner__strings" role="group" aria-label="Strings">
          {strings.map((m, i) => {
            const n = nameOf(m), on = reading?.index === i || (!reading && locked === i);
            return (
              <button key={i} type="button" aria-pressed={locked === i} className={`${on ? 'is-on' : ''}${done.has(i) ? ' is-done' : ''}`} onClick={() => { setLocked((l) => (l === i ? null : i)); steady.current.reset(); setReading(null); }}
                aria-label={`String ${strings.length - i}, ${n.spoken}${done.has(i) ? ', tuned' : ''}. Tune only this one`}>{n.name}{done.has(i) && <Check size={14} />}</button>
            );
          })}
        </div>
      )}

      {problem && <p className="mb-tuner__problem" role="alert">{problem}</p>}
      <div className="mb-tuner__acts">
        <button type="button" className="mb-tuner__go" disabled={state === 'starting'} onClick={() => (state === 'on' ? stop() : void start())}>{state === 'on' ? <><MicOff size={20} /> Stop</> : <><Mic size={20} /> Start tuning</>}</button>
        <button type="button" disabled={state !== 'on' || (locked === null && !reading)} onClick={() => { steady.current.reset(); session.current?.play(hzOf(locked !== null ? strings[locked] : reading!.midi, a4)); }}><Volume2 size={20} /> Hear the note</button>
      </div>
      <div className="mb-tuner__pitch" role="group" aria-label="Concert pitch">
        <button type="button" onClick={() => tune(a4 - 1)} aria-label="Lower the concert pitch">−</button>
        <output>A = {a4} Hz</output>
        <button type="button" onClick={() => tune(a4 + 1)} aria-label="Raise the concert pitch">+</button>
        {a4 !== A4 && <button type="button" className="mb-tuner__std" onClick={() => tune(A4)}>Back to 440</button>}
      </div>
      <p className="mb-tuner__promise">The microphone is on only while you tune. Nothing is recorded or sent.</p>
    </section>
  );
}
