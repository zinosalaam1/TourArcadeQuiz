import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

export type TeamStatus = "waiting" | "buzzed" | "answering" | "failed" | "safe" | "out";

export interface Team {
  id: number;
  name: string;
  score: number;
  round_score: number;
  status: TeamStatus;
  joined_at: string | null;
  in_game: boolean;
  eliminated_in: number | null;
  lives: number;
}

export interface Player {
  id: number;
  team_id: number;
  callsign: string;
}

export type Phase = "lobby" | "question" | "reveal" | "round_over" | "no_questions" | "finished";

/** Mirrors the single row of the game_session table. */
export interface GameSession {
  phase: Phase;
  round: number;
  question_number: number;
  questions_per_round: number;
  /** elimination: lowest score each round is out. lives: Sudden Death, 3 lives each. */
  mode: "elimination" | "lives";
  /** Two teams left: the Final Showdown. */
  final: boolean;
  sudden_death: number[];
  current_question_id: number | null;
  question_text: string | null;
  question_media_url: string | null;
  question_media_type: "image" | "audio" | null;
  question_started_at: string | null;
  /** Guess the Image: the picture clears over REVEAL_SECONDS. */
  question_reveal: boolean;
  active_team: number | null;
  buzzer_order: number[];
  buzz_callsigns: string[];
  /** Milliseconds after the question appeared, in step with buzzer_order. */
  buzz_ms: number[];
  /** Fastest average buzz this game. */
  hot_callsign: string | null;
  failed_teams: number[];
  buzz_deadline: string | null;
  answer_deadline: string | null;
  next_at: string | null;
  revealed_answer: string | null;
  last_team: number | null;
  last_callsign: string | null;
  last_answer: string | null;
  last_correct: boolean | null;
  last_points: number | null;
  eliminated_team: number | null;
  winner: number | null;
  updated_at: string;
}

/** Keep in step with quiz_seconds() and the points in supabase/schema.sql. */
export const SECONDS = { buzz: 10, answer: 12, reveal: 4 };
/** The Sudden Death final between the last two teams (_secs in schema.sql). */
export const FINAL_SECONDS = { buzz: 6, answer: 8 };
export const REVEAL_SECONDS = 10;
export const MIN_TEAMS = 4;
export const LIVES = 3;
export const RULES = [
  "Every question: tap the buzzer the moment you know it",
  "Fastest team answers. Right is +10, wrong or out of time is -5",
  "A miss passes the question to the next fastest team",
  "Lowest score each round is eliminated. Ties go to sudden death",
  "Last team standing wins",
];
export const LIVES_RULES = [
  "Every question: tap the buzzer the moment you know it",
  `Every team starts with ${LIVES} lives. A wrong answer or running out of time costs one`,
  "A miss passes the question to the next fastest team",
  "No lives left and your team is out. The last two play a faster final",
  "Last team standing wins",
];
export const rulesFor = (s: GameSession | null) => (s?.mode === "lives" ? LIVES_RULES : RULES);

interface GameContextType {
  teams: Team[];
  players: Player[];
  session: GameSession | null;
  loading: boolean;
  error: string | null;
  live: boolean;
  reload: () => Promise<void>;
  loadTeams: () => Promise<void>;
  /** Apply a game state a server function returned, ahead of the realtime update. */
  applySession: (s: GameSession) => void;
}

const GameContext = createContext<GameContextType | undefined>(undefined);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [session, setSession] = useState<GameSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);

  const loadTeams = useCallback(async () => {
    const { data, error } = await supabase
      .from("teams")
      .select("id, name, score, round_score, status, joined_at, in_game, eliminated_in, lives")
      .order("id");
    if (error) return setError(error.message);
    setTeams(data as Team[]);
  }, []);

  const loadPlayers = useCallback(async () => {
    const { data, error } = await supabase.from("players").select("id, team_id, callsign").order("id");
    if (error) return setError(error.message);
    setPlayers(data as Player[]);
  }, []);

  const loadSession = useCallback(async () => {
    const { data, error } = await supabase.from("game_session").select("*").eq("id", 1).maybeSingle();
    if (error) return setError(error.message);
    if (!data) return setError("The game table is empty. Run supabase/schema.sql in your Supabase project.");
    if (!("phase" in data)) return setError("The database is from the old version. Run supabase/schema.sql again.");
    setError(null);
    setSession(data as GameSession);
  }, []);

  // Ignore a state older than the one shown, e.g. a buzz reply arriving after a newer realtime update.
  const applySession = useCallback(
    (s: GameSession) => setSession((cur) => (cur && Date.parse(cur.updated_at) > Date.parse(s.updated_at) ? cur : s)),
    [],
  );

  const reload = useCallback(async () => {
    await Promise.all([loadTeams(), loadPlayers(), loadSession()]);
    setLoading(false);
  }, [loadTeams, loadPlayers, loadSession]);

  useEffect(() => {
    reload();
    const channel = supabase
      .channel("game")
      .on("postgres_changes", { event: "*", schema: "public", table: "game_session" }, (payload) => {
        if (payload.new && "phase" in payload.new) setSession(payload.new as GameSession);
      })
      // Teams change rarely and the list is small, so refetching keeps the order and avoids drift.
      .on("postgres_changes", { event: "*", schema: "public", table: "teams" }, () => loadTeams())
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, () => loadPlayers())
      .subscribe((status) => {
        setLive(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") reload(); // catch up on anything missed while disconnected
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [reload, loadTeams, loadPlayers]);

  // The server only moves on when asked: every open screen asks once a deadline passes.
  // tick() checks the server clock, so early or repeated calls do nothing.
  const deadline = session ? currentDeadline(session)?.at : null;
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => {
      // .then() is what sends it: Supabase requests are lazy and never go out unless awaited.
      if (Date.now() > Date.parse(deadline) + 300) supabase.rpc("tick").then();
    }, 1000);
    return () => clearInterval(id);
  }, [deadline]);

  return (
    <GameContext.Provider value={{ teams, players, session, loading, error, live, reload, applySession, loadTeams }}>{children}</GameContext.Provider>
  );
}

export function useGame() {
  const context = useContext(GameContext);
  if (!context) throw new Error("useGame must be used within GameProvider");
  return context;
}

/** The clock that matters right now: buzzing, answering or the pause after a reveal. */
export function currentDeadline(s: GameSession): { at: string; total: number } | null {
  if (s.phase === "reveal" && s.next_at) return { at: s.next_at, total: SECONDS.reveal };
  if (s.phase !== "question") return null;
  const secs = s.mode === "lives" && s.final ? FINAL_SECONDS : SECONDS;
  if (s.active_team && s.answer_deadline) return { at: s.answer_deadline, total: secs.answer };
  if (s.buzz_deadline) return { at: s.buzz_deadline, total: secs.buzz };
  return null;
}

/** Seconds left on the current deadline, ticking locally. */
export function useCountdown(session: GameSession | null) {
  const d = session ? currentDeadline(session) : null;
  const at = d?.at ?? null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!at) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [at]);

  if (!d) return { left: 0, total: 1, running: false };
  // shortcut: uses this device's clock against the server deadline; a phone clock off by seconds shows a skewed timer. Upgrade: sync offset from a server time RPC.
  const left = Math.max(0, Math.ceil((Date.parse(d.at) - now) / 1000));
  return { left, total: Math.max(d.total, left), running: true };
}

export function teamName(teams: Team[], id: number | null) {
  return teams.find((t) => t.id === id)?.name ?? "";
}
