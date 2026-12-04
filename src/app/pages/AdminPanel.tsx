import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Check, ChevronLeft, ChevronRight, Eye, LogOut, Pause, Play, RotateCcw, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { GameSession, ROUNDS, teamName, useGame } from "../contexts/GameContext";
import Scoreboard from "../components/Scoreboard";
import QuestionManager from "../components/QuestionManager";
import TeamManager from "../components/TeamManager";
import { LiveDot, Logo, Notice, Timer } from "../components/Stage";
import { must, supabase } from "../../lib/supabase";

interface Answer {
  id: number;
  team_id: number;
  answer_text: string;
  created_at: string;
}

export default function AdminPanel() {
  const navigate = useNavigate();
  const { teams, session, loading, error } = useGame();
  const [access, setAccess] = useState<"checking" | "ok">("checking");
  const [current, setCurrent] = useState<{ question: string; answer: string } | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [step, setStep] = useState(5);
  const [actionError, setActionError] = useState("");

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

  // The question and its answer (admins only can read answers).
  useEffect(() => {
    if (access !== "ok" || !questionId) return setCurrent(null);
    supabase
      .from("questions")
      .select("question, answer")
      .eq("id", questionId)
      .maybeSingle()
      .then(({ data }) => setCurrent(data));
  }, [access, questionId, session?.updated_at]);

  // Answers sent by teams for the current question, live.
  const loadAnswers = useCallback(async () => {
    if (!questionId) return setAnswers([]);
    const { data } = await supabase
      .from("answers")
      .select("id, team_id, answer_text, created_at")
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

  const run = useCallback(async (action: () => PromiseLike<unknown>) => {
    setActionError("");
    try {
      await action();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const update = useCallback(
    (fields: Partial<GameSession>) => run(() => must(supabase.from("game_session").update(fields).eq("id", 1))),
    [run],
  );
  const rpc = useCallback((fn: string, args?: Record<string, unknown>) => run(() => must(supabase.rpc(fn, args))), [run]);

  const canPrev = Boolean(session && session.current_question_index > 0);
  const canNext = Boolean(session && session.current_question_index + 1 < session.round_question_count);
  const canReveal = Boolean(session && session.current_round === 3 && !session.question_revealed);
  const canMark = Boolean(session?.active_team);

  // Keyboard shortcuts for running the show without the mouse.
  useEffect(() => {
    if (access !== "ok" || !session) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      const key = e.key.toLowerCase();
      if (key === "c" && canMark) rpc("mark_answer", { p_correct: true });
      else if (key === "w" && canMark) rpc("mark_answer", { p_correct: false });
      else if (key === "n" && canNext) update({ current_question_index: session.current_question_index + 1 });
      else if (key === "r" && canReveal) update({ question_revealed: true });
      else if (key === " ") {
        e.preventDefault();
        rpc("set_timer", { p_action: session.timer_ends_at ? "stop" : "start" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [access, session, canMark, canNext, canReveal, rpc, update]);

  if (access === "checking") return <Notice title="Checking your access…" />;
  if (error) return <Notice title="Can't load the game">{error}</Notice>;
  if (loading || !session) return <Notice title="Loading the game…" />;

  const round = ROUNDS[session.current_round];
  const hiddenFromTeams = session.game_started && session.question_text === null && Boolean(current);

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const resetGame = () => {
    if (confirm("Reset the game? All scores go back to 0 and sent answers are deleted.")) rpc("reset_game");
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 py-5">
        <div className="flex items-center gap-4">
          <Logo className="h-11" />
          <div>
            <h1 className="text-3xl font-extrabold">Control room</h1>
            <LiveDot />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!session.game_started ? (
            <button className="btn btn-bulb" onClick={() => update({ game_started: true })}>
              <Play className="h-4 w-4" /> Start quiz
            </button>
          ) : (
            <button className="btn btn-quiet" onClick={resetGame}>
              <RotateCcw className="h-4 w-4" /> Reset game
            </button>
          )}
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
          <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
            <div className="space-y-6">
              {/* Rounds */}
              <nav aria-label="Rounds" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {Object.entries(ROUNDS).map(([n, r]) => {
                  const active = session.current_round === Number(n);
                  return (
                    <button
                      key={n}
                      onClick={() => !active && update({ current_round: Number(n), current_question_index: 0 })}
                      aria-current={active ? "step" : undefined}
                      className={`rounded-2xl border p-4 text-left transition-colors ${
                        active ? "border-bulb bg-panel-raised" : "border-line hover:bg-panel"
                      }`}
                    >
                      <span className={`score text-2xl ${active ? "text-bulb" : "text-haze"}`}>{n}</span>
                      <span className="block font-semibold">{r.name}</span>
                      <span className="block text-xs text-haze">
                        +{r.correct}
                        {r.wrong ? ` / ${r.wrong}` : ""}
                      </span>
                    </button>
                  );
                })}
              </nav>

              {/* Stage */}
              <section className={`panel p-6 sm:p-8 ${canMark ? "turn-glow" : ""}`} aria-label="Current question">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-sm text-haze">
                      {session.round_question_count
                        ? `Question ${session.current_question_index + 1} of ${session.round_question_count}`
                        : "No questions in this round"}
                    </p>
                    {!session.game_started && <p className="text-sm text-bulb">Teams can't see questions until you start the quiz.</p>}
                    {hiddenFromTeams && <p className="text-sm text-bulb">Hidden from teams until you reveal it.</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <Timer session={session} size={84} />
                    <div className="flex flex-col gap-1">
                      <button
                        className="btn btn-quiet h-9 px-3 text-sm"
                        onClick={() => rpc("set_timer", { p_action: session.timer_ends_at ? "stop" : "start" })}
                      >
                        {session.timer_ends_at ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        {session.timer_ends_at ? "Pause" : "Start"}
                      </button>
                      <button className="btn btn-text h-8 text-sm" onClick={() => rpc("set_timer", { p_action: "reset" })}>
                        <RotateCcw className="h-3.5 w-3.5" /> Reset
                      </button>
                    </div>
                  </div>
                </div>

                {current ? (
                  <>
                    <p className="mt-6 text-[clamp(1.5rem,3vw,2.4rem)] font-display font-bold leading-tight">
                      {current.question}
                    </p>
                    <p className="mt-4 inline-flex items-baseline gap-2 rounded-xl border border-good/40 bg-good/10 px-4 py-2">
                      <span className="text-sm text-good">Answer</span>
                      <span className="text-lg font-semibold">{current.answer}</span>
                    </p>
                  </>
                ) : (
                  <p className="mt-6 text-2xl font-display font-bold text-haze">
                    Add questions to round {session.current_round} under Questions.
                  </p>
                )}

                <div className="mt-8 flex flex-wrap items-center gap-2">
                  <button
                    className="btn btn-quiet"
                    disabled={!canPrev}
                    onClick={() => update({ current_question_index: session.current_question_index - 1 })}
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous
                  </button>
                  <button
                    className="btn btn-quiet"
                    disabled={!canNext}
                    onClick={() => update({ current_question_index: session.current_question_index + 1 })}
                  >
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                  {canReveal && (
                    <button className="btn btn-bulb" onClick={() => update({ question_revealed: true })}>
                      <Eye className="h-4 w-4" /> Reveal to teams
                    </button>
                  )}
                </div>
              </section>

              {/* Turn and marking */}
              <section className="panel space-y-5 p-6" aria-label="Who is answering">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-bold">
                    {canMark ? `${teamName(teams, session.active_team)} is answering` : "Who's answering?"}
                  </h2>
                  {session.current_round === 3 && session.buzzer_order.length > 0 && (
                    <p className="text-sm text-haze">
                      Buzz order: {session.buzzer_order.map((id) => teamName(teams, id)).join(", ")}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {teams.map((t) => {
                    const active = session.active_team === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => update({ active_team: active ? null : t.id })}
                        aria-pressed={active}
                        disabled={t.status === "locked"}
                        className={`btn ${active ? "btn-bulb" : "btn-quiet"}`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                  {teams.length === 0 && <p className="text-haze">Add teams under Teams first.</p>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    className="btn btn-good h-16 text-lg"
                    disabled={!canMark}
                    onClick={() => rpc("mark_answer", { p_correct: true })}
                  >
                    <Check className="h-5 w-5" /> Correct, +{round.correct}
                  </button>
                  <button
                    className="btn btn-bad h-16 text-lg"
                    disabled={!canMark}
                    onClick={() => rpc("mark_answer", { p_correct: false })}
                  >
                    <X className="h-5 w-5" /> Wrong{round.wrong ? `, ${round.wrong}` : ""}
                  </button>
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-semibold text-haze">Answers sent for this question</h3>
                  {answers.length === 0 ? (
                    <p className="text-sm text-haze">Nothing yet. Answers from teams' phones show up here.</p>
                  ) : (
                    <ul className="space-y-2">
                      {answers.map((a) => (
                        <li key={a.id} className="flex items-baseline gap-3 rounded-xl bg-stage-deep px-4 py-2">
                          <span className="shrink-0 text-sm text-haze">{teamName(teams, a.team_id)}</span>
                          <span className="font-semibold break-words">{a.answer_text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>

            <aside className="space-y-4" aria-label="Scores">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold">Scores</h2>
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
              </div>
              <Scoreboard onAdjust={(id, delta) => rpc("adjust_score", { p_team_id: id, p_delta: delta })} step={step} />
              <div className="rounded-2xl border border-line p-4 text-sm text-haze">
                <p className="mb-2 font-semibold text-chalk">Keyboard shortcuts</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  {[
                    ["C", "Mark correct"],
                    ["W", "Mark wrong"],
                    ["N", "Next question"],
                    ["R", "Reveal (buzzer round)"],
                    ["Space", "Start or pause the timer"],
                  ].map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt>
                        <kbd className="rounded-md border border-line bg-stage-deep px-1.5 py-0.5 text-xs text-chalk">{k}</kbd>
                      </dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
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
