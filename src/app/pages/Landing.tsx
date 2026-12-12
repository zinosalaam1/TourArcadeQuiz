import { Link } from "react-router";
import { motion } from "motion/react";
import { Eye } from "lucide-react";
import { RULES } from "../contexts/GameContext";
import { teamPass } from "../../lib/supabase";
import { Logo } from "../components/Stage";
import { HeroStage, PixelBot, PixelHeart } from "../components/Arcade3D";

const TOPICS = [
  "Call of Duty: Mobile", "Free Fire", "EA Sports FC 27", "GTA San Andreas", "Chess", "GTA V", "God of War",
  "PUBG", "Elden Ring", "Red Dead Redemption 2", "Fortnite", "Valorant", "Minecraft",
];

export default function Landing() {
  const pass = teamPass.get();

  return (
    <main className="overflow-x-clip">
      <section className="mx-auto grid max-w-6xl items-center gap-6 px-5 pt-10 pb-6 sm:px-8 lg:grid-cols-[1fr_1.15fr] lg:pt-16">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          className="space-y-6"
        >
          <Logo className="h-14 sm:h-16" />
          <div className="marquee w-[154px]" aria-hidden />
          <h1 className="hero-title font-display text-[clamp(3.5rem,12vw,7.5rem)] font-extrabold leading-[0.88] tracking-tight">
            Quiz
            <br />
            Showdown
          </h1>
          <p className="max-w-md text-lg text-haze">
            Live gaming trivia from Tour Arcade. Your team plays from their phones: buzz first, answer right, and
            outlast every other team.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to={pass ? "/team" : "/team-join"} className="btn btn-bulb h-14 px-8 text-lg">
              {pass ? `Back to ${pass.name}` : "Join with a team code"}
            </Link>
            <Link to="/watch" className="btn btn-quiet h-14 px-6 text-lg">
              <Eye className="h-5 w-5" aria-hidden /> Watch live
            </Link>
            <span className="basis-full text-sm text-haze">
              {pass ? "Pick up where your team left off." : "Your quiz master gives each team a code. No code? Watch the game live."}
            </span>
          </div>
        </motion.div>

        <HeroStage />
      </section>

      <div className="ticker" aria-label="Question topics">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <p key={copy} aria-hidden={copy === 1} className="flex shrink-0 items-center">
              {TOPICS.map((t) => (
                <span key={t} className="flex items-center">
                  <span className="px-5 font-display text-xl font-bold sm:text-2xl">{t}</span>
                  <span className="text-bulb" aria-hidden>★</span>
                </span>
              ))}
            </p>
          ))}
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8" aria-labelledby="modes">
        <h2 id="modes" className="text-[clamp(2rem,5vw,3rem)] font-extrabold">
          Three ways to win
        </h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          <article className="panel overflow-hidden">
            <div className="demo-box grid place-items-center">
              <div className="h-28 w-28 overflow-hidden rounded-xl bg-stage-deep">
                <PixelBot className="demo-reveal h-full w-full" />
              </div>
            </div>
            <div className="p-5">
              <h3 className="text-xl font-bold">Guess the Image</h3>
              <p className="mt-1 text-sm text-haze">
                A picture starts zoomed in and blurred, then slowly comes into focus. Get it early for 20 points, or
                wait and risk another team stealing it.
              </p>
            </div>
          </article>

          <article className="panel overflow-hidden">
            <div className="demo-box flex items-center justify-center gap-3">
              <PixelHeart className="h-12 w-14" />
              <PixelHeart className="h-12 w-14" />
              <PixelHeart className="demo-heart-lose h-12 w-14" />
            </div>
            <div className="p-5">
              <h3 className="text-xl font-bold">Sudden Death</h3>
              <p className="mt-1 text-sm text-haze">
                Every team gets three lives. A wrong answer or a blank costs one. Run out and you're watching from the
                sidelines.
              </p>
            </div>
          </article>

          <article className="panel overflow-hidden">
            <div className="demo-box flex items-center justify-center gap-3 px-4">
              <span className="demo-team demo-team-l">Lag Legends</span>
              <span className="demo-vs font-display text-3xl font-extrabold text-bad">VS</span>
              <span className="demo-team demo-team-r">Pixel Pirates</span>
            </div>
            <div className="p-5">
              <h3 className="text-xl font-bold">Final Showdown</h3>
              <p className="mt-1 text-sm text-haze">
                The last two teams face off under red lights with the music up. Faster buzzers, less time to think.
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20 sm:px-8" aria-labelledby="rules">
        <h2 id="rules" className="mb-4 text-xl font-bold">
          Fastest finger, last team standing
        </h2>
        <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-5">
          {RULES.map((r, i) => (
            <li key={r} className="bg-stage p-5">
              <p className="score text-4xl text-bulb">{i + 1}</p>
              <p className="mt-2 text-sm">{r}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
