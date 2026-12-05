-- Tour Arcade Quiz: Supabase schema.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
-- Safe to re-run: it drops and recreates everything (this also wipes game data).

drop table if exists answers, game_session, team_codes, questions, teams, admins cascade;

-- ---------------------------------------------------------------- tables

-- Users (from Supabase Auth) allowed to run the quiz.
create table admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table teams (
  id         bigint generated always as identity primary key,
  name       text not null check (length(trim(name)) between 1 and 60),
  score      int  not null default 0,
  status     text not null default 'waiting'
             check (status in ('waiting', 'answering', 'locked', 'buzzed')),
  created_at timestamptz not null default now()
);

-- Join codes live apart from teams so the public can read teams but never codes.
create table team_codes (
  team_id bigint primary key references teams on delete cascade,
  code    text not null unique check (code = upper(code) and length(code) between 4 and 20)
);

-- Questions and answers: admins only.
create table questions (
  id         bigint generated always as identity primary key,
  round      int  not null check (round between 1 and 4),
  position   int  not null default 0,
  question   text not null check (length(trim(question)) > 0),
  answer     text not null check (length(trim(answer)) > 0),
  created_at timestamptz not null default now()
);

-- Exactly one live game. Readable by everyone; it never contains an answer.
create table game_session (
  id                     int primary key default 1 check (id = 1),
  game_started           boolean not null default false,
  current_round          int not null default 1 check (current_round between 1 and 4),
  current_question_index int not null default 0 check (current_question_index >= 0),
  round_question_count   int not null default 0,      -- filled by trigger
  current_question_id    bigint references questions on delete set null, -- filled by trigger
  question_text          text,                        -- filled by trigger; null while hidden
  question_revealed      boolean not null default false,
  active_team            bigint references teams on delete set null,
  buzzer_order           bigint[] not null default '{}',
  timer_ends_at          timestamptz,                 -- set while the timer runs
  timer_remaining        int not null default 20,     -- seconds left while paused
  updated_at             timestamptz not null default now()
);

create table answers (
  id          bigint generated always as identity primary key,
  team_id     bigint not null references teams on delete cascade,
  question_id bigint references questions on delete set null,
  answer_text text not null check (length(answer_text) between 1 and 500),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- helpers

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

create or replace function assert_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the quiz master can do this'; end if;
end $$;

-- Seconds on the clock for each round: general, pass the mic, buzzer, rapid fire.
create or replace function round_seconds(r int) returns int
language sql immutable as $$
  select case r when 1 then 20 when 2 then 15 when 3 then 10 else 60 end;
$$;

-- Team code check used by every team action.
create or replace function assert_team(p_team_id bigint, p_code text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from team_codes where team_id = p_team_id and code = upper(trim(p_code))) then
    raise exception 'Team code is not valid. Join again with your code.';
  end if;
end $$;

-- ---------------------------------------------------------------- session trigger
-- Keeps derived fields right whatever the admin changes, so the client only
-- updates plain columns (current_round, current_question_index, active_team, ...).

create or replace function game_session_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare q questions; moved boolean := true; turn_changed boolean := false;
begin
  if tg_op = 'UPDATE' then  -- OLD is only usable on updates
    moved := new.current_round is distinct from old.current_round
          or new.current_question_index is distinct from old.current_question_index;
    turn_changed := new.active_team is distinct from old.active_team;
  end if;

  -- Moving to another question resets the turn.
  if moved then
    new.question_revealed := false;
    new.active_team       := null;
    new.buzzer_order      := '{}';
    new.timer_ends_at     := null;
    new.timer_remaining   := round_seconds(new.current_round);
    update teams set status = 'waiting' where status <> 'waiting';
  end if;

  select count(*) into new.round_question_count from questions where round = new.current_round;
  if new.current_question_index >= greatest(new.round_question_count, 1) then
    new.current_question_index := greatest(new.round_question_count - 1, 0);
  end if;

  select * into q from questions
   where round = new.current_round
   order by position, id
   offset new.current_question_index limit 1;

  new.current_question_id := q.id;
  -- Buzzer round questions stay hidden from teams until revealed.
  new.question_text := case
    when not new.game_started then null
    when new.current_round = 3 and not new.question_revealed then null
    else q.question end;

  -- Whoever holds the turn is 'answering'; a team that lost the turn goes back.
  if turn_changed then
    update teams set status = case when id = any(new.buzzer_order) then 'buzzed' else 'waiting' end
     where status = 'answering';
    if new.active_team is not null then
      update teams set status = 'answering' where id = new.active_team;
    end if;
  end if;

  new.updated_at := now();
  return new;
end $$;

create trigger game_session_sync before insert or update on game_session
  for each row execute function game_session_sync();

-- Editing questions refreshes the live question text and count.
create or replace function questions_touch_session() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update game_session set updated_at = now() where id = 1;
  return null;
end $$;

create trigger questions_touch_session after insert or update or delete on questions
  for each statement execute function questions_touch_session();

-- ---------------------------------------------------------------- admin functions

-- Marks the active team's answer and applies the round's points.
create or replace function mark_answer(p_correct boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s game_session; pts int; next_team bigint;
begin
  perform assert_admin();
  select * into s from game_session where id = 1 for update;
  if s.active_team is null then raise exception 'Pick the team that is answering first'; end if;

  pts := case s.current_round
    when 1 then case when p_correct then 10 else 0 end
    when 2 then case when p_correct then 15 else -5 end
    when 3 then case when p_correct then 20 else -10 end
    else        case when p_correct then 10 else 0 end
  end;

  update teams set score = score + pts,
                   status = case when p_correct then 'waiting' else 'locked' end
   where id = s.active_team;

  -- Buzzer round: after a wrong answer the next team to buzz may steal.
  if s.current_round = 3 and not p_correct then
    select b into next_team
      from unnest(s.buzzer_order) with ordinality as u(b, n)
     where n > coalesce(array_position(s.buzzer_order, s.active_team), 0)
     order by n limit 1;
  end if;

  update game_session
     set active_team = next_team,
         timer_ends_at = null,
         timer_remaining = round_seconds(s.current_round)
   where id = 1;
end $$;

create or replace function adjust_score(p_team_id bigint, p_delta int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update teams set score = score + p_delta where id = p_team_id;
end $$;

-- Timer runs on the server clock: start, stop (pause) or reset.
create or replace function set_timer(p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare s game_session;
begin
  perform assert_admin();
  select * into s from game_session where id = 1 for update;
  if p_action = 'start' and s.timer_ends_at is null then
    update game_session set timer_ends_at = now() + make_interval(secs => s.timer_remaining) where id = 1;
  elsif p_action = 'stop' and s.timer_ends_at is not null then
    update game_session
       set timer_remaining = greatest(ceil(extract(epoch from s.timer_ends_at - now()))::int, 0),
           timer_ends_at = null
     where id = 1;
  elsif p_action = 'reset' then
    update game_session set timer_ends_at = null, timer_remaining = round_seconds(s.current_round) where id = 1;
  end if;
end $$;

create or replace function create_team(p_name text, p_code text) returns bigint
language plpgsql security definer set search_path = public as $$
declare new_id bigint;
begin
  perform assert_admin();
  insert into teams (name) values (trim(p_name)) returning id into new_id;
  insert into team_codes (team_id, code) values (new_id, upper(trim(p_code)));
  return new_id;
end $$;

create or replace function reset_game() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  delete from answers where true;
  update teams set score = 0, status = 'waiting' where true;
  update game_session
     set game_started = false, current_round = 1, current_question_index = 0
   where id = 1;
  -- The trigger only resets the turn when round/index change, so clear it explicitly too.
  update game_session
     set active_team = null, buzzer_order = '{}', question_revealed = false,
         timer_ends_at = null, timer_remaining = round_seconds(1)
   where id = 1;
end $$;

-- ---------------------------------------------------------------- team functions

create or replace function join_team(p_code text)
returns table (id bigint, name text)
language sql stable security definer set search_path = public as $$
  select t.id, t.name from teams t
    join team_codes c on c.team_id = t.id
   where c.code = upper(trim(p_code));
$$;

create or replace function buzz(p_team_id bigint, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare s game_session;
begin
  perform assert_team(p_team_id, p_code);
  select * into s from game_session where id = 1 for update;  -- first buzz wins
  if not s.game_started or s.current_round <> 3 then
    raise exception 'Buzzers are only open in the buzzer round';
  end if;
  if p_team_id = any(s.buzzer_order) then return; end if;
  if exists (select 1 from teams where id = p_team_id and status = 'locked') then
    raise exception 'Your team is locked out of this question';
  end if;

  update teams set status = 'buzzed' where id = p_team_id;
  update game_session
     set buzzer_order = s.buzzer_order || p_team_id,
         active_team  = coalesce(s.active_team, p_team_id)
   where id = 1;
end $$;

create or replace function submit_answer(p_team_id bigint, p_code text, p_answer text) returns void
language plpgsql security definer set search_path = public as $$
declare s game_session;
begin
  perform assert_team(p_team_id, p_code);
  select * into s from game_session where id = 1;
  if s.active_team is distinct from p_team_id then
    raise exception 'It is not your turn to answer';
  end if;
  if s.question_text is null then
    raise exception 'There is no question to answer yet';
  end if;
  insert into answers (team_id, question_id, answer_text)
  values (p_team_id, s.current_question_id, left(trim(p_answer), 500));
end $$;

-- ---------------------------------------------------------------- access rules

alter table admins       enable row level security;
alter table teams        enable row level security;
alter table team_codes   enable row level security;
alter table questions    enable row level security;
alter table game_session enable row level security;
alter table answers      enable row level security;

create policy "admins see themselves" on admins for select using (user_id = auth.uid());

create policy "anyone reads teams"  on teams for select using (true);
create policy "admins manage teams" on teams for all using (is_admin()) with check (is_admin());

create policy "admins manage codes" on team_codes for all using (is_admin()) with check (is_admin());

create policy "admins manage questions" on questions for all using (is_admin()) with check (is_admin());

create policy "anyone reads the game"  on game_session for select using (true);
create policy "admins run the game"    on game_session for update using (is_admin()) with check (is_admin());

create policy "admins read answers"   on answers for select using (is_admin());
create policy "admins delete answers" on answers for delete using (is_admin());

-- Newer Supabase projects don't grant table access to the API roles automatically.
-- These grants open the tables to the API; the policies above still decide which rows.
grant usage on schema public to anon, authenticated;
grant select on teams, game_session to anon, authenticated;
grant select on admins to authenticated;
grant select, insert, update, delete on teams, team_codes, questions, answers to authenticated;
grant update on game_session to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Team and public functions are callable without signing in; admin ones check is_admin().
revoke execute on all functions in schema public from public, anon;
grant execute on function join_team(text), buzz(bigint, text), submit_answer(bigint, text, text), is_admin()
  to anon, authenticated;
grant execute on function mark_answer(boolean), adjust_score(bigint, int), set_timer(text),
  create_team(text, text), reset_game() to authenticated;

-- ---------------------------------------------------------------- realtime

alter table game_session replica identity full;
alter table teams        replica identity full;
do $$ begin
  alter publication supabase_realtime add table game_session, teams, answers;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------- starting data

insert into game_session (id) values (1);

insert into questions (round, position, question, answer) values
  (1, 1, 'What is the capital city of France?', 'Paris'),
  (1, 2, 'In which year did World War II end?', '1945'),
  (1, 3, 'What is the largest planet in our solar system?', 'Jupiter'),
  (1, 4, 'Who painted the Mona Lisa?', 'Leonardo da Vinci'),
  (1, 5, 'What is the chemical symbol for gold?', 'Au'),
  (2, 1, 'What is the smallest country in the world?', 'Vatican City'),
  (2, 2, 'How many continents are there?', '7'),
  (2, 3, 'What is the speed of light in vacuum (approximately)?', '300,000 km/s'),
  (2, 4, 'Who wrote "Romeo and Juliet"?', 'William Shakespeare'),
  (2, 5, 'What is the hardest natural substance on Earth?', 'Diamond'),
  (3, 1, 'What does CPU stand for in computers?', 'Central Processing Unit'),
  (3, 2, 'In which country would you find the Great Barrier Reef?', 'Australia'),
  (3, 3, 'What is the tallest mammal on Earth?', 'Giraffe'),
  (3, 4, 'How many players are there in a soccer team?', '11'),
  (3, 5, 'What is the currency of Japan?', 'Yen'),
  (4, 1, 'How many sides does a hexagon have?', '6'),
  (4, 2, 'What color is a ruby?', 'Red'),
  (4, 3, 'How many letters are in the English alphabet?', '26'),
  (4, 4, 'What is 5 × 8?', '40'),
  (4, 5, 'What animal says "meow"?', 'Cat');

-- Finally, make yourself the quiz master (Authentication -> Users -> copy your user's UID):
-- insert into admins (user_id) values ('PASTE-YOUR-USER-UID-HERE');
