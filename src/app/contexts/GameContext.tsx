import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

export type TeamStatus = "waiting" | "answering" | "locked" | "buzzed";

export interface Team {
  id: number;
  name: string;
  score: number;
  status: TeamStatus;
}

/** Mirrors the single row of the game_session table. */
export interface GameSession {
  game_started: boolean;
  current_round: number;
  current_question_index: number;
  round_question_count: number;
  current_question_id: number | null;
  question_text: string | null; // null until teams may see it
  question_revealed: boolean;
  active_team: number | null;
  buzzer_order: number[];
  timer_ends_at: string | null;
  timer_remaining: number;
  updated_at: string;
}

export const ROUNDS: Record<number, { name: string; correct: number; wrong: number; rules: string[] }> = {
  1: {
    name: "General questions",
    correct: 10,
    wrong: 0,
    rules: ["Teams take turns, 20 seconds each", "10 points for a correct answer", "No penalty for a wrong answer"],
  },
  2: {
    name: "Pass the mic",
    correct: 15,
    wrong: -5,
    rules: ["You must answer, no passing, 15 seconds", "15 points for a correct answer", "5 points off for a wrong answer"],
  },
  3: {
    name: "Buzzer round",
    correct: 20,
    wrong: -10,
    rules: ["First team to buzz answers, 10 seconds", "20 points for a correct answer", "10 points off for a wrong answer", "If they miss, the next team to buzz can steal"],
  },
  4: {
    name: "Rapid fire",
    correct: 10,
    wrong: 0,
    rules: ["60 seconds on the clock", "10 points for every correct answer", "No passing"],
  },
};

interface GameContextType {
  teams: Team[];
  session: GameSession | null;
  loading: boolean;
  error: string | null;
  live: boolean;
  reload: () => Promise<void>;
}

const GameContext = createContext<GameContextType | undefined>(undefined);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [session, setSession] = useState<GameSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);

  const loadTeams = useCallback(async () => {
    const { data, error } = await supabase.from("teams").select("id, name, score, status").order("id");
    if (error) return setError(error.message);
    setTeams(data as Team[]);
  }, []);

  const loadSession = useCallback(async () => {
    const { data, error } = await supabase.from("game_session").select("*").eq("id", 1).maybeSingle();
    if (error) return setError(error.message);
    if (!data) return setError("The game table is empty. Run supabase/schema.sql in your Supabase project.");
    setError(null);
    setSession(data as GameSession);
  }, []);

  const reload = useCallback(async () => {
    await Promise.all([loadTeams(), loadSession()]);
    setLoading(false);
  }, [loadTeams, loadSession]);

  useEffect(() => {
    reload();
    const channel = supabase
      .channel("game")
      .on("postgres_changes", { event: "*", schema: "public", table: "game_session" }, (payload) => {
        if (payload.new && "current_round" in payload.new) setSession(payload.new as GameSession);
      })
      // Teams change rarely and the list is small, so refetching keeps the order and avoids drift.
      .on("postgres_changes", { event: "*", schema: "public", table: "teams" }, () => loadTeams())
      .subscribe((status) => {
        setLive(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") reload(); // catch up on anything missed while disconnected
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [reload, loadTeams]);

  return (
    <GameContext.Provider value={{ teams, session, loading, error, live, reload }}>{children}</GameContext.Provider>
  );
}

export function useGame() {
  const context = useContext(GameContext);
  if (!context) throw new Error("useGame must be used within GameProvider");
  return context;
}

/** Seconds left on the clock, ticking locally from the server's end time. */
export function useCountdown(session: GameSession | null) {
  const endsAt = session?.timer_ends_at ?? null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endsAt]);

  if (!session) return 0;
  if (!endsAt) return session.timer_remaining;
  // shortcut: uses this device's clock against the server end time; a phone clock off by seconds shows a skewed timer. Upgrade: sync offset from a server time RPC.
  return Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 1000));
}

export function teamName(teams: Team[], id: number | null) {
  return teams.find((t) => t.id === id)?.name ?? "";
}
