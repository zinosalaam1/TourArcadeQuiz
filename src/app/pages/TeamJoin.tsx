import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft } from "lucide-react";
import { supabase, teamPass } from "../../lib/supabase";
import { Logo } from "../components/Stage";

const CALLSIGN = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,18}[A-Za-z0-9]$/;
// This device's key. Reusing it lets the same phone rejoin with its callsign.
const TOKEN_KEY = "tourarcade.token";
function deviceToken() {
  let t = localStorage.getItem(TOKEN_KEY);
  if (!t) localStorage.setItem(TOKEN_KEY, (t = crypto.randomUUID()));
  return t;
}

export default function TeamJoin() {
  // A scanned QR code fills the team code in.
  const [params] = useSearchParams();
  const fromQr = (params.get("code") ?? "").toUpperCase().slice(0, 20);
  const [code, setCode] = useState(fromQr);
  const [callsign, setCallsign] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const cleanCallsign = callsign.trim().replace(/\s+/g, " ");
  const callsignOk = CALLSIGN.test(cleanCallsign);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    if (!callsignOk) return setError("Callsigns are 2 to 20 letters or numbers (spaces, - and _ allowed inside).");
    setBusy(true);
    setError("");
    const token = deviceToken();
    const { data, error } = await supabase.rpc("join_team", { p_code: clean, p_callsign: cleanCallsign, p_token: token });
    setBusy(false);
    if (error) {
      // Our own messages come through as-is; anything else is a network problem.
      return setError(error.code === "P0001" ? error.message : "Couldn't reach the game. Check your connection and try again.");
    }
    const row = (data as { team_id: number; team_name: string; player_id: number; callsign: string }[])[0];
    teamPass.set({ id: row.team_id, name: row.team_name, playerId: row.player_id, callsign: row.callsign, token });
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
          <h1 className="text-4xl font-extrabold sm:text-5xl">Join your team</h1>
          <p className="text-haze">Type the code your quiz master gave you, then pick your callsign.</p>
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
            autoFocus={!fromQr}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="callsign" className="text-sm text-haze">
            Your callsign
          </label>
          <input
            id="callsign"
            className="field text-xl"
            value={callsign}
            onChange={(e) => {
              setCallsign(e.target.value);
              setError("");
            }}
            placeholder="e.g. Pixel Ninja"
            autoComplete="nickname"
            spellCheck={false}
            maxLength={24}
            autoFocus={Boolean(fromQr)}
            aria-describedby="callsign-hint"
          />
          <p id="callsign-hint" className="text-xs text-haze">
            Everyone sees it when you buzz. It must be unique in the game.
          </p>
        </div>
        {error && (
          <p className="text-sm text-bad" role="alert">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-bulb h-14 w-full text-lg"
          disabled={busy || !code.trim() || !cleanCallsign}
        >
          {busy ? "Joining…" : "Join game"}
        </button>
      </form>
    </main>
  );
}
