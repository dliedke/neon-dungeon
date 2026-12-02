// Medalhas (conquistas): valem para a conta toda, não para um personagem.
// Contadores ficam por aparelho (stats.dev[id]) e o total é a soma: assim a sincronização
// com o Google junta dois aparelhos sem contar nada em dobro (cada aparelho só cresce).
// Conjuntos (biomas vistos, tipos abatidos, chefes...) ficam em stats.sets e se unem.
import { G } from './state.js';
import { L } from './i18n.js';
import { ETYPES, BOSS_ORDER, BIOME_BOSSES, diffRank, abyssLvl, abyssUnlocked, abyssBest } from './enemies.js';
import { CLASSES, CLASS_ORDER } from './classes.js';
import { THEMES } from './dungeon.js';
import { SLOTS } from './items.js';
import { SHRINES, SUPER_SHRINES } from './loot.js';
import { PET_KINDS } from './pets.js';
import { ANOMALIES } from './run.js';
import { REACTION_KINDS } from './elements.js';
import { toast, medalPopup, abyssUnlockedFx } from './ui.js';
import { sfx } from './audio.js';
import { sync } from './sync.js';
import { fmtPlay, fmt } from './utils.js';

const K_DEV = 'neon-dungeon:device';
let DEV = null;
export function devId() {
  if (DEV) return DEV;
  try {
    DEV = localStorage.getItem(K_DEV);
    if (!DEV) {
      DEV = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).slice(0, 12);
      localStorage.setItem(K_DEV, DEV);
    }
  } catch (e) {
    DEV = DEV || 'local';
  }
  return DEV;
}

export function ensureAch(save) {
  save.stats = save.stats || {};
  save.stats.dev = save.stats.dev || {};
  save.stats.sets = save.stats.sets || {};
  save.ach = save.ach || {};
}

// ---------- registro de eventos ----------
export function achAdd(key, n = 1) {
  const s = G.save.stats;
  const d = (s.dev[devId()] = s.dev[devId()] || {});
  d[key] = (d[key] || 0) + n;
}
export function achMark(set, key) {
  const s = G.save.stats.sets;
  (s[set] = s[set] || {})[key] = 1;
}
export const achTotal = (key) => total(key);
const total = (key) => Object.values(G.save.stats.dev).reduce((a, d) => a + (d[key] || 0), 0);
const count = (set) => Object.keys(G.save.stats.sets[set] || {}).length;
const has = (set, key) => !!(G.save.stats.sets[set] || {})[key];

// tempo total de jogo (segundos) da conta: contador por aparelho ('play'). Saves antigos
// (de antes do contador) usam a soma do tempo dos personagens, o que for maior.
export function playTotal() {
  if (!G.save || !G.save.stats) return 0;
  const chars = Object.values(G.save.slots || {}).reduce((a, c) => a + (c.playTime || 0), 0);
  return Math.max(total('play'), chars);
}

// inimigo derrotado pelo jogador
export function achKill(e) {
  if (e.type === 'barrel') return achAdd('barrels');
  achAdd('kills');
  achMark('types', e.type);
  if (e.elite) achAdd('elites');
  if (e.type === 'thief') achAdd('thieves');
  if (e.type === 'behemoth') achAdd('beasts');
  if (e.boss) {
    achAdd('bosses');
    achMark('bossTypes', e.type);
    if (e.fightT0 != null && G.t - e.fightT0 < 60) achMark('flags', 'fastBoss');
    if (diffRank() >= 2) achMark('flags', 'hardBoss');
    if (diffRank() >= 6) achMark('flags', 'chaosBoss');
    // Morte: abre o Abismo (todos os níveis). No Abismo, guarda o menor nível usado durante a luta
    // para as medalhas (subir o Abismo no fim da luta não conta)
    const before = abyssUnlocked();
    if (diffRank() >= 8) achMark('flags', 'deathBoss');
    const ab = Math.min(abyssLvl(), e.abyMin ?? abyssLvl());
    if (ab) achMark('abyss', String(ab));
    const now = abyssUnlocked();
    if (now > before) abyssUnlockedFx(now);
  }
}

// ---------- definições ----------
const chars = () => Object.values(G.save.slots || {});
const maxOf = (f) => chars().reduce((m, c) => Math.max(m, f(c) || 0), 0);
const BESTIARY = () => Object.keys(ETYPES).filter((k) => !ETYPES[k].boss && !['barrel', 'pylon', 'thief', 'behemoth', 'crack', 'bonepile', 'saltcrystal'].includes(k));

// tier: 0 bronze, 1 prata, 2 ouro, 3 platina
const TIERS = [
  { name: L('Bronze', 'Bronze'), css: '#d08a4a', reward: 100 },
  { name: L('Prata', 'Silver'), css: '#c8d2e6', reward: 300 },
  { name: L('Ouro', 'Gold'), css: '#ffd23d', reward: 1000 },
  { name: L('Platina', 'Platinum'), css: '#7af0ff', reward: 3000 },
];
export { TIERS };

// a lista é montada na primeira vez que é usada (os módulos se importam em círculo)
let A = null;
export function achList() {
  if (A) return A;
  A = [];
  const add = (id, icon, tier, name, desc, cur, goal = 1, show) => A.push({ id, icon, tier, name, desc, cur, goal, show });

  // abates
  for (const [n, t, ic, pt, en] of [
    [10, 0, '🔪', 'Primeiro Sangue Digital', 'First Digital Blood'],
    [100, 0, '🗡️', 'Limpeza de Rua', 'Street Sweeper'],
    [500, 1, '⚔️', 'Exterminador', 'Exterminator'],
    [1000, 1, '💀', 'Mil Circuitos Queimados', 'A Thousand Fried Circuits'],
    [5000, 2, '☠️', 'Lenda Urbana', 'Urban Legend'],
    [10000, 3, '🌋', 'Apocalipse Neon', 'Neon Apocalypse'],
  ]) add(`kills${n}`, ic, t, L(pt, en), L(`Derrote ${n.toLocaleString('pt-BR')} inimigos`, `Defeat ${n.toLocaleString('en')} enemies`), () => total('kills'), n);
  add('elite1', '⭐', 0, L('Caçador de Elite', 'Elite Hunter'), L('Derrote um inimigo de elite', 'Defeat an elite enemy'), () => total('elites'));
  add('elite25', '🌟', 1, L('Elite da Elite', 'Elite of the Elite'), L('Derrote 25 inimigos de elite', 'Defeat 25 elite enemies'), () => total('elites'), 25);
  add('elite100', '✨', 2, L('Pesadelo das Elites', 'Bane of Elites'), L('Derrote 100 inimigos de elite', 'Defeat 100 elite enemies'), () => total('elites'), 100);
  add('pdodge1', '💨', 0, L('Reflexo Neon', 'Neon Reflex'), L('Faça uma esquiva perfeita (avance, role ou teleporte bem na hora do golpe)', 'Pull off a perfect dodge (dash, roll or teleport right as a hit lands)'), () => total('pdodge'));
  add('pdodge50', '🌀', 2, L('Intocável', 'Untouchable'), L('Faça 50 esquivas perfeitas', 'Pull off 50 perfect dodges'), () => total('pdodge'), 50);
  add('react1', '⚗️', 0, L('Química de Rua', 'Street Chemistry'), L('Provoque uma reação entre elementos (vapor, estilhaçar, curto-circuito...)', 'Trigger an elemental reaction (steam, shatter, short circuit...)'), () => total('reactions'));
  add('react200', '🧪', 2, L('Laboratório Ambulante', 'Walking Lab'), L('Provoque 200 reações entre elementos', 'Trigger 200 elemental reactions'), () => total('reactions'), 200);
  add('reactAll', '🌈', 2, L('Tabela Periódica', 'Periodic Table'), L(`Provoque as ${REACTION_KINDS.length} reações diferentes entre elementos`, `Trigger all ${REACTION_KINDS.length} different elemental reactions`), () => count('reactions'), REACTION_KINDS.length);

  // chefes
  const BOSS_ICON = { boss: '🤖', queen: '🕷️', scrap: '🧲', reaper: '👻', gunship: '🚁', hacker: '💻', omega: '🔴', rootcol: '🌳', leviathan: '🐍', cgolem: '💎', wyrm: '🐉', stoneking: '🦂', stormlord: '🌩️', magma: '🌋', toyking: '🤡', clockmaster: '🕰️', kraken: '🐙' };
  for (const b of [...BOSS_ORDER, ...BIOME_BOSSES]) {
    add(`boss_${b}`, BOSS_ICON[b] || '👑', b === 'omega' ? 2 : 1, L(`Derrubou: ${ETYPES[b].name}`, `Took down: ${ETYPES[b].name}`), L(`Derrote ${ETYPES[b].name}`, `Defeat ${ETYPES[b].name}`), () => (has('bossTypes', b) ? 1 : 0));
  }
  add('bosses10', '👑', 2, L('Matador de Chefes', 'Boss Slayer'), L('Derrote 10 chefes', 'Defeat 10 bosses'), () => total('bosses'), 10);
  add('bosses25', '🏆', 3, L('Rei do Submundo', 'King of the Underworld'), L('Derrote 25 chefes', 'Defeat 25 bosses'), () => total('bosses'), 25);
  add('bossesAll', '🗺️', 3, L('Caçador de Chefes', 'Boss Hunter'), L(`Derrote os ${BOSS_ORDER.length + BIOME_BOSSES.length} chefes diferentes`, `Defeat all ${BOSS_ORDER.length + BIOME_BOSSES.length} different bosses`), () => [...BOSS_ORDER, ...BIOME_BOSSES].filter((b) => has('bossTypes', b)).length, BOSS_ORDER.length + BIOME_BOSSES.length);
  add('fastBoss', '⏱️', 2, L('Speedrun', 'Speedrun'), L('Derrote um chefe em menos de 60 segundos', 'Defeat a boss in under 60 seconds'), () => (has('flags', 'fastBoss') ? 1 : 0));
  add('chaosBoss', '🌀', 2, L('Senhor do Caos', 'Lord of Chaos'), L('Derrote um chefe no Caos ou acima', 'Defeat a boss on Chaos or above'), () => (has('flags', 'chaosBoss') ? 1 : 0));
  add('deathBoss', '⚰️', 3, L('Dança com a Morte', 'Dance with Death'), L('Derrote um chefe no Morte', 'Defeat a boss on Death'), () => (has('flags', 'deathBoss') ? 1 : 0));
  add('abyss1', '🕳️', 3, L('Olhando o Abismo', 'Gazing into the Abyss'), L('Derrote um chefe no Abismo 1 ou acima', 'Defeat a boss on Abyss 1 or above'), () => (abyssBest() >= 1 ? 1 : 0));
  add('abyss5', '🌑', 3, L('O Abismo Olha de Volta', 'The Abyss Gazes Back'), L('Derrote um chefe no Abismo 5 ou acima', 'Defeat a boss on Abyss 5 or above'), () => (abyssBest() >= 5 ? 1 : 0));
  add('abyss10', '👁️', 3, L('Senhor do Abismo', 'Lord of the Abyss'), L('Derrote um chefe no Abismo 10', 'Defeat a boss on Abyss 10'), () => (abyssBest() >= 10 ? 1 : 0));
  add('abyss20', '🌋', 3, L('Fogo do Abismo', 'Abyssal Fire'), L('Derrote um chefe no Abismo 20 ou acima', 'Defeat a boss on Abyss 20 or above'), () => (abyssBest() >= 20 ? 1 : 0));
  add('abyss30', '🌌', 3, L('Fundo do Vazio', 'Bottom of the Void'), L('Derrote um chefe no Abismo 30', 'Defeat a boss on Abyss 30'), () => (abyssBest() >= 30 ? 1 : 0));
  add('abyss40', '🌠', 3, L('Além do Vazio', 'Beyond the Void'), L('Derrote um chefe no Abismo 40 ou acima', 'Defeat a boss on Abyss 40 or above'), () => (abyssBest() >= 40 ? 1 : 0));
  add('abyss75', '🔱', 3, L('Sem Fundo', 'Bottomless'), L('Derrote um chefe no Abismo 75 ou acima', 'Defeat a boss on Abyss 75 or above'), () => (abyssBest() >= 75 ? 1 : 0));
  add('abyss100', '💯', 3, L('Centésimo Degrau', 'The Hundredth Step'), L('Derrote um chefe no Abismo 100', 'Defeat a boss on Abyss 100'), () => (abyssBest() >= 100 ? 1 : 0));
  add('abyss50', '♾️', 3, L('Fim do Abismo', 'End of the Abyss'), L('Derrote um chefe no Abismo 50', 'Defeat a boss on Abyss 50'), () => (abyssBest() >= 50 ? 1 : 0));
  add('abyss150', '🌗', 3, L('Meio Caminho do Vazio', 'Halfway to the Void'), L('Derrote um chefe no Abismo 150 ou acima', 'Defeat a boss on Abyss 150 or above'), () => (abyssBest() >= 150 ? 1 : 0));
  add('abyss200', '👑', 3, L('Fundo do Abismo', 'Bottom of the Abyss'), L('Derrote um chefe no Abismo 200', 'Defeat a boss on Abyss 200'), () => (abyssBest() >= 200 ? 1 : 0));
  add('abyss300', '🩸', 3, L('Rio Carmesim', 'Crimson River'), L('Derrote um chefe no Abismo 300 ou acima', 'Defeat a boss on Abyss 300 or above'), () => (abyssBest() >= 300 ? 1 : 0));
  add('abyss400', '💀', 3, L('Necrópole', 'Necropolis'), L('Derrote um chefe no Abismo 400 ou acima', 'Defeat a boss on Abyss 400 or above'), () => (abyssBest() >= 400 ? 1 : 0));
  add('abyss500', '👁️', 3, L('O Fundo Verdadeiro', 'The True Bottom'), L('Derrote um chefe no Abismo 500', 'Defeat a boss on Abyss 500'), () => (abyssBest() >= 500 ? 1 : 0));
  add('abyss600', '🌑', 3, L('Penumbra', 'Penumbra'), L('Derrote um chefe no Abismo 600 ou acima', 'Defeat a boss on Abyss 600 or above'), () => (abyssBest() >= 600 ? 1 : 0));
  add('abyss700', '🌗', 3, L('Crepúsculo', 'Twilight'), L('Derrote um chefe no Abismo 700 ou acima', 'Defeat a boss on Abyss 700 or above'), () => (abyssBest() >= 700 ? 1 : 0));
  add('abyss800', '🌕', 3, L('Lua de Sangue', 'Blood Moon'), L('Derrote um chefe no Abismo 800 ou acima', 'Defeat a boss on Abyss 800 or above'), () => (abyssBest() >= 800 ? 1 : 0));
  add('abyss900', '💠', 3, L('Núcleo Cristalino', 'Crystal Core'), L('Derrote um chefe no Abismo 900 ou acima', 'Defeat a boss on Abyss 900 or above'), () => (abyssBest() >= 900 ? 1 : 0));
  add('abyss1000', '♾️', 3, L('O Milésimo', 'The Thousandth'), L('Derrote um chefe no Abismo 1000', 'Defeat a boss on Abyss 1000'), () => (abyssBest() >= 1000 ? 1 : 0));
  add('abyss1250', '☄️', 3, L('Cinturão de Asteroides', 'Asteroid Belt'), L('Derrote um chefe no Abismo 1250 ou acima', 'Defeat a boss on Abyss 1250 or above'), () => (abyssBest() >= 1250 ? 1 : 0));
  add('abyss1500', '🌗', 3, L('Meio do Caminho', 'Halfway Point'), L('Derrote um chefe no Abismo 1500 ou acima', 'Defeat a boss on Abyss 1500 or above'), () => (abyssBest() >= 1500 ? 1 : 0));
  add('abyss1750', '⏳', 3, L('Fim da Areia', 'End of Sand'), L('Derrote um chefe no Abismo 1750 ou acima', 'Defeat a boss on Abyss 1750 or above'), () => (abyssBest() >= 1750 ? 1 : 0));
  add('abyss2000', '✨', 3, L('O Fim do Abismo', 'The End of the Abyss'), L('Derrote um chefe no Abismo 2000', 'Defeat a boss on Abyss 2000'), () => (abyssBest() >= 2000 ? 1 : 0));
  add('winAbyss1000', '🌟', 3, L('Além do Milésimo', 'Beyond the Thousandth'), L('Vença a batalha final no Abismo 1000 ou acima', 'Win the final battle on Abyss 1000 or above'), () => (has('flags', 'winAbyss1000') ? 1 : 0));
  add('hardBoss', '🔥', 2, L('Sem Piedade', 'No Mercy'), L('Derrote um chefe no Difícil ou acima', 'Defeat a boss on Hard or above'), () => (has('flags', 'hardBoss') ? 1 : 0));

  // batalha final (andar 50)
  const NB = BOSS_ORDER.length;
  add('win', '🏁', 2, L('Fim de Jogo', 'Game Over… for Them'), L(`Vença a batalha final contra os ${NB} chefes no andar 50`, `Win the final battle against all ${NB} bosses on floor 50`), () => total('wins'));
  add('winNoDeath', '💯', 3, L('Intocável', 'Untouchable'), L('Vença a batalha final sem morrer no andar 50', 'Win the final battle without dying on floor 50'), () => (has('flags', 'winNoDeath') ? 1 : 0));
  add('winHard', '😈', 3, L('Lenda Implacável', 'Relentless Legend'), L('Vença a batalha final no Difícil ou acima', 'Win the final battle on Hard or above'), () => (has('flags', 'winHard') ? 1 : 0));
  // vitórias nas dificuldades mais altas
  for (const [id, ic, pt, en, dpt, den] of [
    ['winInsane', '🤯', 'Insanidade Total', 'Total Insanity', 'no Insano ou acima', 'on Insane or above'],
    ['winChaos', '🌀', 'Mestre do Caos', 'Master of Chaos', 'no Caos ou acima', 'on Chaos or above'],
    ['winApocalypse', '☄️', 'Sobrevivente do Apocalipse', 'Apocalypse Survivor', 'no Apocalipse ou acima', 'on Apocalypse or above'],
    ['winDeath', '💀', 'A Morte Perdeu', 'Death Lost', 'no Morte', 'on Death'],
    ['winAbyss', '🕳️', 'Do Fundo do Abismo', 'From the Depths of the Abyss', 'no Abismo 10', 'on Abyss 10'],
  ]) add(id, ic, 3, L(pt, en), L(`Vença a batalha final ${dpt}`, `Win the final battle ${den}`), () => (has('flags', id) ? 1 : 0));
  add('winFast', '⚡', 3, L('Blitz Final', 'Final Blitz'), L('Vença a batalha final em menos de 10 minutos', 'Win the final battle in under 10 minutes'), () => (has('flags', 'winFast') ? 1 : 0));
  add('finalDuo', '✌️', 2, L('Dois Coelhos', 'Two Birds, One Stone'), L('Na batalha final, derrote dois chefes com menos de 5 segundos de diferença', 'In the final battle, defeat two bosses less than 5 seconds apart'), () => (has('flags', 'finalDuo') ? 1 : 0));
  add('winNightmare', '☠️', 3, L('Despertar do Pesadelo', 'Nightmare Survivor'), L('Vença o jogo no modo Pesadelo', 'Beat the game in Nightmare mode'), () => (has('flags', 'winNightmare') ? 1 : 0));
  add('winInferno', '🌋', 3, L('Senhor do Inferno', 'Lord of Inferno'), L('Vença o jogo no modo Inferno', 'Beat the game in Inferno mode'), () => (has('flags', 'winInferno') ? 1 : 0));
  add('win5', '🔁', 2, L('Revanche', 'Rematch'), L('Vença a batalha final 5 vezes', 'Win the final battle 5 times'), () => total('wins'), 5);
  add('win3cls', '🎭', 2, L('Trio Lendário', 'Legendary Trio'), L('Vença o jogo com 3 classes diferentes', 'Beat the game with 3 different classes'), () => count('winClasses'), 3);
  add('winAll', '👑', 3, L('Os Dez Heróis', 'The Ten Heroes'), L(`Vença o jogo com as ${CLASS_ORDER.length} classes`, `Beat the game with all ${CLASS_ORDER.length} classes`), () => count('winClasses'), CLASS_ORDER.length);

  // profundidade e nível
  for (const [n, t, ic] of [[5, 0, '🛗'], [10, 1, '⬇️'], [15, 1, '🕳️'], [20, 2, '🌑'], [25, 2, '🪐'], [30, 2, '🧭'], [40, 3, '🌌'], [50, 3, '🏁']]) {
    add(`floor${n}`, ic, t, L(`Andar ${n}`, `Floor ${n}`), L(`Chegue ao andar ${n} com qualquer classe`, `Reach floor ${n} with any class`), () => maxOf((c) => c.maxFloor || c.floor), n);
  }
  for (const [n, t, ic, pt, en] of [[5, 0, '📈', 'Pegando o Jeito', 'Getting the Hang of It'], [10, 1, '💪', 'Veterano', 'Veteran'], [25, 2, '🦾', 'Cromado até os Ossos', 'Chrome to the Bone'], [50, 3, '🧬', 'Evolução Avançada', 'Advanced Evolution'], [100, 3, '🧠', 'Pós-Humano', 'Posthuman'], [200, 3, '👑', 'Evolução Máxima', 'Maximum Evolution']]) {
    add(`level${n}`, ic, t, L(pt, en), L(`Chegue ao nível ${n}`, `Reach level ${n}`), () => maxOf((c) => c.level), n);
  }

  // classes
  add('allClasses', '🎭', 1, L('Identidade Múltipla', 'Multiple Identities'), L(`Jogue com as ${CLASS_ORDER.length} classes`, `Play all ${CLASS_ORDER.length} classes`), () => CLASS_ORDER.filter((k) => G.save.slots[k]).length, CLASS_ORDER.length);
  for (const k of CLASS_ORDER) {
    add(`class10_${k}`, '🎖️', 0, L(`Mestre: ${CLASSES[k].name}`, `Master: ${CLASSES[k].name}`), L(`Chegue ao nível 10 com ${CLASSES[k].name}`, `Reach level 10 as ${CLASSES[k].name}`), () => (G.save.slots[k] ? G.save.slots[k].level : 0), 10);
  }
  add('allClasses10', '🌈', 3, L('Esquadrão Completo', 'Full Squad'), L('Chegue ao nível 10 com todas as classes', 'Reach level 10 with every class'), () => CLASS_ORDER.filter((k) => G.save.slots[k] && G.save.slots[k].level >= 10).length, CLASS_ORDER.length);

  // poderes e equipamento
  add('fullTree', '🌳', 2, L('Árvore Completa', 'Full Tree'), L('Libere os 9 poderes de uma classe', 'Unlock all 9 powers of a class'), () => maxOf((c) => (c.skills || []).slice(0, 9).filter((r) => r > 0).length), 9);
  add('lateTree', '🌌', 2, L('Galhos do Topo', 'Top Branches'), L('Libere os 3 passivos avançados (níveis 20, 28 e 36) de uma classe', 'Unlock the 3 advanced passives (levels 20, 28 and 36) of a class'), () => maxOf((c) => (CLASSES[c.cls]?.skills || []).filter((sk, i) => sk.late && (c.skills || [])[i] > 0).length), 3);
  add('advTree', '⚜️', 3, L('Arsenal Completo', 'Full Arsenal'), L('Libere os 4 poderes avançados (níveis 40, 50, 60 e 70) de uma classe', 'Unlock the 4 advanced powers (levels 40, 50, 60 and 70) of a class'), () => maxOf((c) => (CLASSES[c.cls]?.skills || []).filter((sk, i) => sk.adv && (c.skills || [])[i] > 0).length), 4);
  add('supTree', '💠', 3, L('Mente Suprema', 'Supreme Mind'), L('Libere os 4 passivos supremos (níveis 72 a 96) de uma classe', 'Unlock the 4 supreme passives (levels 72 to 96) of a class'), () => maxOf((c) => (CLASSES[c.cls]?.skills || []).filter((sk, i) => sk.sup && (c.skills || [])[i] > 0).length), 4);
  add('apexTree', '👑', 3, L('Ápice', 'Apex'), L('Libere os 4 ataques supremos (níveis 76 a 100) de uma classe', 'Unlock the 4 supreme attacks (levels 76 to 100) of a class'), () => maxOf((c) => (CLASSES[c.cls]?.skills || []).filter((sk, i) => sk.apex && (c.skills || [])[i] > 0).length), 4);
  add('mythTree', '🌌', 3, L('Mito Vivo', 'Living Myth'), L('Libere os 5 ataques míticos (níveis 104 a 136) de uma classe', 'Unlock the 5 mythic attacks (levels 104 to 136) of a class'), () => maxOf((c) => (CLASSES[c.cls]?.skills || []).filter((sk, i) => sk.myth && (c.skills || [])[i] > 0).length), 5);
  add('wardTree', '🛡️', 3, L('Muralha Mítica', 'Mythic Bulwark'), L('Libere as 5 defesas míticas (níveis 108 a 140) de uma classe', 'Unlock the 5 mythic defenses (levels 108 to 140) of a class'), () => maxOf((c) => (CLASSES[c.cls]?.skills || []).filter((sk, i) => sk.ward && (c.skills || [])[i] > 0).length), 5);
  add('ranks100', '💎', 3, L('Mestre dos Poderes', 'Master of Powers'), L('Some 100 níveis de poderes num mesmo personagem', 'Reach 100 total power ranks on one character'), () => maxOf((c) => (c.skills || []).reduce((a, r) => a + (r || 0), 0)), 100);
  add('rank10', '🔟', 1, L('Especialista', 'Specialist'), L('Leve um poder ao nível 10', 'Take a power to rank 10'), () => maxOf((c) => Math.max(0, ...(c.skills || [0]))), 10);
  add('rank100', '💯', 3, L('Ápice do Poder', 'Peak of Power'), L('Leve um poder ao nível 100', 'Take a power to rank 100'), () => maxOf((c) => Math.max(0, ...(c.skills || [0]))), 100);
  add('rank150', '🌟', 3, L('Além do Ápice', 'Beyond the Peak'), L('Leve um poder ao nível 150', 'Take a power to rank 150'), () => maxOf((c) => Math.max(0, ...(c.skills || [0]))), 150);
  add('rank200', '👑', 3, L('Poder Absoluto', 'Absolute Power'), L('Leve um poder ao nível 200', 'Take a power to rank 200'), () => maxOf((c) => Math.max(0, ...(c.skills || [0]))), 200);
  add('rank300', '🔱', 3, L('Poder Lendário', 'Legendary Power'), L('Leve um poder ao nível 300', 'Take a power to rank 300'), () => maxOf((c) => Math.max(0, ...(c.skills || [0]))), 300);
  add('rank500', '♾️', 3, L('Poder Infinito', 'Infinite Power'), L('Leve um poder ao nível 500', 'Take a power to rank 500'), () => maxOf((c) => Math.max(0, ...(c.skills || [0]))), 500);
  add('geared', '🛡️', 1, L('Bem Equipado', 'Well Equipped'), L('Use itens raros ou melhores em todos os espaços', 'Wear rare or better items in every slot'), () => maxOf((c) => SLOTS.filter((s) => c.equip && c.equip[s] && c.equip[s].rarity >= 2).length), SLOTS.length);
  add('legend1', '🟠', 1, L('Protótipo', 'Prototype'), L('Encontre um item lendário (protótipo)', 'Find a legendary (prototype) item'), () => total('legendaries'));
  add('legend10', '🧡', 2, L('Colecionador de Protótipos', 'Prototype Collector'), L('Encontre 10 itens lendários', 'Find 10 legendary items'), () => total('legendaries'), 10);
  add('myth1', '🟣', 2, L('Toque Mítico', 'Mythic Touch'), L('Encontre um item mítico', 'Find a mythic item'), () => total('mythics'));
  add('myth5', '💜', 3, L('Caçador de Míticos', 'Mythic Hunter'), L('Encontre 5 itens míticos', 'Find 5 mythic items'), () => total('mythics'), 5);
  // itens divinos (acima do mítico)
  const divPlus = (c) => Math.max(0, ...[...Object.values(c.equip || {}), ...(c.inv || [])].filter((it) => it && it.rarity >= 5).map((it) => it.plus | 0));
  add('div1', '⚡', 3, L('Toque Divino', 'Divine Touch'), L('Encontre um item divino', 'Find a divine item'), () => total('divines'));
  add('div6', '🏛️', 3, L('Panteão', 'Pantheon'), L('Use 6 itens divinos ao mesmo tempo', 'Wear 6 divine items at once'), () => maxOf((c) => SLOTS.filter((s) => c.equip && c.equip[s] && c.equip[s].rarity >= 5).length), SLOTS.length);
  add('divForge', '🔱', 3, L('Forja dos Deuses', 'Forge of the Gods'), L('Aprimore um item divino até +15', 'Upgrade a divine item to +15'), () => maxOf(divPlus), 15);
  // itens primordiais (acima do divino)
  add('prim1', '✺', 3, L('Antes dos Deuses', 'Before the Gods'), L('Encontre um item primordial', 'Find a primordial item'), () => total('primordials'));
  add('prim6', '🔆', 3, L('Gênese', 'Genesis'), L('Use 6 itens primordiais ao mesmo tempo', 'Wear 6 primordial items at once'), () => maxOf((c) => SLOTS.filter((s) => c.equip && c.equip[s] && c.equip[s].rarity >= 6).length), SLOTS.length);
  // itens transcendentes (acima do primordial, só no Abismo 1000+)
  add('trans1', '✷', 3, L('Transcendência', 'Transcendence'), L('Encontre um item transcendente', 'Find a transcendent item'), () => total('transcendents'));
  add('trans6', '🌟', 3, L('Ascensão', 'Ascension'), L('Use 6 itens transcendentes ao mesmo tempo', 'Wear 6 transcendent items at once'), () => maxOf((c) => SLOTS.filter((s) => c.equip && c.equip[s] && c.equip[s].rarity >= 7).length), SLOTS.length);
  add('forge1', '⚒️', 0, L('Aprendiz de Ferreiro', 'Apprentice Smith'), L('Aprimore um item no ferreiro', 'Upgrade an item at the blacksmith'), () => total('forges'));
  add('forge50', '🔨', 2, L('Mestre Forjador', 'Master Forger'), L('Aprimore itens 50 vezes no ferreiro', 'Upgrade items 50 times at the blacksmith'), () => total('forges'), 50);
  // gemas
  add('gem1', '💎', 0, L('Garimpeiro', 'Prospector'), L('Engaste uma gema no equipamento', 'Socket a gem into your gear'), () => total('gemSocket'));
  add('gemFuse25', '⚗️', 1, L('Lapidador', 'Gemcutter'), L('Funda gemas 25 vezes', 'Fuse gems 25 times'), () => total('gemFuse'), 25);
  add('gemPerfect', '🔷', 2, L('Joia Perfeita', 'Perfect Jewel'), L('Crie uma gema Perfeita', 'Create a Perfect gem'), () => (has('flags', 'gemPerfect') ? 1 : 0));
  add('gemNeon', '🌈', 3, L('Coração de Neon', 'Neon Heart'), L('Crie uma gema Neon (nível VII, libera o poder da gema)', 'Create a Neon gem (tier VII, unlocks the gem’s power)'), () => (has('flags', 'gemNeon') ? 1 : 0));
  add('gemSingular', '✴️', 3, L('Joia Singular', 'Singular Jewel'), L('Crie uma gema Singular (nível X)', 'Create a Singular gem (tier X)'), () => (has('flags', 'gemSingular') ? 1 : 0));
  add('gemApex', '💠', 3, L('Joia Absoluta', 'Absolute Jewel'), L('Crie uma gema Absoluta (nível XX)', 'Create an Absolute gem (tier XX)'), () => (has('flags', 'gemApex') ? 1 : 0));
  add('gemImperial', '👑', 3, L('Joia Imperial', 'Imperial Jewel'), L('Crie uma gema Imperial (nível XXX)', 'Create an Imperial gem (tier XXX)'), () => (has('flags', 'gemImperial') ? 1 : 0));
  add('gemHyper', '🌌', 3, L('Joia Hiperneon', 'Hyperneon Jewel'), L('Crie uma gema Hiperneon, o nível máximo (L)', 'Create a Hyperneon gem, the highest tier (L)'), () => (has('flags', 'gemHyper') ? 1 : 0));
  add('forgeMax', '🌟', 2, L('Obra-Prima', 'Masterpiece'), L('Aprimore um item até o nível máximo', 'Upgrade an item to its maximum level'), () => total('forgeMax'));

  // mundo
  add('biomes5', '🗺️', 0, L('Explorador', 'Explorer'), L('Visite 5 biomas diferentes', 'Visit 5 different biomes'), () => count('biomes'), 5);
  add('biomesAll', '🌍', 2, L('Turista do Apocalipse', 'Apocalypse Tourist'), L(`Visite os ${THEMES.length} biomas`, `Visit all ${THEMES.length} biomes`), () => count('biomes'), THEMES.length);
  add('bestiary10', '📖', 1, L('Bestiário', 'Bestiary'), L('Derrote 10 tipos diferentes de inimigo', 'Defeat 10 different enemy types'), () => BESTIARY().filter((k) => has('types', k)).length, 10);
  add('bestiaryAll', '📚', 2, L('Enciclopédia do Submundo', 'Underworld Encyclopedia'), L('Derrote todos os tipos de inimigo comuns', 'Defeat every regular enemy type'), () => BESTIARY().filter((k) => has('types', k)).length, BESTIARY().length);

  // eventos
  add('thief1', '💰', 1, L('Pega Ladrão!', 'Stop, Thief!'), L('Derrote um Ladrão de Dados', 'Take down a Data Thief'), () => total('thieves'));
  add('thief10', '🤑', 2, L('Caçador de Recompensas', 'Bounty Hunter'), L('Derrote 10 Ladrões de Dados', 'Take down 10 Data Thieves'), () => total('thieves'), 10);
  add('thiefEsc', '💨', 0, L('Quase…', 'So Close…'), L('Deixe um Ladrão de Dados escapar', 'Let a Data Thief get away'), () => total('thiefEscapes'));
  add('beast1', '🦏', 1, L('Domador de Feras', 'Beast Tamer'), L('Derrote um Behemoth Furioso', 'Take down a Raging Behemoth'), () => total('beasts'));
  add('beast10', '🐲', 2, L('Caçador de Colossos', 'Colossus Hunter'), L('Derrote 10 Behemoths Furiosos', 'Take down 10 Raging Behemoths'), () => total('beasts'), 10);
  // runas (runes.js)
  add('rune1', 'ᚱ', 0, L('Gravado em Pedra', 'Set in Stone'), L('Engaste uma runa num poder', 'Socket a rune into a power'), () => total('runeSockets'));
  add('runeAll', '🔣', 2, L('Mestre das Runas', 'Rune Master'), L('Engaste os 8 tipos de runa', 'Socket all 8 kinds of rune'), () => count('runeKinds'), 8);
  add('runeV', '💠', 2, L('Runa Ancestral', 'Ancestral Rune'), L('Funda uma runa até o nível V', 'Fuse a rune up to tier V'), () => (has('flags', 'runeV') ? 1 : 0));
  // mundo vivo (world.js, npcs.js)
  add('feud25', '⚔️', 1, L('Dividir para Conquistar', 'Divide and Conquer'), L('Deixe as gangues rivais derrubarem 25 inimigos', 'Let rival gangs take down 25 enemies'), () => total('feudKills'), 25);
  add('feud250', '🔥', 2, L('Rei do Caos Urbano', 'King of Urban Chaos'), L('Deixe as gangues rivais derrubarem 250 inimigos', 'Let rival gangs take down 250 enemies'), () => total('feudKills'), 250);
  add('hunter1', '☠️', 1, L('Caçador do Caçador', 'Hunt the Hunter'), L('Derrube um Caçador da Invasão', 'Take down an Invasion Hunter'), () => total('hunters'));
  add('hunter10', '💀', 2, L('Ninguém Me Pega', 'Nobody Catches Me'), L('Derrube 10 Caçadores da Invasão', 'Take down 10 Invasion Hunters'), () => total('hunters'), 10);
  add('quest1', '💬', 0, L('Ouvido Amigo', 'Friendly Ear'), L('Cumpra uma missão de Eco, Doc Vex ou Kira', 'Complete a quest for Eco, Doc Vex or Kira'), () => total('quests'));
  add('quest25', '🤝', 2, L('Amigo das Ruas', 'Friend of the Streets'), L('Cumpra 25 missões dos personagens', 'Complete 25 character quests'), () => total('quests'), 25);
  add('ecoAll', '👻', 2, L('Memória Restaurada', 'Memory Restored'), L('Recupere as 8 memórias da Eco', "Recover all 8 of Eco's memories"), () => count('ecoMem'), 8);
  add('shrine1', '🔮', 0, L('Abençoado', 'Blessed'), L('Use um Santuário Neon', 'Use a Neon Shrine'), () => total('shrines'));
  add('shrineAll', '💎', 1, L('Peregrino', 'Pilgrim'), L(`Use os ${Object.keys(SHRINES).length} tipos de santuário`, `Use all ${Object.keys(SHRINES).length} kinds of shrine`), () => Object.keys(SHRINES).filter((k) => has('shrineKinds', k)).length, Object.keys(SHRINES).length);
  add('pet1', '🐾', 0, L('Amigo dos Bichos', 'Animal Friend'), L('Faça um bichinho seguir você', 'Get a critter to follow you'), () => total('pets'));
  add('pet25', '🦴', 1, L('Encantador de Bichos', 'Critter Whisperer'), L('Faça 25 bichinhos seguirem você', 'Get 25 critters to follow you'), () => total('pets'), 25);
  add('petAll', '🐶', 2, L('Arca Neon', 'Neon Ark'), L(`Faça amizade com os ${Object.keys(PET_KINDS).length} tipos de bichinho`, `Befriend all ${Object.keys(PET_KINDS).length} kinds of critter`), () => Object.keys(PET_KINDS).filter((k) => has('petKinds', k)).length, Object.keys(PET_KINDS).length);
  add('shrine50', '🛐', 2, L('Devoto do Neon', 'Neon Devotee'), L('Use 50 santuários', 'Use 50 shrines'), () => total('shrines'), 50);
  add('shrineSuper', '🦸', 1, L('Super-Herói', 'Superhero'), L(`Use os ${SUPER_SHRINES.length} santuários especiais`, `Use all ${SUPER_SHRINES.length} special shrines`), () => SUPER_SHRINES.filter((k) => has('shrineKinds', k)).length, SUPER_SHRINES.length);
  add('shrineSup', '⛩️', 1, L('Supremo', 'Supreme'), L('Use um Santuário Supremo', 'Use a Supreme Shrine'), () => total('shrineSup'));
  add('contract1', '📜', 0, L('Freelancer', 'Freelancer'), L('Cumpra um contrato', 'Complete a contract'), () => total('contracts'));
  add('contract10', '🖋️', 1, L('Mercenário', 'Mercenary'), L('Cumpra 10 contratos', 'Complete 10 contracts'), () => total('contracts'), 10);
  add('contract50', '🎩', 2, L('Lenda dos Contratos', 'Contract Legend'), L('Cumpra 50 contratos', 'Complete 50 contracts'), () => total('contracts'), 50);
  add('clear1', '🧹', 0, L('Faxina Completa', 'Clean Sweep'), L('Limpe um andar inteiro: nenhum inimigo restante', 'Clear a whole floor: no enemies left'), () => total('clears'));
  add('clear10', '🧽', 1, L('Pente-Fino', 'Fine-Tooth Comb'), L('Limpe 10 andares inteiros', 'Clear 10 whole floors'), () => total('clears'), 10);
  add('clear50', '🏙️', 2, L('Zelador do Submundo', 'Underworld Janitor'), L('Limpe 50 andares inteiros', 'Clear 50 whole floors'), () => total('clears'), 50);
  add('clear150', '✨', 3, L('Nem Um Parafuso Solto', 'Not a Bolt Left'), L('Limpe 150 andares inteiros', 'Clear 150 whole floors'), () => total('clears'), 150);
  add('clearBig', '🧨', 2, L('Arrastão', 'Dragnet'), L('Limpe um andar que começou com 30 inimigos ou mais', 'Clear a floor that started with 30 or more enemies'), () => (has('flags', 'clearBig') ? 1 : 0));
  add('rift1', '🌀', 0, L('Fenda Fechada', 'Rift Closed'), L('Feche uma Fenda de Desafio', 'Close a Challenge Rift'), () => total('rifts'));
  add('rift10', '🌌', 2, L('Caçador de Fendas', 'Rift Hunter'), L('Feche 10 Fendas de Desafio', 'Close 10 Challenge Rifts'), () => total('rifts'), 10);
  add('rift50', '🕳️', 3, L('Senhor das Fendas', 'Rift Lord'), L('Feche 50 Fendas de Desafio', 'Close 50 Challenge Rifts'), () => total('rifts'), 50);
  add('riftMax', '🌠', 2, L('Até a Última Onda', 'To the Last Wave'), L('Feche uma Fenda de 10 ondas', 'Close a 10-wave Rift'), () => (has('flags', 'riftMax') ? 1 : 0));
  add('combo25', '🔥', 1, L('Imparável', 'Unstoppable'), L('Faça um combo de 25 abates', 'Reach a 25-kill combo'), () => (has('flags', 'combo25') ? 1 : 0));
  add('combo50', '🌪️', 2, L('Massacre', 'Massacre'), L('Faça um combo de 50 abates', 'Reach a 50-kill combo'), () => (has('flags', 'combo50') ? 1 : 0));
  add('combo100', '☄️', 3, L('Tempestade Neon', 'Neon Storm'), L('Faça um combo de 100 abates', 'Reach a 100-kill combo'), () => (has('flags', 'combo100') ? 1 : 0));
  add('anomalyAll', '🧪', 2, L('Caos Controlado', 'Controlled Chaos'), L(`Termine andares com as ${Object.keys(ANOMALIES).length} anomalias`, `Clear floors under all ${Object.keys(ANOMALIES).length} anomalies`), () => Object.keys(ANOMALIES).filter((k) => has('anomaliesDone', k)).length, Object.keys(ANOMALIES).length);
  add('goldImplant', '🥇', 1, L('Implante Dourado', 'Golden Implant'), L('Instale um implante dourado', 'Install a golden implant'), () => (has('flags', 'goldImplant') ? 1 : 0));
  add('implants9', '🤖', 2, L('Ciborgue Completo', 'Full Cyborg'), L('Ganhe os 9 implantes dos chefes com um personagem', 'Earn all 9 boss implants with one character'), () => maxOf((c) => (c.implantFloors || []).length), 9);
  add('chest10', '📦', 0, L('Arrombador', 'Safecracker'), L('Abra 10 cofres', 'Open 10 loot caches'), () => total('chests'), 10);
  add('chest100', '🗃️', 2, L('Saqueador Profissional', 'Professional Looter'), L('Abra 100 cofres', 'Open 100 loot caches'), () => total('chests'), 100);

  // eventos e quebra-cabeças dos andares
  const evMedals = {
    terminals: ['🖥️', 0, L('Memória de Silício', 'Silicon Memory'), L('Complete uma Sequência de Terminais', 'Complete a Terminal Sequence')],
    lights: ['💡', 0, L('Luz Própria', 'Lights On'), L('Acenda todo o Piso de Luzes', 'Light up a whole Light Floor')],
    prisms: ['🔺', 0, L('Óptica Avançada', 'Advanced Optics'), L('Leve o laser até o receptor nos Prismas de Laser', 'Guide the laser to the receiver in Laser Prisms')],
    upload: ['📡', 0, L('Download Concluído', 'Transfer Complete'), L('Conclua um Upload de Dados', 'Finish a Data Upload')],
    bomb: ['💣', 1, L('Fio Vermelho', 'Red Wire'), L('Desarme uma Bomba-Relógio', 'Defuse a Time Bomb')],
    wanted: ['🎯', 1, L('Xerife Neon', 'Neon Sheriff'), L('Capture um Procurado', 'Bring down a Wanted target')],
    shards: ['💠', 0, L('Colecionador de Dados', 'Data Collector'), L('Recupere todos os fragmentos numa Caça aos Fragmentos', 'Recover every shard in a Shard Hunt')],
    prisoner: ['⛓️', 0, L('Libertador', 'Liberator'), L('Liberte um Prisioneiro', 'Free a Prisoner')],
    relay: ['🏁', 0, L('Piloto de Circuito', 'Circuit Racer'), L('Complete um Circuito Neon', 'Finish a Neon Circuit')],
    signal: ['📶', 0, L('Caçador de Sinais', 'Signal Hunter'), L('Desenterre o cofre de um Sinal Perdido', 'Dig up the cache of a Lost Signal')],
    servers: ['🗄️', 1, L('Formatador', 'Hard Reset'), L('Destrua os Servidores Corrompidos', 'Destroy the Corrupted Servers')],
    escort: ['🛸', 0, L('Guarda-Costas', 'Bodyguard'), L('Leve o drone até o destino numa Escolta do Drone', 'Get the drone to its destination in a Drone Escort')],
    pairs: ['🃏', 0, L('Memória de Elefante', 'Elephant Memory'), L('Ache todos os pares em Pares de Memória', 'Find every pair in Memory Pairs')],
    meteor: ['☄️', 0, L('Caçador de Estrelas', 'Star Catcher'), L('Pegue todos os cristais numa Chuva de Meteoros', 'Catch every crystal in a Meteor Shower')],
    vault: ['💰', 0, L('Chuva de Dinheiro', 'Money Rain'), L('Esvazie um Cofre Rachado', 'Empty a Cracked Vault')],
    arena: ['⚔️', 1, L('Gladiador', 'Gladiator'), L('Vença o campeão da Arena de Gladiadores', 'Beat the champion of a Gladiator Arena')],
    pandora: ['🎁', 0, L('Curiosidade Mortal', 'Curiosity'), L('Abra uma Caixa de Pandora e sobreviva', "Open a Pandora's Box and live")],
    shell: ['🎲', 0, L('Olho de Lince', 'Eagle Eye'), L('Ache o prêmio no Jogo dos Baús', 'Find the prize in a Chest Shuffle')],
    mirror: ['🪞', 1, L('Encare a Si Mesmo', 'Face Yourself'), L('Vença seu reflexo num Duelo de Espelho', 'Beat your reflection in a Mirror Duel')],
    ball: ['⚽', 0, L('Artilheiro', 'Top Scorer'), L('Faça gol na Bola de Plasma', 'Score in a Plasma Ball')],
    watcher: ['👁️', 0, L('Estátua', 'Statue'), L('Chegue ao Olho Vigia', "Reach the Watcher's Eye")],
    race: ['👻', 0, L('Mais Rápido que um Fantasma', 'Faster Than a Ghost'), L('Vença uma Corrida Fantasma', 'Win a Ghost Race')],
    spinner: ['🌀', 0, L('Olho do Furacão', 'Eye of the Storm'), L('Chegue ao centro de um Laser Giratório', 'Reach the center of a Laser Spinner')],
    herd: ['🐑', 0, L('Pastor Digital', 'Digital Shepherd'), L('Recolha o Rebanho de Drones', 'Pen the Drone Herd')],
    trap: ['🧭', 0, L('Pé Leve', 'Light Feet'), L('Atravesse um Piso Falso', 'Cross a Trap Floor')],
    lasers: ['🚧', 0, L('Contorcionista', 'Contortionist'), L('Pegue a joia numa Travessia de Lasers', 'Grab the gem in a Laser Crossing')],
    purge: ['🦠', 0, L('Antivírus', 'Antivirus'), L('Limpe toda a corrupção num Expurgo', 'Clean all the corruption in a Purge')],
    runner: ['🪙', 0, L('Pega-Pega', "Tag, You're It"), L('Capture o Drone Fujão', 'Catch the Runaway Drone')],
    totems: ['🗿', 0, L('Contador de Anéis', 'Ring Counter'), L('Golpeie os Totens Dançantes na ordem', 'Hit the Dancing Totems in order')],
    altar: ['🩸', 1, L('Pacto de Sangue', 'Blood Pact'), L('Faça as 3 oferendas num Altar de Sangue', 'Make all 3 offerings at a Blood Altar')],
    gallery: ['🎯', 1, L('Atirador de Elite', 'Sharpshooter'), L('Acerte todos os alvos pedidos numa Galeria de Tiro', 'Hit every required target in a Shooting Gallery')],
    idol: ['🏺', 1, L('Arqueólogo', 'Archaeologist'), L('Leve o Ídolo Amaldiçoado até o altar', 'Carry the Cursed Idol to its altar')],
    dance: ['🕺', 0, L('Pé de Valsa', 'Dancing Queen'), L('Conclua uma Dança Neon', 'Finish a Neon Dance')],
    sokoban: ['📦', 0, L('Carregador', 'Mover'), L('Ponha os 3 cubos nas placas das Caixas de Energia', 'Put the 3 cubes on the plates in Power Crates')],
    pipes: ['🚰', 0, L('Encanador', 'Plumber'), L('Ligue a caixa d’água ao ralo no Encanamento', 'Join the tank to the drain in Plumbing')],
    piano: ['🎹', 0, L('Ouvido Absoluto', 'Perfect Pitch'), L('Toque a melodia certa no Teclado Gigante', 'Play the right tune on the Giant Keyboard')],
    maze: ['🔦', 0, L('Fio de Ariadne', 'Ariadne’s Thread'), L('Saia do Labirinto de Luz', 'Reach the orb in the Light Maze')],
    bridge: ['🌉', 0, L('Equilibrista', 'Tightrope Walker'), L('Atravesse a Ponte que Desaba', 'Cross the Collapsing Bridge')],
    paint: ['🎨', 1, L('Pintor Neon', 'Neon Painter'), L('Pinte o chão de azul antes que os inimigos o pintem de vermelho', 'Paint the floor blue before the enemies paint it red')],
    hide: ['🛢️', 0, L('Detetive', 'Detective'), L('Ache o ladrão no Esconde-esconde', 'Find the thief in Hide and Seek')],
    statues: ['🗽', 1, L('Jogo da Estátua', 'Statue Game'), L('Pegue os 3 orbes entre as Estátuas Vivas', 'Grab the 3 orbs among the Living Statues')],
    cannon: ['💥', 0, L('Artilheiro Neon', 'Neon Gunner'), L('Derrube os 3 alvos do Canhão de Neon', 'Knock down all 3 targets of the Neon Cannon')],
    golem: ['🤖', 1, L('Engenheiro de Golens', 'Golem Engineer'), L('Monte o golem com as 4 peças e vença os inimigos', 'Assemble the golem from its 4 parts and beat the enemies')],
    fishing: ['🎣', 0, L('Pescador de Dados', 'Data Angler'), L('Pegue 5 peixes na Pesca de Dados', 'Catch 5 fish in Data Fishing')],
    dominos: ['🁣', 0, L('Efeito Dominó', 'Domino Effect'), L('Derrube a fila inteira de Dominós', 'Topple the whole row of Dominoes')],
    bounty2: ['🎯', 1, L('Dupla Fatal', 'Deadly Duo'), L('Abata os dois alvos da Caçada em Dupla juntos', 'Take down both targets of the Double Hunt together')],
    tower: ['🗼', 1, L('Guardião do Núcleo', 'Core Guardian'), L('Defenda o núcleo das 4 ondas da Torre de Defesa', 'Defend the core from all 4 waves of Tower Defense')],
    bells: ['🔔', 0, L('Carrilhão', 'Carillon'), L('Toque os 5 Sinos Afinados na ordem', 'Ring the 5 Tuned Bells in order')],
    garden2: ['🌱', 0, L('Mão Verde', 'Green Thumb'), L('Regue as 5 mudas do jardim', 'Water the garden’s 5 saplings')],
    courier: ['📦', 1, L('Entregador Intocável', 'Untouchable Courier'), L('Entregue o pacote sem tomar dano', 'Deliver the package without taking damage')],
    ghosthunt: ['👻', 1, L('Caça-Fantasmas', 'Ghostbuster'), L('Derrote todos os fantasmas na luz da lanterna', 'Beat all the ghosts in the lantern light')],
    pinata: ['🪅', 0, L('Festa Neon', 'Neon Party'), L('Estoure a Piñata Gigante', 'Burst the Giant Piñata')],
    elements: ['🔥', 0, L('Mestre dos Elementos', 'Elemental Master'), L('Acenda as 3 tochas do Altar dos Elementos', 'Light the 3 torches of the Elements Altar')],
    snake: ['🐍', 1, L('Cobra Gigante', 'Giant Snake'), L('Pegue 8 orbes na Cobra de Luz', 'Grab 8 orbs in the Light Snake')],
    mines: ['💣', 0, L('Desminador', 'Deminer'), L('Atravesse o Campo Minado', 'Cross the Minefield')],
    tug: ['🪢', 0, L('Braço de Ferro', 'Iron Arm'), L('Vença o Cabo de Guerra contra o robô', 'Win the Tug of War against the robot')],
    beacon: ['🏮', 1, L('Guardião da Luz', 'Light Keeper'), L('Acenda os 4 Faróis ao mesmo tempo', 'Light all 4 Beacons at once')],
    juggle: ['🤹', 1, L('Malabarista', 'Juggler'), L('Mantenha as 3 bolas no ar por 32 segundos', 'Keep the 3 balls in the air for 32 seconds')],
    sculpt: ['🗿', 0, L('Escultor', 'Sculptor'), L('Quebre só os blocos certos da Escultura', 'Break only the right blocks of the Sculpture')],
    portal: ['🌀', 1, L('Viajante dos Portais', 'Portal Traveler'), L('Resgate as 3 orbes dos Portais Pareados', 'Rescue the 3 orbs of the Paired Portals')],
    king: ['👑', 1, L('Rei da Colina', 'King of the Hill'), L('Domine a colina por 22 segundos', 'Hold the hill for 22 seconds')],
    chairs: ['🪑', 0, L('Rei da Cadeira', 'Chair Champion'), L('Vença a Dança das Cadeiras contra os 3 robôs', 'Beat the 3 robots at Musical Chairs')],
    treadmill: ['🏃', 0, L('Contra a Corrente', 'Against the Flow'), L('Atravesse a Esteira Neon', 'Cross the Neon Treadmill')],
    rps: ['✊', 0, L('Pedra no Sapato', 'Rock Solid'), L('Vença o robô no Jokenpô', 'Beat the robot at Rock Paper Scissors')],
    stacker: ['🧱', 0, L('Mestre de Obras', 'Master Builder'), L('Empilhe os 6 blocos da Torre de Blocos', 'Stack the 6 blocks of the Block Tower')],
    sumo: ['🤼', 1, L('Yokozuna', 'Yokozuna'), L('Jogue o robô para fora do ringue 3 vezes no Sumô', 'Push the robot out of the ring 3 times in Sumo')],
    mirrorwalk: ['🪞', 0, L('Do Outro Lado', 'Through the Looking Glass'), L('Leve a sombra a todas as placas verdes nos Passos Espelhados', 'Take the shadow to every green pad in Mirrored Steps')],
    buzz: ['⚡', 0, L('Mão Firme', 'Steady Hand'), L('Chegue ao fim do Fio Elétrico', 'Reach the end of the Buzz Wire')],
    bowling: ['🎳', 0, L('Strike Neon', 'Neon Strike'), L('Derrube os 10 pinos no Boliche Neon', 'Knock down all 10 pins in Neon Bowling')],
    acid: ['☂️', 0, L('Sequinho', 'High and Dry'), L('Fique 20s embaixo do guarda-chuva na Chuva Ácida', 'Stay under the umbrella for 20s in Acid Rain')],
    lava: ['🌋', 0, L('Pés de Amianto', 'Fireproof Feet'), L('Sobreviva às 8 ondas de O Chão é Lava', 'Survive the 8 waves of The Floor is Lava')],
    hunter: ['🛸', 1, L('Inalcançável', 'Uncatchable'), L('Toque as 8 bases fugindo do Caçador', 'Touch the 8 bases while running from the Hunter')],
    fireflies: ['✨', 0, L('Pote de Luz', 'Jar of Light'), L('Pegue 8 Vaga-lumes acesos', 'Catch 8 glowing Fireflies')],
    math: ['➕', 0, L('Calculadora Humana', 'Human Calculator'), L('Acerte 5 contas na Matemática Rápida', 'Get 5 sums right in Quick Math')],
    frogger: ['🚗', 0, L('Pedestre Neon', 'Neon Pedestrian'), L('Atravesse o Tráfego Neon e volte', 'Cross the Neon Traffic and come back')],
    wheel: ['🎡', 0, L('Sorte Grande', 'Big Win'), L('Saque um prêmio na Roda da Fortuna', 'Cash out a prize at the Wheel of Fortune')],
    colors: ['🎨', 0, L('Pintor de Luz', 'Light Painter'), L('Forme as 4 cores na Mistura de Cores', 'Mix all 4 colors in the Color Mixer')],
    hilo: ['🔢', 0, L('Palpite Certeiro', 'Good Hunch'), L('Acerte 5 palpites no Maior ou Menor', 'Get 5 guesses right in Higher or Lower')],
    simon: ['🗣️', 0, L('O Mestre Mandou', 'Simon Said So'), L('Siga 6 ordens certas no O Mestre Mandou', 'Get 6 orders right in Simon Says')],
    tictac: ['⭕', 0, L('Três em Linha', 'Three in a Row'), L('Vença o robô no Jogo da Velha', 'Beat the robot at Tic-Tac-Toe')],
    wind: ['🌬️', 0, L('Pé no Chão', 'Rooted'), L('Fique 15s no centro da Ventania', 'Hold the center of the Gale for 15s')],
    spell: ['🔤', 0, L('Soletrador', 'Speller'), L('Soletre a palavra inteira no Soletrando', 'Spell the whole word in the Spelling Bee')],
    pups: ['🐶', 1, L('Pastor de Filhotes', 'Puppy Shepherd'), L('Leve os 5 Filhotes Perdidos ao cercado', 'Bring the 5 Lost Pups to the pen')],
    dynamo: ['🔋', 1, L('Gerador Humano', 'Human Generator'), L('Dê as 5 voltas do Dínamo', 'Run the 5 laps of the Dynamo')],
    spy: ['🕵️', 1, L('Contraespionagem', 'Counterintelligence'), L('Ache os 3 espiões na multidão', 'Find the 3 spies in the crowd')],
    tennis: ['🎾', 0, L('Match Point', 'Match Point'), L('Vença o robô no Tênis de Luz', 'Beat the robot at Light Tennis')],
    stopwatch: ['⏱️', 1, L('Relógio Interno', 'Inner Clock'), L('Pare o Cronômetro Cego em 5,00s', 'Stop the Blind Stopwatch at 5.00s')],
    cook: ['🍲', 0, L('Chef Neon', 'Neon Chef'), L('Prepare as 3 receitas da Cozinha Neon', 'Cook the 3 recipes of the Neon Kitchen')],
    potato: ['💣', 0, L('Mãos Rápidas', 'Quick Hands'), L('Faça 8 passes na Batata Quente', 'Make 8 passes in Hot Potato')],
    thinice: ['🧊', 1, L('Patinador', 'Skater'), L('Passe por todos os ladrilhos do Gelo Fino', 'Cross every tile of the Thin Ice')],
    whack: ['🐹', 0, L('Martelo de Ouro', 'Golden Mallet'), L('Vença o Acerte a Toupeira', 'Beat Whack-a-Mole')],
    golf: ['⛳', 0, L('Taco de Ouro', 'Golden Club'), L('Acerte o buraco no Minigolfe', 'Sink the ball in Mini Golf')],
    pac: ['👾', 1, L('Comilão', 'Big Eater'), L('Coma todas as pastilhas do Come-Come', 'Eat every pellet in Muncher')],
    wires: ['✂️', 1, L('Mão Firme', 'Steady Hands'), L('Desarme as 3 bombas do Corte o Fio', 'Defuse the 3 bombs in Cut the Wire')],
    shadow: ['👤', 0, L('Detetive de Sombras', 'Shadow Detective'), L('Vença o Qual é a Sombra?', 'Beat Whose Shadow?')],
    count: ['🧮', 0, L('Contador Oficial', 'Official Counter'), L('Vença a Contagem', 'Beat Headcount')],
    truth: ['❓', 0, L('Enciclopédia Ambulante', 'Walking Encyclopedia'), L('Vença o Verdadeiro ou Falso', 'Beat True or False')],
    hanoi: ['🗼', 1, L('Monge de Hanói', 'Monk of Hanoi'), L('Mude a Torre de Hanói', 'Move the Tower of Hanoi')],
    slide: ['🧩', 1, L('Peça por Peça', 'Piece by Piece'), L('Monte o Quebra-cabeça Deslizante', 'Solve the Sliding Puzzle')],
    code: ['🔐', 1, L('Arrombador', 'Codebreaker'), L('Descubra a Senha Secreta', 'Crack the Secret Code')],
    nim: ['🥢', 0, L('Último Palito', 'Last Stick'), L('Vença o robô no Jogo dos Palitos', 'Beat the robot at the Stick Game')],
    darts: ['🏹', 0, L('Na Mosca', 'Bullseye'), L('Faça os pontos pedidos nos Dardos Neon', 'Score the target in Neon Darts')],
    crane: ['🧸', 0, L('Rei da Garra', 'Claw King'), L('Pegue 3 bichinhos na Máquina de Garra', 'Grab 3 plushies from the Claw Machine')],
    fire: ['🧯', 0, L('Bombeiro', 'Firefighter'), L('Apague todo o Fogo', 'Put out the whole Fire')],
    tilt: ['🎱', 0, L('Equilíbrio Perfeito', 'Perfect Balance'), L('Leve 3 bolas ao buraco na Mesa Inclinada', 'Sink 3 balls on the Tilt Table')],
    sort: ['🔴', 0, L('Tudo Arrumado', 'Neat and Tidy'), L('Separe as Cores', 'Sort the Colors')],
    where: ['🔍', 0, L('Nada me Escapa', 'Nothing Gets Past Me'), L('Vença o Onde Estava?', 'Beat Where Was It?')],
    knight: ['♞', 1, L('Cavaleiro do Xadrez', 'Chess Knight'), L('Pegue as 3 estrelas no Pulo do Cavalo', "Grab the 3 stars in Knight's Jump")],
    keeper: ['🧤', 0, L('Paredão', 'The Wall'), L('Faça as defesas do Goleiro', 'Make the saves in Goalkeeper')],
    traffic: ['🚦', 1, L('Agente de Trânsito', 'Traffic Warden'), L('Deixe os carros passarem no Guarda de Trânsito', 'Get the cars through in Traffic Cop')],
    block: ['🌈', 0, L('Pé de Coelho', 'Rabbit Feet'), L('Sobreviva às rodadas da Cor Certa', 'Survive every round of Color Rush')],
    balloon: ['🎈', 0, L('Fôlego de Sobra', 'Lungs of Steel'), L('Encha os 3 balões', 'Blow up the 3 balloons')],
    order: ['🫧', 0, L('Em Ordem', 'In Order'), L('Estoure as Bolhas em Ordem', 'Pop the Bubbles in Order')],
    ladders: ['🎲', 0, L('Sobe e Desce', 'Up and Down'), L('Vença o robô nas Cobras e Escadas', 'Beat the robot at Snakes and Ladders')],
    pattern: ['🔷', 0, L('Mente Lógica', 'Logical Mind'), L('Vença o Qual Vem Depois?', 'Beat What Comes Next?')],
    rings: ['💿', 0, L('Alinhamento Cósmico', 'Cosmic Alignment'), L('Alinhe os Anéis', 'Align the Rings')],
    navy: ['⚓', 1, L('Almirante', 'Admiral'), L('Afunde a frota na Batalha Naval', 'Sink the fleet in Battleship')],
    duel: ['🤠', 1, L('Gatilho Rápido', 'Quick Draw'), L('Vença o Duelo ao Meio-Dia', 'Win the High Noon Duel')],
    stealth: ['📹', 1, L('Fantasma', 'Ghost'), L('Chegue ao cofre nas Câmeras de Segurança', 'Reach the vault in Security Cameras')],
    copy: ['🖼️', 0, L('Copista', 'Copyist'), L('Copie o Desenho', 'Copy the Drawing')],
    odd: ['🔎', 0, L('Destoa', 'Stands Out'), L('Ache o Intruso', 'Find the Odd One Out')],
    clock: ['🕰️', 0, L('Pontual', 'Punctual'), L('Acerte as horas em Que Horas São?', 'Read the time in What Time Is It?')],
    fruit: ['🍉', 0, L('Salada de Frutas', 'Fruit Salad'), L('Vença Fatie as Frutas', 'Win Fruit Slice')],
    dots: ['✏️', 0, L('Traço Firme', 'Steady Line'), L('Vença Ligue os Pontos', 'Win Connect the Dots')],
    blackjack: ['🃏', 1, L('Banca Quebrada', 'Broke the Bank'), L('Vença o Vinte-e-Um', 'Win Twenty-One')],
    lightsout: ['💡', 1, L('Breu Total', 'Pitch Dark'), L('Apague todas as luzes', 'Turn off every light in Lights Out')],
    eggs: ['🥚', 0, L('Mãos de Galinha', 'Egg Hands'), L('Vença Pegue os Ovos', 'Win Egg Catch')],
    hockey: ['🏒', 1, L('Rei do Disco', 'Puck King'), L('Vença o Hóquei de Mesa', 'Win Air Hockey')],
    flag: ['🚩', 1, L('Porta-Bandeira', 'Flag Bearer'), L('Vença Pegue a Bandeira', 'Win Capture the Flag')],
    dodge: ['🏐', 0, L('Corpo Mole', 'Rubber Body'), L('Sobreviva à Queimada', 'Survive Dodgeball')],
    stroop: ['🎨', 1, L('Cabeça Fria', 'Cool Head'), L('Vença Cor da Palavra', 'Win Ink Color')],
    sudoku: ['🔢', 1, L('Lógico', 'Logician'), L('Resolva o Minissudoku', 'Solve the Mini Sudoku')],
    freeze: ['🧊', 0, L('Picolé', 'Popsicle'), L('Congele todos no Pega-Congela', 'Freeze everyone in Freeze Tag')],
    hopscotch: ['🪨', 0, L('Céu Alcançado', 'Reached the Sky'), L('Vença a Amarelinha', 'Win Hopscotch')],
    pool: ['🎱', 1, L('Mesa Limpa', 'Clean Table'), L('Encaçape tudo na Sinuca', 'Pocket every ball in Pool')],
    breakout: ['🧱', 0, L('Demolidor', 'Wrecker'), L('Quebre todos os blocos', 'Break every brick in Breakout')],
    conveyor: ['📦', 0, L('Logística', 'Logistics'), L('Vença a Esteira', 'Win Conveyor Belt')],
    lumber: ['🪓', 0, L('Lenhador', 'Lumberjack'), L('Vença o Lenhador', 'Win Lumberjack')],
    puck: ['🥌', 1, L('Curling Neon', 'Neon Curling'), L('Vença Disco no Gelo', 'Win Ice Puck')],
    plinko: ['⚪', 0, L('Caiu Bem', 'Good Drop'), L('Vença o Plinko', 'Win Plinko')],
    multiples: ['✖️', 0, L('Tabuada', 'Times Tables'), L('Vença o Caminho dos Múltiplos', 'Win Multiples Path')],
    diff: ['🔍', 0, L('Detalhista', 'Detail Hunter'), L('Vença o Jogo dos Erros', 'Win Spot the Difference')],
    connect4: ['🔴', 1, L('Quatro em Linha', 'Four Up'), L('Vença o robô no Lig 4', 'Beat the robot at Four in a Row')],
    flood: ['🌊', 1, L('Maré Alta', 'High Tide'), L('Vença o Inunde', 'Win Flood It')],
    queens: ['♛', 1, L('Corte Real', 'Royal Court'), L('Resolva as Rainhas', 'Solve Queens')],
    gears: ['⚙️', 0, L('Mecânico', 'Mechanic'), L('Vença as Engrenagens', 'Win Gears')],
    anvil: ['🔨', 0, L('Ferreiro', 'Smith'), L('Forje na Bigorna', 'Forge at the Anvil')],
    shadowtrail: ['👥', 1, L('Mais Rápido que a Sombra', 'Outran the Shadow'), L('Vença Sua Sombra', 'Win Your Shadow')],
    cyclone: ['🌀', 0, L('Parada Certa', 'Perfect Stop'), L('Vença o Ciclone', 'Win Cyclone')],
    basket: ['🏀', 0, L('Cestinha', 'Top Scorer'), L('Vença o Basquete', 'Win Basketball')],
    redlight: ['🚦', 0, L('Estátua', 'Statue'), L('Vença a Batatinha Frita 1, 2, 3', 'Win Red Light, Green Light')],
    icecrate: ['🧊', 0, L('Patinador de Caixas', 'Crate Skater'), L('Vença as Caixas no Gelo', 'Win Ice Crates')],
    curling: ['🥌', 0, L('Na Casa', 'In the House'), L('Vença o Curling Neon', 'Win Neon Curling')],
    rope: ['🎪', 1, L('Equilibrista', 'Tightrope Walker'), L('Vença a Corda Bamba', 'Win Tightrope')],
    jewels: ['💎', 0, L('Joalheiro', 'Jeweler'), L('Vença as Joias em Linha', 'Win Jewel Lines')],
    merge: ['🔢', 0, L('Somador', 'Merger'), L('Vença o Funde os Números', 'Win Merge the Numbers')],
    pixel: ['🖼️', 0, L('Artista Lógico', 'Logic Artist'), L('Vença o Pixel Lógico', 'Win Logic Pixels')],
    torch: ['🔥', 0, L('Portador da Chama', 'Flame Bearer'), L('Vença o Revezamento da Tocha', 'Win Torch Relay')],
    wallhole: ['🧱', 0, L('Contorcionista', 'Contortionist'), L('Vença o Buraco na Parede', 'Win Hole in the Wall')],
    arrows: ['🤖', 0, L('Domador de Robôs', 'Robot Tamer'), L('Vença os Robôs Teimosos', 'Win Stubborn Robots')],
    morse: ['📟', 0, L('Telegrafista', 'Telegraphist'), L('Vença o Código Morse', 'Win Morse Code')],
    plates: ['🍽️', 0, L('Equilibrista de Pratos', 'Plate Spinner'), L('Vença os Pratos Giratórios', 'Win Spinning Plates')],
    snails: ['🐌', 0, L('Apostador Lento', 'Slow Bettor'), L('Vença a Corrida de Caracóis', 'Win Snail Race')],
    feed: ['👾', 0, L('Cozinheiro de Monstros', 'Monster Chef'), L('Vença Alimente o Monstro', 'Win Feed the Monster')],
    pusher: ['🪙', 0, L('Rei do Fliperama', 'Arcade King'), L('Vença o Empurra-Moedas', 'Win Coin Pusher')],
    safe: ['🧰', 0, L('Mãos de Seda', 'Silk Fingers'), L('Vença o Cofre de Combinação', 'Win Combination Safe')],
    boxes: ['🔲', 0, L('Fechador de Caixas', 'Box Closer'), L('Vença Pontos e Caixas', 'Win Dots and Boxes')],
    reversi: ['⚫', 0, L('Vira-Vira', 'Flip Master'), L('Vença o Reversi', 'Win Reversi')],
    pegs: ['📍', 0, L('Resta Você', 'Last Peg Standing'), L('Vença o Resta Um', 'Win Peg Solitaire')],
    cart: ['🛒', 0, L('Maquinista', 'Cart Driver'), L('Vença o Vagão de Carga', 'Win Cargo Cart')],
    treasure: ['🗺️', 0, L('Caçador de Tesouros', 'Treasure Hunter'), L('Vença o Mapa do Tesouro', 'Win Treasure Map')],
    safari: ['📷', 0, L('Fotógrafo da Selva', 'Jungle Photographer'), L('Vença o Foto Safári', 'Win Photo Safari')],
    mancala: ['🌰', 0, L('Semeador', 'Seed Sower'), L('Vença o Mancala', 'Win Mancala')],
    lasertag: ['🔫', 0, L('Mira Laser', 'Laser Ace'), L('Vença o Laser Tag', 'Win Laser Tag')],
    hangman: ['🔡', 0, L('Adivinho', 'Word Guesser'), L('Vença a Forca', 'Win Hangman')],
    cans: ['🥫', 0, L('Derrubador', 'Can Crusher'), L('Vença o Derruba Latas', 'Win Knock the Cans')],
    pendulum: ['⏳', 0, L('Passo Certo', 'Perfect Timing'), L('Vença o Corredor dos Pêndulos', 'Win Pendulum Hall')],
    hatch: ['🐣', 0, L('Chocadeira', 'Mother Hen'), L('Vença o Choca o Ovo', 'Win Hatch the Egg')],
    pinball: ['🕹️', 0, L('Mago do Pinball', 'Pinball Wizard'), L('Vença o Pinball Gigante', 'Win Giant Pinball')],
    spinmaze: ['🔄', 0, L('Mestre do Giro', 'Spin Doctor'), L('Vença o Labirinto Giratório', 'Win Spinning Maze')],
    secret: ['🧱', 0, L('Olho Clínico', 'Keen Eye'), L('Encontre uma Sala Secreta', 'Find a Secret Room')],
  };
  for (const k in evMedals) {
    const [ic, t, n, ds] = evMedals[k];
    add('ev_' + k, ic, t, n, ds, () => (has('evDone', k) ? 1 : 0));
  }
  add('ev25', '🎪', 1, L('Caçador de Eventos', 'Event Hunter'), L('Complete 25 eventos de andar', 'Complete 25 floor events'), () => total('events'), 25);
  add('ev100', '🎡', 2, L('Rei dos Eventos', 'Event King'), L('Complete 100 eventos de andar', 'Complete 100 floor events'), () => total('events'), 100);
  add('evAll', '🧩', 2, L('Mestre dos Quebra-Cabeças', 'Puzzle Master'), L(`Complete os ${Object.keys(evMedals).length} tipos de evento de andar`, `Complete all ${Object.keys(evMedals).length} kinds of floor event`), () => Object.keys(evMedals).filter((k) => has('evDone', k)).length, Object.keys(evMedals).length);
  add('evPerfect', '🧠', 1, L('Memória Fotográfica', 'Photographic Memory'), L('Complete uma Sequência de Terminais sem errar', 'Complete a Terminal Sequence without a mistake'), () => (has('flags', 'evPerfect') ? 1 : 0));
  add('evBombFast', '⏱️', 2, L('Sangue Frio', 'Cool Under Pressure'), L('Desarme uma Bomba-Relógio com metade do tempo sobrando', 'Defuse a Time Bomb with half the time left'), () => (has('flags', 'evBombFast') ? 1 : 0));
  add('evFest', '🎉', 2, L('Festival', 'Festival'), L('Complete 5 eventos no mesmo andar', 'Complete 5 events on the same floor'), () => (has('flags', 'evFest') ? 1 : 0));
  add('evMirror', '✨', 2, L('Reflexo Perfeito', 'Flawless Reflection'), L('Vença o Duelo de Espelho sem cair abaixo de metade da vida', 'Win a Mirror Duel without dropping below half health'), () => (has('flags', 'evMirror') ? 1 : 0));

  // tempo de jogo (conta toda)
  const hrs = (v) => (v > 0 && v % 3600 === 0 ? `${v / 3600}h` : fmtPlay(v));
  for (const [h, t, ic, pt, en] of [
    [1, 0, '⏱️', 'Só Mais Um Andar', 'Just One More Floor'],
    [3, 1, '☕', 'Maratonista', 'Marathoner'],
    [5, 2, '🕹️', 'Viciado em Neon', 'Neon Addict'],
    [8, 3, '🌃', 'Turno da Madrugada', 'Graveyard Shift'],
  ]) add(`play${h}h`, ic, t, L(pt, en), L(`Jogue por ${h}h no total, somando todos os personagens`, `Play for ${h}h in total, across all characters`), playTotal, h * 3600, hrs);

  // economia e outros
  add('credits10k', '💵', 1, L('Pé-de-meia', 'Nest Egg'), L('Ganhe 10.000 créditos no total', 'Earn 10,000 credits in total'), () => total('credits'), 10000);
  add('credits100k', '💎', 2, L('Magnata Cyberpunk', 'Cyberpunk Tycoon'), L('Ganhe 100.000 créditos no total', 'Earn 100,000 credits in total'), () => total('credits'), 100000);
  add('buy1', '🛒', 0, L('Cliente VIP', 'VIP Customer'), L('Compre um item do mercador', 'Buy an item from the merchant'), () => total('buys'));
  add('stims50', '💉', 1, L('Viciado em Stim', 'Stim Junkie'), L('Use 50 stims', 'Use 50 stims'), () => total('stims'), 50);
  add('barrels25', '🛢️', 0, L('Piromaníaco Acidental', 'Accidental Pyromaniac'), L('Exploda 25 barris', 'Blow up 25 barrels'), () => total('barrels'), 25);
  add('death1', '🔁', 0, L('Reinicialização', 'Reboot'), L('Morra pela primeira vez (acontece…)', 'Die for the first time (it happens…)'), () => total('deaths'));
  add('death25', '🧟', 1, L('Imortal? Nem Tanto', 'Immortal? Not Quite'), L('Seja reconstruído 25 vezes', 'Get rebuilt 25 times'), () => total('deaths'), 25);
  add('floors100', '🏢', 1, L('Elevadorista', 'Elevator Regular'), L('Desça 100 andares no total', 'Go down 100 floors in total'), () => total('floors'), 100);
  add('cloud', '☁️', 0, L('Nas Nuvens', 'Head in the Clouds'), L('Entre com o Google para salvar na nuvem', 'Sign in with Google to save in the cloud'), () => (sync.user || has('flags', 'cloud') ? 1 : 0));
  add('medals30', '🏅', 2, L('Colecionador de Medalhas', 'Medal Collector'), L('Ganhe 30 medalhas', 'Earn 30 medals'), () => Object.keys(G.save.ach).length, 30);
  add('medalsAll', '🎆', 3, L('Platinado', 'Completionist'), L('Ganhe todas as outras medalhas', 'Earn every other medal'), () => A.filter((a) => a.id !== 'medalsAll' && G.save.ach[a.id]).length, A.length); // A ainda não inclui esta
  return A;
}


// ---------- verificação ----------
let booted = false;
export function achCheck() {
  if (!G.save) return;
  ensureAch(G.save);
  if (sync.user) achMark('flags', 'cloud');
  const fresh = [];
  for (let pass = 0; pass < 2; pass++) {
    for (const a of achList()) {
      if (G.save.ach[a.id]) continue;
      if (a.cur() >= a.goal) {
        G.save.ach[a.id] = Date.now();
        fresh.push(a);
      }
    }
  }
  if (!fresh.length) return;
  const reward = fresh.reduce((s, a) => s + TIERS[a.tier].reward, 0);
  if (G.char) G.char.credits += reward;
  const cr = G.char ? ` · +${fmt(reward)}¢` : '';
  // ao abrir o jogo pela primeira vez com progresso antigo, junta tudo num aviso só
  if (fresh.length > 3 || !booted) {
    toast(`🏅 <b>${fresh.length} ${L('medalhas desbloqueadas', 'medals unlocked')}</b>${cr}`, 'leg', 'ach');
  } else {
    for (const a of fresh) medalPopup(a, G.char ? TIERS[a.tier].reward : 0);
  }
  if (booted) sfx.legendary();
  booted = true;
}
export function achBooted() {
  booted = true;
}

export function achProgress(a) {
  const cur = Math.min(a.goal, a.cur());
  return { cur, goal: a.goal, done: !!G.save.ach[a.id] };
}

// mescla para a nuvem: contadores por aparelho pelo maior valor, conjuntos e medalhas pela união
export function mergeStats(a = {}, b = {}) {
  const out = { dev: {}, sets: {} };
  for (const src of [a, b]) {
    for (const [dev, d] of Object.entries(src.dev || {})) {
      const o = (out.dev[dev] = out.dev[dev] || {});
      for (const [k, v] of Object.entries(d)) o[k] = Math.max(o[k] || 0, v || 0);
    }
    for (const [set, m] of Object.entries(src.sets || {})) Object.assign((out.sets[set] = out.sets[set] || {}), m);
  }
  return out;
}
export function mergeAch(a = {}, b = {}) {
  const out = { ...b };
  for (const [k, t] of Object.entries(a)) out[k] = out[k] ? Math.min(out[k], t) : t;
  return out;
}
