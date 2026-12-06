import { useCallback, useEffect, useState } from "react";
import { Copy, Trash2, X } from "lucide-react";
import { useGame } from "../contexts/GameContext";
import { must, supabase } from "../../lib/supabase";

// No 0/O or 1/I, so codes read cleanly off a phone screen.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export default function TeamManager() {
  const { teams, players } = useGame();
  const [codes, setCodes] = useState<Record<number, string>>({});
  const [name, setName] = useState("");
  const [code, setCode] = useState(newCode);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<number | null>(null);

  const loadCodes = useCallback(async () => {
    const { data, error } = await supabase.from("team_codes").select("team_id, code");
    if (error) return setError(error.message);
    setCodes(Object.fromEntries(data.map((c) => [c.team_id, c.code])));
  }, []);

  useEffect(() => {
    loadCodes();
  }, [loadCodes, teams.length]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await must(supabase.rpc("create_team", { p_name: name, p_code: code }));
      setName("");
      setCode(newCode());
      await loadCodes();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg.includes("duplicate") ? "Another team already uses that code." : msg);
    }
  };

  const remove = async (id: number, teamName: string) => {
    if (!confirm(`Remove ${teamName}? Their score and answers are deleted.`)) return;
    const { error } = await supabase.from("teams").delete().eq("id", id);
    if (error) setError(error.message);
  };

  const kick = async (id: number, callsign: string) => {
    if (!confirm(`Remove ${callsign}? Their callsign becomes free and they'll need to join again.`)) return;
    const { error } = await supabase.from("players").delete().eq("id", id);
    if (error) setError(error.message);
  };

  const copy = async (id: number) => {
    await navigator.clipboard.writeText(codes[id]);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h2 className="text-2xl font-bold">Teams</h2>
        <p className="text-sm text-haze">Give each team its code. Anyone with the code can play as that team. At least 4 teams must join before the quiz can start.</p>
      </div>

      <form onSubmit={add} className="panel grid gap-4 p-6 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <label className="space-y-1">
          <span className="text-sm text-haze">Team name</span>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
        </label>
        <label className="space-y-1">
          <span className="text-sm text-haze">Join code</span>
          <input
            className="field score uppercase tracking-widest"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))}
            minLength={4}
            maxLength={20}
            required
          />
        </label>
        <button type="submit" className="btn btn-bulb h-[50px]">
          Add team
        </button>
      </form>

      {error && (
        <p className="rounded-xl bg-bad/15 px-4 py-3 text-bad" role="alert">
          {error}
        </p>
      )}

      {teams.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line p-6 text-center text-haze">
          No teams yet. Add the first one above.
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {teams.map((t) => (
            <li key={t.id} className="space-y-2 bg-panel/50 px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="min-w-0 flex-1 basis-40 truncate font-semibold">{t.name}</span>
                <span className={`text-xs ${t.joined_at ? "text-good" : "text-haze"}`}>
                  {t.joined_at ? "Joined" : "Not joined"}
                </span>
                <span className="score tracking-widest text-bulb">{codes[t.id] ?? "…"}</span>
                <button className="btn btn-text h-8 p-1" onClick={() => copy(t.id)} aria-label={`Copy ${t.name}'s code`}>
                  {copied === t.id ? <span className="text-xs text-good">Copied</span> : <Copy className="h-4 w-4" />}
                </button>
                <button
                  className="btn btn-text h-8 p-1 hover:text-bad"
                  onClick={() => remove(t.id, t.name)}
                  aria-label={`Remove ${t.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              {players.some((p) => p.team_id === t.id) && (
                <ul className="flex flex-wrap gap-2" aria-label={`${t.name} players`}>
                  {players
                    .filter((p) => p.team_id === t.id)
                    .map((p) => (
                      <li key={p.id} className="flex items-center gap-1 rounded-full bg-stage-deep py-1 pl-3 pr-1 text-sm">
                        {p.callsign}
                        <button
                          className="rounded-full p-1 text-haze hover:text-bad"
                          onClick={() => kick(p.id, p.callsign)}
                          aria-label={`Remove ${p.callsign}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
