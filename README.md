# Neon Dungeon

### ▶ [Play now: dliedke.github.io/neon-dungeon](https://dliedke.github.io/neon-dungeon/)

A cyberpunk isometric action RPG that runs right in the browser, on desktop and mobile.
The game is shown in **English or Portuguese** based on your browser language.

![A Netrunner holding off a horde of drones and mechs in the Data Core](docs/screenshots/horde-data-core.jpg)

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/valkyrie-star-swamp.jpg" alt="Valkyrie calling down lightning in the Fallen Star Swamp"><br><sub><b>Valkyrie</b> calling down lightning in the Fallen Star Swamp</sub></td>
    <td width="50%"><img src="docs/screenshots/blade-volcano.jpg" alt="Blade carving through a horde in the Volcanic Caldera"><br><sub><b>Blade</b> carving through a horde in the Volcanic Caldera</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/boss-omega-core.jpg" alt="Boss fight against the Omega Core"><br><sub>Boss fight: the <b>Omega Core</b> on the Sleeping God Mountain</sub></td>
    <td><img src="docs/screenshots/boss-gunship.jpg" alt="Boss fight against the Assault Gunship"><br><sub>Boss fight: the <b>Assault Gunship</b> in Hive City</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/huntress-orbital-station.jpg" alt="Huntress fighting elites on the Orbital Station"><br><sub><b>Huntress</b> against elites on the Orbital Station</sub></td>
    <td><img src="docs/screenshots/final-battle.jpg" alt="The final battle on floor 50"><br><sub>The <b>final battle</b> on floor 50: the bosses come in waves</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/event-gladiator-arena.jpg" alt="Gladiator Arena floor event"><br><sub>Floor event: the <b>Gladiator Arena</b></sub></td>
    <td><img src="docs/screenshots/event-mirror-duel.jpg" alt="Mirror Duel floor event"><br><sub>Floor event: the <b>Mirror Duel</b> against your own reflection</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/class-select.jpg" alt="Class selection screen"><br><sub>10 classes, each with its own skill tree</sub></td>
    <td><img src="docs/screenshots/mobile-touch.jpg" alt="Playing on a phone with touch controls"><br><sub>Plays on phones too, with touch controls (and on gamepad)</sub></td>
  </tr>
</table>

## The game

Descend through **50 floors**, defeat enemies, collect gear and find the glowing elevator on each one. Every 2 floors a boss guards the exit, and floor 50 is the final battle. Then do it again in **Nightmare** and **Inferno**, where the true ending waits.

- **10 classes** (Blade, Gunslinger, Netrunner, Iron Fist, Pyro, Frost, Juggernaut, Huntress, Valkyrie and Biohacker), each with its own save and a big skill tree: summons, black holes, transformations and more.
- **53 biomes** with their own hazards and creatures, special map layouts, **55 enemy types** and **17 bosses**.
- **180 floor events:** puzzles, minigames and challenges, plus shrines, rifts, gang wars, quests and floor anomalies.
- **Elemental reactions and power runes** that change how your skills hit.
- **Endless loot:** legendary, mythic, divine, primordial and transcendent items, 50 gem tiers, a blacksmith and a stash shared by all your characters.
- **9 difficulty levels**, then the **Abyss** from 1 to 2000, and **389 medals**.
- Autosave in the browser and **optional cloud save** in your own Google Drive.

📖 **[Full game guide](docs/GUIDE.md)**: [classes](docs/GUIDE.md#classes) · [biomes](docs/GUIDE.md#biomes) · [enemies](docs/GUIDE.md#enemies) · [events](docs/GUIDE.md#floor-events) · [bosses](docs/GUIDE.md#bosses) · [loot, difficulty and Abyss](docs/GUIDE.md#loot-and-progression)

## Controls

| | Move | Attack | Powers | Stim | Inventory / pause |
| --- | --- | --- | --- | --- | --- |
| **Keyboard + mouse** | Click or WASD | Click or Space | 1–7 | F | I / Esc |
| **Gamepad** | Left stick | A | X Y B LB RB LT RT | Click a stick | Select / Start |
| **Touch** | Drag on the left side | Buttons on the right | Buttons on the right | Button | On-screen buttons |

Attacks and skills aim automatically at the nearest enemy. On a phone you can install the game to the home screen.

## Development

Built with [Three.js](https://threejs.org/) and plain ES modules, with no build step. All models, sounds and music are generated in code.
To run locally, serve the folder with any web server and open http://localhost:8000 (add `?lang=en` or `?lang=pt` to force a language):

```bash
npx http-server -p 8000 -c-1
```

- [AGENTS.md](AGENTS.md): file layout, module map, conventions and the deploy routine, for contributors and AI coding agents.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the game works inside.
- [docs/CONTENT.md](docs/CONTENT.md): recipes for adding classes, enemies, bosses, biomes, items, events and more.
