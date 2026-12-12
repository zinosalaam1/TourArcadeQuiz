// Watch live: the game for people who aren't on a team. Read-only, works on a phone or a big screen.
import { Link } from "react-router";
import { AnimatePresence, motion } from "motion/react";
import { Eye, Volume2, VolumeX } from "lucide-react";
import { MIN_TEAMS, useGame } from "../contexts/GameContext";
import Scoreboard from "../components/Scoreboard";
import { BuzzRace, LastResult, LiveDot, Logo, Notice, PhaseHeadline, Timer } from "../components/Stage";
import { Intro } from "../components/Showtime";
import { useGameSounds, useMuted } from "../../lib/sound";

export default function Spectate() {
  const { teams, players, session, loading, error } = useGame();
  const [muted, toggleMute] = useMuted();
  useGameSounds(session);

  if (error) return <Notice title="Can't load the game">{error}</Notice>;
  if (loading || !session) return <Notice title="Loading the game…" />;

  const lives = session.mode === "lives";
  const playing = teams.filter((t) => t.in_game && t.status !== "out").length;
  const joined = teams.filter((t) => t.joined_at);
  const live = session.phase === "question" || session.phase === "reveal";

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-16 sm:px-6">
      <Intro />
      <header className="flex items-center justify-between gap-4 py-4">
        <Link to="/" className="flex min-w-0 items-center gap-3">
          <Logo className="h-7 shrink-0 sm:h-9" />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-display text-lg font-bold sm:text-xl">
              <Eye className="h-4 w-4 text-bulb" aria-hidden /> Watching live
            </span>
            <LiveDot />
          </span>
        </Link>
        <button className="btn btn-text px-2" onClick={toggleMute} aria-label={muted ? "Turn sound on" : "Turn sound off"}>
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </header>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <section
          className={`panel relative overflow-hidden p-6 sm:p-10 ${session.final && live ? "showdown" : session.active_team ? "turn-glow" : ""}`}
          aria-live="polite"
          aria-label="Stage"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="text-sm text-haze sm:text-base">
              {session.phase === "lobby" ? (
                <p>Lobby</p>
              ) : (
                <>
                  <p>
                    {lives ? "Sudden Death" : `Round ${session.round}`} · {playing} {playing === 1 ? "team" : "teams"} left
                  </p>
                  {live && session.question_number > 0 && (
                    <p>{lives ? `Question ${session.question_number}` : `Question ${session.question_number} of ${session.questions_per_round}`}</p>
                  )}
                </>
              )}
            </div>
            {live && <Timer session={session} size={96} />}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={`${session.phase}-${session.current_question_id}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="mt-6 min-h-[8rem]"
            >
              {session.phase === "lobby" ? (
                <>
                  <p className="font-display text-[clamp(2rem,5vw,3.5rem)] font-bold leading-tight">
                    The show starts soon
                  </p>
                  <p className="mt-3 text-haze">
                    {joined.length} of at least {MIN_TEAMS} teams have joined. {lives ? "Tonight: Sudden Death, 3 lives per team." : "Tonight: Elimination, one team out every round."}
                  </p>
                  {joined.length > 0 && (
                    <ul className="mt-6 flex flex-wrap gap-2">
                      {joined.map((t) => (
                        <li key={t.id} className="rounded-full border border-line bg-stage-deep px-4 py-1.5">
                          <span className="font-semibold">{t.name}</span>
                          <span className="ml-2 text-xs text-haze">{players.filter((p) => p.team_id === t.id).length} playing</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <PhaseHeadline session={session} teams={teams} />
              )}
            </motion.div>
          </AnimatePresence>

          <BuzzRace session={session} teams={teams} />
          <LastResult session={session} teams={teams} />
        </section>

        <aside aria-label="Scores">
          <h2 className="mb-3 text-lg font-bold">{session.phase === "lobby" ? "Teams" : lives ? "Lives" : "This round"}</h2>
          <Scoreboard />
          <p className="mt-6 text-sm text-haze">
            Want to play next time? <Link to="/team-join" className="text-bulb underline">Join with a team code</Link>.
          </p>
        </aside>
      </div>
    </main>
  );
}
