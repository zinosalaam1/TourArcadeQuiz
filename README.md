# Tour Arcade Quiz

A live four-round quiz for tour groups. The quiz master runs the game from a laptop at `/admin`, and teams play from their phones at `/team-join`. Scores, turns, the buzzer and the timer update instantly on every screen through Supabase Realtime.

## Set up Supabase (once)

1. Create a project at [supabase.com](https://supabase.com).
2. In the dashboard, open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. This creates the tables, the access rules, the game logic and 20 starter questions.
   Re-running it later resets everything, including scores and questions.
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

1. Sign in at `/admin`. Under **Teams**, add each team and give it the code shown.
2. Teams open the site on their phones, tap **Join game** and type their code.
3. Click **Start quiz**. Pick the team that's answering, start the timer and mark the answer **Correct** or **Wrong**. Points follow the round's rules automatically.
4. In the buzzer round (3), the question stays hidden until you click **Reveal to teams**. The first team to buzz gets the turn. If they're wrong, the next team in buzz order can steal.

Keyboard shortcuts in the control room: **C** correct, **W** wrong, **N** next question, **R** reveal, **Space** start or pause the timer.

## How the data is protected

- Teams and the public can read team names, scores and the live game state. They can't read questions, answers or other teams' codes.
- Each team's code is its key: buzzing and sending answers both check it on the server.
- Everything that changes the game requires a signed-in account listed in `admins`.
- The game rules (points, steals, timer, turn resets) run in the database, so a modified browser can't cheat them.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Type-check, then production build into `dist/` |
