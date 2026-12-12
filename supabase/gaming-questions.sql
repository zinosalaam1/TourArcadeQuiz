-- Replaces every question with the gaming set. Teams, codes and quiz master logins are kept.
-- Run in Supabase: SQL Editor -> New query -> paste all -> Run. Do it while the game is in the lobby
-- (or click Reset game afterwards), because the game walks the questions in order.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'questions' and column_name = 'round') then
    raise exception 'This database still has the old quiz. Run supabase/schema.sql instead: it sets up the new game and already includes these questions.';
  end if;
end $$;

delete from answers where true;
delete from questions where true;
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
