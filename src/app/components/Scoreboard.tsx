import { motion } from "motion/react";
import { Crown, Flame, Minus, Plus } from "lucide-react";
import { Team, useGame } from "../contexts/GameContext";
import { Lives } from "./Stage";

const STATUS_TEXT: Record<Team["status"], string> = {
  waiting: "Ready",
  buzzed: "Buzzed in",
  answering: "Answering",
  failed: "Missed this one",
  safe: "Safe",
  out: "Out",
};

interface ScoreboardProps {
  /** Highlights this team as "you". */
  myTeamId?: number;
  /** Shows +/- buttons that call onAdjust(teamId, delta). */
  onAdjust?: (teamId: number, delta: number) => void;
  step?: number;
}

export default function Scoreboard({ myTeamId, onAdjust, step = 5 }: ScoreboardProps) {
  const { teams, players, session } = useGame();
  const lobby = !session || session.phase === "lobby";
  const alive = (t: Team) => (lobby ? true : t.in_game && t.status !== "out");
  const livesMode = session?.mode === "lives";
  const rank = (t: Team) => (livesMode ? t.lives * 10000 + t.score : t.round_score);
  // Still playing first, by this round's score; then the eliminated, latest out first.
  const ranked = [...teams].sort(
    (a, b) =>
      Number(alive(b)) - Number(alive(a)) ||
      (alive(a) ? rank(b) - rank(a) : (b.eliminated_in ?? 0) - (a.eliminated_in ?? 0)) ||
      b.score - a.score ||
      a.id - b.id,
  );
  const sudden = new Set(session?.sudden_death ?? []);

  if (ranked.length === 0) {
    return <p className="text-haze text-sm">No teams yet. The quiz master adds them under Teams.</p>;
  }

  return (
    <ol className="space-y-2" aria-label="Scoreboard">
      {ranked.map((team, i) => {
        const turn = session?.active_team === team.id;
        const callsigns = players.filter((p) => p.team_id === team.id).map((p) => p.callsign);
        const mine = team.id === myTeamId;
        const out = !alive(team);
        const winner = session?.winner === team.id;
        const status = lobby
          ? team.joined_at
            ? "Joined"
            : "Not joined yet"
          : !team.in_game
            ? "Not playing"
            : team.status === "out"
              ? livesMode
                ? "Out of lives"
                : `Out in round ${team.eliminated_in}`
              : sudden.has(team.id)
                ? `Sudden death · ${STATUS_TEXT[team.status]}`
                : STATUS_TEXT[team.status];
        return (
          <motion.li
            layout
            key={team.id}
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
            className={`flex items-center gap-2 rounded-2xl border px-3 py-3 sm:gap-3 sm:px-4 ${
              turn || winner ? "turn-glow border-bulb bg-panel-raised" : "border-line bg-panel/70"
            } ${out ? "opacity-45" : ""}`}
          >
            <span className="score w-6 text-haze text-lg" aria-label={out ? "Eliminated" : `Rank ${i + 1}`}>
              {winner ? <Crown className="h-5 w-5 text-bulb" aria-hidden /> : out ? "×" : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`break-words font-semibold leading-tight ${out ? "line-through decoration-1" : ""}`}>
                {team.name}
                {mine && <span className="ml-2 rounded-full bg-chalk/10 px-2 py-0.5 text-xs text-haze">You</span>}
              </p>
              <p
                className={`text-xs ${
                  team.status === "failed" || sudden.has(team.id)
                    ? "text-bad"
                    : turn
                      ? "text-bulb"
                      : lobby && team.joined_at
                        ? "text-good"
                        : "text-haze"
                }`}
              >
                {status}
              </p>
              {callsigns.length > 0 && (
                <p className="break-words text-[11px] text-haze">
                  {callsigns.map((c, k) => (
                    <span key={c}>
                      {k > 0 && " · "}
                      {c}
                      {c === session?.hot_callsign && (
                        <Flame className="ml-0.5 inline h-3 w-3 text-bad" aria-label="fastest buzzer so far" />
                      )}
                    </span>
                  ))}
                </p>
              )}
            </div>
            {onAdjust && !out && !lobby && (
              <div className="flex gap-1">
                <button
                  className="btn btn-quiet h-8 w-8 p-0"
                  onClick={() => onAdjust(team.id, -step)}
                  aria-label={`Take ${step} points from ${team.name}`}
                >
                  <Minus className="h-4 w-4" />
                </button>
                <button
                  className="btn btn-quiet h-8 w-8 p-0"
                  onClick={() => onAdjust(team.id, step)}
                  aria-label={`Give ${step} points to ${team.name}`}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            )}
            {!lobby && livesMode && (
              <span className="shrink-0 text-right">
                <Lives lives={team.lives} />
                <span className="block text-[11px] text-haze">{team.score} pts</span>
              </span>
            )}
            {!lobby && !livesMode && (
              <span className="w-14 shrink-0 text-right sm:w-16">
                <span className={`score block text-3xl ${turn ? "text-bulb" : ""}`} aria-label="Score this round">
                  {team.round_score}
                </span>
                <span className="block text-[11px] text-haze">{team.score} total</span>
              </span>
            )}
          </motion.li>
        );
      })}
    </ol>
  );
}
