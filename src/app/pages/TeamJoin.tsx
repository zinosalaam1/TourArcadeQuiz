import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowLeft } from "lucide-react";
import { supabase, teamPass } from "../../lib/supabase";
import { Logo } from "../components/Stage";

export default function TeamJoin() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("join_team", { p_code: clean });
    setBusy(false);
    if (error) return setError("Couldn't reach the game. Check your connection and try again.");
    const team = (data as { id: number; name: string }[])[0];
    if (!team) return setError("No team uses that code. Check it with your quiz master.");
    teamPass.set({ id: team.id, name: team.name, code: clean });
    navigate("/team");
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 py-8">
      <Link to="/" className="btn btn-text self-start">
        <ArrowLeft className="h-4 w-4" /> Home
      </Link>
      <form onSubmit={join} className="my-auto space-y-6 pb-16">
        <div className="space-y-2">
          <Logo className="mb-4 h-12" />
          <div className="marquee w-[88px]" aria-hidden />
          <h1 className="text-5xl font-extrabold">Join your team</h1>
          <p className="text-haze">Type the code your quiz master gave you.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="code" className="text-sm text-haze">
            Team code
          </label>
          <input
            id="code"
            className="field score text-center text-3xl uppercase tracking-[0.2em]"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setError("");
            }}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            autoFocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "code-error" : undefined}
          />
          {error && (
            <p id="code-error" className="text-sm text-bad" role="alert">
              {error}
            </p>
          )}
        </div>
        <button type="submit" className="btn btn-bulb h-14 w-full text-lg" disabled={busy || !code.trim()}>
          {busy ? "Joining…" : "Join game"}
        </button>
      </form>
    </main>
  );
}
