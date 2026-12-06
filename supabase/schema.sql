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
insert into storage.buckets (id, name, public) values ('question-media', 'question-media', true)
on conflict (id) do update set public = true;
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
  ( 1, 'What is the name of the plumber hero of Nintendo''s Super Mario series?', 'Mario'),
  ( 2, 'Which company makes the PlayStation?', 'Sony'),
  ( 3, 'In Minecraft, which green creature explodes when it gets close to you?', 'Creeper'),
  ( 4, 'What colour is Sonic the Hedgehog?', 'Blue'),
  ( 5, 'Which company created the Xbox?', 'Microsoft'),
  ( 6, 'In Pac-Man, what are the four enemies chasing you?', 'Ghosts|Ghost'),
  ( 7, 'What is the best-selling video game of all time?', 'Minecraft'),
  ( 8, 'In which game do players jump out of a Battle Bus?', 'Fortnite'),
  ( 9, 'What is the name of Mario''s brother?', 'Luigi'),
  (10, 'Which yellow Electric-type Pokémon is Ash''s partner?', 'Pikachu'),
  (11, 'In what year was the original PlayStation released in Japan?', '1994'),
  (12, 'In Tetris, how many blocks make up each piece?', '4|four'),
  (13, 'Which game series stars the soldier Master Chief?', 'Halo'),
  (14, 'What is the name of the green-clad hero of The Legend of Zelda?', 'Link'),
  (15, 'Which Nintendo console from 2017 can be played both docked to a TV and handheld?', 'Nintendo Switch|Switch'),
  (16, 'In Among Us, what are the players secretly eliminating the crew called?', 'Impostor|Impostors|Imposter|Imposters'),
  (17, 'What is the name of Mario''s green dinosaur companion?', 'Yoshi'),
  (18, 'Which fictional city is Grand Theft Auto V set in?', 'Los Santos'),
  (19, 'Which company developed Fortnite?', 'Epic Games|Epic'),
  (20, 'What is the name of the spiky, fire-breathing king who is Mario''s main enemy?', 'Bowser'),
  (21, 'In gaming, what does NPC stand for?', 'Non-player character|Non-playable character|Non player character'),
  (22, 'In gaming, what does FPS stand for as a type of game?', 'First-person shooter|First person shooter'),
  (23, 'What is the name of Sonic''s two-tailed fox friend?', 'Tails'),
  (24, 'Name a Pokémon type that is super effective against Water types.', 'Electric|Grass'),
  (25, 'In Minecraft, which block do you need to build a Nether portal?', 'Obsidian'),
  (26, 'Which company publishes the Call of Duty series?', 'Activision|Activision Blizzard'),
  (27, 'In Pac-Man, what do you eat to make the ghosts turn blue?', 'Power pellet|Power pellets|Power pill|Energizer'),
  (28, 'What is the name of the Spartan warrior hero of the God of War series?', 'Kratos'),
  (29, 'Which game series features the stealth soldier Solid Snake?', 'Metal Gear|Metal Gear Solid'),
  (30, 'Which battle royale game is famous for its island map Erangel?', 'PUBG|PlayerUnknown''s Battlegrounds|Battlegrounds'),
  (31, 'In Angry Birds, which animals are the birds attacking?', 'Pigs|Pig'),
  (32, 'What is the in-game currency of Fortnite called?', 'V-Bucks|VBucks'),
  (33, 'Which Nintendo home console launched in North America in 1985?', 'NES|Nintendo Entertainment System'),
  (34, 'In Super Mario, which item makes Mario grow bigger?', 'Mushroom|Super Mushroom'),
  (35, 'Which game series stars the adventurer Lara Croft?', 'Tomb Raider'),
  (36, 'Which Pokémon is number 1 in the National Pokédex?', 'Bulbasaur'),
  (37, 'Which company makes the Grand Theft Auto games?', 'Rockstar Games|Rockstar'),
  (38, 'What is the first name of the bounty hunter heroine of the Metroid series?', 'Samus|Samus Aran'),
  (39, 'Which Nintendo series has you living in a village with Tom Nook?', 'Animal Crossing'),
  (40, 'What colour is the ghost Blinky in Pac-Man?', 'Red'),
  (41, 'What is the name of Valve''s PC game store and launcher?', 'Steam'),
  (42, 'In Mario Kart, which item hunts down the racer in first place?', 'Blue shell|Spiny shell|Blue spiny shell'),
  (43, 'What is the name of the princess Mario usually rescues?', 'Peach|Princess Peach'),
  (44, 'Which company created Sonic the Hedgehog?', 'Sega'),
  (45, 'In gaming, what does RPG stand for?', 'Role-playing game|Role playing game'),
  (46, 'Which 2016 mobile game had players catching creatures out in the real world using GPS?', 'Pokémon Go|Pokemon Go'),
  (47, 'What is the name of the main villain of The Legend of Zelda who wants the Triforce?', 'Ganon|Ganondorf'),
  (48, 'What is the name of the pink, round Nintendo hero who swallows enemies to copy their powers?', 'Kirby'),
  (49, 'Which company made the Game Boy?', 'Nintendo'),
  (50, 'In Minecraft, which dimension is home to the Ender Dragon?', 'The End|End'),
  (51, 'Which esports game has teams of five trying to destroy the enemy Nexus?', 'League of Legends|LoL|League'),
  (52, 'What do players usually type at the end of a match, short for "good game"?', 'GG'),
  (53, 'Which game series features the Covenant and the ring-shaped worlds?', 'Halo'),
  (54, 'In the Street Fighter series, which character shouts "Hadouken" and wears a white gi with a red headband?', 'Ryu');

-- First time only: make yourself the quiz master (re-running this file keeps quiz masters).
-- insert into admins (user_id) select id from auth.users where email = 'your-email@example.com';
