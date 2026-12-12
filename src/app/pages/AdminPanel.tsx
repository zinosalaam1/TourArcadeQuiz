import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Check, Eye, LogOut, Play, QrCode, RotateCcw, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { MIN_TEAMS, teamName, useGame } from "../contexts/GameContext";
import Scoreboard from "../components/Scoreboard";
import QuestionManager from "../components/QuestionManager";
import TeamManager from "../components/TeamManager";
import JoinCodes from "../components/JoinCodes";
import { BuzzRace, LastResult, LiveDot, Logo, Notice, PhaseHeadline, Timer } from "../components/Stage";
import { Intro } from "../components/Showtime";
import { must, supabase } from "../../lib/supabase";
import { useGameSounds, useMuted } from "../../lib/sound";

interface Answer {
  id: number;
  team_id: number;
  answer_text: string;
  callsign: string | null;
  correct: boolean;
}

export default function AdminPanel() {
  const navigate = useNavigate();
  const { teams, session, loading, error } = useGame();
  const [access, setAccess] = useState<"checking" | "ok">("checking");
  const [answerKey, setAnswerKey] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [step, setStep] = useState(5);
  const [actionError, setActionError] = useState("");
  const [muted, toggleMute] = useMuted();
  const [showCodes, setShowCodes] = useState(false);
  const [copied, setCopied] = useState(false);
  const watchUrl = `${location.origin}/watch`;
  const copyWatch = async () => {
    await navigator.clipboard?.writeText(watchUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  useGameSounds(session);

  // Only signed-in quiz masters get in.
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      const { data: isAdmin } = data.session ? await supabase.rpc("is_admin") : { data: false };
      if (isAdmin) setAccess("ok");
      else navigate("/", { replace: true }); // don't reveal where the sign-in page is
    })();
  }, [navigate]);

  const questionId = session?.current_question_id ?? null;

  // The accepted answers for the live question (admins only can read them).
  useEffect(() => {
    if (access !== "ok" || !questionId) return setAnswerKey(null);
    supabase
      .from("questions")
      .select("answer")
      .eq("id", questionId)
      .maybeSingle()
      .then(({ data }) => setAnswerKey(data?.answer ?? null));
  }, [access, questionId]);

  // What teams typed for the live question, with the automatic verdict.
  const loadAnswers = useCallback(async () => {
    if (!questionId) return setAnswers([]);
    const { data } = await supabase
      .from("answers")
      .select("id, team_id, callsign, answer_text, correct")
      .eq("question_id", questionId)
      .order("created_at", { ascending: false });
    setAnswers(data ?? []);
  }, [questionId]);

  useEffect(() => {
    if (access !== "ok") return;
    loadAnswers();
    const channel = supabase
      .channel("answers")
      .on("postgres_changes", { event: "*", schema: "public", table: "answers" }, () => loadAnswers())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [access, loadAnswers]);

  const rpc = useCallback(async (fn: string, args?: Record<string, unknown>) => {
    setActionError("");
    try {
      await must(supabase.rpc(fn, args));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  if (access === "checking") return <Notice title="Checking your access…" />;
  if (error) return <Notice title="Can't load the game">{error}</Notice>;
  if (loading || !session) return <Notice title="Loading the game…" />;

  const joined = teams.filter((t) => t.joined_at).length;
  const alive = teams.filter((t) => t.in_game && t.status !== "out").length;
  const planned = Math.max(joined, MIN_TEAMS);

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const resetGame = () => {
    if (confirm("Reset the game? Scores go back to 0, eliminated teams come back and sent answers are deleted.")) {
      rpc("reset_game");
    }
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-16 sm:px-6">
      <Intro />
      <header className="flex flex-wrap items-center justify-between gap-4 py-5">
        <div className="flex items-center gap-4">
          <Logo className="h-11" />
          <div>
            <h1 className="text-3xl font-extrabold">Control room</h1>
            <LiveDot />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {session.phase !== "lobby" && (
            <button className="btn btn-quiet" onClick={resetGame}>
              <RotateCcw className="h-4 w-4" /> Reset game
            </button>
          )}
          <button className="btn btn-text" onClick={toggleMute} aria-label={muted ? "Turn sound on" : "Turn sound off"}>
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button className="btn btn-text" onClick={signOut}>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </header>

      {actionError && (
        <p className="mb-4 flex items-center justify-between rounded-xl bg-bad/15 px-4 py-3 text-bad" role="alert">
          {actionError}
          <button className="btn-text" onClick={() => setActionError("")} aria-label="Dismiss">
            <X className="h-4 w-4" />
          </button>
        </p>
      )}

      {showCodes && <JoinCodes onClose={() => setShowCodes(false)} />}

      <Tabs defaultValue="game" className="gap-6">
        <TabsList className="h-11 bg-panel p-1">
          <TabsTrigger value="game" className="px-4 data-[state=active]:bg-bulb data-[state=active]:text-stage-deep">
            Run the game
          </TabsTrigger>
          <TabsTrigger value="questions" className="px-4 data-[state=active]:bg-bulb data-[state=active]:text-stage-deep">
            Questions
          </TabsTrigger>
          <TabsTrigger value="teams" className="px-4 data-[state=active]:bg-bulb data-[state=active]:text-stage-deep">
            Teams
          </TabsTrigger>
        </TabsList>

        <TabsContent value="game">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="space-y-6">
              {session.phase === "lobby" ? (
                <section className="panel space-y-6 p-6 sm:p-8" aria-label="Lobby">
                  <div>
                    <p className="text-sm text-haze">Lobby</p>
                    <p className="mt-2 text-[clamp(1.6rem,3vw,2.4rem)] font-display font-bold leading-tight">
                      <span className={joined >= MIN_TEAMS ? "text-good" : "text-bulb"}>{joined}</span> of at least{" "}
                      {MIN_TEAMS} teams joined
                    </p>
                    <p className="mt-2 text-haze">
                      Teams join from their phones with their code. Teams that haven't joined when you start sit this
                      game out.
                    </p>
                  </div>
                  <fieldset className="space-y-2">
                    <legend className="mb-2">Game mode</legend>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(
                        [
                          ["elimination", "Elimination", `Lowest score each round is out. ${planned} teams play ${planned - 1} rounds.`],
                          ["lives", "Sudden Death", "3 lives per team. A miss costs a life. The last two play a faster final."],
                        ] as const
                      ).map(([mode, name, about]) => (
                        <label
                          key={mode}
                          className={`cursor-pointer rounded-xl border p-3 ${session.mode === mode ? "border-bulb bg-panel-raised" : "border-line"}`}
                        >
                          <input
                            type="radio"
                            name="mode"
                            className="sr-only"
                            checked={session.mode === mode}
                            onChange={() => rpc("set_mode", { p_mode: mode })}
                          />
                          <span className="block font-semibold">{name}</span>
                          <span className="block text-sm text-haze">{about}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {session.mode === "elimination" && (
                  <label className="flex flex-wrap items-center gap-3">
                    <span>Questions per round</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      defaultValue={session.questions_per_round}
                      onBlur={(e) => {
                        const n = Math.max(1, Math.min(50, Number(e.target.value) || 1));
                        if (n !== session.questions_per_round) rpc("set_questions_per_round", { p_count: n });
                      }}
                      className="field w-20 px-2 py-1 text-center"
                    />
                    <span className="text-sm text-haze">
                      About {session.questions_per_round * (planned - 1)} questions in all, plus any sudden death.
                    </span>
                  </label>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <button
                      className="btn btn-bulb h-14 px-8 text-lg"
                      disabled={joined < MIN_TEAMS}
                      onClick={() => rpc("start_game")}
                    >
                      <Play className="h-5 w-5" /> Start the quiz
                    </button>
                    <button className="btn btn-quiet h-14 px-6" onClick={() => setShowCodes(true)}>
                      <QrCode className="h-5 w-5" /> Show join QR codes
                    </button>
                    <button className="btn btn-quiet h-14 px-6" onClick={copyWatch} title={watchUrl}>
                      <Eye className="h-5 w-5" /> {copied ? "Watch link copied" : "Copy watch link"}
                    </button>
                  </div>
                </section>
              ) : (
                <section
                  className={`panel overflow-hidden p-6 sm:p-8 ${session.active_team ? "turn-glow" : session.final ? "showdown" : ""}`}
                  aria-label="Stage"
                  aria-live="polite"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="text-sm text-haze">
                      <p>
                        {session.mode === "lives" ? "Sudden Death" : `Round ${session.round}`} · {alive}{" "}
                        {alive === 1 ? "team" : "teams"} left
                      </p>
                      {session.mode === "lives" ? (
                        session.question_number > 0 && <p>Question {session.question_number}</p>
                      ) : session.sudden_death.length > 0 ? (
                        <p className="font-semibold text-bad">
                          Sudden death: {session.sudden_death.map((id) => teamName(teams, id)).join(", ")}
                        </p>
                      ) : (
                        session.question_number > 0 && (session.phase === "question" || session.phase === "reveal") && (
                          <p>
                            Question {session.question_number} of {session.questions_per_round}
                          </p>
                        )
                      )}
                    </div>
                    {(session.phase === "question" || session.phase === "reveal") && (
                      <Timer session={session} size={84} />
                    )}
                  </div>

                  <div className="mt-6">
                    <PhaseHeadline session={session} teams={teams} />
                  </div>

                  {session.phase === "question" && answerKey && (
                    <p className="mt-4 inline-flex items-baseline gap-2 rounded-xl border border-good/40 bg-good/10 px-4 py-2">
                      <span className="text-sm text-good">Accepts</span>
                      <span className="text-lg font-semibold">{answerKey.split("|").join(" / ")}</span>
                    </p>
                  )}

                  <BuzzRace session={session} teams={teams} />
                  <div>
                    <LastResult session={session} teams={teams} />
                  </div>

                  {session.phase === "question" && (
                    <div className="mt-6 space-y-1 text-sm">
                      <p>
                        <span className="text-haze">Answering: </span>
                        <span className="font-semibold text-bulb">
                          {session.active_team ? teamName(teams, session.active_team) : "Waiting for a buzz"}
                        </span>
                      </p>
                    </div>
                  )}

                  <div className="mt-8 flex flex-wrap gap-2">
                    {session.phase === "question" && (
                      <button className="btn btn-quiet" onClick={() => rpc("skip_question")}>
                        <SkipForward className="h-4 w-4" /> Skip question (no points)
                      </button>
                    )}
                    {session.phase === "round_over" && (
                      <button className="btn btn-bulb h-14 px-8 text-lg" onClick={() => rpc("start_next_round")}>
                        <Play className="h-5 w-5" /> Start round {session.round + 1}
                      </button>
                    )}
                    {session.phase === "no_questions" && (
                      <>
                        <p className="w-full text-haze">Add more questions under Questions, then carry on.</p>
                        <button className="btn btn-bulb" onClick={() => rpc("continue_game")}>
                          <Play className="h-4 w-4" /> Continue
                        </button>
                      </>
                    )}
                    {session.phase === "finished" && (
                      <button className="btn btn-bulb" onClick={resetGame}>
                        <RotateCcw className="h-4 w-4" /> New game with the same teams
                      </button>
                    )}
                  </div>
                </section>
              )}

              {session.phase !== "lobby" && (
                <section className="panel p-6" aria-label="Answers for this question">
                  <h2 className="mb-3 text-lg font-bold">Answers for this question</h2>
                  {answers.length === 0 ? (
                    <p className="text-sm text-haze">Nothing yet. Answers are marked automatically as they come in.</p>
                  ) : (
                    <ul className="space-y-2">
                      {answers.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-stage-deep px-4 py-2">
                          {a.correct ? (
                            <Check className="h-4 w-4 shrink-0 text-good" aria-label="Correct" />
                          ) : (
                            <X className="h-4 w-4 shrink-0 text-bad" aria-label="Wrong" />
                          )}
                          <span className="shrink-0 text-sm text-haze">
                            {teamName(teams, a.team_id)}
                            {a.callsign && ` (${a.callsign})`}
                          </span>
                          <span className="min-w-0 basis-full break-words font-semibold sm:basis-0 sm:flex-1">{a.answer_text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-3 text-xs text-haze">
                    Marked a right answer wrong? Fix it with the + and − buttons next to the team. It counts for this
                    round.
                  </p>
                </section>
              )}
            </div>

            <aside className="space-y-4" aria-label="Scores">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold">
                  {session.phase === "lobby" ? "Teams" : session.mode === "lives" ? "Lives" : "This round"}
                </h2>
                {session.phase !== "lobby" && (
                  <label className="flex items-center gap-2 text-sm text-haze">
                    Adjust by
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={step}
                      onChange={(e) => setStep(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                      className="field w-16 px-2 py-1 text-center"
                    />
                  </label>
                )}
              </div>
              <Scoreboard onAdjust={(id, delta) => rpc("adjust_score", { p_team_id: id, p_delta: delta })} step={step} />
            </aside>
          </div>
        </TabsContent>

        <TabsContent value="questions">
          <QuestionManager />
        </TabsContent>
        <TabsContent value="teams">
          <TeamManager />
        </TabsContent>
      </Tabs>
    </main>
  );
}
