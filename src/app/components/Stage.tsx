import { GameSession, useCountdown, useGame } from "../contexts/GameContext";

/** Countdown ring. Turns coral in the last five seconds. */
export function Timer({ session, size = 88 }: { session: GameSession | null; size?: number }) {
  const left = useCountdown(session);
  const running = Boolean(session?.timer_ends_at);
  const total = Math.max(session ? roundSeconds(session.current_round) : 1, left, 1);
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const urgent = running && left <= 5;

  return (
    <div
      className="relative grid place-items-center"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`${left} seconds ${running ? "left" : "on the clock, paused"}`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={urgent ? "var(--bad)" : "var(--bulb)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - left / total)}
          style={{ transition: "stroke-dashoffset 250ms linear" }}
        />
      </svg>
      <span
        className={`score absolute ${urgent ? "text-bad" : running ? "text-chalk" : "text-haze"}`}
        style={{ fontSize: size * 0.34 }}
      >
        {left}
      </span>
    </div>
  );
}

function roundSeconds(round: number) {
  return ({ 1: 20, 2: 15, 3: 10, 4: 60 } as Record<number, number>)[round] ?? 20;
}

/** Shows whether realtime updates are flowing. */
export function LiveDot() {
  const { live } = useGame();
  return (
    <span className="inline-flex items-center gap-2 text-xs text-haze" role="status">
      <span className={`h-2 w-2 rounded-full ${live ? "bg-good" : "bg-bad animate-pulse"}`} aria-hidden />
      {live ? "Live" : "Reconnecting…"}
    </span>
  );
}

/** The Tour Arcade logo (white outline, for the dark stage). */
export function Logo({ className = "h-10" }: { className?: string }) {
  return <img src="/tour-arcade-logo.png" alt="Tour Arcade" width={482} height={179} className={`w-auto ${className}`} />;
}

/** Full-screen message for loading and failure states. */
export function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md space-y-2 text-center">
        <h1 className="text-2xl font-extrabold">{title}</h1>
        {children && <div className="text-haze">{children}</div>}
      </div>
    </main>
  );
}
