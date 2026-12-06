// Big-moment effects: team introductions before a match, and confetti for the champion.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useGame } from "../contexts/GameContext";
import { sound } from "../../lib/sound";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Full-screen confetti burst, about four seconds. */
export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g || reducedMotion()) return;
    const W = (canvas.width = window.innerWidth);
    const H = (canvas.height = window.innerHeight);
    const colors = ["#ffc53d", "#ff5c75", "#4ade80", "#60a5fa", "#c084fc", "#ffffff"];
    const bits = Array.from({ length: 160 }, (_, i) => ({
      x: i % 2 ? W * 0.15 : W * 0.85,
      y: H * 0.75,
      vx: (i % 2 ? 1 : -1) * (2 + Math.random() * 7),
      vy: -(9 + Math.random() * 9),
      size: 5 + Math.random() * 6,
      spin: Math.random() * Math.PI,
      color: colors[i % colors.length],
    }));
    let frame = 0;
    let raf = 0;
    const draw = () => {
      g.clearRect(0, 0, W, H);
      for (const b of bits) {
        b.vy += 0.28;
        b.vx *= 0.99;
        b.x += b.vx;
        b.y += b.vy;
        b.spin += 0.2;
        g.fillStyle = b.color;
        g.fillRect(b.x, b.y, b.size, b.size * Math.abs(Math.cos(b.spin)));
      }
      if (++frame < 240) raf = requestAnimationFrame(draw);
      else g.clearRect(0, 0, W, H);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  // Portal: animated parents would otherwise trap a fixed canvas inside their box.
  return createPortal(<canvas ref={ref} className="pointer-events-none fixed inset-0 z-50 h-full w-full" aria-hidden />, document.body);
}

type Moment = { kind: "start" | "final"; key: string };

/** Introduces the teams when the game starts and when the Final Showdown begins. Tap to skip. */
export function Intro() {
  const { session, teams, players } = useGame();
  const [moment, setMoment] = useState<Moment | null>(null);
  const prev = useRef(session);

  useEffect(() => {
    const before = prev.current;
    prev.current = session;
    if (!before || !session) return; // page load: nothing to introduce
    if (before.phase === "lobby" && session.phase === "question") setMoment({ kind: "start", key: session.updated_at });
    else if (!before.final && session.final && session.phase !== "lobby") setMoment({ kind: "final", key: session.updated_at });
  }, [session]);

  const playing = teams.filter((t) => t.in_game && t.status !== "out");
  const show = moment && playing.length > 0;

  useEffect(() => {
    if (!moment) return;
    sound.play("intro");
    // Short, because the buzz clock is already running for everyone.
    const id = setTimeout(() => setMoment(null), Math.min(4500, 2200 + playing.length * 350));
    return () => clearTimeout(id);
  }, [moment]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key={moment.key}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.05 }}
          className="fixed inset-0 z-40 grid cursor-pointer place-items-center overflow-y-auto bg-stage-deep/95 p-6"
          onClick={() => setMoment(null)}
          role="dialog"
          aria-label={moment.kind === "final" ? "Final Showdown" : "Tonight's teams"}
        >
          <div className="w-full max-w-3xl text-center">
            <motion.p
              initial={{ scale: 3, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 16 }}
              className={moment.kind === "final" ? "showdown-label mx-auto text-3xl sm:text-5xl" : "text-sm font-semibold uppercase tracking-[0.3em] text-bulb"}
            >
              {moment.kind === "final" ? "Final Showdown" : "Tonight's teams"}
            </motion.p>
            <ul className={`mt-8 grid gap-4 ${moment.kind === "final" ? "grid-cols-[1fr_auto_1fr] items-center" : "sm:grid-cols-2"}`}>
              {playing.map((t, i) => (
                <motion.li
                  key={t.id}
                  initial={{ x: i % 2 ? 160 : -160, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ delay: 0.35 + i * 0.3, type: "spring", stiffness: 300, damping: 22 }}
                  className={`panel p-4 ${moment.kind === "final" && i === 1 ? "order-3" : ""}`}
                >
                  <p className="break-words font-display text-2xl font-extrabold sm:text-3xl">{t.name}</p>
                  <p className="mt-1 break-words text-sm text-haze">
                    {players.filter((p) => p.team_id === t.id).map((p) => p.callsign).join(" · ")}
                  </p>
                </motion.li>
              ))}
              {moment.kind === "final" && playing.length === 2 && (
                <motion.li
                  initial={{ scale: 0 }}
                  animate={{ scale: [0, 1.6, 1] }}
                  transition={{ delay: 0.9, duration: 0.5 }}
                  className="order-2 font-display text-3xl font-extrabold text-bad"
                  aria-hidden
                >
                  VS
                </motion.li>
              )}
            </ul>
            <p className="mt-8 text-xs text-haze">Tap to skip</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
