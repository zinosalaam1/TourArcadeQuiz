import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Crown, Flame, Trophy, Zap } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { GameSession, Team, teamName, useCountdown, useGame } from "../contexts/GameContext";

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
  ) : (
    <img
      key={url}
      src={url}
      alt="Picture for this question"
      className="mt-4 max-h-[45vh] w-auto max-w-full rounded-xl object-contain"
    />
  );
}

/** The big line on the stage for every phase after the lobby. */
export function PhaseHeadline({ session, teams, myTeamId }: { session: GameSession; teams: Team[]; myTeamId?: number }) {
  const big = "text-[clamp(1.6rem,4.5vw,2.6rem)] font-display font-bold leading-tight";
  switch (session.phase) {
    case "question":
      return (
        <>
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
        <div className="flex items-center gap-4">
          <Crown className="h-14 w-14 shrink-0 text-bulb" aria-hidden />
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
  const text = session.last_correct
    ? `${who} got it with "${session.last_answer}". +10`
    : session.last_answer === null
      ? `${who} ran out of time. -5`
      : `${who} said "${session.last_answer}". Wrong, -5`;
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
