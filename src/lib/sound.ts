// Arcade sounds made on the fly with Web Audio, so there are no sound files to load.
import { useEffect, useRef, useState } from "react";
import { GameSession, useCountdown } from "../app/contexts/GameContext";

export type SoundName = "buzz" | "denied" | "tick" | "correct" | "wrong" | "turn" | "out" | "win" | "intro";

const MUTE_KEY = "tourarcade.muted";
let ctx: AudioContext | null = null;

// Notes as [frequency Hz, start s, length s]; one waveform per sound.
type Spec = { wave: OscillatorType; gain: number; notes: [number, number, number][]; slide?: number };
const SOUNDS: Record<SoundName, Spec> = {
  buzz: { wave: "sawtooth", gain: 0.25, notes: [[140, 0, 0.35]] },
  // Pressed too late or locked out: two flat blips.
  denied: { wave: "square", gain: 0.12, notes: [[180, 0, 0.08], [150, 0.12, 0.16]] },
  // Won the buzzer: a rising zap.
  turn: { wave: "square", gain: 0.15, notes: [[660, 0, 0.07], [880, 0.07, 0.07], [1320, 0.14, 0.22]], slide: 1760 },
  tick: { wave: "square", gain: 0.08, notes: [[1200, 0, 0.04]] },
  correct: { wave: "triangle", gain: 0.3, notes: [[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.1], [1047, 0.3, 0.35]] },
  wrong: { wave: "sawtooth", gain: 0.2, notes: [[300, 0, 0.45]], slide: 120 },
  out: { wave: "triangle", gain: 0.3, notes: [[392, 0, 0.18], [330, 0.2, 0.18], [262, 0.4, 0.18], [196, 0.6, 0.5]] },
  win: {
    wave: "square",
    gain: 0.15,
    notes: [[523, 0, 0.12], [659, 0.13, 0.12], [784, 0.26, 0.12], [1047, 0.39, 0.4], [784, 0.62, 0.12], [1047, 0.75, 0.6]],
  },
  intro: { wave: "sawtooth", gain: 0.12, notes: [[110, 0, 0.6], [165, 0.25, 0.6], [220, 0.5, 0.9]], slide: 440 },
};

// Final Showdown: a tense minor bass line, one bar every 3.2s.
const SHOWDOWN: Spec = {
  wave: "sawtooth",
  gain: 0.07,
  notes: [110, 110, 131, 110, 98, 98, 123, 147].map((f, i) => [f, i * 0.4, 0.3] as [number, number, number]),
};

export const sound = {
  isMuted: () => localStorage.getItem(MUTE_KEY) === "1",
  setMuted: (m: boolean) => localStorage.setItem(MUTE_KEY, m ? "1" : "0"),
  /** Browsers only allow sound after a tap; call from a tap handler. */
  unlock() {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") ctx.resume();
  },
  play(name: SoundName | Spec) {
    if (!ctx || ctx.state !== "running" || sound.isMuted()) return;
    const { wave, gain, notes, slide } = typeof name === "string" ? SOUNDS[name] : name;
    const t0 = ctx.currentTime;
    for (const [freq, start, len] of notes) {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, t0 + start);
      if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t0 + start + len);
      amp.gain.setValueAtTime(gain, t0 + start);
      amp.gain.exponentialRampToValueAtTime(0.001, t0 + start + len);
      osc.connect(amp).connect(ctx.destination);
      osc.start(t0 + start);
      osc.stop(t0 + start + len + 0.02);
    }
  },
};

export const vibrate = (pattern: number | number[]) => {
  if (!sound.isMuted()) navigator.vibrate?.(pattern);
};

/** Mute state for a toggle button. */
export function useMuted() {
  const [muted, setMuted] = useState(sound.isMuted);
  return [
    muted,
    () => {
      sound.setMuted(!muted);
      setMuted(!muted);
      sound.unlock();
    },
  ] as const;
}

/** Plays the game's sounds as the shared state changes. Pass myTeamId on a team's phone. */
export function useGameSounds(session: GameSession | null, myTeamId?: number) {
  const { left, running } = useCountdown(session);

  // The first tap anywhere turns sound on.
  useEffect(() => {
    const on = () => sound.unlock();
    window.addEventListener("pointerdown", on, { once: true });
    return () => window.removeEventListener("pointerdown", on);
  }, []);

  // Remember what we've already played for, so loading the page is silent.
  const seen = useRef<Record<string, string | null>>({});
  const once = (key: string, value: string | null, play: () => void) => {
    const prev = seen.current[key];
    seen.current[key] = value;
    if (prev !== undefined && value !== null && value !== prev) play();
  };

  const s = session;
  const myTurn = Boolean(s && myTeamId !== undefined && s.phase === "question" && s.active_team === myTeamId);
  const result = s?.last_team != null ? `${s.current_question_id}-${s.last_team}-${s.last_answer}-${s.last_correct}` : null;

  useEffect(() => {
    if (!s) return;
    once("turn", myTurn ? String(s.current_question_id) : null, () => {
      sound.play("turn");
      vibrate([80, 60, 80]);
    });
    once("result", result, () => sound.play(s.last_correct ? "correct" : "wrong"));
    once("phase", s.phase, () => {
      if (s.phase === "round_over") {
        sound.play("out");
        if (s.eliminated_team === myTeamId) vibrate(400);
      }
      if (s.phase === "finished") sound.play("win");
    });
  });

  // Dramatic music while a Final Showdown question is live.
  const showdown = Boolean(s?.final && s.phase === "question");
  useEffect(() => {
    if (!showdown) return;
    sound.play(SHOWDOWN);
    const id = setInterval(() => sound.play(SHOWDOWN), 3200);
    return () => clearInterval(id);
  }, [showdown]);

  // Ticks in the last five seconds of a question.
  useEffect(() => {
    if (s?.phase === "question" && running && left > 0 && left <= 5) sound.play("tick");
  }, [left, running, s?.phase]);
}
