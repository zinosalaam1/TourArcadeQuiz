import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ROUNDS } from "../contexts/GameContext";
import { must, supabase } from "../../lib/supabase";

interface Question {
  id: number;
  round: number;
  position: number;
  question: string;
  answer: string;
}

type Draft = { id: number | null; round: number; question: string; answer: string };

export default function QuestionManager() {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("questions").select("*").order("round").order("position").order("id");
    if (error) setError(error.message);
    else setQuestions(data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.question.trim() || !draft.answer.trim()) return;
    setBusy(true);
    setError("");
    try {
      const fields = { round: draft.round, question: draft.question.trim(), answer: draft.answer.trim() };
      if (draft.id) {
        await must(supabase.from("questions").update(fields).eq("id", draft.id));
      } else {
        const last = Math.max(0, ...questions.filter((q) => q.round === draft.round).map((q) => q.position));
        await must(supabase.from("questions").insert({ ...fields, position: last + 1 }));
      }
      setDraft(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };

  const remove = async (q: Question) => {
    if (!confirm(`Delete "${q.question}"?`)) return;
    const { error } = await supabase.from("questions").delete().eq("id", q.id);
    if (error) setError(error.message);
    else load();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Questions</h2>
          <p className="text-sm text-haze">Teams only ever see the question. Answers stay on this screen.</p>
        </div>
        <button className="btn btn-bulb" onClick={() => setDraft({ id: null, round: 1, question: "", answer: "" })}>
          <Plus className="h-4 w-4" /> Add question
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-bad/15 px-4 py-3 text-bad" role="alert">
          {error}
        </p>
      )}

      {draft && (
        <form onSubmit={save} className="panel space-y-4 p-6" aria-label={draft.id ? "Edit question" : "New question"}>
          <h3 className="text-lg font-bold">{draft.id ? "Edit question" : "New question"}</h3>
          <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
            <label className="space-y-1">
              <span className="text-sm text-haze">Round</span>
              <select
                className="field"
                value={draft.round}
                onChange={(e) => setDraft({ ...draft, round: Number(e.target.value) })}
              >
                {Object.entries(ROUNDS).map(([n, r]) => (
                  <option key={n} value={n}>
                    {n}. {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm text-haze">Answer</span>
              <input
                className="field"
                value={draft.answer}
                onChange={(e) => setDraft({ ...draft, answer: e.target.value })}
                required
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-sm text-haze">Question</span>
            <textarea
              className="field min-h-24"
              value={draft.question}
              onChange={(e) => setDraft({ ...draft, question: e.target.value })}
              required
              autoFocus
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-bulb" disabled={busy}>
              {draft.id ? "Save changes" : "Add question"}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {Object.entries(ROUNDS).map(([n, r]) => {
        const list = questions.filter((q) => q.round === Number(n));
        return (
          <section key={n} aria-labelledby={`round-${n}`}>
            <h3 id={`round-${n}`} className="mb-3 flex items-baseline gap-3 text-lg font-bold">
              <span className="score text-bulb">{n}</span> {r.name}
              <span className="text-sm font-normal text-haze">
                {list.length} {list.length === 1 ? "question" : "questions"}
              </span>
            </h3>
            {list.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line p-6 text-center text-haze">
                No questions in this round yet.
              </p>
            ) : (
              <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
                {list.map((q, i) => (
                  <li key={q.id} className="flex items-start gap-4 bg-panel/50 px-4 py-3">
                    <span className="score w-6 pt-0.5 text-haze">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p>{q.question}</p>
                      <p className="text-sm text-good">{q.answer}</p>
                    </div>
                    <button
                      className="btn btn-text h-8 p-1"
                      onClick={() => setDraft({ id: q.id, round: q.round, question: q.question, answer: q.answer })}
                      aria-label={`Edit question ${i + 1}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      className="btn btn-text h-8 p-1 hover:text-bad"
                      onClick={() => remove(q)}
                      aria-label={`Delete question ${i + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        );
      })}
    </div>
  );
}
