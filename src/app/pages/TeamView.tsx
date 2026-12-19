import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { LogOut, Send, Volume2, VolumeX } from "lucide-react";
import { GameSession, MIN_TEAMS, rulesFor, useGame } from "../contexts/GameContext";
import Scoreboard from "../components/Scoreboard";
import { BuzzRace, LastResult, LiveDot, Lives, Logo, Notice, PhaseHeadline, Timer } from "../components/Stage";
import { Intro } from "../components/Showtime";
import { supabase, teamPass } from "../../lib/supabase";
import { sound, useGameSounds, useMuted, vibrate } from "../../lib/sound";

const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
const ord = (i: number) => ORDINAL[i] ?? `#${i + 1}`;

// Buzzer looks, all free to pick. Saved on this phone.
const SKINS = [
  { id: "classic", name: "Classic red" },
  { id: "neon", name: "Neon" },
  { id: "gold", name: "Gold" },
  { id: "toxic", name: "Toxic" },
  { id: "galaxy", name: "Galaxy" },
];
const SKIN_KEY = "tourarcade.skin";

export default function TeamView() {
  const navigate = useNavigate();
  const { teams, session, loading, error, applySession, loadTeams } = useGame();
  const [pass] = useState(teamPass.get);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [skin, setSkin] = useState(() => localStorage.getItem(SKIN_KEY) ?? "classic");
  const [hit, setHit] = useState(0); // bumps on every press to replay the skin's animation

  useEffect(() => {
    if (!pass) navigate("/team-join", { replace: true });
  }, [pass, navigate]);

  // A new question or a new turn clears the draft and any old error.
  const questionId = session?.current_question_id ?? null;
  const activeTeam = session?.active_team ?? null;
  useEffect(() => {
    setAnswer("");
    setActionError("");
  }, [questionId, activeTeam]);

  const team = teams.find((t) => t.id === pass?.id);
  const [muted, toggleMute] = useMuted();
  useGameSounds(session, pass?.id);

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

  const playing = session.phase !== "lobby";
  const spectator = playing && (!team.in_game || team.status === "out");
  const myTurn = session.phase === "question" && session.active_team === team.id;
  const buzzPos = session.buzzer_order.indexOf(team.id);
  const canBuzz = session.phase === "question" && team.in_game && team.status === "waiting";
  const joined = teams.filter((t) => t.joined_at).length;

  const call = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true);
    setActionError("");
    const { error } = await supabase.rpc(fn, { p_player_id: pass.playerId, p_token: pass.token, ...args });
    setBusy(false);
    if (error) setActionError(error.message);
    return !error;
  };

  const buzz = async () => {
    sound.unlock();
    sound.play("buzz");
    vibrate(60);
    setHit((h) => h + 1);
    setActionError("");
    const { data, error } = await supabase.rpc("buzz", { p_player_id: pass.playerId, p_token: pass.token });
    if (error) {
      setActionError(error.message);
      sound.play("denied");
      vibrate([40, 40, 40]);
    } else if (data) {
      applySession(data as GameSession); // show the answer box now, not when realtime catches up
      loadTeams();
    }
  };
  const pickSkin = (id: string) => {
    localStorage.setItem(SKIN_KEY, id);
    setSkin(id);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (answer.trim()) await call("submit_answer", { p_answer: answer });
  };

  const buzzedBy = buzzPos >= 0 ? session.buzz_callsigns[buzzPos] : null;
  const byMe = buzzedBy === pass.callsign;
  const buzzHint =
    team.status === "answering"
      ? "Your turn. Type your answer below."
      : team.status === "buzzed"
        ? `${byMe ? "You" : buzzedBy} buzzed ${ord(buzzPos)} for your team. You're up if the teams ahead miss.`
        : team.status === "failed"
          ? "You've had your go on this one."
          : team.status === "safe"
            ? "You're safe. Sit back while the tied teams battle it out."
            : session.active_team
              ? "Another team is answering. Buzz now to be next in line."
              : "Tap the buzzer the moment you know it.";

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <Intro />
      <header className="flex items-center justify-between gap-4 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <Logo className="h-6 shrink-0 sm:h-8" />
          <div className="min-w-0">
            <p className="line-clamp-2 text-lg leading-tight font-bold font-display break-words sm:text-xl">{team.name}</p>
            <p className="truncate text-xs text-bulb">{pass.callsign}</p>
            <LiveDot />
          </div>
        </div>
        <div className="flex items-center gap-4">
          {playing && session.mode === "lives" ? (
            <p className="text-right">
              <span className="block text-xs text-haze">Lives</span>
              <Lives lives={team.lives} className="h-5 w-5" />
            </p>
          ) : (
            playing && (
              <p className="text-right">
                <span className="block text-xs text-haze">This round</span>
                <span className="score text-4xl">{team.round_score}</span>
              </p>
            )
          )}
          <button className="btn btn-text px-2" onClick={toggleMute} aria-label={muted ? "Turn sound on" : "Turn sound off"}>
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <button className="btn btn-text px-2" onClick={leave} aria-label="Leave game">
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {spectator && session.phase !== "finished" && (
            <p className="rounded-2xl border border-bad/40 bg-bad/10 px-5 py-3 text-bad" role="status">
              {team.in_game
                ? session.mode === "lives"
                  ? "Your team is out of lives. Stick around and watch the rest."
                  : `You were eliminated in round ${team.eliminated_in}. Stick around and watch the rest.`
                : "This game started without your team. You can watch along."}
            </p>
          )}

          <section
            className={`panel relative overflow-hidden p-6 sm:p-8 transition-shadow ${myTurn ? "turn-glow" : session.final && playing ? "showdown" : ""}`}
            aria-live="polite"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="text-sm text-haze">
                {playing ? (
                  <>
                    <p>{session.mode === "lives" ? "Sudden Death" : `Round ${session.round}`}</p>
                    {session.mode === "lives" ? (
                      session.question_number > 0 && <p>Question {session.question_number}</p>
                    ) : session.sudden_death.length > 0 ? (
                      <p className="font-semibold text-bad">Sudden death</p>
                    ) : (
                      session.question_number > 0 && (session.phase === "question" || session.phase === "reveal") && (
                        <p>
                          Question {session.question_number} of {session.questions_per_round}
                        </p>
                      )
                    )}
                  </>
                ) : (
                  <p>Lobby</p>
                )}
              </div>
              {(session.phase === "question" || session.phase === "reveal") && <Timer session={session} size={72} />}
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={`${session.phase}-${questionId}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="mt-6 min-h-[7rem]"
              >
                {session.phase === "lobby" ? (
                  <>
                    <p className="text-3xl font-display font-bold">You're in. Waiting for the quiz master to start.</p>
                    <p className="mt-3 text-haze">
                      {joined} of at least {MIN_TEAMS} teams have joined.
                    </p>
                  </>
                ) : (
                  <PhaseHeadline session={session} teams={teams} myTeamId={team.id} />
                )}
              </motion.div>
            </AnimatePresence>

            <BuzzRace session={session} teams={teams} myTeamId={team.id} />
            <LastResult session={session} teams={teams} myTeamId={team.id} />
          </section>

          {session.phase === "question" && !spectator && !myTurn && (
            <section className="flex flex-col items-center gap-5 py-2" aria-label="Buzzer">
              <button
                key={hit}
                className={`buzzer skin-${skin} ${hit ? "hit" : ""}`}
                onClick={buzz}
                disabled={!canBuzz || busy}
              >
                {buzzPos === -1 ? "BUZZ" : ord(buzzPos)}
              </button>
              <p className="text-center text-haze" role="status">
                {buzzHint}
              </p>
            </section>
          )}

          {!spectator && (session.phase === "lobby" || (session.phase === "question" && !myTurn)) && (
            <section aria-label="Buzzer skin" className="flex flex-wrap items-center justify-center gap-3">
              <span className="text-sm text-haze">Your buzzer</span>
              {SKINS.map((k) => (
                <button
                  key={k.id}
                  className={`skin-swatch skin-${k.id} ${skin === k.id ? "outline outline-2 outline-offset-4 outline-chalk" : ""}`}
                  onClick={() => pickSkin(k.id)}
                  aria-label={k.name}
                  aria-pressed={skin === k.id}
                  title={k.name}
                />
              ))}
            </section>
          )}

          {myTurn && (
            <form onSubmit={submit} className="panel turn-glow space-y-3 p-5">
              <label htmlFor="answer" className="block font-semibold">
                Your team's answer
                {buzzedBy && (
                  <span className="block text-sm font-normal text-haze">
                    {byMe ? "You" : buzzedBy} buzzed first. Anyone on your team can type it.
                  </span>
                )}
              </label>
              <input
                id="answer"
                className="field text-xl"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                maxLength={500}
                autoComplete="off"
                autoFocus
              />
              <button type="submit" className="btn btn-bulb h-12 w-full" disabled={busy || !answer.trim()}>
                <Send className="h-4 w-4" /> {busy ? "Checking…" : "Lock it in"}
              </button>
            </form>
          )}
          {actionError && (
            <p className="text-bad" role="alert">
              {actionError}
            </p>
          )}

          <section className="rounded-2xl border border-line p-5">
            <h2 className="mb-2 font-semibold">How it works</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-haze">
              {rulesFor(session).map((r) => (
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
