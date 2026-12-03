import { Link } from "react-router";
import { motion } from "motion/react";
import { ROUNDS } from "../contexts/GameContext";
import { teamPass } from "../../lib/supabase";

export default function Landing() {
  const pass = teamPass.get();

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 py-10 sm:px-8 sm:py-16">
      <motion.header
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: "easeOut" }}
        className="space-y-6"
      >
        <div className="marquee w-[154px]" aria-hidden />
        <h1 className="font-display text-[clamp(3.25rem,11vw,7.5rem)] font-extrabold leading-[0.9] tracking-tight">
          Tour Arcade
          <br />
          Quiz
        </h1>
        <p className="max-w-xl text-lg text-haze">
          A live quiz for your tour group. The quiz master runs the show from a laptop and teams play from their phones.
        </p>
      </motion.header>

      <section className="mt-10 grid gap-4 sm:grid-cols-[1.4fr_1fr]" aria-label="Get started">
        <Link
          to={pass ? "/team" : "/team-join"}
          className="group panel flex flex-col justify-between gap-8 border-bulb/60 p-6 transition-shadow hover:shadow-[0_0_40px_var(--bulb-glow)]"
        >
          <div className="space-y-1">
            <h2 className="text-2xl font-bold">{pass ? `Back to ${pass.name}` : "Join with a team code"}</h2>
            <p className="text-haze">
              {pass ? "Pick up where your team left off." : "Your quiz master gives each team a code."}
            </p>
          </div>
          <span className="btn btn-bulb self-start">{pass ? "Rejoin game" : "Join game"}</span>
        </Link>
        <Link to="/admin" className="panel flex flex-col justify-between gap-8 p-6 transition-colors hover:bg-panel-raised">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold">Host the quiz</h2>
            <p className="text-haze">Run rounds, mark answers and keep score.</p>
          </div>
          <span className="btn btn-quiet self-start">Sign in as quiz master</span>
        </Link>
      </section>

      <section className="mt-14" aria-labelledby="rounds">
        <h2 id="rounds" className="mb-4 text-xl font-bold">
          Four rounds
        </h2>
        <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-4">
          {Object.entries(ROUNDS).map(([n, r]) => (
            <li key={n} className="bg-stage p-5">
              <p className="score text-4xl text-bulb">{n}</p>
              <p className="mt-2 font-semibold">{r.name}</p>
              <p className="mt-1 text-sm text-haze">
                +{r.correct} right{r.wrong ? `, ${r.wrong} wrong` : ""}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
