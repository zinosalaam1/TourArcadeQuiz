import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && anonKey);

// Placeholder values keep the client constructible; App shows a setup screen instead of using it.
export const supabase = createClient(url || "http://localhost:54321", anonKey || "not-configured");

/** Runs a Supabase call and throws its error, so callers can use try/catch. */
export async function must<T>(call: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await call;
  if (error) throw new Error(error.message);
  return data;
}

/** Saved on the team's device after joining. The code is the team's key for buzzing and answering. */
export interface TeamPass {
  id: number;
  name: string;
  code: string;
}

const PASS_KEY = "tourarcade.team";

export const teamPass = {
  get(): TeamPass | null {
    try {
      return JSON.parse(localStorage.getItem(PASS_KEY) || "null");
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
