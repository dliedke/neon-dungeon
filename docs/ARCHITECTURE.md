# Architecture

How Neon Dungeon works inside. For conventions and the deploy routine see [AGENTS.md](../AGENTS.md). For step-by-step recipes see [CONTENT.md](CONTENT.md).

## Big picture

- A single page (`index.html`) holds all HUD and menu markup. The 3D scene renders into `<canvas id="game">` beneath it.
- `index.html` has an importmap that maps `three` to `vendor/three/`. Everything else is plain ES modules in `js/`, loaded from `js/main.js`.
- There is no server code. Saves live in localStorage and, optionally, in the player's own Google Drive (`sync.js`).
- Everything is generated in code: maps, 3D models, particles, icons (inline SVG), sound effects and music.

### Module dependencies

Modules import each other freely, including cycles (`combat` ↔ `enemies` ↔ `ui` ↔ `player` …). ES modules allow that as long as no imported binding is used while modules are still evaluating. So:

- Module top level may only define things: constants, tables, functions.
- Calls into other modules happen inside functions that run after `boot()`.
- Tables that need data from other modules are built lazily on first use (e.g. `achList()` in `ach.js`).
- Translated names are fine at top level (`L()` from `i18n.js` has no dependencies).

`music.js` is the only leaf module: it imports nothing and gets the `AudioContext` and an output node as arguments.

## Global state (`state.js`)

`G` is the single shared object. The important fields:

| Field | Meaning |
|---|---|
| `mode` | Current screen. See [Modes](#modes). |
| `t` | Game clock in seconds (only advances while frames run). |
| `scene`, `camera`, `renderer`, `composer`, `bloom` | Three.js objects. |
| `world` | `THREE.Group` holding everything that belongs to the current floor. `clearWorld()` drops it. |
| `dungeon`, `theme`, `floor` | Current map object, biome definition and floor number. |
| `player` | Runtime player entity (position, hp/en, cooldowns `cds[]`, `stats`, `buffs`, model). |
| `char` | The persistent character (what is saved). See [Saves](#saves-and-cloud-sync). |
| `save` | Whole save: `{ v, slots: { [cls]: char }, stats, ach, stash, stashOut, bank }`. `stash` is the shared chest (up to 1000 items, all classes; one flat array, sorted by item level (highest first, any slot) and shown in 10 tabs of 100). `bank` holds the credits stored in the stash as per-device counters `{ [device]: { in, out } }`; the balance is the sum of `in - out` (`bankBalance` in `ui.js`). |
| `settings` | Options (`music`, `sfx`, `track`, `quality`, `shake`, `difficulty`, `abyss` (0–2000, only on Death; clamped on load to `abyssUnlocked()`; both are also stored per character as `c.diff` / `c.abyss`, written by `setDifficulty`/`setAbyss` and applied in `startGame`), `glow`, `sv`). |
| `enemies`, `projectiles`, `pickups`, `turrets`, `timers`, `hazards`, `barriers`, `allies`, `orbiters`, `warps`, `lasers`, `holes`, `storms` | Entity lists, updated each logic tick. |
| `boss`, `bosses`, `final` | Active bosses (2 at a time in the final battle) and final-battle state. |
| `anomaly`, `contract`, `clear` | Per-floor run events (`run.js`). |
| `events` | Active floor puzzles and challenges (`events.js`), one object per event with `kind` and `st`. |
| `lastInput`, `padType`, `isTouch` | Which input method is in use (`kb` / `pad` / `touch`) and which gamepad family. |
| `mouseWorld`, `hoverEnemy`, `camFocus` | Mouse ray on the ground, hovered enemy, camera target. |

`TILE` (`WALL`, `FLOOR`, `OBST`, `PIT`) are the map cell values. `gk(k)` scales emissive intensities above 1 by `GLOW`, so the bloom strength can be tuned globally.

## Boot and the frame loop (`main.js`)

`boot()`:

1. If we're coming back from Google sign-in (`syncReadRedirect`), or the saved login expired, handle that first.
2. `translateDom()` applies the `DICT` to `index.html`. Then `loadSave()` reads localStorage.
3. `initRenderer()` creates the WebGL renderer and `EffectComposer` (RenderPass → UnrealBloomPass → OutputPass), a 38° perspective camera, hemisphere + directional lights. Quality and glow come from settings (`applyQuality`).
4. `initFx`, `initInput(canvas)`, `initUI`, `applyVolumes`.
5. `buildFloor(1, false)` builds an empty floor to show behind the main menu, then `showMenu()` and `frame()`.
6. Hooks: save and pause on tab hide, periodic sync token refresh, `setSyncHooks`, debug handles (`window.__G`, `__classes`, `__dbg`).

`frame()` runs on every `requestAnimationFrame`:

```
dt = min(clock delta, 0.05)
Input.update(dt) → handleGlobalInput() → uiPadUpdate() → updateOrientation() → updateMouseWorld()
if mode is play or dying: logic(dt)
HUD, camera, wall fading (updateWalls), fx, floating texts
render (composer when bloom is on)
Input.endFrame()
```

`logic(dt)` is the game simulation, in this order: `updatePlayer` → flow field (every 0.25 s) → `updateEnemies` → `updateProjectiles` → `updateTurrets` → `updateTimers` → `updateHazards` → `updateBarriers` → `updateBiome` → `updatePowers` → `updateDecoy` → `updatePickups` → `updatePets` → `updateMythic` → `updateRun` → `updateExit`. Medal checks run every 1 s and autosave every 20 s.

Delayed actions use `after(seconds, fn)` from `combat.js`. It runs on game time (paused with the game), unlike `setTimeout`.

### Modes

`G.mode` is one of:

| Mode | Meaning |
|---|---|
| `boot` | Before `boot()` finishes. |
| `menu` | Class select / main menu. |
| `play` | In game. Logic runs. |
| `dying` | Death animation. Logic still runs. |
| `dead` | Death screen. |
| `pause`, `char`, `shop`, `forge`, `implant` | Overlays. Logic is paused. |
| `loading` | Elevator fade between floors. |
| `finale` | True-ending cinematic (`finale.js`). The 3D scene is not rendered. |
| `ending` | Ending screen after the final battle. |

## Floors

### Lifecycle

- `startGame(cls, fresh)` loads or creates the character (`newCharacter`), runs `sanitizeChar`, creates the player and calls `resumeFloor(c)` (back to where the player left off, see below) or else `startFloor(c.floor)`.
- `buildFloor(floor)`:
  1. `clearWorld()`.
  2. `themeFor(floor)` picks the biome. `rollAnomaly(floor)` may roll a floor anomaly.
  3. `generateDungeon(floor)` builds the map. From floor 3, about 25% of non-boss floors are huge (`d.huge`: map ×1.45, decided by the floor seed): `populateFloor` allows more area and a 30% higher enemy cap, adds a chest, and `setupEvents` adds 3 events. `placeFeatures` adds biome tiles and props, then `carveSecret` (`events.js`) may carve a hidden room behind a cracked wall (`d.secret`; `d.hidden` keeps its tiles off the explored map until the wall breaks).
  4. `buildDungeonMeshes` and `buildFeatures` build the meshes. Fog and lights come from `theme.light`; the `dark` anomaly dims them.
  5. `resetMinimap`, `populateFloor` (enemies, chests, shrines, boss, rift, contract, then `setupEvents` for the floor puzzles) and `spawnPets`.
- Every floor is built from a seed (`newSeed` / `seedRandom` in `utils.js`), and each step above reseeds from it, so the same seed always rebuilds the same floor. **Game logic must draw from `rnd`/`rr`/`ri`/`pick`/`chance`/`shuffle` (utils.js); visuals, particles and Three.js stay on `Math.random`.** Never use `sort(() => rnd() - 0.5)` (the number of comparator calls varies) and wrap draws that depend on the player's state in `isolateRandom` (like the shop stock). `G.floorRun` keeps the seed, the initial enemies and statics, and a fingerprint (`floorPrint`).
- Resume: `saveGame` stores `c.here` = `floorSnapshot()` (seed, fingerprint, player position/HP/energy/buffs, HP of each initial enemy, used chests/shrines/rifts, ground loot, explored map as RLE, contract, clear, nest, shop, anomaly, floor events `ev`). `resumeFloor(c)` rebuilds the floor with the same seed, checks the fingerprint and applies the snapshot; if anything doesn't match (old save, generation changed) it returns false and the floor starts fresh. No snapshot on the final floor or while dead.
- `startFloor(floor)` also stores `c.floor` / `c.maxFloor`, places the player at `d.start`, reveals the minimap around it and announces the floor.
- `updateExit` watches the elevator. It stays locked while a boss is alive. Using it calls `nextFloor()`: fade out, `runFloorDone()` (contract and clear rewards), `startFloor(floor + 1)`, heal 25 % HP and give +1 stim if the player has fewer than 3.
- Every `BOSS_EVERY` (2) floors is a boss floor (24 bosses before the final battle). Two of every three give an implant (`implantFloor` in `run.js`, 16 per mode); the third (floors 6, 12, 18…) drops an extra chest from `bossReward`. Boss health and damage follow the floor (`prog = (floor - 3) / 3`, the same curve as when bosses came every 3 floors), with a discount on the first two. `FINAL_FLOOR` (50, `isFinalFloor`) is the final battle: all 7 bosses in waves of 2. Winning leads to `endGame()` → `showEnding()`. When the win was in the last mode (`tier >= MAX_TIER`, Inferno), `endGame()` first awaits `playFinale()` from `finale.js`: a ~58 s 2D-canvas cinematic in the `#finale` overlay (server → elevator through 90 floors → dawn with fireworks → credits). Skip goes through `uiBack` (`'finale'` is first in `PANEL_ORDER`), so Esc, {B} and the button all work. Then `showEnding({ legend: true })` shows the golden "Neon Legend" screen, and `closeFinale()` hides the overlay. `bestTier > MAX_TIER` marks a legend (👑 on the class card).
- After winning, `startTier(tier)` restarts from floor 1 in Nightmare or Inferno (New Game+), keeping level, items and implants. `replayFinal()` replays floor 50.

### Biomes (`dungeon.js` `THEMES`)

`THEMES` is an array of 53 biomes: neon, forest, factory, snow, meadow, sewer, mountain, space, cryo, desert, volcano, data, market, plus 10 "wild" biomes (bones, glass, starswamp, hive, stonesea, armory, titan, ashwinter, uprain, salt) whose rules live in `wilds.js`, and a third wave (aurora, coral, clock, mirrorlake, arcade, mushroom, storm, library, lavafall, garden) in `wilds2.js`, and a fourth wave (candy, junkyard, crystalcave, carnival, springs, jungle, station, tomb, atelier, toybox) in `wilds3.js`, a fifth (disco, casino, beach, web, moon) in `wilds4.js` and a sixth (greenhouse, kitchen, pixel, sky, mansion) in `wilds5.js` (each wave hands unknown keys to the next one). `wilds.js` hands any unknown feature to `placeWild2`, ground effects to `wildGround2`, and calls `buildWilds2` / `updateWilds2`; `wilds2.js` does the same with `placeWild3` / `wildGround3` / `buildWilds3` / `updateWilds3` / `obstStyle3`. The fourth wave is built to be used against enemies: magnets, snapping plants, trains, fire plates, singing crystals and jack-in-the-boxes hurt enemies far more than you, and tall grass (`p.hideT`, read by the aggro check in `updateEnemies`) hides you from distant enemies. Each entry has:

- `id`, `name`, and the colors `a` (main accent), `b` (second accent), `floor`, `wall`, `fog` and optional `cap` (wall tops).
- `layout`: which generator to use.
- `features`: a list of biome feature keys handled in `biomes.js`.
- `hint`: the tip shown on arrival.
- Optional: `light` (otherwise `NEON_LIGHT`), `ground` (floor texture style), `walls: 'natural'` and `wallH`, `natural`, `sky`, and `fauna` (enemy types that spawn more often there).

`themeFor(floor)` uses `data` for the final floor. Otherwise it reads the hand-ordered `FLOOR_THEMES` table (every biome shows up at least once in floors 1–29, mixing tech and wild ones), falling back to `THEMES[(floor - 1) % n]`.

### Map generation

Floors use three shapes (`floorShape(floor)`): the boss floors (even) are the **large dungeon** (`dungL`), and the odd floors alternate the **small dungeon** (`dungS`, floors 1, 5, 9…) and the **open field** (floors 3, 7, 11…). The biome sets the look, features and enemies; the shape picks the generator. On open-field floors, `cave`, `meadow` and `market` biomes keep their own layout and the others use `plaza`.

`generateDungeon(floor)` retries `tryGenerate` until it gets a connected map. Base width is `min(46 + floor * 3, 92)` (+6 for markets); small dungeons use 80% of it (42–70), large dungeons +12 (up to 96). Layouts:

| `layout` | Generator |
|---|---|
| `dungS` / `dungL` | `genDungeon`: big rooms packed close together (walls between them), each linked to its nearest neighbours by wide corridors (3 tiles, 4 in the large one) with extra links so there are loops and few dead ends. The start room sits in a corner and the second room in the opposite one. `d.maze` is `'S'` or `'L'` (it marks dungeon floors). Real rooms come first in `rooms` (start room at index 0); then come virtual corridor stretches (`hall: true`) used to spread enemies, chests and shrines. On small dungeons the biggest room gets `plaza: true`: no pillars, pits, stalls or obstacles, so the big puzzles (lights, prisms, pairs, upload) fit. The exit never goes in a hall. |
| `plaza` | `genPlaza`: big squares and wide streets (open field for the `rooms`, `sewer` and `grid` biomes). |
| `rooms` | `genRooms`: rectangular rooms and corridors. |
| `sewer` | `genRooms` with wide corridors and small rooms. |
| `market` | `genRooms` with 5 big plazas and wide streets. |
| `cave` | `genCave`: cellular-automata caves. |
| `meadow` | `genCave(0.64)`: open fields. |
| `grid` | `genGrid`: data-center blocks. |

**Special layouts** (`SHAPES` in `dungeon.js`) replace the biome's layout on about 70% of open-field floors from floor 3 on (pool `OPEN_SHAPES`) and about 30% of small dungeons from floor 5 on (`DUNG_SHAPES`). Each has a minimum map width (`min`), and boss floors and markets never get one. A theme with `shapes: [...]` always uses one of those (except on boss floors). Every generator returns `{ grid, rooms, pit?, exit?, maze? }` with `rooms[0]` as the start. Shared helpers: `fillRect`, `stroke` (a thick line), `finish` (turns unreachable floor into wall or pit and drops rooms that got cut off) and `treeLinks` (spanning tree plus a few loops). `d.shape = { id, icon, name, tip }` shows in the floor banner, and a toast explains it the first 2 times (`G.save.shapes`). Water layouts take the biome colour from `layoutWater` (lava, sewer, candy, ice).

| shape | Generator |
|---|---|
| `islands` | `genIslands`: round islands on water linked by 3-wide bridges; the biggest are `plaza`. |
| `river` | `genRiver`: rooms on both banks, a winding river with walkable shores and 3–4 bridges. |
| `rings` | `genRings`: concentric rings with gates on alternating sides, four corner rooms, exit in the centre (`maze: 'S'`). |
| `hub` | `genHub`: a central plaza, spokes out to rooms on the rim, some rim links. |
| `serpent` | `genSerpent`: bands of rooms in a zigzag (one long route) with an optional shortcut. |
| `maze` | `genMaze`: 3-wide braided corridors with a few open chambers (`maze: 'S'`). |
| `hall` | `genHalls`: huge halls with a grid of 2×2 wall columns (rooms flagged `cols`, so no pillars), some with a free square in the middle. |

`TILE.PIT` tiles never become wall meshes; how they look comes from `d.pitStyle` (`water`, `chasm` or `void`).

The map object is `d = { W, H, grid: Uint8Array, rooms, floor, layout, start, exitRoom, exit, props, meshes }`. `biomes.js` adds `d.feat` (a `FEAT` value per tile: sludge, ice, conveyors, thorns, radiation, lava, snow, plus decorative obstacles 9+; the wild biomes add 15+: marrow, glass, shards, resin, veins, embers, gravity craters and tides, plus their own obstacles). The exit goes in the room farthest from the start (BFS).

Navigation helpers:

- `distFrom(d, x, z)` is a BFS walking distance to every tile. `routeTime(d, x, z, pts, each)` turns a route through several points into seconds (real path x1.3, x1.5 in dungeons because players don't know the way; never less than the old straight-line x1.6). Timed events (bomb, shards, relay) and the speed/blitz contracts use it, so the timers stay fair in dungeons.
- `computeFlow` builds a flow field toward the player every 0.25 s. Enemies follow `flowDir`.
- `findPath` is 8-direction A* with smoothing (click-to-move). Shortcuts use `walkClear`, which checks the body width over floor tiles only, so paths never cut across pits, lakes or chasms (which don't block sight).
- `resolveCircle` handles collision against walls. `lineOfSight` / `blocksSight` handle vision (pits don't block sight or shots).
- `revealAround` reveals the minimap fog.

`biomes.js` then runs `placeFeatures(d, theme)` (data), `buildFeatures(d, theme, group)` (meshes) and `updateBiome(dt)` (hazards: electric puddles, presses, laser grids, geysers, rockfall, airlocks, cryo vents, weather). On wild biomes (`d.wild`) it delegates to `wilds.js`: `placeWild`, `buildWilds` (instanced tile layers in `d.biome.wild`), `updateWilds` and `wildGround` (floor effects for `FEAT` 15+). `wildPopulate` adds breakable props (bone piles, salt crystals: inert 1-HP enemies with `breakable: true`) and hive sentinels; `combat.js` calls `wildBlast` on explosions (shatter glass, burn resin, wake the sleeping god), `wildKill` on deaths and `projZone` for projectiles (slow in craters, blocked by updrafts). It also places the merchant (`refreshShopStock`), the shared stash (`placeStash`, a few steps from the start of every floor) and then the blacksmith (on every floor; `placeSmithAtStart` puts him next to the stash, outside the arena, falling back to near the start or a random room). `npcNear(d, x, z, r)` keeps rifts, shrines and chests away from all three. None of them opens by proximity: `updateNpcInteract` shows the `#interact` prompt above the closest one in range, and the `interact` input action (Enter, pad {A} when no enemy is close, or tapping/clicking the prompt) opens it. Clicking the NPC with the mouse (`G.hoverNpc`, computed in `updateMouseWorld`) sets `p.npcGo` and walks there; it opens on arrival.

## Entities

### Player (`player.js`)

- `newCharacter(cls)` creates the saved character.
- `createPlayer()` creates the runtime entity and model. `refreshStats()` recomputes `p.stats = computeStats(G.char)` after anything changes (gear, level, skills, implants).
- `computeStats` adds up: class `base` + level scaling + equipped items (armor, weapon damage, affixes, `legs` / `myths` sets) + passive skills (`passiveMods`) + implants (`implantMods`) + gems (`gemMods`) − difficulty. The `dmgPct` of passives and implants is kept apart as `s.treeDmg` / `s.dmgMul` (a separate multiplier in `playerDamageRoll` and `applyStatus`), so the tree still matters next to item `dmgPct` in the tens of thousands; then applies the caps (crit 75 %, CDR 40 %, life steal 20 %, dodge 25 %, damage reduction 30 %).
- `updatePlayer(dt)` handles movement (keys, stick, click-to-move path, touch joystick), the attack button `primary` (the basic attack `SKILL_FN[skills[0].id]`, or the power in `c.atk`, retried while held), skill slots `s1`..`s7` (a slot holding `0` fires the basic attack while held) (`tryUseSkill`: checks rank, cooldown and energy, then calls `SKILL_FN[id](p, rank)`; returning `false` means "couldn't use, refund"), stims, regen, buffs and statuses.
- `gainXp`, `spendPoint` (up to `MAX_RANK` = 500, in `classes.js`; damage uses the linear `rankMult(r)`, durations and heals use `softRank(r)` (ranks 31–50 count half, 51–100 a quarter, 101–150 an eighth, 151–200 a sixteenth, 201–500 a thirty-second) and passives `passiveRank(r)` (51–100 half, 101–150 a quarter, 151–200 an eighth, 201–500 a sixteenth)), `refundSkill` (gives back every point of one power, including the free rank 1 of the basic attack and the first power, locks it and clears its button; if it was on the attack button, the basic attack goes back there, and with the basic attack locked the attack button is empty), `assignSlot(slot, i)` (slot `-1` is the attack button; a power already on another button swaps places), `skillReq`, `skillCost`, `skillCd`. `MAX_LEVEL` is `Infinity`, so there is no level cap (`xpNeeded(lvl) = 45 × lvl^1.5`). `SLOT_N` = 7 skill-bar slots (plus the basic attack = 8 actions, one per gamepad button: A, X, Y, B, LB, RB, LT, RT). In `computeStats`, levels above 50 count half (effective level `50 + (level − 50) × 0.5`), so the stats keep growing without running away.
- Timed defensive buffs used by the advanced powers: `p.buffs.guard` (damage taken × `p.guardK`, applied in `damagePlayer`), `p.buffs.mend` (heals `p.mendRate` × max HP per second in the regen step), `p.buffs.evade` (+`p.evadeK` dodge %) and `p.buffs.leech` (+10 life steal). `p.aura` (`{ t, tick, r, mult, color, burn, slow }`) is a damage aura around the player, ticked every 0.5 s by `updateAura` (`classes.js`); it is cleared on floor start and death.

### Classes and skills (`classes.js`, `powers.js`)

- `CLASSES[id]` holds `name`, `title`, `desc`, colors (`css`, `accent`), `melee`, `range`, `base` stats, `weaponNames` and `skills`.
- Each class has 9 active skills, then 3 passives (`PASSIVES`, built with the `passive()` helper; `mods(rank)` returns stat bonuses), then the shared Teleport (`warp`), then 3 advanced passives (`LATE_PASSIVES`, marked `late: true`, levels 20/28/36), then 4 advanced powers (`ADV_POWERS`, built with the `adv()` helper and marked `adv: true`, levels 40/50/60/70: attack, defense, attack, defense). The Netrunner has its own teleport, so it has 19 skills instead of 20. After those come 4 supreme passives (`SUP_PASSIVES`, `sup()` helper, `sup: true`, levels 72/80/88/96) and 4 apex attacks (`APEX_POWERS`, `apex()` helper, `apex: true`, levels 76/84/92/100). Every class has them; the Valkyrie and the Biohacker keep theirs in `SUP_LATE`/`APEX_LATE`, pushed after Swift Steps so saved skill indices never move.
- `js/mythtree.js` appends the last 10 skills of each class (5 `myth` attacks, levels 104–136, and 5 `ward` defenses, levels 108–140: 3 active and 2 passive). A power is one line: `myth(cls, archetype, id, level, name, mark, cost, cd, params)`, `ward(...)` or `wardP(cls, id, level, name, icon, modsFn)`. The archetype (`ATK` / `WRD` tables) supplies `run` and the bilingual description; `BASE` + `MARK` compose the icon. Each class ends with 39 skills; `sanitizeChar` pads older saves with zeros.
- `skills[0]` is the primary attack (free, no cooldown). `skills[1]` starts unlocked.
- The skill tree layout (which index goes in which row) is `TIERS` in `ui.js`. A skill's `req` is the level needed. The last rows find their skills by their `mark` (`late`, `adv`, `sup`, `apex`, `myth`, `ward`) instead of fixed indices; a row with no skills for the class is hidden.
- Skill logic lives in `SKILL_FN`, keyed by skill `id`, extended by `Object.assign(SKILL_FN, {...})` blocks. Big reusable powers (summons, orbitals, black holes, storms, transformations) are in `powers.js`.
- `ICONS` holds inline-SVG path strings on a 32×32 viewBox.

### Enemies and bosses (`enemies.js`)

- The 15 newest enemies (Mirror Drone, Gravitator, Data Reaper, Builder, Fly Swarm, plus the fauna of the newer biomes) have their AI in `enemies2.js` (`aiNew`, reached through the `default:` of the AI switch in `updateEnemies`). `combat.js` calls `preDamage` (Bamboo Samurai parry), `postDamage` (Fly Swarm split) and `reflectShot` (Mirror Drone) for them; `tickExtras` drives the `#ink` overlay (Neon Octopus ink, `G.inkT`).

- `ETYPES[type]`: `name`, `hp`, `dmg`, `speed`, `r` (radius), `h` (height), `xp`, `minFloor`, `weight` (spawn weight), `ai`, `range`, `atkCd`, `blood` (particle color). Optional: `fly`, `keep: [min, max]` (preferred distance), `proj: { speed, color, size }`, `burst`, `solo`, `boss`, `heavy` (no knockback), `inert`, `static`, `blink`, `shield`.
- `floorScale(f)` and `DIFFICULTY` scale HP and damage. `DIFF_ORDER` has 9 levels (easy → death). The settings save the key (not the position), so renaming a key needs a migration in `loadSave`, like settings `sv` 4, which turned the old `brutal` → `vhard` and `insane` → `brutal`. `setDifficulty(key)` changes it live and rescales living enemies. `rewardK('cr' | 'loot')` gives the reward multipliers used by `dropLoot`. They ramp up after raising the difficulty (`tickReward`: at least 1 level per 15 s, or 5% of the remaining gap per second when far behind, so any jump, even to Abyss 1000, catches up in ~2 min) and drop instantly when lowering it; the ramped level is saved in the character (`c.rwd`), so a reload or character switch resumes it instead of starting over at 1. `rewardRank()` is that ramped level; `diffIlvl()` turns it into the item level bonus (Chaos +10, Apocalypse +20, Death +30, the Abyss `ABYSS_ILVL` = 1.5× `abyssDepth`, plus `infernoIlvl()` = +15 per Inferno victory `c.infWins` while in the Inferno, max +300), and `divChance` uses it too. Tiers add an effective floor offset (`TIERS[t].off`) and multiply HP and damage (`TIERS[t].hp` / `.dmg`).
- **Abyss** (above Death, `enemies.js`): `abyssLvl()` (0–`ABYSS_MAX` = 2000, only when the difficulty is `death`), `abyssOn(n)`, `ABYSS_RULES` (one cumulative rule per level), `setAbyss(n)` (live, rescales enemies like `setDifficulty` through `rescaleLive`). `diffRank()` adds the Abyss level, so `REWARD`, `rewardK`, `diffIlvl` (1.5× `abyssDepth`) and `divChance` keep growing. Dropped items use `lootIlvl(base)` = base × `abyssGear()`, the cube root of `ehp × √bel` of the reward Abyss level (`abyssGearOf(n)`, 1 up to Abyss X): player damage grows with the cube of the item level (weapon × dmg% × crit dmg), so on-level gear cancels the regular enemy health (`ehp`, which bosses also get on top of `bhp`) and half of the boss/elite health (`bel`, in log terms). With the old `ehp × bel` regular enemies and bosses got easier every level (checked with `tools/balance.mjs`). Gems keep using `diffIlvl` (their tiers have their own caps). `effFloor()` in `run.js` adds `abyssDepth(abyssLvl())` (Abyss I +6, then +12 per level: X = +114, XXX = +354, L = +594, C = +1194, CC = +2394, D = +5994, M = +11994, 2000 = +23994), so enemies scale and pierce armor like deeper floors; `tierFloor()` is the floor + tier offset without the Abyss (used where the Abyss must not inflate prices or item levels directly). Unlocks live in medal sets: `flags.deathBoss` opens all 2000 Abyss levels at once (`abyssUnlocked()`); `sets.abyss[n]` (boss killed on Abyss n; bosses keep `e.abyMin`, the lowest level during the fight) only feeds the medals (`abyssBest()`). The rules are applied in `spawnEnemy` (speed, attack speed, extra affix, boss/elite HP), `populateFloor` (elites, count), `bossPressure` (enrage), `runKill` (elite explosion), `healPlayer` and `spawnProjectile`. Rules I–X are hard-coded checks (`abyssOn(n)`); rules XI–2000 are data (LI–CC are built by `fxRule(icon, pt, en, fx)`, which writes the bilingual description from the fx keys; CCI–2000 come from `deepRules()`: 180 realms × (9 small rules + 1 crown), stronger every 100 levels up to D; in CDI–D the boss-only health (`bhp`) became enemy health so bosses don't outgrow on-level gear; DI–M add almost only `ehp` (covered by gear), enemy damage and the player penalties, with a light `bel`; from `ABYSS_DEEP` = 1000 on, the 1001–2000 branch (`k >= 8`) keeps the 501–1000 pace of `ehp` and `bel`, raises `edmg` (1.05 steps, so transcendent gear does not make the player unkillable), swaps the second penalty for a lighter one (`DPEN`) and adds chaos (`CHAOS`: shots, enemy speed, attack speed, `count`), with crowns every 50 and big crowns every 250 (`count`, `elite`, `affix`, `enrage` on 1500 and 2000)): each `ABYSS_RULES[i].fx` holds multipliers (`ehp`, `edmg`, `bhp`, `bel`, `beldmg`, `espd`, `eatk`, `count`, `heal`, `shot`, `php`, `parm`, `cd`, `regen`) or additive values (`elite`, `affix`, `enrage` = max, `boom`), combined per level by `abyssFx()` (cached) and read in the same places plus `computeStats` (player HP, armor, regen, cooldowns). Deep Abyss extras (from `ABYSS_DEEP`): `deepXp()` in `player.js` multiplies kill XP (`gainXp(n, raw)`; quest XP passes `raw`) by 1.5 + 1% per level past 1000; the `populateFloor` budget cap goes from 180 to 220 enemies; Behemoths roll twice as often; `setupEvents` adds one more floor event (two from 1500). Numbers at or above 1e66 print as short scientific notation (`short()` in `utils.js`). Difficulty selector: the HUD `#diff-ctl` (name, reward, a small progress bar and an adjust icon; until the first open it also says "change" and its border pulses, `.hint`, cleared by `G.settings.diffSeen`) and the Options button only show the current pick; clicking either opens the `#panel-diff` popup (`openDiff` / `closeDiff` / `renderDiffPanel` in `ui.js`), which pauses the game (`G.mode = 'pause'` without the pause panel, restored on close). The popup edits a pending pick (`dp = { d, ab }`) and only calls `applyDiff` / `applyAbyss` on Apply ({Y}); Cancel / {B} / Esc / tapping outside discards it. It shows the 9 steps with their own icon, color, tagline and icon animation (`DIFF_FLAVOR`, `#dp[data-t]`), a big slider, the stats of the pick (`DIFFICULTY` multipliers times `abyssFx(ab)`, `rewardAt(kind, rank)`, `diffIlvlAt(rank)`) and, once unlocked, the Abyss block: 0–2000 slider, −100/−10/−1/+1/+10/+100 (hold repeats), a text field to type the level, quick marks (0, 250, 500, 1000, 1500, 2000 and the best Abyss beaten) and the rule of the picked level. Gamepad: {LB}/{RB} ±10, {LT}/{RT} ±100.
- `pickEnemyType` picks by weight from types with `minFloor <= floor`, strongly favoring `theme.fauna`. In natural biomes (`natural: true`) the other types drop to 20 % weight.
- `spawnEnemy(type, x, z, { elite, decoy, anomaly })` builds the model (`makeEnemyModel`) and applies elite affixes (`ELITE`) and anomaly modifiers.
- Elites get 1, 2 or 3 affixes depending on the effective floor (2 from 14, 3 from 26).
- `populateFloor(d, floor, boss)` spends a budget across rooms, adds chests, shrines and barrels, sets up floor events and spawns the boss.
- `updateEnemies(dt)` moves each enemy along the flow field (or straight when it has line of sight), handles statuses and dispatches on `e.T.ai` (`melee`, `ranged`, `bomber`, `sentry`, `sniper`, `ninja`, …).
- Bosses: `BOSS_ORDER = ['boss', 'queen', 'scrap', 'reaper', 'gunship', 'hacker', 'omega']`. The boss on floor `f` is `BOSS_ORDER[(round(f / 3) - 1) % 7]`, getting tougher each lap (`II`, `III`…). Each has its own update function (`updateBoss`, `updateQueen`, `updateScrap`, `updateReaper`, `updateGunship`, `updateHackerBoss`, `updateOmega` + `updatePylon`). `startBoss` shows the bar and the `BOSS_SUB` subtitle.
- Kills go through `killEnemy` (`combat.js`) → `onEnemyKilled` (XP, loot, medals, `runKill`, mythic on-kill).

### Combat (`combat.js`)

Hit pipeline for player damage:

```
hitEnemy(e, mult, opts)
  → playerDamageRoll(mult)           weapon roll × dmgPct × buffs (fury, avatar, forms) + crit
  → passives (eliteDmg, lowHpDmg, chillDmg) × mythDmgMult(e)
  → damageEnemy(e, amount, crit)     armor/shield, floating number, hit flash, death → killEnemy
  → life steal (capped per second by `capHeal`, like kill heals), energy on hit, applyStatus (burn, chill, freeze, stun…)
  → legendary procs ('arc' chain lightning) → mythOnHit
```

- In `damageEnemy`, the enemy's damage reductions (`e.dr` from Armored elites or the Behemoth, and the Warden ring `wardT`, which only covers non-elite enemies and never the Behemoth) multiply together but are capped at 60 % total. The Riot Trooper's front shield block is separate. Ally heals (Medic Drone, Mender elite) go through `allyHeal` / `healable` in `enemies.js`: at most one heal per enemy per second (`o.healT`), and never on `T.big` (the Behemoth, which also skips the marrow floor in `wilds.js`); stacked healers used to out-heal the player's damage.
- Damage numbers: `floatDmg(e, amount, cls)` in `fx.js` keeps one floater per enemy (`e.fl`) and adds every hit within 0.5 s into it, so fast attacks show a readable sum instead of a pile of numbers.
- `damagePlayer(amount)` applies armor, dodge, damage reduction, shields and the phoenix save (`mythSave`).
- Elemental reactions (`elements.js`): `applyStatus` first calls `react(e, o)`. The incoming element comes from the hit options (`burn` = fire, or poison for the Biohacker / `o.poison`; `slow`/`freeze` = cold; `shock`, or any direct hit by the Valkyrie and the Netrunner); the elements already on the enemy are `burnT` + `burnKind`, `slowT`/`frozenT`, `shockT`, `wetT`, `oilT` and the floor tags set by `tickElems` (called from `updateEnemies` every frame; the floor under the enemy is read every 0.3 s: tide, current and hot spring → wet, oil → oil, sludge and radiation → toxic, ice and snow → cold, lava and embers → hot). Six reactions: steam, shatter, short circuit, flash freeze, toxic blast, wildfire (`REACTIONS`), at most one per enemy every 1.5 s; their own hits carry `react: true` so they never chain into another reaction. `react` returns 1 when the reaction replaces the hit's statuses and 2 for wildfire (burn ×2.5 for 5 s). Chain lightning (`chainFrom`, `chainLightningFrom`), storms, the Storm shrine and the Huntress net pass `shock: true`. The first time each reaction happens a toast explains it; medals use the `reactions` counter and set.
- Area helpers: `enemiesInRadius`, `enemiesInCone`, `nearestEnemy`, `explosion`, `chainFrom`.
- Other entities: projectiles (`spawnProjectile`, `lob`), ground hazards, turrets, barriers and the decoy.

## Items and loot (`items.js`, `loot.js`, `mythic.js`, `gems.js`)

- Slots: `weapon`, `head`, `chest`, `hands`, `feet`, `chip`.
- Rarities (`RARITY`, index 0–7): Common, Modded, Rare, Prototype, Mythic (`MYTHIC`), Divine (`DIVINE`), Primordial (`PRIMORDIAL`), Transcendent (`TRANSCENDENT`). Each sets the affix count `n` and the stat multiplier `mult`.
- `makeItem({ ilvl, rarity, slot, cls })` returns `{ uid, slot, rarity, ilvl, affixes, bi, si, … }`. Weapons also get `cls`, `wMin` and `wMax`; armor gets `armor`. Prototypes get a legendary power `leg` (`LEGENDARIES`), Mythics a mythic power `myth` (`MYTHICS`). Divine items get a random `myth` plus `div`, the divine power of their slot (`DIVINES`, one per slot; `DIV_SET` is the 6-piece bonus). `computeStats` collects them in `p.stats.divs`. Primordial items get `myth`, `div` and `prim`, the primordial power of their slot (`PRIMORDIALS`; `PRIM_SET` is the 6-piece bonus), collected in `p.stats.prims`. Transcendent items get `myth`, `div`, `prim` and `trans`, the transcendent power of their slot (`TRANSCENDENTS`; `TRANS_SET` is the 6-piece bonus), collected in `p.stats.trans`. Arrays indexed by rarity (`FORGE_MAX`, `forgeCost`, `recycleValue`, merchant prices) need an entry per rarity; the merchant caps its offers at Divine and never sells below 1.3× `recycleValue` (so buying to recycle never pays).
- Optional item fields: `plus` (forge level) with `base` (the pre-forge stats that `forgeItem` scales from; every 4th level adds or boosts an affix), and `fav` (favorite, protected from recycling).
- `itemScore` ranks items. `isUpgrade` (more than 3 % better than equipped) drives the ▲ marker and the shop stock.
- `loot.js`: `dropLoot`, `spawnPickup` (items, credits, orbs), `spawnChest`, shrines (`SHRINES` with `super` specials, `SUPER_SHRINES`, `shrineOk`, Supreme Shrines with two effects, timed buffs in `p.buffs`, auras in `shrineAuras`, Super Teleport blasts via `shrineBlink` from `teleport()` in `classes.js`). The inventory (`c.inv`) has no size limit.
- Divine drops: `divChance` in `loot.js` (all multiplied by `DIV_K`; from Chaos up, or Brutal+ in Nightmare/Inferno; needs effective floor 8). Primordial drops: `primChance` (15% of `divChance`, +15% per Abyss level, only Death/Abyss or Apocalypse+ in a higher tier, effective floor 15+, only bosses, rifts, Behemoths, thieves and chests; rolled after the divine). The first final-battle win on Abyss X spawns one (`flags.primGift`). Transcendent drops: `transChance` (only from `ABYSS_DEEP` = Abyss 1000 on, same sources as primordials, rolled after them); the first final-battle win on Abyss 1000+ spawns one (`flags.transGift`). The merchant never sells them.
- Gems (`gems.js`): `GEMS` has 6 kinds, each with a weapon bonus `w` and an armor bonus `a` (`[statKey, values per tier]`), and 50 tiers (`GEM_TIERS`, 0 Chipped … 6 Neon … 9 Singular … 19 Absolute … 29 Imperial … 49 Hyperneon). Tiers I–XX are written out; `extend()` + `GROW` fill XXI–L (uncapped stats multiply per tier, capped ones add a little), and `TIER_ROMAN` is generated.
  - Powers: `GEM_POW[kind]` (name, strength arrays and `desc(k)`). A socketed gem from `GEM_NEON` (VII) up gives power level `gemPowLvl(t)` = 1..44 (the `GEM_POW` arrays have 14 entries written out and are extended to 44 right after `GEM_POW`); `gemPowers(c)` (stored in `stats.gpow`) keeps the best level per kind. Runtime in `mythic.js`: `gemOnHit` (topaz, amethyst, from `hitEnemy`), `gemOnKill` (ruby, sapphire), `gemBlock` (diamond, from `damagePlayer`), `gemTick` / `gemHud`; emerald regen is added in `computeStats`.
  - The pouch is `c.gems[kind]` (an array of counts per tier). Sockets are per equip slot, not per item: `c.sockets[slot]` is a list of `{ g, t }`. `slotSockets(c, slot)` = `socketsOf(item)` (`SOCKETS` by rarity in `items.js`, +1 at max forge level, cap `MAX_SOCKETS`); only the first N gems of a slot are active, the rest stay inactive until a better item arrives.
  - `gemMods(c)` sums the active gems; `computeStats` merges it into the stat mods after implants. `sanitizeGems(c)` (called from `sanitizeChar`) backfills and clamps both fields.
  - `fuseGem` (3 → 1 of the next tier, `fuseCost(t)` credits), `fuseAll(c, kind?)`, `socketGem` (swaps out the weakest gem when the slot is full), `unsocketGem` (free).
  - Drops: `dropLoot` calls `dropGems(x, z, o)`, which spawns `spawnPickup('gem', x, z, { g, gt })` (the tier is `gt` because `t` is the pickup timer). `dropTier` grows with effective floor and difficulty, +1 for bosses/rifts/Behemoths, capped at Perfect (Radiant from Abyss X, Neon from Abyss XX, Stellar from Abyss XL, Quantum LX, Singular LXXX, Celestial C, then one tier every 20 levels up to Sacred on Abyss CC, Eternal 250, Infinite 325, Ancestral 400, then one tier every 20 levels: Absolute 420 … Omega (XLIX) on 1000, Hyperneon (L) on 1500; `gemDropCap(ab)`, also used by `tools/balance-page.js`); before 1500 Hyperneon only comes from fusing. Ground gems are kept in the floor snapshot (`{ t: 'gem', g, gt }`).
  - UI: the Gems tab of `#panel-char` (`renderGems`, `renderGemDetail`, `gemAction` in `ui.js`), the gem line in item cards (`gemsCardHtml`) and the badge on the tab.
- `mythic.js` runs the mythic and divine powers each frame and hooks into hits (`mythOnHit`, `divOnHit`, `primDmgMult`, `primOnHit`), kills, damage taken (`divBlock` before armor, `divAmbrosia` after the hit, `primDodge` on a dodge), skill use (`primSkillWave`, Genesis) and death.

## Run events (`run.js`)

- **Anomalies** (`ANOMALIES`): one optional modifier per normal floor. Code reads it with `amod(key, default)`. Keys include `count`, `elite`, `hp`, `dmg`, `speed`, `xp`, `credits`, `loot`, `orbs`, `pdmg`, `taken`, `cd`, `regen`, `killHeal`, `explode`, `giant` and `dark`.
- **Contracts**: optional floor goals (`rollContract`), paid out in `runFloorDone`.
- **Challenge rifts**: `spawnRift`, a timed arena with a reward.
- **Nest** (`spawnNest` / `wakeNest` / `nestDown` in `enemies.js`, state in `G.nest`): a packed room whose enemies (`e.nest`) all wake together; clearing it drops a chest.
- **Kill combo** (`runKill`) and the **floor-clear bonus** (`clearBonus = (150 + floor × 40) × (1 + tier × 0.5)`).
- **Implants** (`IMPLANTS`): pick one of three after each boss. `bossReward()` keys them by `floor + 100 × tier`, so each tier grants its own. `implantMods(c)` feeds `computeStats`.
- **Floor events**: see [Floor events](#floor-events-eventsjs) below.
- **Tiers** (`TIERS`): Normal, Nightmare and Inferno, with floor offset (50 / 100, so each mode continues where the previous one ended), enemy HP and damage multipliers, and loot, credits and elite bonuses.

## Runes (`runes.js`)

- Data: `RUNES[k]` has `css`/`hex` colors, the glyph path (`runeSvg` draws it inside a hexagon), per-tier value arrays and `desc(t)`. Save: `c.runes = { kind: [count per tier] }` and `c.srune = { [skill index]: [kind, tier] }` (skill indices are stable save data); `sanitizeRunes` runs in `sanitizeChar` and drops sockets on passives or missing skills.
- Context: `tryUseSkill` runs `SKILL_FN` inside `withRune(runeOf(i), ...)` and then `runeCast` (ground glow; Chrono applies the cooldown cut collected during the cast). The basic attack does the same with skill 0. `after()` stores `runeCtx()` in the timer, `spawnProjectile` (player) and `lob` store it in `pr.rune`, and `updateProjectiles` sets it again around hits, landings and end-of-range blasts (`withRuneOf`). `hitEnemy` reads `o.rune` (explicit `null` = none) or the context and calls `runeHit` when the hit is not `auto` or `dot`. `runeHit` clears the context while it runs, and its own hits are `auto`, so runes never chain into themselves. Per-enemy cooldowns (`e.rn_*`) keep fast multi-hit powers in check; echoes are capped at 40 pending.
- Drops: `dropRunes` (from `dropLoot`): the first boss of a character always drops one; then bosses 55%, rifts/beasts/thieves 35%, contracts 25%, chests 12%, elites 6%. The tier follows `effFloor` (+1 sometimes for bosses, rifts and beasts). The pickup is `'rune'` (`rk`, `rt`, magnetized, saved in the ground snapshot). `fuseRune` costs `runeFuseCost(t)` = 250 × 4^t.
- UI: `runeBoxHtml` in the skill-tree detail (socket, remove, fuse), a rune badge on tree nodes (`.trune`) and a colored corner on skill-bar and touch buttons (`.has-rune`). Gamepad: {RS} on the Skills tab runs `cycleRune`.
- Debug: `RSTAT` counts rune hits per kind.

## Living world (`world.js`, `npcs.js`)

- **Gangs:** `rollGangs` runs in its own seeded stage (9) of `buildFloor` before `populateFloor` (22% of floors from 3 on, always with the `gangwar` anomaly), so resumed floors get the same gangs. `populateFloor` gives every group the gang of its room (`roomGang`: a 14 m checkerboard), then `balanceGangs` flips whole rooms until neither side has more than 60%. Gang members carry `e.gang` (1 or 2) and a ring of the gang color. Bosses, the Behemoth, the thief, medics, props, the nest and the Hunter never join.
- **Feud AI:** `updateEnemies` calls `feud(e, edt, FEUD)` before the AI switch. Every 0.4 s it looks for the nearest rival in sight (7 m when aggroed, 5.5 m otherwise); while it has one, the enemy walks to it and attacks with its own cooldown (melee: `damageEnemy` with `o.feud`, which skips the aggro alert; ranged: a `from: 'feud'` projectile handled by `feudShot`). The damage is a share of the rival's max HP, so fights last the same at any floor or difficulty. An enemy the player hit in the last 2.5 s (`e.pHitT`, set in `hitEnemy`) fights the player instead. Kills go through `killEnemy` as usual (the player gets XP and loot) and count `feudKills`.
- **Invasion** (anomaly `invasion`): `setupInvasion` creates `G.inv`; after 20–30 s `spawnHunter` puts a big elite (×2.4 HP, speed capped at 4.3) 22–32 BFS tiles away. `e.hunter` skips the 30 m update cull; when it is far or off the flow field for 4 s it relocates 15–22 tiles from the player. `worldKill` (from `runKill`) drops a beast-sized cache. The floor snapshot stores `inv` (`worldSnapshot` / `worldRestore`); a living Hunter comes back 4 s after resuming.
- **Quest characters:** `npcFloor` (stage 7 of `buildFloor`) may place Eco, Doc Vex or Kira as a `type: 'quest'` prop (45% of non-boss floors from 2, always on floor 3 before the first meeting; `c.quests.npcAt` keeps the same character when the floor is resumed). `floorPrint` skips these props. The interact prompt and `openNpc` in `biomes.js` open `openTalk` (`#panel-talk`, mode `'talk'`, in `PANEL_ORDER`). Quests live in `c.quests = { act, done, met, shop, npcAt }` (`sanitizeQuests` from `sanitizeChar`): `mem` (Eco: a fragment placed on floor `act.floor`, moved forward if the player passes it), `hunt` (Doc Vex: kills of one type, any floor), `bounty` (Kira: an elite of this floor by index in `G.floorRun.foes`, re-marked by `npcAfter`; fails when you leave the floor) and `elites`. `questKill` runs from `runKill`. Rewards: 0.8× `clearBonus`, a contract-sized `dropLoot` and 20% of a level. `merchantLine` writes the merchant's greeting in `#shop-greet`.
- Debug: `__dbg.forceAnomaly('invasion' | 'gangwar' | ...)` forces the anomaly of the next new floor.

## Floor events (`events.js`)

Puzzles and challenges. Each floor gets 3 to 9 main events (`MAIN_EVENTS`: terminals, lights, prisms, upload, bomb, wanted, shards, prisoner, relay, signal, servers, escort, pairs, meteor, vault, arena, pandora, shell, mirror, ball, watcher, race, spinner, herd, trap, lasers, purge, runner, totems, altar, gallery, idol, dance; 3 before floor 4, 4 before floor 8, then 5, sometimes +1, +3 on huge floors (`d.huge`), never more than the free rooms). At most one kind from `TIMED` (events with a clock) is picked per floor and one small event (secret room). They start on floor 2 and never appear on boss floors or the final floor. Kinds used on the previous floor are skipped. The order is a rotation: kinds that came out fewer times so far are tried first (ties keep the seeded shuffle), counted per device in `localStorage['neon-dungeon-evseen-v1']`, so the small events that fit anywhere no longer take every slot. `findSpot` first tries 11 random centers per room, then `wideSpot` scans every tile of each room as a center with a summed-area table of blocked tiles (the piece may cross the room rectangle if the floor is free), which lets the large puzzles fit in caves and meadows.
- The newer events are in `events2.js` (same contract, registered through `NEW_KIND` / `NEW_INFO` / `NEW_IDS` / `NEW_TIMED`, which `events.js` merges into its tables). It imports the helpers it needs back from `events.js`; the cycle is harmless because both only use each other at runtime. The third batch is in `events3.js` (`NEW3_KIND` / `NEW3_INFO` / `NEW3_IDS`, appended after the `events2.js` ones in `MAIN_EVENTS`); its plates are chosen by standing still on them for a moment (`dwell`), so walking across the board never picks an answer by accident. The fourth batch is in `events4.js` (`NEW4_KIND` / `NEW4_INFO` / `NEW4_IDS`); boards whose left/right order matters (sliding puzzle, wires, code, sticks, Hanoi, snakes and ladders, copy) sit in a group turned 45° (`scrGroup`, `E.rot`, `loc`/`toW`) so they line up with the screen. The fifth batch is in `events5.js` (`NEW5_KIND` / `NEW5_INFO` / `NEW5_IDS`, appended after the `events4.js` ones); it reuses the helpers of `events.js`, `events3.js` and `events4.js` and keeps its own `mk(def)`, which spreads `def` so an event can carry extra methods (`serve`, `paint`, `assist`...) and skips `update` once the event is done or failed. Batches six to eight are in `events6.js`, `events7.js` and `events8.js` (`NEW6_*`, `NEW7_*`, `NEW8_*`, merged in that order); `events6.js` exports the `mk` and helpers the other two reuse (`hitsNow`, `wrongAns` with `TRIES` = 5 mistakes, `follow`, `dwellRep`).
- **Start gate:** `startGate` in `updateEvents` holds any event still in `st: 'idle'` while aggroed enemies hunt the player nearby (13m in sight or 6m), shows "clear the area" in the HUD and syncs hit counters so blows landed meanwhile don't count. Fight events and floor-wide ones are listed in `NO_GATE`. Attention events (`CALM` minus `NO_GATE`, see `lockable`) are stricter: any enemy within the event's half size (`calmHalf`) + 6m also blocks the start, even asleep (`foesAround`). Games with mistakes allow `TRIES` (5) of them.
- **Focus lock:** while an attention event runs (`st` not idle/done/failed) with the player near it and it locked on with no enemies around (`lockTick`), `G.evLock` points to it. `updateEnemies` then drops the aggro of every enemy not created by an event (`e.evOwn`, set by `spawnEnemy` while `G.evSpawn` is on during event setup/update/kill) and `holdOut` keeps them `calmHalf + 4`m away from the event (walked back, or moved to the edge if they spawned inside). The Invasion Hunter's timer also waits. Penalty reinforcements the event itself calls (e.g. a wrong terminal order) still come.
- **No automatic attacks:** inside an unfinished attention event (`calmHalf + 4`m, see `calmNow`) with nobody hunting the player, `G.evCalm` is true: allies, turrets, player pools, orbiting blades, storms, tracking lasers, the demon aura, item powers and gem/rune procs stay quiet (checked where each one fires and after the damage in `hitEnemy`). New automatic attacks must check it.
- Debug: with `?debug` in the URL the pause menu lists every event (`panel-debug`). `debugEvent(kind)` in `main.js` calls `eventsDebugForce(kind)` and rebuilds the floor, so `setupEvents` (and `carveSecret` for the secret room) creates only that event; if it does not fit, the next non-boss floor is tried.

- Each kind is an object registered in `KIND`:
  - `setup(d, floor, rooms)` builds the meshes and returns the event object, or `null` if it doesn't fit.
  - `update(E, dt)`, `hud(E)`, `save(E)` / `load(E, s)` and `intro(E)` (the explanation toast).
- Announcements: `announceEvents` shows one summary toast with every event, then the intro of events without a fixed place (`E.x == null`) and the signal. Events with a place show their intro in the guide card `#ev-guide` (first child of `#toasts`, bigger text) while the player is within 9 m (or `E.introR`, +4 m to leave), flagged with `E.told`; it hides when the event ends or the player walks away (`guideFor` / `updateGuide` / `hideGuide` in `events.js`). On small touch screens it shrinks to its title line after a reading time (10–25 s) and only the newest toast shows under it; a click/tap toggles it.
- Extra positions (race finish, ball goal) go in `E.pts` so `spotOk` keeps other events away from them.
  - Optional: `busy(E)` holds the floor-clear check (e.g. during the upload), and `kill(E, e)` reacts to kills.
- `EVENT_INFO[kind]` has the icon, color, name and an optional `short` name for the HUD.
- Resuming rebuilds the same events:
  - `setupEvents` always spends the same random draws, and each setup runs inside `isolateRandom`.
  - `eventsSnapshot()` / `eventsRestore(list)` save and restore their progress in the floor snapshot (`ev`).
  - For testing, calling `eventsResume({ ev: [{ k: kind }] })` before `startFloor` forces a kind.
- Shared helpers: `complete(E, mult, title, sub, x, z)` pays credits, drops loot, counts the medal and saves. `failed(E, msg)` ends the event without a reward.
- Interactive objects are walk-over pads, so every input method works.
- The cracked wall is an enemy with `T.prop` (`crack` in `ETYPES`). It takes 1 damage per hit and gives no XP, loot or kill medals. When it dies, `killEnemy` calls `propBroken`.
- `hitTarget` reuses that prop as an invisible target with huge health (vault, ball); `hitsOf(E)` counts the hits since the last frame. Touching the target also counts as a hit (`touchTargets` in `updateEvents`, for players without the basic attack): once per touch, or every `rep` seconds while touching when `hitTarget` gets a 6th argument (vault, piñata, tug of war); `e.noTouch` turns it off (plasma ball). Add the event id to `TOUCH_EV` so its intro mentions it.
- Memory/attention events (terminals, keyboard, chest shuffle, trap floor, sculpture, dance, memory pairs) call `waitFoes(E)` before showing the sequence: while an aggroed enemy is within 12m of the player and in sight, the sequence waits (or restarts from the start if it was running), the HUD line shows "clear the area (n)" (`E.foesNear`) and a toast explains it once.
- Event damage: `eventHurt(frac, x, z, knock)` takes a share of max health, never kills, respects `p.invuln` and knocks the player away from (x, z).
- The Mirror Duel passes its own model to `spawnEnemy(type, x, z, { model })` (a darkened `makePlayerModel` with `kind = 'humanoid'`).
- The minimap draws the events with `drawEventMarks` and the edge arrows with `eventArrows`.

## Saves and cloud sync

```
localStorage['neon-dungeon-save-v1']     = { v: 1, slots: { blade: char, gunner: char, … }, stats, ach, stash, stashOut, bank }
localStorage['neon-dungeon-settings-v1'] = G.settings
localStorage['neon-dungeon-backup-v1']   = { v: 1, chars: { cls: [{ kind: 'auto'|'reset'|'undo', at, from?, char }] } } (backup.js)
localStorage['neon-dungeon-evseen-v1']   = { [eventKind]: timesPlaced } (events.js, only for the event rotation)
localStorage['neon-dungeon:device']      = random device id (medal counters)
sessionStorage['neon-dungeon-resume']    = class that was playing when the page unloaded (pagehide); boot() resumes it, so a reload goes straight back into the game
```

- The character (`G.char`, saved in `slots[cls]`) holds: `cls`, `level`, `xp`, `credits`, `stims`, `floor`, `maxFloor`, `skills` (rank per skill index), `slots` (`SLOT_N` = 7 skill-bar slots → skill index, `0` = basic attack; `sanitizeChar` pads older saves), `atk` (skill index on the attack button ⚔ / A / big touch button, default `0` = basic attack; it is empty when that is `0` and the basic attack is locked), `skillPoints` (`SP_PER_LEVEL` = 2 per level; `spV` marks saves that already got the retroactive points in `sanitizeChar`), `equip`, `inv`, `kills`, `created`, `wins`, `playTime`, `deaths`, `implants`, `implantFloors`, `implantPending`, `tier`, `bestTier`, `infWins` (Inferno victories, backfilled from `wins` for old Legend saves; cloud merge keeps the max), `rwd` (reward ramp level), `resetAt`, `diff` and `abyss` (the character's own difficulty: `startGame` applies it to `G.settings`, `setDifficulty`/`setAbyss` write it back; a character without one starts on Normal, never on the global choice), `here` (floor snapshot or null).
- `saveGame()` writes it (autosave every 20 s, on tab hide and after important actions like equipping or leveling), with the floor snapshot `here`, and marks the cloud dirty (`syncDirty(delay)`: 3 min while playing, 4 s elsewhere; an earlier scheduled sync is never postponed). Changing floor, hiding the tab and quitting to the menu sync right away.
- `sanitizeChar(c)` runs on load and is the single place where old saves are upgraded. Backfill every new field there.
- `sync.js` signs in with the Google OAuth implicit flow (public Client ID only) and stores one JSON file in the hidden `appDataFolder` of the user's own Drive (scope `drive.appdata`). `mergeProgress(local, cloud)`:
  - For each class, `mergeChar` keeps the more advanced character by `progressOf` = `[tier, level, maxFloor, kills, xp]`.
  - For each equip slot, it keeps the better item (`itemScore`).
  - `wins`, `playTime`, `deaths` and `bestTier` take the max.
  - Medal counters are per device and summed (`stats.dev`); sets (`stats.sets`) and unlocks (`ach`) are unioned.
  - A "New character" reset (`resetAt`) wins over an older character.
  - Shared stash (`mergeStash`): every stored item carries `st` (when it went in) and every withdrawal is logged in `stashOut[uid]` (when it came out). Items are unioned by uid and an item stays only if it went in after its last withdrawal, so nothing is lost and nothing is duplicated. The merge never trims the stash, even above 100.
  - Stash credits (`mergeBank`): each device only ever increases its own `in` (stored) and `out` (taken) totals, so the merge keeps the max per device per counter. Deposits from every device add up and a withdrawal never comes back.
- The character in play is never replaced mid-run; merged slots apply when the player returns to the menu.
- Backups (`backup.js`, 🛟 Backups in the menu): per class it keeps 2 automatic copies (`backupTick` in `saveGame`, at most one per 10 min of change), the character erased by "New" (`kind: 'reset'`, created in `startGame`; also when a reset from another device replaces a local character in `syncMerge`, `from: 'sync'`) and the character replaced by the last restore (`undo`). `restoreBackup` gives the copy `created = resetAt = now`, so it wins the merge everywhere. The backups go to the cloud as a second Drive file (`neon-dungeon-backup.json`, `syncBackups`), merged as a union and pruned again (`mergeBackups`).
- `confirmDialog(title, text, onYes, { wait, yes })`: Cancel always gets the focus, "yes" ignores clicks in the first 450 ms and `wait` keeps it disabled for N seconds (used by "New", 2 s).

## Input (`input.js`, `padglyphs.js`)

- `Input.update(dt)` merges four sources (`kb`, `mouse`, `touch`, `pad`) into named actions: `primary`, `s1`..`s7`, `stim`, `inv`, `skills`, `pause`, `map`. Read them with `Input.pressed(action)` (edge) or `Input.held[action]`.
- `Input.move` and `Input.aimStick` are analog vectors. `Input.mouse` has the cursor and `lmbPressed`.
- Menu navigation uses `Input.nav(name)` for `up`, `down`, `left`, `right`, `a`, `b`, `x`, `y`, `lb`, `rb`, `rt`, with key repeat. A `latch` makes sure quick taps that press and release within one frame are still seen.
- `G.lastInput` switches between `kb`, `pad` and `touch`. The body classes and the HUD labels follow it (`refreshKeyLabels`, `refreshPadLabels`).
- `padglyphs.js` detects Xbox / PlayStation (ps4/ps5) / Nintendo from the gamepad id. `padText('{A} Confirm')` renders the right glyphs.
- Touch: a virtual joystick on the canvas and skill buttons bound with `bindTouchButton(el, action)`.

## UI (`ui.js`, `index.html`, `css/style.css`)

- All panels already exist in `index.html` and are shown and hidden with classes. `ui.js` fills them (`renderChar`, `renderClassCards`, `openShop`, `openForge`, `openAch`, …).
- **Gamepad navigation:** `uiPadUpdate()` finds the topmost open panel (`PANEL_ORDER`), moves a `.gp-focus` highlight between `[data-nav]` elements by screen position, and maps `{A}` to click and `{B}` to back (`uiBack`). In the stash `{A}` stores or takes the item, `{X}` equips it from the stash and `{RT}` recycles it (stash items log the withdrawal in `stashOut`). In the character panel `{A}` equips or unequips, `{X}` recycles (or, in the skill tree, cycles the skill's bar slot), `{Y}` is the filtered Recycle on the equipment tab (rarities ticked in the Filter panel `panel-rfilter`, kept in `G.settings.recycle`; never favorites or items better than the equipped one), `{RS}` opens that filter, `{LB}`/`{RB}` switch tabs and `{RT}` toggles favorite.
- Feedback: `toast(html, cls, key)` (a `key` replaces the previous toast with the same key), `banner(title, sub)`, `confirmDialog(title, text, onYes)`, `floatText`.
- Readability under load: `updateFx` keeps `G.fxLoad` (a smoothed count of live particles); above ~220 the additive particles dim (down to 45 %) and `frame()` lowers the bloom strength (down to half of `bloomBase`). Enemies flash white at most every 0.2 s (`e.flashT`) and hit sparks come at most every 0.1 s per enemy (`e.sparkT`, crits always). `floatDmg` stops opening new numbers when the screen already holds about `innerWidth × innerHeight / 62000` of them (10–24), except on elites and bosses. Mythic, divine and primordial ground beams are short and fade out within 8 m of the player (`updatePickups`).
- Hit-stop and slow motion: `hitStop(s)` / `slowMo(s, k)` in `state.js` set `G.hitStop` / `G.slow` (real seconds); `frame()` in `main.js` then runs the game with `dt` scaled (×0.03 or ×`G.slowK`) while the camera, HUD, input and play time use the real `rdt`. Small stops are rate-limited (one per 0.25 s). Triggers live in `combat.js` (`killEnemy`, big boss hits, big hits on the player) and the perfect dodge (`perfectDodge` in `damagePlayer`: a hit during a short invulnerability, ≤ 0.9 s, granted in the last 0.45 s, detected in `updatePlayer` via `p.invT` / `p.invGrant`; pass `{ tick: true }` to `damagePlayer` for damage over time so it never counts). `G.settings.impact === false` turns it all off.
- Messages never cover the player: `fitMsgs()` in `ui.js` (run by `toast`, `banner` and every 0.12 s from `updateHUD`) projects the player's head (1.9 m) to the screen. Toasts that would reach it get `.fit-hide`, oldest first (they come back when there is room); if the guide card alone is too tall it gets `.fit-mini` (a tap still opens it, `data-force`); `#run-info` slides down (`transform`) when toasts cover it and that does not land on the player; the banner goes under the toasts if it fits above the head, otherwise under the player's feet.
- Messages never cover the event either: while the guide card is open, `guideArea()` in `events.js` returns the screen rectangles of the event's pieces (each child of `E.g` and of the `.g` groups in the event's arrays; world boxes rebuilt every 0.5 s, projected on every call; a big floor ring wider than 6 m only marks the edge of the area, so it doesn't count). If the card at the top would sit on them, `#toasts` moves under the player (`placeLow` in `ui.js`: from the feet, below any piece the player stands in, down to the skill bar; on touch between the idle joystick and the touch buttons) and gets `.low`, which lets taps and clicks pass through the card so the joystick and click-to-move still work (a quick touch tap without dragging on the card still toggles it, caught by window listeners in `updateGuide`). It only goes back to the top with a 30 px margin, so it does not flip at the edge. If neither place fits, the card shrinks to one line at the top as before. The banner also avoids the event's pieces and never sits behind the toasts.
- HUD: `updateHUD(dt)` (bars, skill cooldowns, buffs, minimap), `bossBar()`, `runHud()` (in touch mode it shows only the nearest mission, or the one that just progressed, and the others as icons), `mythHud()`.
- Layout must work from phone landscape (around 640×360) up to desktop. The `max-width: 760px` and `max-height: 520px` media queries handle small screens.

## i18n (`i18n.js`)

- `LANG` is `pt` or `en`, from `?lang=` or `navigator.language`.
- `L(pt, en)` picks the string. Because `LANG` is fixed at load, tables can call `L()` at module top level.
- `DICT` holds the keys for `index.html` (`data-i18n`, `data-i18n-html`, `data-i18n-title`). `t(key, vars)` reads them from JS.

## Audio (`audio.js`, `music.js`)

- `initAudio()` creates the `AudioContext` on the first user gesture, with `sfxBus` and `musBus` gains (`applyVolumes`).
- `sfx.name()` functions build each sound from `tone({ type, f, f2, dur, vol })` and `noise({ dur, vol, type, f, f2, q })`. `throttle(key, ms)` stops floods of the same sound.
- `music.js` `SONGS` describes each song as data: `bpm`, chord progressions `prog`, drum and bass step patterns, `arp`, `lead` timbre (`LEADS`) and `bassType` (`BASSES`), `chip` 8-bit drums, `mel` melodies (eighth notes, `-` hold, `.` rest) and `secs` (arrangement sections with active layers). `createMusic(ctx, dest, opts)` schedules it. Drums and bass come in during fights.
- `applyTrack()` follows `G.settings.track` (`'shuffle'` or a song index).
- `ANTHEM` (Neon Dawn) is an extra song outside `SONGS`, so it never enters the shuffle or the track option. `playAnthem(true)` fixes it during the true ending; `playAnthem(false)` (the ending-screen buttons) returns to the previous track setting.

## Medals (`ach.js`)

- `achAdd(counter, n)` adds to a per-device counter. `achMark(set, key)` adds to a set. `achKill(e)` records a kill.
- `achList()` builds the medal list lazily: `{ id, icon, tier, name, desc, cur(), goal }`.
- `achCheck()` runs every second and unlocks medals whose `cur() >= goal`, showing `medalPopup`. Unlock times are stored in `G.save.ach[id]`.

## Testing tips

There are no automated tests. The cheapest reliable check is a scripted headless browser:

1. Serve the repo: `npx http-server -p 8123 -s -c-1 .`
2. Start Edge with its own profile: `msedge --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --remote-debugging-port=9333 --user-data-dir=<temp dir> about:blank`
3. From Node 22+, `fetch('http://127.0.0.1:9333/json')`, open the page's `webSocketDebuggerUrl` with the built-in `WebSocket`, and send CDP commands: `Page.navigate`, `Emulation.setDeviceMetricsOverride`, `Emulation.setTouchEmulationEnabled`, `Runtime.evaluate` (with `awaitPromise` and `returnByValue`) and `Page.captureScreenshot`.
4. Inside `Runtime.evaluate`, import modules directly: `const m = await import('/js/main.js'); m.startGame('blade', true);`, then use `window.__G` and `window.__dbg` (`makeItem`, `spawnEnemy`, `nextFloor`, `sim`).
5. Run the same script for **every viewport** below, put the feature on screen (force the event, spawn the boss, open the panel), screenshot, run the overlap checker, and Read the screenshots.

### Viewports (desktop and mobile)

Every feature is checked on desktop **and** mobile (see [Verifying changes](../AGENTS.md#verifying-changes)):

| Pass | `setDeviceMetricsOverride` | Notes |
|---|---|---|
| Desktop | `{ width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }` | Keyboard+mouse HUD with the skill bar. Also try 1280×720. |
| Phone landscape | `{ width: 740, height: 360, mobile: true }` and `{ width: 667, height: 375, mobile: true }` | The `max-height: 520px` layouts. Touch buttons, joystick, compact missions. |
| Tablet | `{ width: 1024, height: 768, mobile: true }` | Touch buttons with the bigger layout. |
| Phone portrait | `{ width: 375, height: 740, mobile: true }` | Must show the rotate overlay (`body.portrait`) and pause. |

For the mobile passes also send `Emulation.setTouchEmulationEnabled({ enabled: true, maxTouchPoints: 5 })` and switch the game to touch mode before starting: `(await import('/js/input.js')).setTouchMode()`. Without it the desktop skill bar is shown instead of the touch buttons, and the test misses the real phone layout.

Put the worst case on screen: `?lang=pt` (longer texts), several missions/events active at once, a boss bar, the Abyss row, a long toast, the interact prompt, and open panels (inventory, skill tree, shop, forge).

### Layout checks (overlap and overflow)

Paste this into `Runtime.evaluate` (as `expression`, `returnByValue: true`) after the feature is on screen. It lists text that sits under a control (button, touch button, joystick, minimap, skill slot), text that goes off-screen, and text clipped by its box:

```js
(() => {
  const W = innerWidth, H = innerHeight, out = [];
  const shown = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const name = (el) => el.id ? '#' + el.id : el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '') + (el.parentElement?.id ? ' in #' + el.parentElement.id : '');
  const texts = [...document.querySelectorAll('body *')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && shown(el));
  const ctrls = [...document.querySelectorAll('button, [data-nav], .tbtn, #joy, #minimap-wrap, .skill, #top-buttons')].filter(shown);
  const inter = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  for (const t of texts) {
    const rt = t.getBoundingClientRect(), txt = '"' + t.textContent.trim().slice(0, 30) + '"';
    if (rt.left < -1 || rt.top < -1 || rt.right > W + 1 || rt.bottom > H + 1) out.push('OFF-SCREEN ' + name(t) + ' ' + txt);
    if (t.scrollWidth > t.clientWidth + 2 && getComputedStyle(t).overflowX !== 'visible') out.push('CLIPPED ' + name(t) + ' ' + txt);
    for (const c of ctrls) {
      if (c.contains(t) || t.contains(c)) continue;
      const a = inter(rt, c.getBoundingClientRect());
      if (a > 16) out.push('OVERLAP ' + name(t) + ' ' + txt + ' x ' + name(c) + ' (' + Math.round(a) + 'px²)');
    }
  }
  return [...new Set(out)];
})()
```

Reading the result:

- Wait ~3 s after `startGame` so the menu fade-out is over; otherwise the menu buttons show up as overlaps with the skill bar.
- The floor banner (`#banner-*`), the first intro toasts and the expanded `#ev-guide` on phones are temporary and may cross the minimap; run the check again after they fade (or ignore them). Everything else that overlaps, especially mission/event texts (`#run-info`, `#exit-prompt`, `#interact`, `#combo`, toasts) under touch buttons or the joystick, is a bug to fix.
- The checker can't see canvas drawings (minimap marks, 3D labels in `#labels` that follow the world). Check those in the screenshot.
- Re-run it with the panel or event state that the change introduces, not only the plain HUD.

### Balance report

`node tools/balance.mjs [class] [--json out.json] [--only "Abismo 100,Inferno andar 50"] [--fast] [--verbose]` (default class `blade`) prints a balance report in Markdown. It starts its own `http-server` (port 8124) and headless Edge (port 9334, temp profile), loads the game and runs `tools/balance-page.js` inside the page, so it always uses the real formulas (`makeItem`, `forgeItem`, `computeStats`, `spawnEnemy`, `hitEnemy`, `armorTaken`). It only kills the processes it started. Redirect the output to a file (`> report.md`) to keep it. `--only` runs just the named checkpoints, `--fast` skips the fight with powers, and `--eval "expr"` only evaluates an expression in the page (`window.__B` is the page module, e.g. `__B.debugFight(scene, ['lunge'], 4)` returns a trace) for debugging. `--verbose` writes the page logs (`[bal] ...`, e.g. how long each skill took to rank) to stderr.

- **Fight with powers** (`skillRun` in `balance-page.js`): runs the real game logic (`__dbg.sim`: `updatePlayer`, `SKILL_FN`, projectiles, summons, burns, mythic/primordial procs) with the player holding attack and pressing the bar powers when ready (cooldown and energy are real). The targets are 1 boss with 5 regular enemies around it, pinned and stunned on an open spot of floor 1; their HP is virtual (fake HP ×1e9, never die, execute effects count the real HP left), so the report gives real seconds-to-kill. The bar is picked by testing each active power alone at the rank it would have in a focused tree (half boss gain, half group gain); then the tree is re-spent on the bar + basic attack + passives and a 30 s fight is measured, plus the same build with only the basic attack and without forge / gems / tree / implants. On-kill effects don't count.

- **Progression path** (`STAGES` / `ABYSS_CK` in `balance.mjs`): Normal mode on Normal, Nightmare on Brutal, Inferno on Death, then Abyss 1→2000 in Inferno at 3 floors per Abyss level (checkpoints past 1000 use Transcendent gear). The character level comes from the XP of real floors (`startFloor`) summed along the path (kills only, no event XP or xp% bonuses; times `deepXp()`).
- **Character at each checkpoint:** all 6 slots with items of the ilvl that drops there (`lootIlvl`) and the best usual rarity (Prototype, Mythic, Divine, Primordial), forged to max, every socket with gems of the tier that drops there, tree points spread evenly over every unlocked power, implants from the boss floors cleared. Items are averaged over 8 seeds.
- **Tables:** kill speed (basic hits to kill a regular enemy, seconds for an elite and a boss), survival (enemy hits to die after armor, damage reduction and dodge), how much DPS each system adds (items, forge, gems, tree, implants), DPS by rarity and the defense numbers.
- The first tables (Golpe/DPS, weight of each system, rarity) only count the basic attack through `hitEnemy` (fast, averaged over 8 item seeds); the "Com poderes" tables come from the fight above (1 item seed). Use the numbers to compare checkpoints with each other; the fight with powers is closer to real fight times.
- To test a change, run it before and after and compare. To try another path, edit `STAGES` / `ABYSS_CK`; to try other gear, edit the `full` config in `run()` in `balance-page.js`.

### Other checks worth doing

- **Errors:** listen to `Runtime.exceptionThrown` and `Runtime.consoleAPICalled` (type `error`) during every pass.
- **Taps:** for a new touch button, dispatch `Input.dispatchTouchEvent` (`touchStart` / `touchEnd`) at its center and check the effect, so the button is really reachable (not covered by another element: `document.elementFromPoint(x, y)` should be the button or its child).
- **Gamepad:** fake a pad (below), walk the new menu with the D-pad and confirm every element gets focus and `{B}` closes it.
- **Save round trip:** for character or item changes, save, reload the page, continue the run and compare the field.
- **Resize/rotation:** switch the viewport between landscape and portrait mid-game and back; the HUD must recover and the game must unpause cleanly.
- **Long runs:** `__dbg.sim(60)` with the feature active, to catch errors and runaway counts (enemies, particles, `G.fx`) without rendering.

Gotchas:

- For real-time captures (README screenshots, effects in motion) start headless Edge with the GPU instead of SwiftShader: `--enable-gpu --ignore-gpu-blocklist --use-angle=d3d11`. It then runs at 60 fps, so you can dispatch `KeyboardEvent`s (`Digit1`…`Digit7`, `Space`) and capture skills mid-fight.
- Headless Chrome/Edge throttles `requestAnimationFrame` to about 1 fps, so input that depends on frames seems to be ignored. Step frames by hand: `Input.update(1/60); ui.uiPadUpdate(); Input.endFrame();`.
- To fake a gamepad, replace `navigator.getGamepads` with a function that returns an object with `id`, `mapping: 'standard'`, `axes` and 17 `buttons` (`{ pressed, value }`), then dispatch a `gamepadconnected` event. Standard button indices: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 View, 9 Start, 12–15 D-pad.
- Use `__dbg.sim(seconds)` to run game logic quickly without rendering (balance checks, spawn tests).
- Clean up: saves made by tests stay in that browser profile's localStorage, so always use a temporary `--user-data-dir`. When done, stop only the Edge process you started (by its PID), never every `msedge.exe`: the user may have their own browser open.
