-- Tour Arcade Quiz: Supabase schema (elimination buzzer quiz).
-- Run in the Supabase dashboard: SQL Editor -> New query -> paste all -> Run.
-- Re-running resets teams, questions, answers and the game. Quiz master accounts (admins) are kept.
--
-- How a game runs:
--   * At least 4 teams join with their codes, then the quiz master starts the game.
--   * Every question: teams race to buzz. The first to buzz types an answer, which is marked
--     automatically (+10 right, -5 wrong or out of time). A miss passes to the next team in buzz
--     order. When everyone who buzzed has missed, or nobody buzzes in time, the answer is shown
--     and the next question follows.
--   * After `questions_per_round` questions, the team with the lowest score for that round is out.
--     Ties go to sudden death: only the tied teams can buzz, and each correct answer makes that
--     team safe, until one team is left to eliminate.
--   * Rounds continue until one team remains: the champion.
-- Or, in Sudden Death mode (mode = 'lives'): every team has 3 lives, a wrong answer or running out
-- of time costs one, and a team with none left is out. The last two play a faster final.
-- Picture questions marked "reveal" start blurred and clear over 15 seconds: a right answer is
-- worth 20 at the start, falling to 10 once the picture is clear.
-- Deadlines are enforced by tick(), which every open screen calls when a countdown hits zero.

create extension if not exists fuzzystrmatch with schema extensions;

drop table if exists buzzes, answers, game_session, players, team_codes, questions, teams cascade;
drop function if exists submit_answer(bigint, text, text), buzz(bigint, text), join_team(text),
  assert_team(bigint, text), _fail(bigint, text);
drop function if exists mark_answer(boolean), set_timer(text), round_seconds(int),
  game_session_sync(), questions_touch_session() cascade;

-- ---------------------------------------------------------------- tables

-- Users (from Supabase Auth) allowed to run the quiz. Kept when this file is re-run.
create table if not exists admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table teams (
  id            bigint generated always as identity primary key,
  name          text not null check (length(trim(name)) between 1 and 60),
  score         int  not null default 0,  -- whole game
  round_score   int  not null default 0,  -- this round; the lowest is eliminated
  -- waiting: may buzz | buzzed: in the queue | answering: has the turn | failed: missed this question
  -- safe: sitting out sudden death | out: eliminated or not playing
  status        text not null default 'waiting'
                check (status in ('waiting', 'buzzed', 'answering', 'failed', 'safe', 'out')),
  joined_at     timestamptz,              -- first time someone joined with the team's code
  in_game       boolean not null default false,
  eliminated_in int,
  lives         int  not null default 3,  -- Sudden Death mode only
  created_at    timestamptz not null default now()
);

-- Join codes live apart from teams so the public can read teams but never codes.
create table team_codes (
  team_id bigint primary key references teams on delete cascade,
  code    text not null unique check (code = upper(code) and length(code) between 4 and 20)
);

-- Each person playing, with a callsign unique across the whole game. The token is the device's
-- secret key for buzzing and answering; nobody can read it back.
create table players (
  id        bigint generated always as identity primary key,
  team_id   bigint not null references teams on delete cascade,
  callsign  text not null check (callsign ~ '^[A-Za-z0-9][A-Za-z0-9 _-]{0,18}[A-Za-z0-9]$'),
  token     uuid not null,
  joined_at timestamptz not null default now()
);
create unique index players_callsign_unique on players (lower(callsign));

-- One pool of questions, used in order through the whole game. Admins only.
-- Separate accepted answers with |, e.g. 'Leonardo da Vinci|da Vinci'. The first is shown on reveal.
create table questions (
  id         bigint generated always as identity primary key,
  position   int  not null default 0,
  question   text not null check (length(trim(question)) > 0),
  answer     text not null check (length(trim(answer)) > 0),
  media_url  text,  -- optional picture or sound clip, shown to teams with the question
  media_type text check (media_type in ('image', 'audio')),
  reveal     boolean not null default false,  -- Guess the Image: the picture starts blurred and clears
  created_at timestamptz not null default now()
);

-- Exactly one live game. Readable by everyone; it only holds an answer after the reveal.
create table game_session (
  id                  int primary key default 1 check (id = 1),
  phase               text not null default 'lobby'
                      check (phase in ('lobby', 'question', 'reveal', 'round_over', 'no_questions', 'finished')),
  round               int not null default 1,
  question_number     int not null default 0,   -- regular questions asked this round
  questions_per_round int not null default 5 check (questions_per_round between 1 and 50),
  mode                text not null default 'elimination' check (mode in ('elimination', 'lives')),
  final               boolean not null default false,  -- two teams left: the Final Showdown
  q_cursor            int not null default 0,   -- next question in the pool
  sudden_death        bigint[] not null default '{}',  -- tied teams still fighting; empty when none
  current_question_id bigint references questions on delete set null,
  question_text       text,
  question_media_url  text,
  question_media_type text,
  question_started_at timestamptz,
  question_reveal     boolean not null default false,
  active_team         bigint references teams on delete set null,  -- team with the turn
  buzzer_order        bigint[] not null default '{}',
  buzz_callsigns      text[] not null default '{}',  -- who pressed the buzzer, in step with buzzer_order
  buzz_ms             int[] not null default '{}',   -- how fast each buzz came, in step with buzzer_order
  hot_callsign        text,  -- the player with the fastest average buzz so far
  failed_teams        bigint[] not null default '{}',
  buzz_deadline       timestamptz,  -- when buzzing closes if nobody has the turn
  answer_deadline     timestamptz,  -- when the team with the turn runs out of time
  next_at             timestamptz,  -- when the reveal moves on
  revealed_answer     text,
  last_team           bigint references teams on delete set null,
  last_callsign       text,
  last_answer         text,         -- null with last_correct = false means they ran out of time
  last_correct        boolean,
  last_points         int,
  eliminated_team     bigint references teams on delete set null,
  winner              bigint references teams on delete set null,
  updated_at          timestamptz not null default now()
);

-- Every buzz, with how fast it came, for the end-of-game awards.
create table buzzes (
  id         bigint generated always as identity primary key,
  team_id    bigint not null references teams on delete cascade,
  callsign   text not null,
  ms         int not null,  -- milliseconds after the question appeared
  created_at timestamptz not null default now()
);

create table answers (
  id          bigint generated always as identity primary key,
  team_id     bigint not null references teams on delete cascade,
  callsign    text,
  question_id bigint references questions on delete set null,
  answer_text text not null check (length(answer_text) between 1 and 500),
  correct     boolean not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- settings and helpers

create or replace function quiz_seconds(what text) returns int
language sql immutable as $$
  select case what
    when 'buzz'   then 15  -- to buzz in once a question appears
    when 'rebuzz' then 10  -- for the rest to buzz after everyone in the queue missed
    when 'answer' then 20  -- to type an answer
    when 'reveal' then 5   -- showing the answer before the next question
  end;
$$;

-- Like quiz_seconds, but the Sudden Death final between the last two teams is faster.
create or replace function _secs(what text) returns int
language sql stable security definer set search_path = public as $$
  select case when s.mode = 'lives' and s.final and what in ('buzz', 'rebuzz', 'answer')
              then case what when 'answer' then 12 else 8 end
              else quiz_seconds(what) end
    from game_session s where s.id = 1;
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

create or replace function assert_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Only the quiz master can do this'; end if;
end $$;

-- Checks a player's device key and returns the player.
create or replace function assert_player(p_player_id bigint, p_token uuid) returns players
language plpgsql stable security definer set search_path = public as $$
declare p players;
begin
  select * into p from players where id = p_player_id and token = p_token;
  if p.id is null then raise exception 'You are not signed in to a team. Join again with your code.'; end if;
  return p;
end $$;

-- Lowercase, drop a leading "the/a/an", then keep only letters and digits.
create or replace function normalize_answer(t text) returns text
language sql immutable as $$
  select regexp_replace(regexp_replace(lower(trim(coalesce(t, ''))), '^(the|a|an)\s+', ''), '[^a-z0-9]', '', 'g');
$$;

-- True when the typed answer matches any accepted answer. Forgives one typo (two on long
-- answers) for words, never for anything with digits, so 1946 is not 1945.
create or replace function answer_matches(given text, expected text) returns boolean
language plpgsql immutable set search_path = public, extensions as $$
declare g text := normalize_answer(given); alt text; e text;
begin
  if g = '' then return false; end if;
  foreach alt in array string_to_array(coalesce(expected, ''), '|') loop
    e := normalize_answer(alt);
    continue when e = '';
    if g = e then return true; end if;
    if e !~ '[0-9]' and length(e) >= 5
       and levenshtein(g, e) <= (case when length(e) >= 10 then 2 else 1 end) then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- ---------------------------------------------------------------- game engine (internal)

-- Puts up the next question from the pool, or pauses when the pool is used up.
create or replace function _next_question() returns void
language plpgsql security definer set search_path = public as $$
declare s game_session; q questions;
begin
  select * into s from game_session where id = 1 for update;
  select * into q from questions order by position, id offset s.q_cursor limit 1;
  if q.id is null then
    update game_session
       set phase = 'no_questions', current_question_id = null, question_text = null, active_team = null,
           buzz_deadline = null, answer_deadline = null, next_at = null, updated_at = now()
     where id = 1;
    return;
  end if;

  update teams
     set status = case when cardinality(s.sudden_death) > 0 and not (id = any(s.sudden_death))
                       then 'safe' else 'waiting' end
   where in_game and status <> 'out';

  update game_session
     set phase = 'question',
         q_cursor = s.q_cursor + 1,
         question_number = s.question_number + case when cardinality(s.sudden_death) = 0 then 1 else 0 end,
         current_question_id = q.id, question_text = q.question,
         question_media_url = q.media_url, question_media_type = q.media_type, question_started_at = now(),
         question_reveal = q.reveal and q.media_type = 'image' and q.media_url is not null,
         active_team = null, buzzer_order = '{}', buzz_callsigns = '{}', buzz_ms = '{}', failed_teams = '{}',
         buzz_deadline = now() + make_interval(secs => _secs('buzz')),
         answer_deadline = null, next_at = null, revealed_answer = null,
         last_team = null, last_callsign = null, last_answer = null, last_correct = null, last_points = null,
         updated_at = now()
   where id = 1;
end $$;

-- Shows the answer. A sudden-death winner is safe from then on.
create or replace function _reveal(p_winner bigint) returns void
language plpgsql security definer set search_path = public as $$
declare s game_session;
begin
  select * into s from game_session where id = 1 for update;
  update teams set status = 'waiting' where in_game and status in ('buzzed', 'answering', 'failed');
  if p_winner is not null and cardinality(s.sudden_death) > 0 then
    update teams set status = 'safe' where id = p_winner;
  end if;
  update game_session
     set phase = 'reveal', active_team = null, buzz_deadline = null, answer_deadline = null,
         next_at = now() + make_interval(secs => quiz_seconds('reveal')),
         revealed_answer = (select split_part(answer, '|', 1) from questions where id = s.current_question_id),
         sudden_death = case when p_winner is null then s.sudden_death else array_remove(s.sudden_death, p_winner) end,
         updated_at = now()
   where id = 1;
end $$;

-- Hands the turn to the next team in buzz order, reopens buzzing for the rest, or reveals.
create or replace function _promote_next() returns void
language plpgsql security definer set search_path = public as $$
declare s game_session; nxt bigint;
begin
  select * into s from game_session where id = 1 for update;
  select b into nxt from unnest(s.buzzer_order) with ordinality as u(b, n)
   where not (b = any(s.failed_teams)) order by n limit 1;

  if nxt is not null then
    update teams set status = 'answering' where id = nxt;
    update game_session
       set active_team = nxt, answer_deadline = now() + make_interval(secs => _secs('answer')), updated_at = now()
     where id = 1;
  elsif exists (select 1 from teams where in_game and status = 'waiting') then
    update game_session
       set buzz_deadline = now() + make_interval(secs => _secs('rebuzz')), updated_at = now()
     where id = 1;
  else
    perform _reveal(null);
  end if;
end $$;

-- A wrong answer or running out of time: -5 (and a life in Sudden Death mode), then the question moves on.
create or replace function _fail(p_team bigint, p_answer text, p_callsign text) returns void
language plpgsql security definer set search_path = public as $$
declare lives_mode boolean := (select mode = 'lives' from game_session where id = 1); remaining int; survivor bigint;
begin
  update teams
     set score = score - 5, round_score = round_score - 5,
         lives = case when lives_mode then greatest(0, lives - 1) else lives end,
         status = case when lives_mode and lives <= 1 then 'out' else 'failed' end,
         eliminated_in = case when lives_mode and lives <= 1 then 1 else eliminated_in end
   where id = p_team;
  update game_session
     set failed_teams = failed_teams || p_team, active_team = null, answer_deadline = null,
         last_team = p_team, last_callsign = p_callsign, last_answer = p_answer, last_correct = false,
         last_points = -5, updated_at = now()
   where id = 1;

  if lives_mode then
    select count(*), max(id) into remaining, survivor from teams where in_game and status <> 'out';
    if remaining <= 1 then
      update teams set status = 'waiting' where in_game and status <> 'out';
      update game_session
         set phase = 'finished', winner = survivor, eliminated_team = p_team, buzz_deadline = null,
             revealed_answer = (select split_part(answer, '|', 1) from questions where id = current_question_id),
             next_at = null, updated_at = now()
       where id = 1;
      return;
    elsif remaining = 2 then
      update game_session set final = true where id = 1;
    end if;
  end if;
  perform _promote_next();
end $$;

create or replace function _eliminate(p_team bigint) returns void
language plpgsql security definer set search_path = public as $$
declare remaining int; survivor bigint;
begin
  update teams set status = 'out', eliminated_in = (select round from game_session where id = 1) where id = p_team;
  update teams set status = 'waiting' where in_game and status <> 'out';
  select count(*), max(id) into remaining, survivor from teams where in_game and status <> 'out';
  update game_session
     set phase = case when remaining <= 1 then 'finished' else 'round_over' end,
         final = remaining = 2,
         winner = case when remaining = 1 then survivor end,
         eliminated_team = p_team, sudden_death = '{}', active_team = null,
         question_text = null, revealed_answer = null, next_at = null, updated_at = now()
   where id = 1;
end $$;

-- After a reveal: next question, sudden death, or an elimination.
create or replace function _after_reveal() returns void
language plpgsql security definer set search_path = public as $$
declare s game_session; low int; tied bigint[];
begin
  select * into s from game_session where id = 1 for update;

  if s.mode = 'lives' then
    perform _next_question();  -- no rounds: play on until one team is left
  elsif cardinality(s.sudden_death) = 1 then
    perform _eliminate(s.sudden_death[1]);
  elsif cardinality(s.sudden_death) > 1 or s.question_number < s.questions_per_round then
    perform _next_question();
  else
    select min(round_score) into low from teams where in_game and status <> 'out';
    select array_agg(id order by id) into tied from teams where in_game and status <> 'out' and round_score = low;
    if cardinality(tied) = 1 then
      perform _eliminate(tied[1]);
    else
      update game_session set sudden_death = tied where id = 1;
      perform _next_question();
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------- called by every screen

-- Moves the game on when a deadline has passed. Safe to call any time, from anywhere.
create or replace function tick() returns void
language plpgsql security definer set search_path = public as $$
declare s game_session;
begin
  select * into s from game_session where id = 1 for update;
  if s.phase = 'question' then
    if s.active_team is not null and now() > s.answer_deadline then
      perform _fail(s.active_team, null, s.buzz_callsigns[array_position(s.buzzer_order, s.active_team)]);
    elsif s.active_team is null and now() > s.buzz_deadline then
      perform _reveal(null);
    end if;
  elsif s.phase = 'reveal' and now() >= s.next_at then
    perform _after_reveal();
  end if;
end $$;

-- ---------------------------------------------------------------- team functions

-- Joins a team with its code under a callsign. The same device (same token) can rejoin with its
-- callsign; anyone else gets "taken". Returns the team and the player.
create or replace function join_team(p_code text, p_callsign text, p_token uuid)
returns table (team_id bigint, team_name text, player_id bigint, callsign text)
language plpgsql security definer set search_path = public as $$
declare t teams; p players; cs text := regexp_replace(trim(coalesce(p_callsign, '')), '\s+', ' ', 'g');
begin
  select teams.* into t from teams join team_codes c on c.team_id = teams.id where c.code = upper(trim(p_code));
  if t.id is null then raise exception 'No team uses that code. Check it with your quiz master.'; end if;
  if cs !~ '^[A-Za-z0-9][A-Za-z0-9 _-]{0,18}[A-Za-z0-9]$' then
    raise exception 'Callsigns are 2 to 20 letters or numbers (spaces, - and _ allowed inside).';
  end if;

  select * into p from players where lower(players.callsign) = lower(cs);
  if p.id is null then
    -- Stops one leaked code from flooding a team (and the scoreboard) with fake players.
    if (select count(*) from players where players.team_id = t.id) >= 8 then
      raise exception 'This team is full (8 players). Ask your quiz master.';
    end if;
    insert into players (team_id, callsign, token) values (t.id, cs, p_token) returning * into p;
  elsif p.token <> p_token or p.team_id <> t.id then
    raise exception 'The callsign "%" is taken. Pick another one.', p.callsign;
  end if;

  update teams set joined_at = coalesce(joined_at, now()) where id = t.id;
  return query select t.id, t.name, p.id, p.callsign;
end $$;

create or replace function buzz(p_player_id bigint, p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me players := assert_player(p_player_id, p_token); s game_session; ms int;
begin
  select * into s from game_session where id = 1 for update;  -- one buzz at a time: first wins
  if s.phase <> 'question' then raise exception 'There is no question to buzz on right now'; end if;
  if s.active_team is null and now() > s.buzz_deadline then raise exception 'Buzzing has closed for this question'; end if;
  -- Team already buzzed, missed, is sitting out sudden death or is eliminated: nothing to do.
  if not exists (select 1 from teams where id = me.team_id and in_game and status = 'waiting') then return; end if;
  ms := greatest(0, extract(epoch from now() - s.question_started_at) * 1000)::int;
  insert into buzzes (team_id, callsign, ms) values (me.team_id, me.callsign, ms);
  update game_session
     set buzz_ms = s.buzz_ms || ms,
         hot_callsign = (select b.callsign from buzzes b group by b.callsign order by avg(b.ms), b.callsign limit 1)
   where id = 1;

  if s.active_team is null then
    update teams set status = 'answering' where id = me.team_id;
    update game_session
       set buzzer_order = s.buzzer_order || me.team_id, buzz_callsigns = s.buzz_callsigns || me.callsign,
           active_team = me.team_id,
           answer_deadline = now() + make_interval(secs => _secs('answer')), updated_at = now()
     where id = 1;
  else
    update teams set status = 'buzzed' where id = me.team_id;
    update game_session
       set buzzer_order = s.buzzer_order || me.team_id, buzz_callsigns = s.buzz_callsigns || me.callsign,
           updated_at = now()
     where id = 1;
  end if;
end $$;

-- Any player on the team with the turn can answer. Marks it automatically and returns whether it was right.
create or replace function submit_answer(p_player_id bigint, p_token uuid, p_answer text) returns boolean
language plpgsql security definer set search_path = public as $$
declare me players := assert_player(p_player_id, p_token); s game_session;
  given text := left(trim(coalesce(p_answer, '')), 500); ok boolean; pts int := 10;
begin
  select * into s from game_session where id = 1 for update;
  if s.phase <> 'question' or s.active_team is distinct from me.team_id then
    raise exception 'It is not your turn to answer';
  end if;
  if given = '' then raise exception 'Type an answer first'; end if;
  if now() > s.answer_deadline then
    perform _fail(me.team_id, null, me.callsign);
    return false;
  end if;

  ok := answer_matches(given, (select answer from questions where id = s.current_question_id));
  insert into answers (team_id, callsign, question_id, answer_text, correct)
    values (me.team_id, me.callsign, s.current_question_id, given, ok);
  if ok then
    -- Guess the Image: 20 points while the picture is still blurred, down to 10 once it is clear (15s).
    if s.question_reveal then
      pts := 10 + greatest(0, ceil(10 * (1 - extract(epoch from now() - s.question_started_at) / 15)))::int;
    end if;
    update teams set score = score + pts, round_score = round_score + pts where id = me.team_id;
    update game_session
       set last_team = me.team_id, last_callsign = me.callsign, last_answer = given, last_correct = true, last_points = pts
     where id = 1;
    perform _reveal(me.team_id);
  else
    perform _fail(me.team_id, given, me.callsign);
  end if;
  return ok;
end $$;

-- ---------------------------------------------------------------- quiz master functions

create or replace function start_game() returns void
language plpgsql security definer set search_path = public as $$
declare joined int;
begin
  perform assert_admin();
  if (select phase from game_session where id = 1) <> 'lobby' then
    raise exception 'The quiz has already started. Reset it to start again.';
  end if;
  select count(*) into joined from teams where joined_at is not null;
  if joined < 4 then
    raise exception 'At least 4 teams must join before the quiz can start (% joined so far)', joined;
  end if;

  delete from answers where true;
  delete from buzzes where true;
  update teams
     set in_game = joined_at is not null,
         status = case when joined_at is not null then 'waiting' else 'out' end,
         score = 0, round_score = 0, eliminated_in = null, lives = 3
   where true;
  update game_session
     set round = 1, question_number = 0, q_cursor = 0, sudden_death = '{}', eliminated_team = null, winner = null,
         final = joined = 2, hot_callsign = null
   where id = 1;
  perform _next_question();
end $$;

create or replace function start_next_round() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  if (select phase from game_session where id = 1) <> 'round_over' then
    raise exception 'Finish the current round first';
  end if;
  update teams set round_score = 0 where in_game;
  update game_session set round = round + 1, question_number = 0, eliminated_team = null where id = 1;
  perform _next_question();
end $$;

-- After adding questions when the pool ran out.
create or replace function continue_game() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  if (select phase from game_session where id = 1) <> 'no_questions' then
    raise exception 'The game is not waiting for questions';
  end if;
  perform _next_question();
end $$;

-- Reveals the current question without points, e.g. when it was badly worded.
create or replace function skip_question() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  if (select phase from game_session where id = 1) <> 'question' then
    raise exception 'There is no question to skip';
  end if;
  perform _reveal(null);
end $$;

-- 'elimination' (lowest score each round is out) or 'lives' (Sudden Death: 3 lives each).
create or replace function set_mode(p_mode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  if (select phase from game_session where id = 1) <> 'lobby' then
    raise exception 'Change the mode in the lobby, before the game starts';
  end if;
  update game_session set mode = p_mode, updated_at = now() where id = 1;
end $$;

create or replace function set_questions_per_round(p_count int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update game_session set questions_per_round = p_count, updated_at = now() where id = 1;
end $$;

-- Manual correction, e.g. an answer the automatic marking got wrong. Counts for this round too.
create or replace function adjust_score(p_team_id bigint, p_delta int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  update teams set score = score + p_delta, round_score = round_score + p_delta where id = p_team_id;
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

-- Back to the lobby. Teams stay joined, so the same teams can play again straight away.
create or replace function reset_game() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform assert_admin();
  delete from answers where true;
  delete from buzzes where true;
  update teams set score = 0, round_score = 0, status = 'waiting', in_game = false, eliminated_in = null, lives = 3 where true;
  update game_session
     set phase = 'lobby', round = 1, question_number = 0, q_cursor = 0, sudden_death = '{}',
         current_question_id = null, question_text = null, active_team = null, buzzer_order = '{}',
         buzz_callsigns = '{}', buzz_ms = '{}', failed_teams = '{}', buzz_deadline = null, answer_deadline = null,
         final = false, hot_callsign = null, question_reveal = false, last_points = null,
         next_at = null, revealed_answer = null, last_team = null, last_callsign = null,
         question_media_url = null, question_media_type = null, question_started_at = null, last_answer = null, last_correct = null,
         eliminated_team = null, winner = null, updated_at = now()
   where id = 1;
end $$;

-- ---------------------------------------------------------------- awards

-- Player awards for the results screen, once the game is over.
create or replace function game_awards()
returns table (award text, callsign text, team_id bigint, detail text)
language plpgsql stable security definer set search_path = public as $$
begin
  if (select phase from game_session where id = 1) <> 'finished' then return; end if;
  return query
  (select 'MVP'::text, a.callsign, a.team_id, count(*) || ' correct answers'
     from answers a where a.correct and a.callsign is not null
    group by a.callsign, a.team_id order by count(*) desc, min(a.created_at) limit 1)
  union all
  (select 'Fastest Finger', b.callsign, b.team_id, round(avg(b.ms) / 1000.0, 1) || 's average buzz'
     from buzzes b group by b.callsign, b.team_id order by avg(b.ms), b.callsign limit 1)
  union all
  (select 'Most Daring', a.callsign, a.team_id, count(*) || ' wrong answers and still buzzing'
     from answers a where not a.correct and a.callsign is not null
    group by a.callsign, a.team_id order by count(*) desc, min(a.created_at) limit 1);
end $$;

-- ---------------------------------------------------------------- access rules

alter table admins       enable row level security;
alter table teams        enable row level security;
alter table team_codes   enable row level security;
alter table players      enable row level security;
alter table questions    enable row level security;
alter table game_session enable row level security;
alter table answers      enable row level security;
alter table buzzes       enable row level security;

drop policy if exists "admins see themselves" on admins;
create policy "admins see themselves" on admins for select using (user_id = auth.uid());

create policy "anyone reads teams"      on teams for select using (true);
create policy "admins manage teams"     on teams for all using (is_admin()) with check (is_admin());
create policy "admins manage codes"     on team_codes for all using (is_admin()) with check (is_admin());
create policy "anyone reads players"    on players for select using (true);
create policy "admins remove players"   on players for delete using (is_admin());
create policy "admins manage questions" on questions for all using (is_admin()) with check (is_admin());
create policy "anyone reads the game"   on game_session for select using (true);
create policy "admins read answers"     on answers for select using (is_admin());

-- Newer Supabase projects don't grant table access to the API roles automatically.
-- These grants open the tables to the API; the policies above still decide which rows.
-- The game itself only changes through the functions below.
grant usage on schema public to anon, authenticated;
grant select on teams, game_session to anon, authenticated;
grant select on admins to authenticated;
grant select (id, team_id, callsign, joined_at) on players to anon, authenticated;  -- never the token
grant delete on players to authenticated;
grant select, insert, update, delete on teams, team_codes, questions to authenticated;
grant select on answers to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function is_admin() to anon, authenticated;
grant execute on function join_team(text, text, uuid), buzz(bigint, uuid), submit_answer(bigint, uuid, text), tick(),
  game_awards()
  to anon, authenticated;
grant execute on function start_game(), start_next_round(), continue_game(), skip_question(),
  set_questions_per_round(int), set_mode(text), adjust_score(bigint, int), create_team(text, text), reset_game()
  to authenticated;

-- Picture and sound clips for questions. Public to view (file names are random), only quiz masters upload.
-- Only pictures and audio up to 10 MB: no web pages or scripts can be stored and served from it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('question-media', 'question-media', true, 10485760,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif',
              'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "quiz masters add question media" on storage.objects;
drop policy if exists "quiz masters change question media" on storage.objects;
drop policy if exists "quiz masters remove question media" on storage.objects;
create policy "quiz masters add question media" on storage.objects for insert to authenticated
  with check (bucket_id = 'question-media' and public.is_admin());
create policy "quiz masters change question media" on storage.objects for update to authenticated
  using (bucket_id = 'question-media' and public.is_admin());
create policy "quiz masters remove question media" on storage.objects for delete to authenticated
  using (bucket_id = 'question-media' and public.is_admin());

-- ---------------------------------------------------------------- realtime

alter table game_session replica identity full;
alter table teams        replica identity full;
alter table players      replica identity full;
do $$ begin
  alter publication supabase_realtime add table game_session, teams, players, answers;
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------- starting data

insert into game_session (id) values (1);

insert into questions (position, question, answer) values
  ( 1, 'In GTA San Andreas, what is CJ''s real first name?', 'Carl'),
  ( 2, 'Which blind Triad leader runs the Four Dragons Casino in GTA San Andreas?', 'Wu Zi Mu|Woozie'),
  ( 3, 'In God of War (2018), what is the name of Kratos''s son?', 'Atreus'),
  ( 4, 'What breed of dog is Chop, Franklin''s dog in GTA V?', 'Rottweiler'),
  ( 5, 'Which chess move lets a pawn capture an enemy pawn that has just moved two squares past it?', 'En passant'),
  ( 6, 'Which Free Fire character is based on Cristiano Ronaldo?', 'Chrono'),
  ( 7, 'Which studio developed Call of Duty: Mobile?', 'TiMi Studios|TiMi|TiMi Studio Group'),
  ( 8, 'Name either of the two men who shared the highest overall rating (91) when EA Sports FC 26 launched.', 'Salah|Mohamed Salah|Mbappe|Mbappé|Kylian Mbappe|Kylian Mbappé'),
  ( 9, 'In God of War (2018), what is the name of the talking head who travels with Kratos and his son?', 'Mimir'),
  (10, 'Which world chess champion lost a match to IBM''s Deep Blue in 1997?', 'Kasparov|Garry Kasparov'),
  (11, 'What is the name of the battle royale map that launched with Call of Duty: Mobile?', 'Isolated'),
  (12, 'In GTA San Andreas, which fast-food chain is Big Smoke''s famous "two number 9s" order from?', 'Cluckin'' Bell|Cluckin Bell|Clucking Bell'),
  (13, 'Which Free Fire character is based on a real Brazilian DJ?', 'Alok|DJ Alok'),
  (14, 'In GTA V, what is the surname of Michael''s psychiatrist?', 'Friedlander|Dr Friedlander|Isiah Friedlander'),
  (15, 'Who is the cover star of the Standard Edition of EA Sports FC 27?', 'Mbappe|Mbappé|Kylian Mbappe|Kylian Mbappé'),
  (16, 'How many different first moves can White make at the start of a chess game?', '20|twenty'),
  (17, 'In God of War (2018), what is the name of Kratos''s late wife, whose ashes they carry?', 'Faye|Laufey'),
  (18, 'What is the real name of the Task Force 141 operator known as Ghost?', 'Simon Riley|Simon|Riley'),
  (19, 'In what year is GTA San Andreas set?', '1992'),
  (20, 'How many players drop into a standard Free Fire battle royale match?', '50|fifty'),
  (21, 'What is the name of the fictional social network in GTA V?', 'Lifeinvader|Life Invader'),
  (22, 'What chess term describes a position where any move you make will worsen your position?', 'Zugzwang'),
  (23, 'Which god is the main antagonist of God of War Ragnarök?', 'Odin'),
  (24, 'Which Barcelona midfielder shared the top women''s rating (91) in FC 26 with Alexia Putellas?', 'Bonmati|Bonmatí|Aitana Bonmati|Aitana Bonmatí'),
  (25, 'What is the premium currency in Call of Duty: Mobile called?', 'CP|COD Points|Call of Duty Points'),
  (26, 'Which corrupt C.R.A.S.H. officer in GTA San Andreas was voiced by Samuel L. Jackson?', 'Tenpenny|Frank Tenpenny|Officer Tenpenny'),
  (27, 'Which studio originally developed Free Fire?', '111 Dots Studio|111 Dots Studios|111 Dots|111dots'),
  (28, 'What is the final heist of GTA V''s story called?', 'The Big Score|Big Score'),
  (29, 'Who became the youngest undisputed world chess champion in December 2024?', 'Gukesh|D Gukesh|Gukesh D|Gukesh Dommaraju|Dommaraju Gukesh'),
  (30, 'Which studio develops the God of War series?', 'Santa Monica Studio|Santa Monica|Sony Santa Monica'),
  (31, 'In Elden Ring, which demigod rules Stormveil Castle?', 'Godrick|Godrick the Grafted'),
  (32, 'In which year was Call of Duty: Mobile released worldwide?', '2019'),
  (33, 'In GTA San Andreas, which rapper steals Madd Dogg''s rhyme book?', 'OG Loc|Jeffrey|Jeffrey Cross'),
  (34, 'EA Sports FC replaced which long-running football game series?', 'FIFA'),
  (35, 'What is the name of the axe Kratos wields in God of War (2018)?', 'Leviathan Axe|Leviathan'),
  (36, 'What is the name of Free Fire''s original battle royale map?', 'Bermuda'),
  (37, 'What is the fastest possible checkmate in chess called?', 'Fool''s Mate|Fools Mate|Fool Mate'),
  (38, 'Who is the main playable character of Red Dead Redemption 2?', 'Arthur Morgan|Arthur'),
  (39, 'Which GTA V protagonist is a former bank robber living under witness protection?', 'Michael|Michael De Santa|Michael Townley'),
  (40, 'Which classic Call of Duty map, a nuclear test town full of mannequins, is in Call of Duty: Mobile?', 'Nuketown|Nuke Town'),
  (41, 'What is the name of PUBG''s original 8x8 km island map?', 'Erangel'),
  (42, 'After the death of his family, Kratos became known as the Ghost of where?', 'Sparta|The Ghost of Sparta|Ghost of Sparta'),
  (43, 'Which chess opening starts 1.e4 c5?', 'Sicilian|Sicilian Defence|Sicilian Defense'),
  (44, 'Which purple-wearing gang are the main rivals of the Grove Street Families?', 'Ballas'),
  (45, 'What is the name of the higher-graphics version of Free Fire released in 2021?', 'Free Fire MAX|FF MAX|MAX'),
  (46, 'In chess notation, which letter stands for the knight?', 'N'),
  (47, 'In which year was GTA V first released?', '2013'),
  (48, 'In Minecraft, what item do you throw to find a stronghold?', 'Eye of Ender|Eyes of Ender|Ender Eye'),
  (49, 'In EA Sports FC, what does UT stand for in the most popular online mode?', 'Ultimate Team'),
  (50, 'In God of War (2018), what name did the giants give Atreus?', 'Loki'),
  (51, 'What is Captain Price''s first name in Call of Duty?', 'John|John Price'),
  (52, 'What was Fortnite''s original co-op PvE mode called?', 'Save the World'),
  (53, 'Which city in GTA San Andreas is based on Las Vegas?', 'Las Venturas'),
  (54, 'In Valorant, what is the bomb that attackers plant called?', 'Spike|The Spike'),
  (55, 'In GTA V, what is the name of the bank vault robbed in the final heist?', 'Union Depository'),
  (56, 'Which company publishes Free Fire?', 'Garena'),
  (57, 'What do you call a draw where the player to move has no legal moves but is not in check?', 'Stalemate'),
  (58, 'Which company developed Elden Ring?', 'FromSoftware|From Software'),
  (59, 'In the Greek-era God of War games, which weapons are chained to Kratos''s arms?', 'Blades of Chaos|Chaos Blades'),
  (60, 'On which day of September 2026 did EA Sports FC 27 launch worldwide?', '25|25th|September 25|September 25th|25 September|25th September');

-- First time only: make yourself the quiz master (re-running this file keeps quiz masters).
-- insert into admins (user_id) select id from auth.users where email = 'your-email@example.com';
