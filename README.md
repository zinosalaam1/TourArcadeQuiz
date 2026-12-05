# Tour Arcade Quiz

A live elimination buzzer quiz for tour groups. The quiz master signs in at `/quizmaster` (not linked from the site, so bookmark it) and runs the game from a laptop, and teams play from their phones at `/team-join`. Scores, the buzzer and the timers update instantly on every screen through Supabase Realtime.

## Set up Supabase (once)

1. Create a project at [supabase.com](https://supabase.com).
2. In the dashboard, open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. This creates the tables, the access rules, the game logic and 54 gaming questions.
   Re-running it later resets teams, questions and the game. Quiz master accounts are kept.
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

When the game ends, everyone sees the champion plus three player awards: **MVP** (most correct answers), **Fastest Finger** (quickest average buzz) and **Most Daring** (most wrong answers).

Phones play arcade sounds and vibrate when it's your team's turn. Sound starts after the first tap (browsers require it); the speaker button mutes it.

The quiz master can **Skip** a badly worded question (no points) and fix a wrongly marked answer with the + and − buttons.

### Writing questions

Questions are asked in order through the whole game, so plan on about `questions per round × (teams − 1)` plus a few spares for sudden death. Answer checking ignores case, punctuation and a leading "the", and forgives one typo (two on long answers, none on numbers). List alternatives with `|`, for example `Leonardo da Vinci|da Vinci`. The first one is shown to teams.

Any question can have a picture or a sound clip (up to 10 MB), for example a blurred screenshot, a character silhouette or a few seconds of a soundtrack. Upload it in the question editor. Files are stored in the public `question-media` Supabase Storage bucket under random names, so they can't be guessed before the question is asked.

## How the data is protected

- Teams and the public can read team names, scores and the live game state. They can't read questions, answers or other teams' codes.
- A team's code is only needed to join. Each phone then gets its own secret key for buzzing and answering, checked on the server. Callsigns are public; keys are never readable.
- Everything that changes the game requires a signed-in account listed in `admins`.
- The game rules (marking, points, buzz order, deadlines, elimination) run in the database on the server clock, so a modified browser can't cheat them. Open screens only ask the server to move on once a deadline has passed.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Type-check, then production build into `dist/` |
