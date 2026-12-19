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
  ( 1, 'In GTA San Andreas, which Grove Street member secretly betrays CJ alongside Big Smoke?', 'Ryder|Lance Wilson|Lance'),
  ( 2, 'In GTA San Andreas, what is the name of CJ''s sister?', 'Kendl|Kendl Johnson'),
  ( 3, 'In God of War Ragnarok, name either of the dwarf brothers who forge Kratos''s weapons.', 'Brok|Sindri'),
  ( 4, 'In GTA V, what is the name of Trevor''s business?', 'Trevor Philips Enterprises|Trevor Philips Industries|TP Enterprises|TPI'),
  ( 5, 'Which special chess move lets the king and a rook move in the same turn?', 'Castling|Castle'),
  ( 6, 'Which Free Fire character has the Dash ability that boosts sprinting speed?', 'Kelly'),
  ( 7, 'Which company publishes the Call of Duty series?', 'Activision|Activision Blizzard'),
  ( 8, 'In EA Sports FC Ultimate Team, what does TOTY stand for?', 'Team of the Year'),
  ( 9, 'What is the name of the World Serpent in God of War (2018)?', 'Jormungandr|Jörmungandr|World Serpent'),
  (10, 'Which Norwegian held the world chess title from 2013 to 2023?', 'Carlsen|Magnus Carlsen|Magnus'),
  (11, 'What is the first name of Mason, the hero of Call of Duty: Black Ops?', 'Alex|Alex Mason'),
  (12, 'In GTA San Andreas, what is Sweet''s real first name?', 'Sean|Sean Johnson'),
  (13, 'Which desert battle royale map was added to Free Fire in 2019?', 'Kalahari'),
  (14, 'In GTA V, what is Lamar''s surname?', 'Davis|Lamar Davis'),
  (15, 'Which club does Jude Bellingham, cover star of FC 27''s Ultimate Edition, play for?', 'Real Madrid|Madrid'),
  (16, 'Which chess rule allows a draw after 50 moves by each side with no capture or pawn move?', 'Fifty-move rule|50-move rule|Fifty move|50 move rule'),
  (17, 'In God of War Ragnarok, what is the name of Thor''s daughter?', 'Thrud|Þrúðr'),
  (18, 'What is the surname of Soap, the Task Force 141 operator in Call of Duty?', 'MacTavish|John MacTavish|Mactavish'),
  (19, 'In GTA San Andreas, which city is CJ''s home, based on Los Angeles?', 'Los Santos'),
  (20, 'What is the premium currency bought with real money in Free Fire?', 'Diamonds|Diamond'),
  (21, 'In GTA V, in which county is Trevor''s trailer at Sandy Shores?', 'Blaine County|Blaine'),
  (22, 'What is it called when a pawn reaches the far side of the board and becomes another piece?', 'Promotion|Pawn promotion|Promoting'),
  (23, 'In God of War Ragnarok, what is the name of Freya''s twin brother?', 'Freyr|Frey'),
  (24, 'Which EA studio in Canada makes EA Sports FC?', 'EA Vancouver|Vancouver|EA Canada'),
  (25, 'Which Call of Duty mode has teams plant or defuse a bomb with no respawns?', 'Search and Destroy|SnD|S and D|S&D'),
  (26, 'In GTA San Andreas, what is the name of the hippie who keeps dragging CJ into trouble?', 'The Truth|Truth'),
  (27, 'In which country is Garena, the publisher of Free Fire, based?', 'Singapore'),
  (28, 'What is the first heist Michael and Franklin pull off in GTA V?', 'The Jewel Store Job|Jewel Store Job|Jewel Store|Vangelico'),
  (29, 'Which American beat Boris Spassky for the world chess title in 1972?', 'Fischer|Bobby Fischer'),
  (30, 'In the Greek God of War games, which god is Kratos''s father?', 'Zeus'),
  (31, 'In Elden Ring, what is the name of the spectral steed you ride?', 'Torrent'),
  (32, 'Which Call of Duty game includes the controversial airport mission "No Russian"?', 'Modern Warfare 2|MW2|Modern Warfare II|Call of Duty Modern Warfare 2'),
  (33, 'Which yellow-wearing gang are enemies of Grove Street in GTA San Andreas?', 'Vagos|Los Santos Vagos'),
  (34, 'Which striker was the cover star of the first EA Sports FC game, FC 24?', 'Haaland|Erling Haaland'),
  (35, 'What was the name of Kratos''s daughter in the Greek-era God of War games?', 'Calliope'),
  (36, 'What is Free Fire''s 4v4 round-based mode called?', 'Clash Squad'),
  (37, 'Which Chinese player became world chess champion in 2023?', 'Ding Liren|Ding|Liren'),
  (38, 'Who leads the gang in Red Dead Redemption 2?', 'Dutch|Dutch van der Linde|Van der Linde'),
  (39, 'In GTA V, what is Franklin''s surname?', 'Clinton|Franklin Clinton'),
  (40, 'Which tiny Call of Duty 4 map is a yard of shipping containers?', 'Shipment'),
  (41, 'What phrase appears on screen when you win a PUBG match?', 'Winner Winner Chicken Dinner|Chicken Dinner'),
  (42, 'What new weapon does Kratos get in God of War Ragnarok, forged from Odin''s ring?', 'Draupnir Spear|Draupnir|Spear'),
  (43, 'Which chess opening starts 1.d4 d5 2.c4?', 'Queen''s Gambit|Queens Gambit'),
  (44, 'In GTA San Andreas, what is the name of Tenpenny''s crooked partner?', 'Pulaski|Eddie Pulaski'),
  (45, 'In which year did India ban Free Fire?', '2022'),
  (46, 'In chess notation, what does O-O-O mean?', 'Queenside castling|Castling queenside|Long castling|Queenside castle|Castle queenside'),
  (47, 'In which year was GTA San Andreas first released?', '2004'),
  (48, 'In Minecraft, what must you give Piglins to trade with them?', 'Gold|Gold Ingot|Gold Ingots|Gold bars'),
  (49, 'In EA Sports FC Ultimate Team, what does SBC stand for?', 'Squad Building Challenge|Squad Building Challenges'),
  (50, 'In God of War (2018), what is the name of the wolf Atreus later raises in Ragnarok?', 'Fenrir'),
  (51, 'Which Russian terrorist is the main villain of the original Modern Warfare 2?', 'Makarov|Vladimir Makarov'),
  (52, 'In Fortnite, what is the flying vehicle players jump out of at the start of a match?', 'Battle Bus'),
  (53, 'Which GTA San Andreas city is based on San Francisco?', 'San Fierro'),
  (54, 'In Valorant, what is the in-match money used to buy weapons called?', 'Creds|Credits'),
  (55, 'In GTA V, what is the name of Michael''s son?', 'Jimmy|James|Jimmy De Santa'),
  (56, 'In which year was Free Fire first released?', '2017'),
  (57, 'In chess, what is it called when one piece attacks two enemy pieces at once?', 'Fork|Double attack'),
  (58, 'Which Game of Thrones author helped create the world of Elden Ring?', 'George R R Martin|George RR Martin|George Martin|GRRM|Martin'),
  (59, 'What colour is Kratos''s tattoo?', 'Red'),
  (60, 'In EA Sports FC, what does POTM stand for?', 'Player of the Month');
