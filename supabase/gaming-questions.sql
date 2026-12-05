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
