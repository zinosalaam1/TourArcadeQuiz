import { motion } from "motion/react";
import { Minus, Plus } from "lucide-react";
import { Team, useGame } from "../contexts/GameContext";

const STATUS_TEXT: Record<Team["status"], string> = {
  waiting: "Waiting",
  answering: "Answering",
  buzzed: "Buzzed in",
  locked: "Locked out",
};

interface ScoreboardProps {
  /** Highlights this team as "you". */
  myTeamId?: number;
  /** Shows +/- buttons that call onAdjust(teamId, delta). */
  onAdjust?: (teamId: number, delta: number) => void;
  step?: number;
}

export default function Scoreboard({ myTeamId, onAdjust, step = 5 }: ScoreboardProps) {
  const { teams, session } = useGame();
  const ranked = [...teams].sort((a, b) => b.score - a.score || a.id - b.id);

  if (ranked.length === 0) {
    return <p className="text-haze text-sm">No teams yet. The quiz master adds them under Teams.</p>;
  }

  return (
    <ol className="space-y-2" aria-label="Scoreboard">
      {ranked.map((team, i) => {
        const turn = session?.active_team === team.id;
        const mine = team.id === myTeamId;
        return (
          <motion.li
            layout
            key={team.id}
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${
              turn ? "turn-glow border-bulb bg-panel-raised" : "border-line bg-panel/70"
            }`}
          >
            <span className="score w-6 text-haze text-lg" aria-label={`Rank ${i + 1}`}>
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">
                {team.name}
                {mine && <span className="ml-2 rounded-full bg-chalk/10 px-2 py-0.5 text-xs text-haze">You</span>}
              </p>
              <p className={`text-xs ${team.status === "locked" ? "text-bad" : turn ? "text-bulb" : "text-haze"}`}>
                {STATUS_TEXT[team.status]}
              </p>
            </div>
            {onAdjust && (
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
            <span className={`score w-14 text-right text-3xl ${turn ? "text-bulb" : ""}`}>{team.score}</span>
          </motion.li>
        );
      })}
    </ol>
  );
}
