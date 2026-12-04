import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { LogOut, Send } from "lucide-react";
import { ROUNDS, useGame } from "../contexts/GameContext";
import Scoreboard from "../components/Scoreboard";
import { LiveDot, Logo, Notice, Timer } from "../components/Stage";
import { supabase, teamPass } from "../../lib/supabase";

const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

export default function TeamView() {
  const navigate = useNavigate();
  const { teams, session, loading, error } = useGame();
  const [pass] = useState(teamPass.get);
  const [answer, setAnswer] = useState("");
  const [sentFor, setSentFor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (!pass) navigate("/team-join", { replace: true });
  }, [pass, navigate]);

  // A new question clears the draft and any old error.
  const questionId = session?.current_question_id ?? null;
  useEffect(() => {
    setAnswer("");
    setActionError("");
  }, [questionId]);

  const team = teams.find((t) => t.id === pass?.id);

  if (!pass) return null;
  if (error) return <Notice title="Can't load the game">{error}</Notice>;
  if (loading || !session) return <Notice title="Loading the game…" />;
  if (!team) {
    return (
      <Notice title="Your team isn't in this game">
        <p>The quiz master may have removed it.</p>
        <button className="btn btn-bulb mt-4" onClick={leave}>
          Join with another code
        </button>
      </Notice>
    );
  }

  function leave() {
    teamPass.clear();
    navigate("/");
  }

  const round = ROUNDS[session.current_round];
  const myTurn = session.active_team === team.id;
  const isBuzzerRound = session.current_round === 3;
  const buzzPos = session.buzzer_order.indexOf(team.id);
  const canBuzz = session.game_started && isBuzzerRound && buzzPos === -1 && team.status !== "locked";
  const canAnswer = myTurn && session.question_text !== null && sentFor !== questionId;

  const call = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true);
    setActionError("");
    const { error } = await supabase.rpc(fn, { p_team_id: team.id, p_code: pass.code, ...args });
    setBusy(false);
    if (error) setActionError(error.message);
    return !error;
  };

  const buzz = () => {
    navigator.vibrate?.(60);
    call("buzz", {});
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!answer.trim()) return;
    if (await call("submit_answer", { p_answer: answer })) setSentFor(questionId);
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex items-center justify-between gap-4 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <Logo className="h-8 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-xl font-bold font-display">{team.name}</p>
            <LiveDot />
          </div>
        </div>
        <div className="flex items-center gap-4">
          <p className="text-right">
            <span className="block text-xs text-haze">Score</span>
            <span className="score text-4xl">{team.score}</span>
          </p>
          <button className="btn btn-text" onClick={leave} aria-label="Leave game">
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <section
            className={`panel relative overflow-hidden p-6 sm:p-8 transition-shadow ${myTurn ? "turn-glow" : ""}`}
            aria-live="polite"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm text-haze">
                  Round {session.current_round}: {round.name}
                </p>
                {session.game_started && session.round_question_count > 0 && (
                  <p className="text-sm text-haze">
                    Question {session.current_question_index + 1} of {session.round_question_count}
                  </p>
                )}
              </div>
              {session.game_started && <Timer session={session} size={72} />}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={`${questionId}-${session.question_text === null}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="mt-6 min-h-[7rem]"
              >
                {!session.game_started ? (
                  <p className="text-3xl font-display font-bold text-haze">Waiting for the quiz master to start.</p>
                ) : session.question_text ? (
                  <p className="text-[clamp(1.6rem,4.5vw,2.6rem)] font-display font-bold leading-tight">
                    {session.question_text}
                  </p>
                ) : isBuzzerRound ? (
                  <p className="text-3xl font-display font-bold text-haze">
                    The question is hidden. Buzz first to win the turn.
                  </p>
                ) : (
                  <p className="text-3xl font-display font-bold text-haze">No question in this round yet.</p>
                )}
              </motion.div>
            </AnimatePresence>

            {myTurn && session.game_started && (
              <p className="mt-6 inline-flex rounded-full bg-bulb px-4 py-1.5 font-semibold text-stage-deep">
                Your turn to answer
              </p>
            )}
            {team.status === "locked" && (
              <p className="mt-6 inline-flex rounded-full bg-bad/15 px-4 py-1.5 font-semibold text-bad">
                Locked out of this question
              </p>
            )}
          </section>

          {isBuzzerRound && session.game_started && (
            <section className="flex flex-col items-center gap-6 py-4" aria-label="Buzzer">
              <button className="buzzer" onClick={buzz} disabled={!canBuzz || busy}>
                {buzzPos === -1 ? "BUZZ" : ORDINAL[buzzPos] ?? `#${buzzPos + 1}`}
              </button>
              <p className="text-haze" role="status">
                {buzzPos === 0
                  ? "You buzzed first!"
                  : buzzPos > 0
                    ? `You buzzed ${ORDINAL[buzzPos] ?? `#${buzzPos + 1}`}. You can steal if they miss.`
                    : team.status === "locked"
                      ? "You've had your go on this one."
                      : "Tap the button the moment you know it."}
              </p>
            </section>
          )}

          {canAnswer && (
            <form onSubmit={submit} className="panel space-y-3 p-5">
              <label htmlFor="answer" className="font-semibold">
                Your answer
              </label>
              <textarea
                id="answer"
                className="field min-h-24 text-xl"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                maxLength={500}
                autoFocus
              />
              <button type="submit" className="btn btn-bulb h-12 w-full" disabled={busy || !answer.trim()}>
                <Send className="h-4 w-4" /> {busy ? "Sending…" : "Send answer"}
              </button>
            </form>
          )}
          {myTurn && sentFor === questionId && (
            <p className="panel p-5 text-haze" role="status">
              Answer sent. The quiz master will mark it.
            </p>
          )}
          {actionError && (
            <p className="text-bad" role="alert">
              {actionError}
            </p>
          )}

          <section className="rounded-2xl border border-line p-5">
            <h2 className="mb-2 font-semibold">How {round.name.toLowerCase()} works</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-haze">
              {round.rules.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>
        </div>

        <aside aria-label="Scores">
          <h2 className="mb-3 text-lg font-bold">Scores</h2>
          <Scoreboard myTeamId={team.id} />
        </aside>
      </div>
    </main>
  );
}
