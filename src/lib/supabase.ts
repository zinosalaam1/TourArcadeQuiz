import { createClient } from "@supabase/supabase-js";

// Trimmed and unquoted: a key pasted into Vercel with a stray newline or quotes breaks every fetch.
const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "") || undefined;
const url = clean(import.meta.env.VITE_SUPABASE_URL);
const anonKey = clean(import.meta.env.VITE_SUPABASE_ANON_KEY);

export const isConfigured = Boolean(url && anonKey);

// Placeholder values keep the client constructible; App shows a setup screen instead of using it.
export const supabase = createClient(url || "http://localhost:54321", anonKey || "not-configured");

/** Runs a Supabase call and throws its error, so callers can use try/catch. */
export async function must<T>(call: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await call;
  if (error) throw new Error(error.message);
  return data;
}

/** Saved on the player's device after joining. The token is the player's key for buzzing and answering. */
export interface TeamPass {
  id: number; // team
  name: string;
  playerId: number;
  callsign: string;
  token: string;
}

const PASS_KEY = "tourarcade.team";

export const teamPass = {
  get(): TeamPass | null {
    try {
      const pass = JSON.parse(localStorage.getItem(PASS_KEY) || "null");
      return pass?.token ? pass : null; // passes from before callsigns must join again
    } catch {
      return null;
    }
  },
  set(pass: TeamPass) {
    localStorage.setItem(PASS_KEY, JSON.stringify(pass));
  },
  clear() {
    localStorage.removeItem(PASS_KEY);
  },
};
