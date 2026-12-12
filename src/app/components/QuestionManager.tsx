import { useCallback, useEffect, useState } from "react";
import { Image, Music, Pencil, Plus, Trash2 } from "lucide-react";
import { useGame } from "../contexts/GameContext";
import { must, supabase } from "../../lib/supabase";

interface Question {
  id: number;
  position: number;
  question: string;
  answer: string;
  media_url: string | null;
  media_type: "image" | "audio" | null;
  reveal: boolean;
}

type Draft = {
  id: number | null;
  question: string;
  answer: string;
  media_url: string | null;
  media_type: Question["media_type"];
  reveal: boolean;
  file: File | null;
};

const BUCKET = "question-media";
const MAX_MB = 10;
// Keep in step with allowed_mime_types on the question-media bucket in schema.sql.
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif",
  "audio/mpeg", "audio/mp4", "audio/aac", "audio/ogg", "audio/wav", "audio/x-wav", "audio/webm"];
const blank: Draft = { id: null, question: "", answer: "", media_url: null, media_type: null, reveal: false, file: null };

// Files live in our bucket; links pasted from elsewhere are left alone.
function storagePath(url: string | null) {
  const marker = `/${BUCKET}/`;
  return url?.includes(marker) ? decodeURIComponent(url.split(marker)[1]) : null;
}

async function upload(file: File) {
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${crypto.randomUUID()}.${ext}`; // random name: the clip can't be guessed before it's asked
  await must(supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type }));
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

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
      let { media_url, media_type } = draft;
      if (draft.file) {
        media_url = await upload(draft.file);
        media_type = draft.file.type.startsWith("audio/") ? "audio" : "image";
      }
      const old = questions.find((q) => q.id === draft.id)?.media_url ?? null;
      const fields = {
        question: draft.question.trim(),
        answer: draft.answer.trim(),
        media_url,
        media_type,
        reveal: draft.reveal && media_type === "image",
      };
      if (draft.id) {
        await must(supabase.from("questions").update(fields).eq("id", draft.id));
      } else {
        const last = Math.max(0, ...questions.map((q) => q.position));
        await must(supabase.from("questions").insert({ ...fields, position: last + 1 }));
      }
      const unused = storagePath(old !== media_url ? old : null);
      if (unused) await supabase.storage.from(BUCKET).remove([unused]);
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
    if (error) return setError(error.message);
    const path = storagePath(q.media_url);
    if (path) await supabase.storage.from(BUCKET).remove([path]);
    load();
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
        <button className="btn btn-bulb" onClick={() => setDraft(blank)}>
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
          <div className="space-y-2">
            <span className="text-sm text-haze">Picture or sound clip (optional, up to {MAX_MB} MB)</span>
            {draft.media_url && !draft.file && (
              <div className="flex flex-wrap items-center gap-3">
                {draft.media_type === "audio" ? (
                  <audio src={draft.media_url} controls className="max-w-full" />
                ) : (
                  <img src={draft.media_url} alt="" className="h-24 rounded-lg object-contain" />
                )}
                <button
                  type="button"
                  className="btn btn-quiet h-9 text-sm"
                  onClick={() => setDraft({ ...draft, media_url: null, media_type: null })}
                >
                  Remove
                </button>
              </div>
            )}
            <input
              type="file"
              accept={TYPES.join(",")}
              className="block w-full text-sm text-haze file:mr-3 file:rounded-lg file:border-0 file:bg-panel-raised file:px-3 file:py-2 file:text-chalk"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                if (file && file.size > MAX_MB * 1024 * 1024) {
                  e.target.value = "";
                  return setError(`That file is over ${MAX_MB} MB. Use a smaller picture or a shorter clip.`);
                }
                if (file && !TYPES.includes(file.type)) {
                  e.target.value = "";
                  return setError("Use a PNG, JPG, WebP, GIF or AVIF picture, or an MP3, M4A, AAC, OGG, WAV or WebM clip.");
                }
                setError("");
                setDraft({ ...draft, file });
              }}
            />
            <p className="text-xs text-haze">Try a blurred screenshot, a character silhouette or a few seconds of a game's music.</p>
            {(draft.file ? draft.file.type.startsWith("image/") : draft.media_type === "image") && (
              <label className="flex items-start gap-3 rounded-xl border border-line p-3">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-[var(--bulb)]"
                  checked={draft.reveal}
                  onChange={(e) => setDraft({ ...draft, reveal: e.target.checked })}
                />
                <span>
                  <span className="block font-semibold">Gradual reveal (Guess the Image)</span>
                  <span className="block text-sm text-haze">
                    The picture starts zoomed in and blurred and clears over 15 seconds. A right answer is worth 20
                    at the start, down to 10 once it's clear.
                  </span>
                </span>
              </label>
            )}
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-bulb" disabled={busy}>
              {busy ? "Saving…" : draft.id ? "Save changes" : "Add question"}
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
                {q.media_type && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-bulb">
                    {q.media_type === "audio" ? <Music className="h-3.5 w-3.5" /> : <Image className="h-3.5 w-3.5" />}
                    {q.media_type === "audio" ? "Sound clip" : q.reveal ? "Guess the Image" : "Picture"}
                  </p>
                )}
              </div>
              <button
                className="btn btn-text h-8 p-1"
                onClick={() =>
                  setDraft({ ...blank, id: q.id, question: q.question, answer: q.answer, media_url: q.media_url, media_type: q.media_type, reveal: q.reveal })
                }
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
