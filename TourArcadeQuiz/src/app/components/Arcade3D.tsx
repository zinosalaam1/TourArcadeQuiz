// The landing page's 3D game-show stage: a buzzer you can test your reflexes on, surrounded by
// floating arcade props. Pure CSS 3D (see .scene in theme.css), so there is nothing extra to download.
import { useEffect, useRef, useState } from "react";
import { sound, vibrate } from "../../lib/sound";

/* ---------------------------------------------------------------- props (original drawings) */

export function Controller({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 60" className={className} aria-hidden>
      <path
        d="M22 6h52c10 0 16 8 19 20l3 18c1 9-6 14-13 10l-12-9H25L13 54C6 58-1 53 0 44l3-18C6 14 12 6 22 6z"
        fill="#5b4fd6"
      />
      <path d="M22 6h52c6 0 10 3 13 8H9c3-5 7-8 13-8z" fill="#7d72f0" />
      <rect x="18" y="22" width="18" height="6" rx="2" fill="#1b1740" />
      <rect x="24" y="16" width="6" height="18" rx="2" fill="#1b1740" />
      <circle cx="68" cy="20" r="4.5" fill="#ffc83d" />
      <circle cx="77" cy="27" r="4.5" fill="#ff5d73" />
      <circle cx="59" cy="27" r="4.5" fill="#3ddc97" />
      <circle cx="68" cy="34" r="4.5" fill="#60a5fa" />
    </svg>
  );
}

export function Joystick({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 70" className={className} aria-hidden>
      <rect x="4" y="46" width="52" height="20" rx="6" fill="#302a6b" />
      <rect x="4" y="46" width="52" height="7" rx="3" fill="#3e377f" />
      <rect x="27" y="22" width="6" height="28" rx="3" fill="#aaa3d9" />
      <circle cx="30" cy="18" r="13" fill="#ff5d73" />
      <circle cx="25" cy="13" r="4" fill="#ffb3be" />
      <circle cx="46" cy="56" r="4" fill="#ffc83d" />
    </svg>
  );
}

export function PixelHeart({ className = "" }: { className?: string }) {
  // 7x6 pixel heart
  const rows = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"];
  return (
    <svg viewBox="0 0 7 6" className={className} shapeRendering="crispEdges" aria-hidden>
      {rows.flatMap((r, y) => [...r].map((c, x) => (c === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#ff5d73" /> : null)))}
      <rect x="1" y="1" width="1" height="1" fill="#ffb3be" />
    </svg>
  );
}

export function Trophy({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 64" className={className} aria-hidden>
      <path d="M14 4h32v14c0 12-7 20-16 20S14 30 14 18z" fill="#ffc83d" />
      <path d="M14 8H5c0 12 5 17 11 18M46 8h9c0 12-5 17-11 18" stroke="#ffc83d" strokeWidth="4" fill="none" />
      <rect x="26" y="38" width="8" height="10" fill="#e0a400" />
      <rect x="16" y="48" width="28" height="10" rx="3" fill="#302a6b" />
      <path d="M22 8h4v18c-3-2-4-6-4-10z" fill="#fff1b8" />
    </svg>
  );
}

/** Original pixel robot, used as the Guess the Image demo picture. */
export function PixelBot({ className = "" }: { className?: string }) {
  const art = [
    "....yy....",
    "....yy....",
    ".pppppppp.",
    ".pwwppwwp.",
    ".pwkppwkp.",
    ".pppppppp.",
    ".pprrrrpp.",
    "..pppppp..",
    "gppppppppg",
    "g.pp..pp.g",
  ];
  const colors: Record<string, string> = { y: "#ffc83d", p: "#7d72f0", w: "#f3f0ff", k: "#130f30", r: "#ff5d73", g: "#3ddc97" };
  return (
    <svg viewBox="0 0 10 10" className={className} shapeRendering="crispEdges" aria-hidden>
      {art.flatMap((row, y) =>
        [...row].map((c, x) => (colors[c] ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={colors[c]} /> : null)),
      )}
    </svg>
  );
}

/** A real 3D cube with a question mark on every face. */
export function QuestionCube({ className = "" }: { className?: string }) {
  return (
    <div className={`cube ${className}`} aria-hidden>
      {["front", "back", "right", "left", "top", "bottom"].map((f) => (
        <span key={f} className={`cube-face cube-${f}`}>
          ?
        </span>
      ))}
    </div>
  );
}

export function Coin({ className = "" }: { className?: string }) {
  return (
    <div className={`coin ${className}`} aria-hidden>
      <span className="coin-face">★</span>
      <span className="coin-face coin-back">★</span>
    </div>
  );
}

/* ---------------------------------------------------------------- the stage */

type Round = "idle" | "wait" | "go" | "early" | "done";
const BEST_KEY = "tourarcade.best";

/** Tilts the whole scene toward the pointer. Phones get a slow idle sway from CSS instead. */
function usePointerTilt() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia("(hover: hover)").matches) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--ry", `${x * 18}deg`);
      el.style.setProperty("--rx", `${-y * 12}deg`);
    };
    const leave = () => {
      el.style.setProperty("--ry", "0deg");
      el.style.setProperty("--rx", "0deg");
    };
    window.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);
  return ref;
}

export function HeroStage() {
  const scene = usePointerTilt();
  const [round, setRound] = useState<Round>("idle");
  const [ms, setMs] = useState(0);
  const [best, setBest] = useState(() => Number(localStorage.getItem(BEST_KEY)) || 0);
  const goAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  const press = () => {
    sound.unlock();
    if (round === "wait") {
      clearTimeout(timer.current);
      sound.play("denied");
      vibrate([40, 40, 40]);
      return setRound("early");
    }
    if (round === "go") {
      const t = Math.round(performance.now() - goAt.current);
      setMs(t);
      sound.play("turn");
      vibrate(60);
      if (!best || t < best) {
        setBest(t);
        localStorage.setItem(BEST_KEY, String(t));
      }
      return setRound("done");
    }
    // idle, early or done: start a new try.
    sound.play("buzz");
    setRound("wait");
    timer.current = setTimeout(() => {
      goAt.current = performance.now();
      setRound("go");
    }, 1200 + Math.random() * 2300);
  };

  const label = { idle: "Tap", wait: "Wait…", go: "NOW!", early: "Again", done: "Again" }[round];
  const message = {
    idle: "How fast is your finger? Tap the buzzer, then hit it again the moment it lights up.",
    wait: "Wait for the light…",
    go: "Buzz!",
    early: "Too soon. In the game that's a wasted buzz. Tap to try again.",
    done: `${(ms / 1000).toFixed(3)}s. ${ms < 300 ? "Lightning. Your team needs you." : ms < 450 ? "Quick hands." : "Warm up those thumbs."}`,
  }[round];

  return (
    <div className="relative">
      <div ref={scene} className="scene">
        {/* Floor and light sit outside the tilting layer so the floor plane can't slice through the props. */}
        <div className="spotlight" aria-hidden />
        <div className="grid-floor" aria-hidden />
        <div className="pedestal" aria-hidden />
        <div className="scene-tilt">

          <Controller className="prop prop-controller" />
          <Joystick className="prop prop-joystick" />
          <Trophy className="prop prop-trophy" />
          <PixelHeart className="prop prop-heart" />
          <QuestionCube className="prop-cube" />
          <Coin className="prop-coin" />

          <button
            className={`hero-buzzer ${round === "go" ? "is-live" : ""} ${round === "wait" ? "is-armed" : ""}`}
            onClick={press}
            aria-describedby="reflex-status"
          >
            {label}
          </button>
        </div>
      </div>
      <p id="reflex-status" className="relative mx-auto mt-2 min-h-12 max-w-sm rounded-xl bg-stage-deep/80 px-3 py-1.5 text-center text-sm text-haze" role="status">
        {message}
        {best > 0 && round !== "go" && round !== "wait" && (
          <span className="block text-bulb">Your best: {(best / 1000).toFixed(3)}s</span>
        )}
      </p>
    </div>
  );
}
