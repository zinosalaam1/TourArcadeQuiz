# Tour Arcade Quiz

A live elimination buzzer quiz for tour groups. The quiz master signs in at `/quizmaster` (not linked from the site, so bookmark it) and runs the game from a laptop, and teams play from their phones at `/team-join`. Scores, the buzzer and the timers update instantly on every screen through Supabase Realtime.

## Set up Supabase (once)

1. Create a project at [supabase.com](https://supabase.com).
2. In the dashboard, open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. This creates the tables, the access rules, the game logic and 60 hard gaming questions.
   Re-running it later resets teams, questions and the game. Quiz master accounts are kept.
   **Already set up with teams and players?** Run [`supabase/upgrade.sql`](supabase/upgrade.sql) instead. It brings in every new feature, the security fixes and the 60-question set, keeps teams, codes and players, and puts the game back in the lobby. Run it before a game starts, not during one.
3. Create your quiz master login: **Authentication → Users → Add user**, then enter your email and a password.
4. Copy that user's **UID** and run this in the SQL Editor:
   ```sql
   insert into admins (user_id) values ('PASTE-THE-UID-HERE');
   ```
5. Optional but recommended: under **Authentication → Sign In / Providers**, turn off **Allow new users to sign up**. Only accounts in `admins` can run the game either way.

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in the two values from Project Settings → API
npm run dev
```

## Deploy on Vercel

Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Settings → Environment Variables**, then redeploy. `vercel.json` already sends every route to the app.

## Running a game

1. Sign in at `/quizmaster`. Under **Teams**, add each team and give it the code shown.
2. In the lobby, click **Show join QR codes** and put it on a screen. Players scan their team's code (or open the site, tap **Join game** and type it) and pick a callsign. Callsigns are unique across the whole game (ignoring capitals), and several players can join the same team. The same phone can rejoin with its callsign; anyone else trying it is told it's taken. The control room counts teams that have joined, and you can remove a player under **Teams** to free their callsign.
3. Once at least 4 teams have joined, click **Start the quiz**. From there it runs by itself:
   - Each question appears on every phone. Teams race to tap the buzzer.
   - The fastest team types its answer, which is checked automatically: **+10** right, **-5** wrong or out of time (20 seconds). A miss passes the turn to the next team that buzzed.
   - When every team that buzzed has missed, or nobody buzzes within 15 seconds, the answer is shown and the next question follows.
4. After the set number of questions (5 by default, change it in the lobby), the team with the lowest score for that round is eliminated. If teams tie for lowest, they play sudden death: only they can buzz, and each team that answers right is safe, until one is left to go out.
5. Click **Start round N** for the next round. Round scores reset to 0 each round. The last team standing wins.

**Sudden Death mode.** Pick it under **Game mode** in the lobby instead of Elimination. Every team starts with 3 lives. A wrong answer or running out of time costs a life (and 5 points), and a team with no lives left is out. There are no rounds: questions keep coming until one team is left. When two teams remain they play a faster final: 8 seconds to buzz, 12 to answer.

**Final Showdown.** When two teams are left (in either mode), every screen introduces the finalists, the stage glows red and tense music plays during each question. The game also introduces all the teams when it starts. Tap to skip an introduction; the buzz clock is already running behind it.

**On the stage.** When someone buzzes, their callsign slams onto every screen, with how far behind the others were (+0.24s). A flame marks the player with the fastest average buzz so far. Players pick a buzzer skin on their phone (Classic, Neon, Gold, Toxic, Galaxy). Each has its own press animation, and the choice is saved on that phone. The champion gets confetti.

**Spectators.** Anyone can follow the game live at `/watch` (the home page has a **Watch live** button, and the lobby has **Copy watch link** to share in the community). It shows the question, timer, buzz race, scores, intros and confetti, but has no buzzer and needs no code. It works on a phone or on a big screen for a stream.

When the game ends, everyone sees the champion plus three player awards: **MVP** (most correct answers), **Fastest Finger** (quickest average buzz) and **Most Daring** (most wrong answers).

Phones play arcade sounds and vibrate when it's your team's turn. Sound starts after the first tap (browsers require it); the speaker button mutes it.

The quiz master can **Skip** a badly worded question (no points) and fix a wrongly marked answer with the + and − buttons.

### Writing questions

Questions are asked in order through the whole game, so plan on about `questions per round × (teams − 1)` plus a few spares for sudden death. Answer checking ignores case, punctuation and a leading "the", and forgives one typo (two on long answers, none on numbers). List alternatives with `|`, for example `Leonardo da Vinci|da Vinci`. The first one is shown to teams.

Any question can have a picture or a sound clip (up to 10 MB), for example a blurred screenshot, a character silhouette or a few seconds of a soundtrack. Upload it in the question editor. Tick **Gradual reveal** on a picture to make it a Guess the Image question: it starts zoomed in and blurred and clears over 15 seconds. A right answer is worth 20 points at the start, falling to 10 once the picture is clear. Files are stored in the public `question-media` Supabase Storage bucket under random names, so they can't be guessed before the question is asked.

## How the data is protected

- Teams and the public can read team names, scores and the live game state. They can't read questions, answers or other teams' codes.
- A team's code is only needed to join. Each phone then gets its own secret key for buzzing and answering, checked on the server. Callsigns are public; keys are never readable.
- Everything that changes the game requires a signed-in account listed in `admins`.
- The game rules (marking, points, buzz order, deadlines, elimination) run in the database on the server clock, so a modified browser can't cheat them. Open screens only ask the server to move on once a deadline has passed.
- A team holds at most 8 players, so a leaked code can't flood the game with fake players.
- The `question-media` bucket only takes pictures and audio up to 10 MB; quiz masters alone can upload.
- `vercel.json` sends browser security headers: a strict Content Security Policy (scripts only from this site, data only to Supabase), no framing by other sites, HTTPS only, and no camera, microphone or location access.

Do these once in the Supabase dashboard:
- **Authentication → Sign In / Providers:** turn off **Allow new users to sign up**.
- **Authentication → Attack Protection** (or Password Security): turn on **leaked password protection** and use a long, unique password for the quiz master account.
- Never put the `service_role` key in the site or in Vercel's environment variables. The site only needs the anon key.

What no web game can fully stop: someone reading a question aloud to another team, a player writing a script that taps the buzzer the instant a question appears, or opening a Guess the Image picture's link directly to see it unblurred.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Type-check, then production build into `dist/` |
