import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useGame } from "../contexts/GameContext";
import { must, supabase } from "../../lib/supabase";

interface Question {
  id: number;
  position: number;
  question: string;
  answer: string;
}

type Draft = { id: number | null; question: string; answer: string };

export default function QuestionManager() {
  const { session } = useGame();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("questions").select("*").order("position").order("id");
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
      const fields = { question: draft.question.trim(), answer: draft.answer.trim() };
      if (draft.id) {
        await must(supabase.from("questions").update(fields).eq("id", draft.id));
      } else {
        const last = Math.max(0, ...questions.map((q) => q.position));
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

  const asked = session && session.phase !== "lobby" ? questions.findIndex((q) => q.id === session.current_question_id) : -1;

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">Questions</h2>
          <p className="text-sm text-haze">
            Asked in this order through the whole game. Answers are checked automatically: case, punctuation and a small
            typo don't matter. Put alternatives after a |, like <span className="text-chalk">Leonardo da Vinci|da Vinci</span>.
          </p>
        </div>
        <button className="btn btn-bulb" onClick={() => setDraft({ id: null, question: "", answer: "" })}>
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
          <label className="block space-y-1">
            <span className="text-sm text-haze">Accepted answers, separated by |</span>
            <input
              className="field"
              value={draft.answer}
              onChange={(e) => setDraft({ ...draft, answer: e.target.value })}
              required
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

      <p className="text-sm text-haze">
        {questions.length} {questions.length === 1 ? "question" : "questions"}
        {asked >= 0 && ` · ${asked + 1} asked so far this game`}
      </p>
      {questions.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-haze">No questions yet.</p>
      ) : (
        <ol className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {questions.map((q, i) => (
            <li key={q.id} className={`flex items-start gap-4 px-4 py-3 ${i <= asked ? "bg-panel/20 opacity-60" : "bg-panel/50"}`}>
              <span className="score w-8 pt-0.5 text-haze">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p>{q.question}</p>
                <p className="text-sm text-good">{q.answer.split("|").join(" / ")}</p>
              </div>
              <button
                className="btn btn-text h-8 p-1"
                onClick={() => setDraft({ id: q.id, question: q.question, answer: q.answer })}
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
    </div>
  );
}
