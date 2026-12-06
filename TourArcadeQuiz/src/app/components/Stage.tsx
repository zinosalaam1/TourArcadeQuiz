import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Crown, Flame, Heart, Trophy, Zap } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { GameSession, LIVES, REVEAL_SECONDS, Team, teamName, useCountdown, useGame } from "../contexts/GameContext";
import { Confetti } from "./Showtime";

/** Countdown ring for whatever the game is waiting on. Turns coral in the last five seconds. */
export function Timer({ session, size = 88 }: { session: GameSession | null; size?: number }) {
  const { left, total, running } = useCountdown(session);
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const urgent = running && left <= 5;

  return (
    <div
      className="relative grid place-items-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={running ? `${left} seconds left` : "No clock running"}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={urgent ? "var(--bad)" : "var(--bulb)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - left / total)}
          style={{ transition: "stroke-dashoffset 250ms linear" }}
        />
      </svg>
      <span
        className={`score absolute ${urgent ? "text-bad" : running ? "text-chalk" : "text-haze"}`}
        style={{ fontSize: size * 0.34 }}
      >
        {running ? left : "–"}
      </span>
    </div>
  );
}

/** A team's lives in Sudden Death mode. */
export function Lives({ lives, className = "h-4 w-4" }: { lives: number; className?: string }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${lives} of ${LIVES} lives left`}>
      {Array.from({ length: LIVES }, (_, i) => (
        <motion.span key={i} animate={{ scale: i < lives ? 1 : 0.8 }} transition={{ type: "spring", stiffness: 400 }}>
          <Heart className={`${className} ${i < lives ? "fill-bad text-bad" : "text-line"}`} aria-hidden />
        </motion.span>
      ))}
    </span>
  );
}

/** Shows whether realtime updates are flowing. */
export function LiveDot() {
  const { live } = useGame();
  return (
    <span className="inline-flex items-center gap-2 text-xs text-haze" role="status">
      <span className={`h-2 w-2 rounded-full ${live ? "bg-good" : "bg-bad animate-pulse"}`} aria-hidden />
      {live ? "Live" : "Reconnecting…"}
    </span>
  );
}

/** The Tour Arcade logo (white outline, for the dark stage). */
export function Logo({ className = "h-10" }: { className?: string }) {
  return <img src="/tour-arcade-logo.png" alt="Tour Arcade" width={482} height={179} className={`w-auto ${className}`} />;
}

/** Full-screen message for loading and failure states. */
export function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md space-y-2 text-center">
        <h1 className="text-2xl font-extrabold">{title}</h1>
        {children && <div className="text-haze">{children}</div>}
      </div>
    </main>
  );
}

const you = (teams: Team[], id: number | null, mine?: number) => (id === mine ? "You" : teamName(teams, id));

/** The picture or sound clip that goes with a question. */
export function QuestionMedia({ session }: { session: GameSession }) {
  const url = session.question_media_url;
  if (!url) return null;
  return session.question_media_type === "audio" ? (
    <div className="mt-4 rounded-xl bg-stage-deep p-3">
      <p className="mb-2 text-sm text-haze">Listen to the clip</p>
      <audio key={url} src={url} controls preload="auto" className="w-full" />
    </div>
  ) : session.question_reveal && session.phase === "question" ? (
    <GuessTheImage session={session} url={url} />
  ) : (
    <img
      key={url}
      src={url}
      alt="Picture for this question"
      className="mt-4 max-h-[45vh] w-auto max-w-full rounded-xl object-contain"
    />
  );
}

/** Guess the Image: starts blurred and zoomed in, clears over REVEAL_SECONDS. Earlier is worth more. */
function GuessTheImage({ session, url }: { session: GameSession; url: string }) {
  // A negative delay starts the animation part-way, so a phone that joins late sees the same picture.
  // shortcut: uses this device's clock like the countdown; a skewed phone clock shows a slightly different blur.
  const elapsed = (Date.now() - Date.parse(session.question_started_at ?? "")) / 1000 || 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const t = (now - Date.parse(session.question_started_at ?? "")) / 1000 || 0;
  const worth = 10 + Math.max(0, Math.ceil(10 * (1 - t / REVEAL_SECONDS)));
  return (
    <div className="mt-4">
      <div className="inline-block max-w-full overflow-hidden rounded-xl">
        <img
          key={url}
          src={url}
          alt="Mystery picture, slowly coming into focus"
          className="reveal-image max-h-[45vh] w-auto max-w-full object-contain"
          style={{ animationDuration: `${REVEAL_SECONDS}s`, animationDelay: `-${Math.min(elapsed, REVEAL_SECONDS)}s` }}
        />
      </div>
      <p className="mt-2 text-sm text-bulb" role="status">
        Guess the image · right now worth <span className="score text-lg">+{worth}</span>
      </p>
    </div>
  );
}

// Three ways to slam the winner's name onto the stage, taking turns question by question.
const BUZZ_ENTRANCES = [
  { initial: { scale: 2.6, opacity: 0, rotate: -8 }, animate: { scale: 1, opacity: 1, rotate: -2 } },
  { initial: { x: -220, opacity: 0, skewX: -20 }, animate: { x: 0, opacity: 1, skewX: 0 } },
  { initial: { rotateX: 90, opacity: 0, y: -30 }, animate: { rotateX: 0, opacity: 1, y: 0 } },
];

/** Who won the buzzer, and how close everyone else was. */
export function BuzzRace({ session, teams, myTeamId }: { session: GameSession; teams: Team[]; myTeamId?: number }) {
  if (session.phase !== "question" || session.buzzer_order.length === 0) return null;
  const first = session.buzz_ms[0] ?? 0;
  const entrance = BUZZ_ENTRANCES[(session.current_question_id ?? 0) % BUZZ_ENTRANCES.length];
  const winner = session.buzzer_order[0];
  return (
    <div className="mt-5 space-y-2">
      <motion.p
        key={`${session.current_question_id}-${winner}`}
        initial={entrance.initial}
        animate={entrance.animate}
        transition={{ type: "spring", stiffness: 420, damping: 18 }}
        className="buzz-banner inline-block rounded-xl px-4 py-2 font-display text-2xl font-extrabold"
      >
        {winner === myTeamId ? "YOU" : session.buzz_callsigns[0]} buzzed first!
      </motion.p>
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Buzz order">
        <AnimatePresence initial={false}>
          {session.buzzer_order.map((id, i) => {
            const missed = session.failed_teams.includes(id);
            const cs = session.buzz_callsigns[i];
            const gap = ((session.buzz_ms[i] ?? first) - first) / 1000;
            return (
              <motion.li
                key={`${id}-${i}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`rounded-full border px-3 py-1 ${
                  id === session.active_team ? "border-bulb text-bulb" : missed ? "border-line text-haze line-through" : "border-line"
                }`}
              >
                <span className="score mr-1">{i + 1}</span> {cs}
                {cs === session.hot_callsign && <Flame className="ml-1 inline h-3.5 w-3.5 text-bad" aria-label="fastest player" />}
                <span className="ml-1 text-xs text-haze">
                  {teamName(teams, id)} · {i === 0 ? `${(first / 1000).toFixed(2)}s` : `+${gap.toFixed(2)}s`}
                </span>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ol>
    </div>
  );
}

/** The big line on the stage for every phase after the lobby. */
export function PhaseHeadline({ session, teams, myTeamId }: { session: GameSession; teams: Team[]; myTeamId?: number }) {
  const big = "text-[clamp(1.6rem,4.5vw,2.6rem)] font-display font-bold leading-tight";
  switch (session.phase) {
    case "question":
      return (
        <>
          {session.final && <p className="showdown-label">Final Showdown</p>}
          <p className={big}>{session.question_text}</p>
          <QuestionMedia session={session} />
        </>
      );
    case "reveal":
      return (
        <>
          <p className="text-lg text-haze">{session.question_text}</p>
          {session.question_media_type === "image" && <QuestionMedia session={session} />}
          <p className="mt-3 text-sm text-good">Answer</p>
          <p className={big}>{session.revealed_answer}</p>
        </>
      );
    case "round_over": {
      const me = session.eliminated_team === myTeamId;
      return (
        <>
          <p className="text-sm font-semibold uppercase tracking-wider text-bad">Eliminated</p>
          <p className={big}>{me ? "You're out" : `${teamName(teams, session.eliminated_team)} is out`}</p>
          <p className="mt-3 text-haze">Round {session.round + 1} starts when the quiz master is ready. Scores reset for the new round.</p>
        </>
      );
    }
    case "finished":
      return (
        <>
        <Confetti />
        <div className="flex items-center gap-4">
          <motion.span
            initial={{ y: -80, rotate: -30, scale: 0.4 }}
            animate={{ y: [-80, 0, -14, 0], rotate: [-30, 8, -4, 0], scale: 1 }}
            transition={{ duration: 1.1, ease: "easeOut" }}
            className="shrink-0"
          >
            <Crown className="h-14 w-14 text-bulb drop-shadow-[0_0_18px_var(--bulb-glow)]" aria-hidden />
          </motion.span>
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-bulb">Champion</p>
            <p className={big}>
              {session.winner === myTeamId ? "You win!" : `${teamName(teams, session.winner) || "Nobody"} wins`}
            </p>
          </div>
        </div>
        <Awards teams={teams} />
        </>
      );
    case "no_questions":
      return <p className={`${big} text-haze`}>Out of questions. The quiz master is adding more.</p>;
    default:
      return null;
  }
}

/** What happened to the last answer, while the question is still in play or just revealed. */
export function LastResult({ session, teams, myTeamId }: { session: GameSession; teams: Team[]; myTeamId?: number }) {
  if (session.last_team === null || (session.phase !== "question" && session.phase !== "reveal")) return null;
  const team = you(teams, session.last_team, myTeamId);
  const who = session.last_callsign ? `${team} (${session.last_callsign})` : team;
  const life = session.mode === "lives" ? " and a life" : "";
  const text = session.last_correct
    ? `${who} got it with "${session.last_answer}". +${session.last_points ?? 10}`
    : session.last_answer === null
      ? `${who} ran out of time. -5${life}`
      : `${who} said "${session.last_answer}". Wrong, -5${life}`;
  return (
    <p
      className={`mt-6 inline-flex rounded-full px-4 py-1.5 text-sm font-semibold ${
        session.last_correct ? "bg-good/15 text-good" : "bg-bad/15 text-bad"
      }`}
      role="status"
    >
      {text}
    </p>
  );
}

interface Award {
  award: string;
  callsign: string;
  team_id: number;
  detail: string;
}

const AWARD_ICON: Record<string, typeof Trophy> = { MVP: Trophy, "Fastest Finger": Zap, "Most Daring": Flame };

/** Player awards on the final screen. */
function Awards({ teams }: { teams: Team[] }) {
  const [awards, setAwards] = useState<Award[]>([]);
  useEffect(() => {
    supabase.rpc("game_awards").then(({ data }) => setAwards((data as Award[]) ?? []));
  }, []);
  if (awards.length === 0) return null;
  return (
    <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Awards">
      {awards.map((a, i) => {
        const Icon = AWARD_ICON[a.award] ?? Trophy;
        return (
          <motion.li
            key={a.award}
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.4 + i * 0.35, type: "spring", stiffness: 300, damping: 22 }}
            className="rounded-2xl border border-line bg-stage-deep p-4"
          >
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-bulb">
              <Icon className="h-4 w-4" aria-hidden /> {a.award}
            </p>
            <p className="mt-2 break-words text-xl font-bold font-display">{a.callsign}</p>
            <p className="text-sm text-haze">{teamName(teams, a.team_id)}</p>
            <p className="mt-1 text-sm">{a.detail}</p>
          </motion.li>
        );
      })}
    </ul>
  );
}
