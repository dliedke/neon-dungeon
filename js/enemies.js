// Tipos de inimigos, elites, IA e o chefe ARC-9.
import * as THREE from 'three';
import { tickElems } from './elements.js';
import { updateBoss2, clearBoss2 } from './bosses2.js';
import { G, gk } from './state.js';
import { rr, pick, chance, weightedPick, shuffle, short } from './utils.js';
import { makeEnemyModel, makeHpBar, addShadow, animWalk, glowMat } from './models.js';
import { resolveCircle, lineOfSight, flowDir, isWalkable, isWalkableTile, isFinalFloor, BOSS_EVERY, themeFor } from './dungeon.js';
import { spawnProjectile, damagePlayer, after, enemyExplosion, damageEnemy } from './combat.js';
import { burst, ringFx, telegraphFx, lineTelegraph, floatText, slashFx } from './fx.js';
import { sfx } from './audio.js';
import { toast, bossBar, banner } from './ui.js';
import { L } from './i18n.js';
import { groundEffect, npcNear } from './biomes.js';
import { achAdd, achMark } from './ach.js';
import { timeFactor } from './powers.js';
import { spawnChest, spawnPickup, spawnShrine, SHRINES, SUPER_SHRINES, shrineOk } from './loot.js';
import { randomFloorInRoom } from './dungeon.js';
import { beamFx, particle } from './fx.js';
import { amod, applyAnomalyToEnemy, setupFloorEvents, bossReward, contractFail, tierOf, effFloor, MAX_TIER } from './run.js';
import { lob, spawnHazard, nearestEnemy } from './combat.js';
import { makeItem, PRIMORDIAL, TRANSCENDENT } from './items.js';
import { wildPopulate, mirrorDecoy, sentinelCall } from './wilds.js';
import { aiNew, tickExtras, tickVisual, stealBuff } from './enemies2.js';
import { feud, roomGang, setGang, balanceGangs } from './world.js';

export const ETYPES = {
  punk: { name: L('Punk de Rua', 'Street Punk'), hp: 30, dmg: 6, speed: 3.4, r: 0.34, h: 1.4, xp: 8, minFloor: 1, weight: 10, ai: 'melee', range: 0.9, atkCd: 1.1, blood: 0xff6a00 },
  drone: { name: L('Drone Vigia', 'Watcher Drone'), fly: true, hp: 18, dmg: 5, speed: 4.0, r: 0.34, h: 1.5, xp: 7, minFloor: 1, weight: 6, ai: 'ranged', range: 7.5, keep: [4, 6.5], atkCd: 1.8, proj: { speed: 8.5, color: 0xff3355, size: 0.17 }, blood: 0xff3355 },
  soldier: { name: L('Agente Corporativo', 'Corporate Agent'), hp: 42, dmg: 5, speed: 3.0, r: 0.34, h: 1.4, xp: 12, minFloor: 2, weight: 7, ai: 'ranged', range: 9, keep: [5, 8], atkCd: 2.4, burst: 3, proj: { speed: 12, color: 0xffaa00, size: 0.12 }, blood: 0xff2244 },
  bomber: { name: L('Aranha-Bomba', 'Bomb Spider'), hp: 14, dmg: 16, speed: 5.3, r: 0.3, h: 0.7, xp: 6, minFloor: 2, weight: 5, ai: 'bomber', blood: 0xff3300 },
  sentry: { name: L('Torreta de Segurança', 'Sentry Turret'), hp: 50, dmg: 5, speed: 0, r: 0.42, h: 1.1, xp: 14, minFloor: 2, weight: 2, ai: 'sentry', range: 9, atkCd: 2.3, burst: 4, proj: { speed: 10, color: 0xff3355, size: 0.13 }, heavy: true, static: true, solo: true, blood: 0xff3355 },
  shield: { name: L('Tropa de Choque', 'Riot Trooper'), hp: 58, dmg: 10, speed: 2.7, r: 0.42, h: 1.5, xp: 16, minFloor: 3, weight: 4, ai: 'melee', shield: true, range: 1.0, atkCd: 1.5, blood: 0x4d9bff },
  brute: { name: L('Mech Brutamontes', 'Brute Mech'), hp: 160, dmg: 18, speed: 2.2, r: 0.62, h: 2.2, xp: 40, minFloor: 3, weight: 3, ai: 'brute', range: 2.6, atkCd: 2.8, heavy: true, solo: true, blood: 0xffc400 },
  sniper: { name: L('Franco-atirador', 'Sniper'), hp: 26, dmg: 18, speed: 2.8, r: 0.34, h: 1.4, xp: 14, minFloor: 4, weight: 3, ai: 'sniper', range: 14, keep: [8, 12], atkCd: 3.6, blood: 0xff2244 },
  ninja: { name: L('Assassino Holográfico', 'Holo Assassin'), hp: 34, dmg: 10, speed: 5.4, r: 0.32, h: 1.4, xp: 18, minFloor: 5, weight: 3, ai: 'melee', blink: true, range: 0.9, atkCd: 0.85, blood: 0xb36bff },
  kamikaze: { name: L('Drone Kamikaze', 'Kamikaze Drone'), fly: true, hp: 12, dmg: 18, speed: 3.8, r: 0.3, h: 1.3, xp: 6, minFloor: 3, weight: 4, ai: 'kamikaze', blood: 0xff8800 },
  illusionist: { name: L('Ilusionista', 'Illusionist'), hp: 40, dmg: 9, speed: 3.0, r: 0.34, h: 1.5, xp: 22, minFloor: 4, weight: 3, ai: 'illusionist', range: 10, keep: [6, 9], atkCd: 2.1, solo: true, blood: 0xd04dff },
  tank: { name: L('Tanque Lança-mísseis', 'Missile Tank'), hp: 150, dmg: 14, speed: 1.6, r: 0.72, h: 1.4, xp: 45, minFloor: 4, weight: 2, ai: 'tank', range: 13, keep: [6, 11], atkCd: 4.2, heavy: true, solo: true, blood: 0xffaa00 },
  medic: { name: L('Drone Médico', 'Medic Drone'), fly: true, hp: 20, dmg: 0, speed: 3.8, r: 0.34, h: 1.5, xp: 12, minFloor: 2, weight: 0, ai: 'medic', blood: 0x39ff88 },
  crack: { name: L('Parede Rachada', 'Cracked Wall'), hp: 3, dmg: 0, speed: 0, r: 0.45, h: 1.7, xp: 0, minFloor: 99, weight: 0, ai: 'inert', inert: true, static: true, prop: true, blood: 0x9aa4c0 },
  barrel: { name: L('Barril Explosivo', 'Explosive Barrel'), hp: 1, dmg: 14, speed: 0, r: 0.35, h: 0.9, xp: 0, minFloor: 1, weight: 0, ai: 'inert', inert: true, static: true, blood: 0xff7a1a },
  scrap: { name: L('Rei do Ferro-Velho', 'Scrap King'), boss: true, hp: 620, dmg: 13, speed: 2.0, r: 1.3, h: 3.2, xp: 550, minFloor: 99, weight: 0, ai: 'scrap', heavy: true, blood: 0xffaa00 },
  reaper: { name: L('Ceifadora Fantasma', 'Phantom Reaper'), boss: true, hp: 470, dmg: 12, speed: 4.0, r: 0.8, h: 2.8, xp: 550, minFloor: 99, weight: 0, ai: 'reaper', heavy: true, blood: 0xb36bff },
  gunship: { name: L('Nave de Ataque', 'Assault Gunship'), boss: true, fly: true, hp: 540, dmg: 10, speed: 4.5, r: 1.4, h: 3.4, xp: 600, minFloor: 99, weight: 0, ai: 'gunship', heavy: true, blood: 0x00f0ff },
  hacker: { name: L('Hacker Supremo', 'Grand Hacker'), boss: true, hp: 430, dmg: 12, speed: 3.2, r: 0.6, h: 2.2, xp: 600, minFloor: 99, weight: 0, ai: 'hackerboss', heavy: true, blood: 0x39ff14 },
  omega: { name: L('Núcleo OMEGA', 'OMEGA Core'), boss: true, hp: 650, dmg: 13, speed: 0, r: 1.5, h: 3.4, xp: 700, minFloor: 99, weight: 0, ai: 'omega', heavy: true, static: true, blood: 0xff2244 },
  // chefes dos biomas (bosses2.js): um por família de biomas
  rootcol: { name: L('Colosso de Raízes', 'Root Colossus'), boss: true, hp: 560, dmg: 11, speed: 2.2, r: 1.2, h: 3.4, xp: 520, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0x7dff6a },
  leviathan: { name: L('Leviatã do Esgoto', 'Sewer Leviathan'), boss: true, hp: 560, dmg: 12, speed: 2.6, r: 1.2, h: 3.0, xp: 540, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0x9dff3a },
  cgolem: { name: L('Golem de Cristal', 'Crystal Golem'), boss: true, hp: 620, dmg: 12, speed: 2.0, r: 1.3, h: 3.4, xp: 560, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0x9fe8ff },
  wyrm: { name: L('Serpe Glacial', 'Glacial Wyrm'), boss: true, hp: 560, dmg: 12, speed: 3.0, r: 1.3, h: 2.9, xp: 560, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0x7fc8ff },
  stoneking: { name: L('Escorpião de Pedra', 'Stone Scorpion'), boss: true, hp: 580, dmg: 12, speed: 2.8, r: 1.3, h: 2.4, xp: 560, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0xffc46a },
  stormlord: { name: L('Senhor da Tempestade', 'Storm Lord'), boss: true, hp: 520, dmg: 12, speed: 3.0, r: 0.9, h: 3.4, xp: 580, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0x66f0ff },
  magma: { name: L('Titã de Magma', 'Magma Titan'), boss: true, hp: 640, dmg: 13, speed: 2.0, r: 1.3, h: 3.5, xp: 600, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0xff6a1a },
  toyking: { name: L('Rei dos Brinquedos', 'Toy King'), boss: true, hp: 560, dmg: 12, speed: 2.6, r: 1.1, h: 3.8, xp: 580, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0xff4fd8 },
  clockmaster: { name: L('Relojoeiro', 'Clockmaster'), boss: true, hp: 540, dmg: 12, speed: 2.8, r: 0.9, h: 3.4, xp: 600, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0xffd23d },
  kraken: { name: L('Kraken Neon', 'Neon Kraken'), boss: true, hp: 620, dmg: 13, speed: 2.0, r: 1.5, h: 3.0, xp: 600, minFloor: 99, weight: 0, ai: 'boss2', heavy: true, blood: 0x3dc7ff },
  // fauna dos biomas naturais/espaço (só aparecem no bioma deles)
  ghost: { name: L('Fantasma', 'Ghost'), fly: true, phase: true, hp: 28, dmg: 9, speed: 3.0, r: 0.38, h: 1.7, xp: 10, minFloor: 99, weight: 0, ai: 'ghost', atkCd: 1.0, blood: 0xbfffff },
  wisp: { name: L('Fogo-Fátuo', 'Wisp'), fly: true, hp: 12, dmg: 12, speed: 4.8, r: 0.26, h: 1.2, xp: 6, minFloor: 99, weight: 0, ai: 'wisp', blood: 0x7affc8 },
  boar: { name: L('Javali Mutante', 'Mutant Boar'), hp: 60, dmg: 14, speed: 3.2, r: 0.5, h: 1.0, xp: 14, minFloor: 99, weight: 0, ai: 'boar', atkCd: 3.2, heavy: true, blood: 0xff8a00 },
  toad: { name: L('Sapo Ácido', 'Acid Toad'), hp: 34, dmg: 8, speed: 2.8, r: 0.38, h: 0.8, xp: 11, minFloor: 99, weight: 0, ai: 'toad', keep: [4, 8], range: 9, atkCd: 2.6, blood: 0x9dff3a },
  alien: { name: L('Xenomorfo', 'Xeno Stalker'), hp: 42, dmg: 11, speed: 4.6, r: 0.4, h: 1.1, xp: 15, minFloor: 99, weight: 0, ai: 'alien', range: 0.9, atkCd: 2.4, blood: 0xb36bff },
  scorpion: { name: L('Escorpião Radioativo', 'Rad Scorpion'), hp: 52, dmg: 9, speed: 3.0, r: 0.45, h: 0.8, xp: 14, minFloor: 99, weight: 0, ai: 'melee', poison: true, range: 1.1, atkCd: 1.2, blood: 0xc8ff3a },
  // fauna da neve, da montanha e do vulcão
  yeti: { name: L('Yeti Ciborgue', 'Cyber Yeti'), hp: 120, dmg: 16, speed: 2.6, r: 0.6, h: 2.2, xp: 32, minFloor: 99, weight: 0, ai: 'yeti', range: 2.4, atkCd: 2.6, heavy: true, solo: true, blood: 0x8ad8ff },
  icewolf: { name: L('Lobo de Gelo', 'Frost Wolf'), hp: 32, dmg: 8, speed: 5.0, r: 0.36, h: 0.9, xp: 10, minFloor: 99, weight: 0, ai: 'melee', chill: true, range: 0.9, atkCd: 1.0, blood: 0xbfe6ff },
  goat: { name: L('Bode Blindado', 'Armored Ram'), hp: 55, dmg: 13, speed: 3.4, r: 0.45, h: 1.1, xp: 14, minFloor: 99, weight: 0, ai: 'boar', atkCd: 3.0, heavy: true, blood: 0xffb35a },
  eagle: { name: L('Águia Biônica', 'Bionic Eagle'), fly: true, hp: 26, dmg: 11, speed: 5.2, r: 0.4, h: 1.7, xp: 13, minFloor: 99, weight: 0, ai: 'eagle', atkCd: 2.8, blood: 0xffe0a0 },
  salamander: { name: L('Salamandra de Magma', 'Magma Salamander'), hp: 36, dmg: 9, speed: 3.2, r: 0.38, h: 0.6, xp: 12, minFloor: 99, weight: 0, ai: 'toad', spit: 0xff6a00, fireproof: true, keep: [4, 8], range: 9, atkCd: 2.4, blood: 0xff6a00 },
  magmagolem: { name: L('Golem de Magma', 'Magma Golem'), hp: 190, dmg: 20, speed: 1.9, r: 0.65, h: 2.3, xp: 45, minFloor: 99, weight: 0, ai: 'brute', trail: true, fireproof: true, range: 2.6, atkCd: 2.8, heavy: true, solo: true, blood: 0xff5a1a },
  // inimigos novos da corporação (aparecem em qualquer bioma urbano)
  hound: { name: L('Cão Cibernético', 'Cyber Hound'), hp: 30, dmg: 9, speed: 5.2, r: 0.36, h: 0.9, xp: 11, minFloor: 4, weight: 4, ai: 'alien', range: 0.9, atkCd: 2.0, blood: 0xff2244 },
  tesladrone: { name: L('Drone Tesla', 'Tesla Drone'), fly: true, hp: 28, dmg: 12, speed: 3.6, r: 0.34, h: 1.5, xp: 14, minFloor: 5, weight: 3, ai: 'tesla', range: 5, keep: [3, 4.5], atkCd: 2.8, blood: 0x00f0ff },
  flamer: { name: L('Lança-Chamas', 'Flame Trooper'), hp: 55, dmg: 4, speed: 3.0, r: 0.36, h: 1.4, xp: 18, minFloor: 6, weight: 3, ai: 'flamer', range: 3.6, atkCd: 3.2, fireproof: true, blood: 0xff6a00 },
  mortar: { name: L('Aranha-Morteiro', 'Mortar Walker'), hp: 70, dmg: 14, speed: 1.6, r: 0.5, h: 1.2, xp: 24, minFloor: 7, weight: 2, ai: 'mortar', range: 14, keep: [7, 12], atkCd: 3.8, heavy: true, solo: true, blood: 0xffaa00 },
  // evento raro: foge, solta créditos pelo caminho e some se você demorar
  thief: { name: L('Ladrão de Dados', 'Data Thief'), hp: 65, dmg: 0, speed: 4.6, r: 0.34, h: 1.4, xp: 60, minFloor: 99, weight: 0, ai: 'thief', blood: 0xffd23d },
  // evento raro: fera colossal e furiosa; muito resistente (dr = blindagem), bate muito forte e paga muitos créditos
  behemoth: { name: L('Behemoth Furioso', 'Raging Behemoth'), hp: 900, dmg: 34, speed: 2.7, r: 0.85, h: 2.6, xp: 260, minFloor: 99, weight: 0, ai: 'behemoth', range: 3.2, atkCd: 2.2, dr: 0.2, heavy: true, big: true, blood: 0xff3a1a },
  pylon: { name: L('Pilar de Escudo', 'Shield Pylon'), hp: 38, dmg: 0, speed: 0, r: 0.45, h: 2.4, xp: 15, minFloor: 99, weight: 0, ai: 'pylon', heavy: true, static: true, blood: 0x00f0ff },
  boss: { name: 'Executor ARC-9', boss: true, hp: 560, dmg: 11, speed: 2.5, r: 1.15, h: 3.0, xp: 450, minFloor: 99, weight: 0, ai: 'boss', heavy: true, blood: 0xff2244 },
  queen: { name: L('Matriarca Aracnídea', 'Arachnid Matriarch'), boss: true, hp: 520, dmg: 11, speed: 3.0, r: 1.3, h: 2.0, xp: 500, minFloor: 99, weight: 0, ai: 'queen', heavy: true, blood: 0x39ff14 },
  // biomas selvagens (fauna dos biomas e criaturas de wilds.js)
  bonestalker: { name: L('Espreitador de Ossos', 'Bone Stalker'), hp: 40, dmg: 11, speed: 4.8, r: 0.4, h: 1.0, xp: 14, minFloor: 99, weight: 0, ai: 'alien', range: 0.9, atkCd: 2.3, blood: 0xe8dcc0 },
  bonepile: { name: L('Pilha de Ossos', 'Bone Pile'), hp: 1, dmg: 0, speed: 0, r: 0.42, h: 0.8, xp: 0, minFloor: 99, weight: 0, ai: 'inert', inert: true, static: true, breakable: true, mapColor: '#e8dcc0', blood: 0xe8dcc0 },
  shardling: { name: L('Golem de Vidro', 'Glass Golem'), hp: 46, dmg: 11, speed: 3.6, r: 0.38, h: 1.6, xp: 16, minFloor: 99, weight: 0, ai: 'melee', blink: true, mirror: true, blinkColor: 0x9af0ff, range: 1.0, atkCd: 1.2, blood: 0x9af0ff },
  starwisp: { name: L('Centelha Estelar', 'Star Spark'), fly: true, hp: 14, dmg: 13, speed: 4.6, r: 0.26, h: 1.2, xp: 7, minFloor: 99, weight: 0, ai: 'wisp', wispColor: 0xc88aff, blood: 0xc88aff },
  wasp: { name: L('Vespa-Soldado', 'Soldier Wasp'), fly: true, hp: 22, dmg: 9, speed: 5.4, r: 0.34, h: 1.5, xp: 10, minFloor: 99, weight: 0, ai: 'eagle', atkCd: 2.4, blood: 0xffc21a },
  hivesentinel: { name: L('Sentinela da Colmeia', 'Hive Sentinel'), hp: 48, dmg: 8, speed: 2.6, r: 0.42, h: 1.5, xp: 20, minFloor: 99, weight: 0, ai: 'sentinel', range: 1.0, atkCd: 1.4, solo: true, blood: 0xffc21a },
  fossilcrab: { name: L('Caranguejo Fóssil', 'Fossil Crab'), hp: 64, dmg: 11, speed: 2.8, r: 0.48, h: 0.8, xp: 15, minFloor: 99, weight: 0, ai: 'melee', range: 1.1, atkCd: 1.4, dr: 0.25, blood: 0x3ad8ff },
  bladeknight: { name: L('Cavaleiro das Lâminas', 'Blade Knight'), hp: 58, dmg: 12, speed: 3.2, r: 0.38, h: 1.6, xp: 16, minFloor: 99, weight: 0, ai: 'melee', range: 1.1, atkCd: 1.3, blood: 0xc8d8ff },
  antibody: { name: L('Anticorpo', 'Antibody'), hp: 26, dmg: 9, speed: 5.0, r: 0.34, h: 1.0, xp: 9, minFloor: 99, weight: 0, ai: 'melee', range: 0.9, atkCd: 1.0, blood: 0xff8aa0 },
  ashwolf: { name: L('Lobo de Cinzas', 'Ash Wolf'), hp: 34, dmg: 10, speed: 5.0, r: 0.36, h: 0.9, xp: 11, minFloor: 99, weight: 0, ai: 'alien', range: 0.9, atkCd: 2.0, fireproof: true, blood: 0xff6a1a },
  skyray: { name: L('Arraia Celeste', 'Sky Ray'), fly: true, hp: 30, dmg: 11, speed: 5.0, r: 0.45, h: 1.7, xp: 13, minFloor: 99, weight: 0, ai: 'eagle', atkCd: 2.8, blood: 0x4dd2ff },
  saltwraith: { name: L('Esquecido de Sal', 'Salt Forgotten'), hp: 60, dmg: 12, speed: 3.0, r: 0.4, h: 1.6, xp: 18, minFloor: 99, weight: 0, ai: 'melee', range: 1.0, atkCd: 1.3, dr: 0.15, blood: 0xf0ece4 },
  saltcrystal: { name: L('Cristal de Sal', 'Salt Crystal'), hp: 1, dmg: 0, speed: 0, r: 0.45, h: 1.4, xp: 0, minFloor: 99, weight: 0, ai: 'inert', inert: true, static: true, breakable: true, mapColor: '#ffd23d', blood: 0xf0ece4 },
  // Fase E: inimigos novos (IA em enemies2.js, modelos em newEnemyModel)
  mirrordrone: { name: L('Drone Espelho', 'Mirror Drone'), fly: true, x2: true, hp: 34, dmg: 7, speed: 3.8, r: 0.36, h: 1.5, xp: 16, minFloor: 9, weight: 3, ai: 'mirrord', range: 8, keep: [4.5, 7], atkCd: 2.2, proj: { speed: 9, color: 0x9be8ff, size: 0.15 }, blood: 0x9be8ff },
  gravitator: { name: L('Gravitador', 'Gravitator'), fly: true, x2: true, hp: 40, dmg: 14, speed: 3.2, r: 0.38, h: 1.5, xp: 20, minFloor: 13, weight: 3, ai: 'grav', range: 9, keep: [5, 8], atkCd: 5.0, blood: 0xb36bff },
  datareaper: { name: L('Ceifador de Dados', 'Data Reaper'), steal: true, hp: 52, dmg: 10, speed: 3.6, r: 0.36, h: 1.5, xp: 22, minFloor: 11, weight: 3, ai: 'melee', range: 1.1, atkCd: 1.3, blood: 0xff2bd6 },
  builder: { name: L('Construtor', 'Builder'), hp: 60, dmg: 8, speed: 2.8, r: 0.42, h: 1.6, xp: 24, minFloor: 15, weight: 2, ai: 'build', range: 8.5, keep: [5, 8], atkCd: 2.6, proj: { speed: 9, color: 0x39ffd8, size: 0.13 }, blood: 0x39ffd8 },
  flyswarm: { name: L('Enxame Mosca', 'Fly Swarm'), fly: true, x2: true, split: true, hp: 14, dmg: 4, speed: 5.2, r: 0.22, h: 1.5, xp: 5, minFloor: 6, weight: 4, ai: 'swarm', atkCd: 0.9, blood: 0x9dff3a },
  aurorawolf: { name: L('Lobo da Aurora', 'Aurora Wolf'), hp: 38, dmg: 10, speed: 5.4, r: 0.36, h: 0.9, xp: 13, minFloor: 99, weight: 0, ai: 'alien', chill: true, range: 0.9, atkCd: 2.0, blood: 0x5affc8 },
  neonoctopus: { name: L('Polvo Neon', 'Neon Octopus'), x2: true, hp: 48, dmg: 9, speed: 2.8, r: 0.4, h: 1.3, xp: 16, minFloor: 99, weight: 0, ai: 'ink', range: 9, keep: [4, 7], atkCd: 2.0, proj: { speed: 8.5, color: 0xb36bff, size: 0.14 }, blood: 0x8a3aff },
  clockautomaton: { name: L('Autômato de Corda', 'Clockwork Automaton'), x2: true, hp: 58, dmg: 11, speed: 2.8, r: 0.38, h: 1.5, xp: 18, minFloor: 99, weight: 0, ai: 'clock', range: 1.0, atkCd: 1.2, blood: 0xffb84a },
  echo: { name: L('Espectro de Reflexo', 'Reflection Specter'), fly: true, x2: true, hp: 32, dmg: 9, speed: 3.0, r: 0.38, h: 1.7, xp: 16, minFloor: 99, weight: 0, ai: 'echo', range: 9.5, keep: [4, 7], atkCd: 3.0, proj: { speed: 9.5, color: 0xb36bff, size: 0.14 }, blood: 0xdfe8ff },
  pinball: { name: L('Bola de Pinball', 'Pinball'), x2: true, hp: 44, dmg: 9, speed: 6.5, r: 0.36, h: 0.9, xp: 14, minFloor: 99, weight: 0, ai: 'pinball', atkCd: 1.0, blood: 0xff2bd6 },
  fungoid: { name: L('Fungóide', 'Fungoid'), hp: 42, dmg: 8, speed: 3.0, r: 0.38, h: 1.1, xp: 13, minFloor: 99, weight: 0, ai: 'toad', spit: 0xc77dff, keep: [4, 8], range: 9, atkCd: 2.4, blood: 0xc77dff },
  stormelemental: { name: L('Elemental de Raio', 'Storm Elemental'), fly: true, x2: true, hp: 46, dmg: 14, speed: 3.2, r: 0.42, h: 1.6, xp: 20, minFloor: 99, weight: 0, ai: 'storm', range: 10, keep: [5, 9], atkCd: 3.4, wispColor: 0xffe84a, blood: 0xffe84a },
  bookbiter: { name: L('Livro Mordedor', 'Biting Book'), fly: true, hp: 26, dmg: 10, speed: 5.2, r: 0.36, h: 1.5, xp: 12, minFloor: 99, weight: 0, ai: 'eagle', atkCd: 2.6, blood: 0xf0e6c8 },
  basaltsalamander: { name: L('Salamandra de Basalto', 'Basalt Salamander'), hp: 70, dmg: 10, speed: 2.8, r: 0.42, h: 0.7, xp: 17, minFloor: 99, weight: 0, ai: 'toad', spit: 0xff4a10, fireproof: true, dr: 0.25, keep: [4, 8], range: 9, atkCd: 2.6, blood: 0xff4a10 },
  bamboosamurai: { name: L('Samurai de Bambu', 'Bamboo Samurai'), x2: true, hp: 62, dmg: 12, speed: 4.0, r: 0.36, h: 1.5, xp: 20, minFloor: 99, weight: 0, ai: 'samurai', range: 1.2, atkCd: 1.1, blood: 0x7affc8 },
};

// Afixos de elite. minF: andar (efetivo) a partir do qual aparece.
// Guardião, Regenerador e Artilheiro mudam a luta: mate o guardião/regenerador primeiro, não fique parado perto do artilheiro.
const ELITE = {
  veloz: { name: L('Veloz', 'Swift'), color: 0x00f0ff, minF: 1, apply: (e) => { e.speed *= 1.45; e.atkCdMult = 0.7; } },
  blindado: { name: L('Blindado', 'Armored'), color: 0xc0c8ff, minF: 1, apply: (e) => { e.dr = 0.4; } },
  vampirico: { name: L('Vampírico', 'Vampiric'), color: 0xff2244, minF: 1, apply: (e) => { e.vamp = true; } },
  instavel: { name: L('Instável', 'Unstable'), color: 0xff7a1a, minF: 1, apply: (e) => { e.explodeOnDeath = true; } },
  regenerador: { name: L('Regenerador', 'Mender'), color: 0x39ff88, minF: 5, apply: (e) => { e.mender = true; auraRing(e, AURA_R, 0x39ff88); },
    hint: L('Elite <b>Regenerador</b>: cura os inimigos comuns ao redor. Mate-o primeiro!', '<b>Mender</b> elite: heals nearby regular enemies. Kill it first!') },
  guardiao: { name: L('Guardião', 'Warden'), color: 0x4dd2ff, minF: 6, apply: (e) => { e.warden = true; auraRing(e, AURA_R, 0x4dd2ff); },
    hint: L('Elite <b>Guardião</b>: inimigos comuns dentro do anel azul recebem 50% menos dano. Derrube-o primeiro!', '<b>Warden</b> elite: regular enemies inside the blue ring take 50% less damage. Take it down first!') },
  artilheiro: { name: L('Artilheiro', 'Bombardier'), color: 0xff3a3a, minF: 8, apply: (e) => { e.artillery = true; },
    hint: L('Elite <b>Artilheiro</b>: chama bombardeios onde você está. Não fique parado!', '<b>Bombardier</b> elite: calls strikes where you stand. Keep moving!') },
};
const AURA_R = 5.5;
// cura de aliado (Drone Médico, elite Regenerador). O Behemoth Furioso não recebe: fera solitária com ~30x a vida de
// um comum, com drones médicos (15% a cada 2,2s, um por drone) e Regeneradores em volta curava mais rápido do que
// apanhava e nunca morria. E cada inimigo aceita no máximo uma cura de aliado por segundo: vários curandeiros juntos não somam
const healable = (o) => !o.T.big && G.t - (o.healT ?? -9) >= 1;
function allyHeal(o, amt) {
  o.healT = G.t;
  o.hp = Math.min(o.maxHp, o.hp + amt);
  o.hpShow = 2;
}
const auraGeo = new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2);
// anel no chão mostrando o alcance da aura (o modelo do elite é 1,2x maior, então compensa)
function auraRing(e, r, color) {
  const m = new THREE.Mesh(auraGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gk(1.4)), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.scale.setScalar(r / 1.2);
  m.position.y = 0.06;
  e.model.root.add(m);
  e.auraRing = m;
}
const eliteHints = new Set();
// efeitos contínuos dos elites com aura / bombardeio
function eliteAura(e, edt, p) {
  if (!e.aggro || !p.alive) return;
  if (e.auraRing) e.auraRing.material.opacity = 0.3 + Math.sin(G.t * 4) * 0.12;
  for (const k of e.affixes) {
    if (ELITE[k].hint && !eliteHints.has(k)) {
      eliteHints.add(k);
      toast(ELITE[k].hint, 'warn');
    }
  }
  if (e.warden) {
    e.wardTick = (e.wardTick || 0) - edt;
    if (e.wardTick <= 0) {
      e.wardTick = 0.25;
      // não protege outros elites (dois Guardiões juntos ficavam quase imortais)
      // nem o Behemoth (com o anel ele levava metade do dano e parecia imortal)
      for (const o of G.enemies) if (o !== e && o.alive && !o.inert && !o.boss && !o.elite && !o.T.big && Math.hypot(o.x - e.x, o.z - e.z) < AURA_R) o.wardT = 0.4;
    }
  }
  if (e.mender) {
    e.mendT = (e.mendT ?? 1.2) - edt;
    if (e.mendT <= 0) {
      e.mendT = 1.2;
      let healed = false;
      for (const o of G.enemies) {
        // só os comuns: elites (ele mesmo incluído) não se curam entre si. No Abismo fundo quase todo elite
        // tem 6 afixos e vem em bando; vários Regeneradores juntos curavam ~20% da vida por segundo e ninguém morria
        if (!o.alive || o.inert || o.boss || o.elite || o.hp >= o.maxHp || !healable(o) || Math.hypot(o.x - e.x, o.z - e.z) > AURA_R) continue;
        allyHeal(o, o.maxHp * 0.05);
        healed = true;
        burst(o.x, o.height * 0.8, o.z, 0x39ff88, 4, 2, 0.05, 0.4, { up: 1 });
      }
      if (healed) ringFx(e.x, e.z, AURA_R, 0x39ff88, 0.45, { from: 0.4 });
    }
  }
  if (e.artillery) {
    e.artT = (e.artT ?? rr(1.5, 3)) - edt;
    if (e.artT <= 0 && Math.hypot(p.x - e.x, p.z - e.z) < 15) {
      e.artT = rr(3.6, 4.6);
      // mira um pouco à frente de quem está andando
      const tx = p.x + (p.moving ? p.moveDir.x * 1.2 : 0);
      const tz = p.z + (p.moving ? p.moveDir.z * 1.2 : 0);
      telegraphFx(tx, tz, 1.9, 1.1, 0xff3a3a);
      sfx.telegraph();
      const dmg = e.dmg * 1.2;
      after(1.1, () => {
        if (!e.alive) return;
        beamFx(tx, 9, tz, tx, 0, tz, 0xff3a3a, 0.25, 3);
        enemyExplosion(tx, tz, 1.9, dmg, 0xff3a3a);
      });
    }
  }
}

// Dificuldade escolhida nas opções: multiplica vida, dano e quantidade de inimigos.
// Chefes têm multiplicadores próprios; bossTempo encurta a pausa entre os ataques
// (os avisos no chão continuam com a mesma duração, para continuar justo).
// Também mexe no jogador: pHp (vida máxima), pArmor (blindagem) e pRegen (regeneração de vida).
// A quantidade quase não muda: no fácil vêm muitos inimigos, mas morrem rápido.
export const DIFFICULTY = {
  easy: { name: L('Fácil', 'Easy'), hp: 0.55, dmg: 0.5, count: 1.0, bossHp: 1.0, bossDmg: 0.8, bossTempo: 1.05, pHp: 1.3, pArmor: 1.3, pRegen: 1.6 },
  normal: { name: 'Normal', hp: 1.15, dmg: 1.12, count: 1.1, bossHp: 2.0, bossDmg: 1.4, bossTempo: 1.65, pHp: 1, pArmor: 1, pRegen: 1 },
  hard: { name: L('Difícil', 'Hard'), hp: 1.8, dmg: 1.7, count: 1.2, bossHp: 2.8, bossDmg: 1.75, bossTempo: 2.15, pHp: 0.85, pArmor: 0.7, pRegen: 0.5 },
  // as chaves ficam nas opções salvas: o Brutal antigo virou 'vhard' e o Insano antigo virou 'brutal' (ver loadSave)
  vhard: { name: L('Muito Difícil', 'Very Hard'), hp: 2.6, dmg: 2.3, count: 1.25, bossHp: 3.3, bossDmg: 2.0, bossTempo: 2.4, pHp: 0.8, pArmor: 0.6, pRegen: 0.35 },
  brutal: { name: L('Brutal', 'Brutal'), hp: 3.2, dmg: 2.65, count: 1.3, bossHp: 3.6, bossDmg: 2.15, bossTempo: 2.6, pHp: 0.78, pArmor: 0.55, pRegen: 0.3 },
  insane: { name: L('Insano', 'Insane'), hp: 4.0, dmg: 3.1, count: 1.35, bossHp: 4.2, bossDmg: 2.4, bossTempo: 2.75, pHp: 0.75, pArmor: 0.5, pRegen: 0.27 },
  chaos: { name: L('Caos', 'Chaos'), hp: 5.0, dmg: 3.6, count: 1.4, bossHp: 5.0, bossDmg: 2.7, bossTempo: 2.9, pHp: 0.72, pArmor: 0.45, pRegen: 0.24 },
  apocalypse: { name: L('Apocalipse', 'Apocalypse'), hp: 6.3, dmg: 4.2, count: 1.45, bossHp: 6.0, bossDmg: 3.0, bossTempo: 3.05, pHp: 0.7, pArmor: 0.4, pRegen: 0.2 },
  death: { name: L('Morte', 'Death'), hp: 8.0, dmg: 5.0, count: 1.5, bossHp: 7.2, bossDmg: 3.4, bossTempo: 3.2, pHp: 0.66, pArmor: 0.35, pRegen: 0.16 },
};
export const DIFF_ORDER = ['easy', 'normal', 'hard', 'vhard', 'brutal', 'insane', 'chaos', 'apocalypse', 'death'];
const diff = () => DIFFICULTY[G.settings.difficulty] || DIFFICULTY.normal;

// ------------------------------------------------------------------
// Abismo: 2000 níveis acima da Morte (só valem com a Morte escolhida, num seletor próprio).
// Cada nível leva a masmorra mais fundo (abyssDepth: I +6 andares, depois +12 por nível) (vida, dano, elites com mais afixos,
// inimigos que perfuram blindagem, itens de nível maior) e liga mais uma regra, que se soma às anteriores.
// O Abismo I abre ao derrotar um chefe na Morte; cada nível seguinte, ao derrotar um chefe no anterior.
// O progresso fica nas medalhas (conjunto 'abyss'), que a nuvem une entre aparelhos.
// ------------------------------------------------------------------
export const ABYSS_MAX = 2000;
// a partir daqui é o Abismo Profundo: XP maior, itens Transcendentes, mais inimigos e mais eventos
export const ABYSS_DEEP = 1000;
export const ABYSS_STEP = 6;
// andares a mais de cada nível: o Abismo I desce ABYSS_STEP e cada nível seguinte desce o dobro
// (I +6, II +18, III +30 ... X +114 ... L +594 ... C +1194 ... CC +2394 ... D +5994 ... M +11994 ... 2000 +23994). Aceita nível fracionário (recompensa subindo aos poucos)
export const abyssDepth = (n) => (n <= 0 ? 0 : n <= 1 ? n * ABYSS_STEP : ABYSS_STEP + (n - 1) * ABYSS_STEP * 2);
// número do Abismo como texto normal (1, 2, 3 ... 2000); índice 0 fica vazio
export const ABYSS_NUM = Array.from({ length: ABYSS_MAX + 1 }, (_, n) => (n ? String(n) : ''));
// regra do Abismo só com multiplicadores (fx): a descrição bilíngue sai do próprio fx
const P_ = (v) => Math.round(Math.abs(v - 1) * 100);
const FX_TXT = {
  ehp: (v) => [`inimigos com mais ${P_(v)}% de vida`, `enemies have another ${P_(v)}% health`],
  edmg: (v) => [`inimigos causam mais ${P_(v)}% de dano`, `enemies deal another ${P_(v)}% damage`],
  bel: (v) => [`chefes e elites com mais ${P_(v)}% de vida`, `bosses and elites have another ${P_(v)}% health`],
  bhp: (v) => [`chefes com mais ${P_(v)}% de vida`, `bosses have another ${P_(v)}% health`],
  beldmg: (v) => [`chefes e elites causam mais ${P_(v)}% de dano`, `bosses and elites deal another ${P_(v)}% damage`],
  espd: (v) => [`inimigos mais ${P_(v)}% mais rápidos`, `enemies move another ${P_(v)}% faster`],
  eatk: (v) => [`inimigos atacam mais ${P_(v)}% mais rápido`, `enemies attack another ${P_(v)}% faster`],
  shot: (v) => [`tiros inimigos mais ${P_(v)}% mais rápidos`, `enemy shots fly another ${P_(v)}% faster`],
  heal: (v) => [`toda cura mais ${P_(v)}% mais fraca`, `all healing another ${P_(v)}% weaker`],
  cd: (v) => [`suas habilidades recarregam mais ${P_(v)}% mais devagar`, `your skills recharge another ${P_(v)}% slower`],
  parm: (v) => [`sua blindagem mais ${P_(v)}% menor`, `your armor another ${P_(v)}% lower`],
  php: (v) => [`sua vida máxima mais ${P_(v)}% menor`, `your max health another ${P_(v)}% lower`],
  regen: (v) => [`sua regeneração de vida mais ${P_(v)}% menor`, `your health regeneration another ${P_(v)}% lower`],
  elite: (v) => [`+${Math.round(v * 100)}% de chance de elite`, `+${Math.round(v * 100)}% elite chance`],
  count: (v) => [`mais ${P_(v)}% de inimigos`, `another ${P_(v)}% enemies`],
  affix: (v) => [`elites ganham mais ${v} afixo`, `elites gain ${v} more affix`],
  enrage: (v) => [`chefes se enfurecem com ${Math.round(v * 100)}% de vida`, `bosses enrage at ${Math.round(v * 100)}% health`],
};
function fxRule(icon, pt, en, fx) {
  const parts = Object.keys(fx).map((k) => FX_TXT[k](fx[k]));
  return { icon, name: L(pt, en), desc: L(parts.map((p) => p[0]).join(' e '), parts.map((p) => p[1]).join(' and ')), fx };
}
// regra que cada nível liga (índice 0 = Abismo I)
export const ABYSS_RULES = [
  { icon: '⭐', name: L('Horda de Elites', 'Elite Horde'), desc: L('muito mais elites, até no andar 1', 'far more elites, even on floor 1') },
  { icon: '💨', name: L('Caçadores Velozes', 'Swift Hunters'), desc: L('inimigos 15% mais rápidos', 'enemies move 15% faster') },
  { icon: '🩸', name: L('Feridas Profundas', 'Deep Wounds'), desc: L('toda cura 30% mais fraca', 'all healing is 30% weaker') },
  { icon: '✳️', name: L('Afixo Extra', 'Extra Affix'), desc: L('elites ganham mais um afixo', 'elites gain one more affix') },
  { icon: '😡', name: L('Fúria Precoce', 'Early Fury'), desc: L('chefes se enfurecem com 60% de vida (antes 30%)', 'bosses enrage at 60% health (was 30%)') },
  { icon: '💥', name: L('Elites Instáveis', 'Unstable Elites'), desc: L('elites explodem ao morrer: saia do círculo', 'elites explode on death: leave the circle') },
  { icon: '☄️', name: L('Tiros Acelerados', 'Faster Shots'), desc: L('tiros inimigos 25% mais rápidos', 'enemy shots fly 25% faster') },
  { icon: '⚡', name: L('Frenesi', 'Frenzy'), desc: L('inimigos atacam 20% mais rápido', 'enemies attack 20% faster') },
  { icon: '🐜', name: L('Enxame', 'Swarm'), desc: L('+20% de inimigos', '+20% enemies') },
  { icon: '👑', name: L('Senhores do Abismo', 'Abyss Lords'), desc: L('chefes e elites com +50% de vida', 'bosses and elites have +50% health') },
  // XI a XXX: regras que somam multiplicadores (fx), lidas por abyssFx()
  // ehp: vida dos inimigos comuns e elites; edmg: dano de todos; bhp: vida dos chefes; bel: vida de chefes e elites;
  // beldmg: dano de chefes e elites; espd: velocidade; eatk: tempo entre ataques; count: quantidade; elite: chance de elite (+);
  // affix: afixos a mais (+); enrage: chefes se enfurecem com essa fração; boom: todos explodem ao morrer;
  // heal: curas; shot: velocidade dos tiros; php: sua vida máxima; parm: sua blindagem; cd: suas recargas; regen: sua regeneração
  { icon: '🛡️', name: L('Couraça Abissal', 'Abyssal Carapace'), desc: L('inimigos com +25% de vida', 'enemies have +25% health'), fx: { ehp: 1.25 } },
  { icon: '🔪', name: L('Garras Afiadas', 'Sharpened Claws'), desc: L('inimigos causam +15% de dano', 'enemies deal +15% damage'), fx: { edmg: 1.15 } },
  { icon: '🩸', name: L('Hemorragia', 'Hemorrhage'), desc: L('toda cura mais 25% mais fraca', 'all healing another 25% weaker'), fx: { heal: 0.75 } },
  { icon: '🌊', name: L('Maré Viva', 'Living Tide'), desc: L('+15% de inimigos', '+15% enemies'), fx: { count: 1.15 } },
  { icon: '🧱', name: L('Armadura Rachada', 'Cracked Armor'), desc: L('sua blindagem 20% menor', 'your armor is 20% lower'), fx: { parm: 0.8 } },
  { icon: '⏳', name: L('Mente Lenta', 'Sluggish Mind'), desc: L('suas habilidades recarregam 15% mais devagar', 'your skills recharge 15% slower'), fx: { cd: 1.15 } },
  { icon: '🐺', name: L('Predadores', 'Predators'), desc: L('inimigos mais 10% mais rápidos', 'enemies move another 10% faster'), fx: { espd: 1.1 } },
  { icon: '✳️', name: L('Afixo Duplo', 'Double Affix'), desc: L('elites ganham mais um afixo', 'elites gain yet another affix'), fx: { affix: 1 } },
  { icon: '🌋', name: L('Fúria Eterna', 'Endless Fury'), desc: L('chefes se enfurecem com 80% de vida', 'bosses enrage at 80% health'), fx: { enrage: 0.8 } },
  { icon: '🗿', name: L('Tiranos', 'Tyrants'), desc: L('chefes com +40% de vida', 'bosses have +40% health'), fx: { bhp: 1.4 } },
  { icon: '💥', name: L('Cadáveres Instáveis', 'Unstable Corpses'), desc: L('todo inimigo explode ao morrer: saia do círculo', 'every enemy explodes on death: leave the circle'), fx: { boom: 1 } },
  { icon: '🫀', name: L('Coração Frágil', 'Fragile Heart'), desc: L('sua vida máxima 15% menor', 'your max health is 15% lower'), fx: { php: 0.85 } },
  { icon: '🌠', name: L('Chuva de Balas', 'Bullet Rain'), desc: L('tiros inimigos mais 20% mais rápidos', 'enemy shots fly another 20% faster'), fx: { shot: 1.2 } },
  { icon: '⚡', name: L('Frenesi Sombrio', 'Dark Frenzy'), desc: L('inimigos atacam mais 15% mais rápido', 'enemies attack another 15% faster'), fx: { eatk: 0.85 } },
  { icon: '🌟', name: L('Legião de Elites', 'Elite Legion'), desc: L('+15% de chance de elite', '+15% elite chance'), fx: { elite: 0.15 } },
  { icon: '🥀', name: L('Sem Fôlego', 'Breathless'), desc: L('sua regeneração de vida pela metade', 'your health regeneration is halved'), fx: { regen: 0.5 } },
  { icon: '🗡️', name: L('Lâminas do Vazio', 'Void Blades'), desc: L('inimigos causam mais 20% de dano', 'enemies deal another 20% damage'), fx: { edmg: 1.2 } },
  { icon: '🦴', name: L('Couraça do Vazio', 'Void Carapace'), desc: L('inimigos com mais 30% de vida', 'enemies have another 30% health'), fx: { ehp: 1.3 } },
  { icon: '🐜', name: L('Infinitos', 'Endless Swarm'), desc: L('mais 20% de inimigos', 'another 20% enemies'), fx: { count: 1.2 } },
  { icon: '🌌', name: L('Coração do Abismo', 'Heart of the Abyss'), desc: L('chefes e elites com +50% de vida e +20% de dano', 'bosses and elites have +50% health and +20% damage'), fx: { bel: 1.5, beldmg: 1.2 } },
  // XXXI a L: além do XXX (sem regra de quantidade: o orçamento de inimigos já está no teto desde o XXIX)
  { icon: '🛡️', name: L('Couraça Ancestral', 'Ancient Carapace'), desc: L('inimigos com mais 20% de vida', 'enemies have another 20% health'), fx: { ehp: 1.2 } },
  { icon: '🔪', name: L('Presas do Vazio', 'Void Fangs'), desc: L('inimigos causam mais 15% de dano', 'enemies deal another 15% damage'), fx: { edmg: 1.15 } },
  { icon: '👹', name: L('Generais do Caos', 'Chaos Generals'), desc: L('chefes e elites com mais 30% de vida', 'bosses and elites have another 30% health'), fx: { bel: 1.3 } },
  { icon: '🌪️', name: L('Vendaval', 'Gale'), desc: L('inimigos mais 8% mais rápidos', 'enemies move another 8% faster'), fx: { espd: 1.08 } },
  { icon: '🗿', name: L('Colossos', 'Colossi'), desc: L('chefes com mais 40% de vida', 'bosses have another 40% health'), fx: { bhp: 1.4 } },
  { icon: '⚡', name: L('Fúria Cega', 'Blind Fury'), desc: L('inimigos atacam mais 12% mais rápido', 'enemies attack another 12% faster'), fx: { eatk: 0.88 } },
  { icon: '☄️', name: L('Tempestade de Tiros', 'Shot Storm'), desc: L('tiros inimigos mais 15% mais rápidos', 'enemy shots fly another 15% faster'), fx: { shot: 1.15 } },
  { icon: '✳️', name: L('Afixo Triplo', 'Triple Affix'), desc: L('elites ganham mais um afixo', 'elites gain one more affix'), fx: { affix: 1 } },
  { icon: '🌟', name: L('Corte de Elites', 'Elite Court'), desc: L('+10% de chance de elite', '+10% elite chance'), fx: { elite: 0.1 } },
  { icon: '🌑', name: L('Eclipse', 'Eclipse'), desc: L('inimigos com mais 20% de vida e 10% de dano', 'enemies have another 20% health and 10% damage'), fx: { ehp: 1.2, edmg: 1.1 } },
  { icon: '🩸', name: L('Sangue Ralo', 'Thin Blood'), desc: L('toda cura mais 20% mais fraca', 'all healing another 20% weaker'), fx: { heal: 0.8 } },
  { icon: '🦴', name: L('Ossos de Ferro', 'Iron Bones'), desc: L('inimigos com mais 20% de vida', 'enemies have another 20% health'), fx: { ehp: 1.2 } },
  { icon: '🗡️', name: L('Lâminas Abissais', 'Abyssal Blades'), desc: L('inimigos causam mais 15% de dano', 'enemies deal another 15% damage'), fx: { edmg: 1.15 } },
  { icon: '👑', name: L('Reis do Vazio', 'Void Kings'), desc: L('chefes e elites com mais 40% de vida e 15% de dano', 'bosses and elites have another 40% health and 15% damage'), fx: { bel: 1.4, beldmg: 1.15 } },
  { icon: '⏳', name: L('Tempo Pesado', 'Heavy Time'), desc: L('suas habilidades recarregam mais 10% mais devagar', 'your skills recharge another 10% slower'), fx: { cd: 1.1 } },
  { icon: '🧱', name: L('Pele de Papel', 'Paper Skin'), desc: L('sua blindagem mais 15% menor', 'your armor another 15% lower'), fx: { parm: 0.85 } },
  { icon: '💀', name: L('Carrascos', 'Executioners'), desc: L('inimigos causam mais 15% de dano', 'enemies deal another 15% damage'), fx: { edmg: 1.15 } },
  { icon: '🌋', name: L('Ira Primordial', 'Primordial Wrath'), desc: L('chefes com mais 50% de vida e chefes e elites com mais 20% de dano', 'bosses have another 50% health, bosses and elites another 20% damage'), fx: { bhp: 1.5, beldmg: 1.2 } },
  { icon: '💔', name: L('Coração Partido', 'Broken Heart'), desc: L('sua vida máxima mais 10% menor', 'your max health another 10% lower'), fx: { php: 0.9 } },
  { icon: '🕳️', name: L('Fim do Abismo', 'End of the Abyss'), desc: L('inimigos com mais 25% de vida e 15% de dano, chefes e elites com mais 30% de vida', 'enemies have another 25% health and 15% damage, bosses and elites another 30% health'), fx: { ehp: 1.25, edmg: 1.15, bel: 1.3 } },
  // LI a C: só multiplicadores pequenos (fx); a descrição sai do próprio fx (fxRule). Marcos em LX, LXX, LXXX, XC e C
  fxRule('⛓️', 'Correntes Rubras', 'Crimson Chains', { ehp: 1.08 }),
  fxRule('🔥', 'Ferro em Brasa', 'Glowing Iron', { edmg: 1.06 }),
  fxRule('🦂', 'Ferrão Sombrio', 'Dusk Stinger', { espd: 1.05 }),
  fxRule('💫', 'Estrela Cadente', 'Falling Star', { shot: 1.08 }),
  fxRule('🛡️', 'Casco Estelar', 'Star Shell', { ehp: 1.08 }),
  fxRule('🧿', 'Mau-Olhado', 'Evil Eye', { cd: 1.05 }),
  fxRule('👿', 'Capatazes', 'Overseers', { bel: 1.12 }),
  fxRule('🥶', 'Frio Mortal', 'Deathly Cold', { heal: 0.92 }),
  fxRule('🪓', 'Machados do Vazio', 'Void Axes', { edmg: 1.06 }),
  fxRule('🌌', 'Horizonte Negro', 'Black Horizon', { ehp: 1.12, edmg: 1.08, bel: 1.1 }),
  fxRule('🐍', 'Escamas Eternas', 'Eternal Scales', { ehp: 1.08 }),
  fxRule('🌬️', 'Ventos Cortantes', 'Cutting Winds', { espd: 1.04 }),
  fxRule('⚔️', 'Duelistas', 'Duelists', { eatk: 0.95 }),
  fxRule('🏺', 'Elites Malditas', 'Cursed Elites', { elite: 0.05 }),
  fxRule('🩻', 'Ossos Expostos', 'Bare Bones', { parm: 0.93 }),
  fxRule('🗿', 'Titãs', 'Titans', { bhp: 1.2 }),
  fxRule('🔱', 'Tridente Negro', 'Black Trident', { edmg: 1.06 }),
  fxRule('🧪', 'Veneno Lento', 'Slow Venom', { regen: 0.8 }),
  fxRule('🌠', 'Meteoros Vivos', 'Living Meteors', { shot: 1.06 }),
  fxRule('👁️', 'Olho do Abismo', 'Eye of the Abyss', { ehp: 1.12, bel: 1.12, beldmg: 1.08 }),
  fxRule('🪨', 'Pele de Pedra', 'Stone Skin', { ehp: 1.08 }),
  fxRule('💢', 'Raiva Cega', 'Blind Rage', { edmg: 1.06 }),
  fxRule('⏱️', 'Relógio Rachado', 'Cracked Clock', { cd: 1.05 }),
  fxRule('🦅', 'Predadores Alados', 'Winged Predators', { espd: 1.04 }),
  fxRule('🔔', 'Dobre Final', 'Final Knell', { bel: 1.12, heal: 0.95 }),
  fxRule('🩸', 'Sede de Sangue', 'Bloodlust', { eatk: 0.95 }),
  fxRule('🧱', 'Muralhas Vivas', 'Living Walls', { ehp: 1.08 }),
  fxRule('💔', 'Alma Ferida', 'Wounded Soul', { php: 0.95 }),
  fxRule('🗡️', 'Adagas Fantasma', 'Phantom Daggers', { edmg: 1.06 }),
  fxRule('🌑', 'Noite Eterna', 'Eternal Night', { ehp: 1.12, edmg: 1.08, bhp: 1.15 }),
  fxRule('🧬', 'Mutação', 'Mutation', { bel: 1.1 }),
  fxRule('☠️', 'Toxina', 'Toxin', { heal: 0.92 }),
  fxRule('🦾', 'Músculos de Aço', 'Steel Muscles', { edmg: 1.06 }),
  fxRule('🪐', 'Gravidade Cruel', 'Cruel Gravity', { espd: 1.04 }),
  fxRule('🏔️', 'Montanha Viva', 'Living Mountain', { ehp: 1.08 }),
  fxRule('⚡', 'Relâmpago Negro', 'Black Lightning', { shot: 1.06, eatk: 0.96 }),
  fxRule('👺', 'Carniceiros', 'Butchers', { edmg: 1.06 }),
  fxRule('🕸️', 'Teia do Vazio', 'Void Web', { cd: 1.05 }),
  fxRule('🧊', 'Pele de Gelo Negro', 'Black Ice Skin', { parm: 0.93 }),
  fxRule('🌀', 'Redemoinho Final', 'Final Whirl', { ehp: 1.1, bel: 1.12, beldmg: 1.1 }),
  fxRule('🐲', 'Linhagem Dracônica', 'Draconic Bloodline', { bhp: 1.2 }),
  fxRule('🔰', 'Escudos Quebrados', 'Broken Shields', { ehp: 1.08 }),
  fxRule('💀', 'Algozes', 'Tormentors', { edmg: 1.07 }),
  fxRule('🥀', 'Esperança Murcha', 'Withered Hope', { php: 0.95 }),
  fxRule('🌩️', 'Tormenta Cega', 'Blind Tempest', { espd: 1.04, eatk: 0.96 }),
  fxRule('🏴', 'Estandarte Negro', 'Black Banner', { elite: 0.05 }),
  fxRule('🕯️', 'Última Vela', 'Last Candle', { regen: 0.8, heal: 0.95 }),
  fxRule('🌋', 'Ira do Fundo', 'Wrath of the Deep', { ehp: 1.1, edmg: 1.08 }),
  fxRule('⚰️', 'Cortejo Fúnebre', 'Funeral Procession', { bel: 1.12, beldmg: 1.1 }),
  fxRule('♾️', 'Centésimo Degrau', 'The Hundredth Step', { ehp: 1.15, edmg: 1.1, bel: 1.15, bhp: 1.15 }),
  // CI a CC: só vida e dano dos inimigos (e uma pitada de penalidade no jogador). Marcos a cada 10; CL e CC mais fortes
  fxRule('🕳️', 'Fenda Primeva', 'Primeval Rift', { ehp: 1.04 }),
  fxRule('🦴', 'Ossário Infinito', 'Endless Ossuary', { edmg: 1.03 }),
  fxRule('🌘', 'Lua Minguante', 'Waning Moon', { bel: 1.05 }),
  fxRule('🧲', 'Atração Fatal', 'Fatal Pull', { ehp: 1.04 }),
  fxRule('🐺', 'Matilha Faminta', 'Hungry Pack', { heal: 0.98 }),
  fxRule('🪞', 'Reflexo Cruel', 'Cruel Reflection', { edmg: 1.03 }),
  fxRule('🌪️', 'Ciclone Rubro', 'Crimson Cyclone', { bhp: 1.06 }),
  fxRule('🧨', 'Pavio Curto', 'Short Fuse', { beldmg: 1.03 }),
  fxRule('🦇', 'Asas da Noite', 'Night Wings', { php: 0.99 }),
  fxRule('🔮', 'Profecia Sombria', 'Dark Prophecy', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🧟', 'Mortos Inquietos', 'Restless Dead', { ehp: 1.04 }),
  fxRule('🪤', 'Armadilha Viva', 'Living Trap', { edmg: 1.03 }),
  fxRule('🌫️', 'Névoa Rubra', 'Red Mist', { bel: 1.05 }),
  fxRule('🦈', 'Predadores do Vazio', 'Void Predators', { ehp: 1.04 }),
  fxRule('🗝️', 'Portões Selados', 'Sealed Gates', { parm: 0.98 }),
  fxRule('🕷️', 'Rainha Aranha', 'Spider Queen', { edmg: 1.03 }),
  fxRule('🌡️', 'Febre Negra', 'Black Fever', { bhp: 1.06 }),
  fxRule('🪬', 'Amuleto Partido', 'Broken Amulet', { beldmg: 1.03 }),
  fxRule('🐗', 'Investida Bruta', 'Brute Charge', { regen: 0.95 }),
  fxRule('☄️', 'Chuva de Cometas', 'Comet Rain', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🦑', 'Tentáculos', 'Tentacles', { ehp: 1.04 }),
  fxRule('🧯', 'Brasas Eternas', 'Eternal Embers', { edmg: 1.03 }),
  fxRule('🪦', 'Lápides', 'Tombstones', { bel: 1.05 }),
  fxRule('🦠', 'Praga Antiga', 'Ancient Plague', { ehp: 1.04 }),
  fxRule('🏹', 'Arqueiros Sombrios', 'Shadow Archers', { heal: 0.98 }),
  fxRule('🪙', 'Preço de Sangue', 'Blood Price', { edmg: 1.03 }),
  fxRule('🌊', 'Maré Negra', 'Black Tide', { bhp: 1.06 }),
  fxRule('🛸', 'Visitantes', 'Visitors', { beldmg: 1.03 }),
  fxRule('🔗', 'Elos de Ferro', 'Iron Links', { php: 0.99 }),
  fxRule('🌋', 'Coração Vulcânico', 'Volcanic Heart', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🦂', 'Escorpião Rei', 'Scorpion King', { ehp: 1.04 }),
  fxRule('🧛', 'Sanguessugas', 'Leeches', { edmg: 1.03 }),
  fxRule('🎭', 'Máscaras', 'Masks', { bel: 1.05 }),
  fxRule('🌵', 'Espinhos', 'Thorns', { ehp: 1.04 }),
  fxRule('🐉', 'Dragões Menores', 'Lesser Dragons', { parm: 0.98 }),
  fxRule('🧶', 'Fios do Destino', 'Threads of Fate', { edmg: 1.03 }),
  fxRule('🏚️', 'Ruínas Vivas', 'Living Ruins', { bhp: 1.06 }),
  fxRule('🪓', 'Carrascos', 'Executioners', { beldmg: 1.03 }),
  fxRule('🦉', 'Vigília', 'Night Watch', { regen: 0.95 }),
  fxRule('🌀', 'Vórtice Primordial', 'Primordial Vortex', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🐙', 'Abraço Profundo', 'Deep Embrace', { ehp: 1.04 }),
  fxRule('🧱', 'Fortaleza', 'Fortress', { edmg: 1.03 }),
  fxRule('🦍', 'Brutamontes', 'Brutes', { bel: 1.05 }),
  fxRule('🌒', 'Eclipse Parcial', 'Partial Eclipse', { ehp: 1.04 }),
  fxRule('🧊', 'Inverno Sem Fim', 'Endless Winter', { heal: 0.98 }),
  fxRule('🔥', 'Chama Azul', 'Blue Flame', { edmg: 1.03 }),
  fxRule('🪶', 'Penas de Aço', 'Steel Feathers', { bhp: 1.06 }),
  fxRule('🧿', 'Olhar Petrificante', 'Petrifying Gaze', { beldmg: 1.03 }),
  fxRule('🐍', 'Serpente Dupla', 'Twin Serpent', { php: 0.99 }),
  fxRule('🌗', 'Meio Caminho do Vazio', 'Halfway to the Void', { ehp: 1.12, edmg: 1.08, bel: 1.12, bhp: 1.12 }),
  fxRule('💀', 'Gigantes de Osso', 'Bone Giants', { ehp: 1.04 }),
  fxRule('⚙️', 'Engrenagens Cruéis', 'Cruel Gears', { edmg: 1.03 }),
  fxRule('🌬️', 'Sopro Gélido', 'Icy Breath', { bel: 1.05 }),
  fxRule('🐝', 'Colmeia Negra', 'Black Hive', { ehp: 1.04 }),
  fxRule('🪐', 'Anéis Partidos', 'Shattered Rings', { parm: 0.98 }),
  fxRule('🧪', 'Elixir Proibido', 'Forbidden Elixir', { edmg: 1.03 }),
  fxRule('🎯', 'Mira Perfeita', 'Perfect Aim', { bhp: 1.06 }),
  fxRule('🦖', 'Feras Antigas', 'Ancient Beasts', { beldmg: 1.03 }),
  fxRule('🌧️', 'Chuva Ácida', 'Acid Rain', { regen: 0.95 }),
  fxRule('💠', 'Cristal do Vazio', 'Void Crystal', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🐊', 'Mandíbulas', 'Jaws', { ehp: 1.04 }),
  fxRule('🕰️', 'Hora Final', 'Final Hour', { edmg: 1.03 }),
  fxRule('🪨', 'Avalanche', 'Avalanche', { bel: 1.05 }),
  fxRule('🧜', 'Canto das Sereias', 'Siren Song', { ehp: 1.04 }),
  fxRule('🦬', 'Manada', 'Stampede', { heal: 0.98 }),
  fxRule('🛡️', 'Guarda Real', 'Royal Guard', { edmg: 1.03 }),
  fxRule('🌺', 'Flor Carnívora', 'Carnivorous Bloom', { bhp: 1.06 }),
  fxRule('🗡️', 'Lâminas Gêmeas', 'Twin Blades', { beldmg: 1.03 }),
  fxRule('🌙', 'Lua de Sangue', 'Blood Moon', { php: 0.99 }),
  fxRule('🔱', 'Trono Submerso', 'Sunken Throne', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🦚', 'Penas Ilusórias', 'Illusory Plumes', { ehp: 1.04 }),
  fxRule('💣', 'Barris de Pólvora', 'Powder Kegs', { edmg: 1.03 }),
  fxRule('🌑', 'Sombra Faminta', 'Hungry Shadow', { bel: 1.05 }),
  fxRule('🐘', 'Colossos', 'Colossi', { ehp: 1.04 }),
  fxRule('🕯️', 'Velas Negras', 'Black Candles', { parm: 0.98 }),
  fxRule('🪝', 'Ganchos', 'Hooks', { edmg: 1.03 }),
  fxRule('🦟', 'Nuvem de Mosquitos', 'Mosquito Cloud', { bhp: 1.06 }),
  fxRule('🏰', 'Cidadela', 'Citadel', { beldmg: 1.03 }),
  fxRule('🌟', 'Estrela Morta', 'Dead Star', { regen: 0.95 }),
  fxRule('⚱️', 'Urna dos Reis', 'Urn of Kings', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🦁', 'Leões de Bronze', 'Bronze Lions', { ehp: 1.04 }),
  fxRule('🌩️', 'Trovão Eterno', 'Eternal Thunder', { edmg: 1.03 }),
  fxRule('🧷', 'Agulhas', 'Needles', { bel: 1.05 }),
  fxRule('🐋', 'Leviatã', 'Leviathan', { ehp: 1.04 }),
  fxRule('⚰️', 'Cemitério Sem Fim', 'Endless Graveyard', { heal: 0.98 }),
  fxRule('🔦', 'Luz Cegante', 'Blinding Light', { edmg: 1.03 }),
  fxRule('🪵', 'Raízes Antigas', 'Ancient Roots', { bhp: 1.06 }),
  fxRule('⚗️', 'Alquimia Negra', 'Black Alchemy', { beldmg: 1.03 }),
  fxRule('🌌', 'Nebulosa', 'Nebula', { php: 0.99 }),
  fxRule('🛕', 'Templo Esquecido', 'Forgotten Temple', { ehp: 1.08, edmg: 1.05, bel: 1.08 }),
  fxRule('🦾', 'Exércitos de Aço', 'Steel Armies', { ehp: 1.04 }),
  fxRule('🩸', 'Rio de Sangue', 'River of Blood', { edmg: 1.03 }),
  fxRule('🧠', 'Mente Coletiva', 'Hive Mind', { bel: 1.05 }),
  fxRule('🐲', 'Dragão Ancião', 'Elder Dragon', { ehp: 1.04 }),
  fxRule('🕳️', 'Buraco Negro', 'Black Hole', { parm: 0.98 }),
  fxRule('👹', 'Coroa de Ossos', 'Bone Crown', { edmg: 1.03 }),
  fxRule('🔥', 'Núcleo Derretido', 'Molten Core', { bhp: 1.06 }),
  fxRule('⏳', 'Areia Final', 'Last Sand', { beldmg: 1.03 }),
  fxRule('🌠', 'Penúltimo Céu', 'Penultimate Sky', { regen: 0.95 }),
  fxRule('👑', 'Fundo do Abismo', 'Bottom of the Abyss', { ehp: 1.15, edmg: 1.1, bel: 1.15, bhp: 1.15 }),
  ...deepRules(),
];
// CCI a D: 30 reinos de 10 níveis. Cada reino liga 9 regras pequenas (Reino I a IX) e fecha com a sua coroa.
// As regras ficam mais fortes a cada 100 níveis (CCI–CCC, CCCI–CD, CDI–D) e as coroas de 50 em 50 pesam mais.
// 501 a 1000: mais 50 reinos. Aqui a vida extra é quase toda "de inimigo" (ehp, que os itens compensam) e só um pouco
// de chefes e elites (bel; bhp só no 1000): com as regras do CDI–D o chefe, que no D já leva ~10s com poderes,
// passaria de uma hora no 1000. O que endurece é o dano dos inimigos (o equipamento do nível já dava mais vida e
// blindagem do que o dano subia) e as penalidades no jogador.
// O nível dos itens (abyssGear) acompanha a vida dos inimigos e parte da dos elites e chefes; o dano dos inimigos e as
// penalidades no jogador não: fica mais difícil.
function deepRules() {
  const REALMS = [
    ['🌫️', 'Bruma Cinzenta', 'Grey Mist', 'Rei da Bruma', 'King of the Mist'],
    ['🦴', 'Vale dos Ossos', 'Valley of Bones', 'Trono de Ossos', 'Throne of Bones'],
    ['🌊', 'Mar Sem Luz', 'Lightless Sea', 'Coração do Mar', 'Heart of the Sea'],
    ['🔥', 'Forja Negra', 'Black Forge', 'Bigorna Final', 'Last Anvil'],
    ['🌒', 'Eclipse Eterno', 'Eternal Eclipse', 'Duzentos e Cinquenta', 'Two Hundred Fifty'],
    ['🧊', 'Geleira Morta', 'Dead Glacier', 'Coroa de Gelo', 'Ice Crown'],
    ['🕸️', 'Ninho da Viúva', 'Widow Nest', 'Rainha da Teia', 'Web Queen'],
    ['⚙️', 'Máquina do Fim', 'Doom Engine', 'Motor Primordial', 'Primordial Engine'],
    ['🌵', 'Deserto de Vidro', 'Glass Desert', 'Sol Partido', 'Shattered Sun'],
    ['🩸', 'Rio Carmesim', 'Crimson River', 'Trezentos', 'Three Hundred'],
    ['🌌', 'Véu Estelar', 'Starry Veil', 'Olho da Galáxia', 'Eye of the Galaxy'],
    ['🐲', 'Ninho dos Dragões', 'Dragon Roost', 'Dragão Primevo', 'Primeval Dragon'],
    ['🏚️', 'Cidade Afundada', 'Sunken City', 'Prefeito Afogado', 'Drowned Mayor'],
    ['⚡', 'Tempestade Viva', 'Living Storm', 'Olho do Furacão', 'Eye of the Hurricane'],
    ['🕳️', 'Poço Sem Eco', 'Echoless Well', 'Trezentos e Cinquenta', 'Three Hundred Fifty'],
    ['🦠', 'Jardim da Praga', 'Plague Garden', 'Flor Pestilenta', 'Pestilent Bloom'],
    ['🪞', 'Salão dos Espelhos', 'Hall of Mirrors', 'Reflexo Rei', 'King Reflection'],
    ['⛓️', 'Prisão do Vazio', 'Void Prison', 'Carcereiro', 'The Jailer'],
    ['🌋', 'Fornalha do Mundo', 'World Furnace', 'Magma Primevo', 'Primeval Magma'],
    ['💀', 'Necrópole', 'Necropolis', 'Quatrocentos', 'Four Hundred'],
    ['🌀', 'Espiral do Caos', 'Chaos Spiral', 'Centro da Espiral', 'Spiral Core'],
    ['🦑', 'Fossa Abissal', 'Abyssal Trench', 'Kraken Ancestral', 'Ancestral Kraken'],
    ['🔮', 'Torre do Oráculo', 'Oracle Tower', 'Profecia Final', 'Final Prophecy'],
    ['🧬', 'Laboratório Proibido', 'Forbidden Lab', 'Experimento Zero', 'Experiment Zero'],
    ['☄️', 'Chuva de Estrelas', 'Starfall', 'Quatrocentos e Cinquenta', 'Four Hundred Fifty'],
    ['🌑', 'Lua Negra', 'Black Moon', 'Maré Lunar', 'Lunar Tide'],
    ['🗿', 'Ruínas Titânicas', 'Titanic Ruins', 'Titã Desperto', 'Awakened Titan'],
    ['🕯️', 'Catedral Apagada', 'Darkened Cathedral', 'Último Sino', 'Last Bell'],
    ['⏳', 'Areias do Tempo', 'Sands of Time', 'Fim dos Tempos', 'End of Time'],
    ['👁️', 'Olho do Vazio', 'Eye of the Void', 'O Fundo Verdadeiro', 'The True Bottom'],
    // 501 a 1000
    ['🪐', 'Anéis de Saturno', 'Rings of Saturn', 'Guardião dos Anéis', 'Ring Warden'],
    ['🌪️', 'Vale dos Ventos', 'Valley of Winds', 'Rei do Vento', 'Wind King'],
    ['🧿', 'Olho Cego', 'Blind Eye', 'Vidente Cego', 'Blind Seer'],
    ['🦂', 'Dunas Venenosas', 'Venom Dunes', 'Escorpião Imperador', 'Emperor Scorpion'],
    ['⚱️', 'Tumba dos Reis', 'Tomb of Kings', 'Quinhentos e Cinquenta', 'Five Hundred Fifty'],
    ['🧲', 'Campo Magnético', 'Magnetic Field', 'Polo Negro', 'Black Pole'],
    ['🐍', 'Serpentário', 'Serpentarium', 'Serpente do Mundo', 'World Serpent'],
    ['🏔️', 'Picos Gelados', 'Frozen Peaks', 'Gigante da Neve', 'Snow Giant'],
    ['💎', 'Minas de Cristal', 'Crystal Mines', 'Coração de Diamante', 'Diamond Heart'],
    ['🌘', 'Penumbra', 'Penumbra', 'Seiscentos', 'Six Hundred'],
    ['🦇', 'Cavernas dos Morcegos', 'Bat Caverns', 'Rainha Noturna', 'Night Queen'],
    ['🔩', 'Ferro-Velho Infinito', 'Endless Scrapyard', 'Rei da Sucata', 'Scrap King'],
    ['🌺', 'Selva Carnívora', 'Carnivorous Jungle', 'Flor Devoradora', 'Devourer Bloom'],
    ['📡', 'Antena Fantasma', 'Ghost Antenna', 'Último Sinal', 'Last Signal'],
    ['🔥', 'Cinzas Vivas', 'Living Ashes', 'Seiscentos e Cinquenta', 'Six Hundred Fifty'],
    ['🛰️', 'Órbita Morta', 'Dead Orbit', 'Satélite Caído', 'Fallen Satellite'],
    ['🎭', 'Teatro das Máscaras', 'Theater of Masks', 'Máscara Sem Rosto', 'Faceless Mask'],
    ['🌊', 'Maremoto', 'Tidal Wave', 'Senhor das Marés', 'Lord of Tides'],
    ['🗡️', 'Arena dos Campeões', 'Champions Arena', 'Campeão Eterno', 'Eternal Champion'],
    ['🌗', 'Crepúsculo', 'Twilight', 'Setecentos', 'Seven Hundred'],
    ['🦅', 'Ninho das Tempestades', 'Storm Aerie', 'Águia de Trovão', 'Thunder Eagle'],
    ['🧪', 'Pântano Ácido', 'Acid Swamp', 'Lodo Primordial', 'Primordial Ooze'],
    ['🏰', 'Fortaleza Negra', 'Black Fortress', 'O Castelão', 'The Castellan'],
    ['🕰️', 'Relógio Quebrado', 'Broken Clock', 'Hora Zero', 'Zero Hour'],
    ['🌋', 'Coração Vulcânico', 'Volcanic Heart', 'Setecentos e Cinquenta', 'Seven Hundred Fifty'],
    ['❄️', 'Zero Absoluto', 'Absolute Zero', 'Rainha do Gelo Eterno', 'Queen of Eternal Ice'],
    ['🐙', 'Fossa Oceânica', 'Ocean Deep', 'Leviatã', 'Leviathan'],
    ['🌀', 'Labirinto Sem Fim', 'Endless Maze', 'Minotauro de Neon', 'Neon Minotaur'],
    ['🔭', 'Observatório', 'Observatory', 'Estrela Morta', 'Dead Star'],
    ['🌕', 'Lua de Sangue', 'Blood Moon', 'Oitocentos', 'Eight Hundred'],
    ['🦖', 'Era dos Titãs', 'Age of Titans', 'Rei Lagarto', 'Lizard King'],
    ['🧱', 'Muralha Infinita', 'Endless Wall', 'Último Portão', 'Last Gate'],
    ['🪦', 'Cemitério de Máquinas', 'Machine Graveyard', 'Coveiro de Aço', 'Steel Gravedigger'],
    ['🌈', 'Prisma Partido', 'Broken Prism', 'Luz Fraturada', 'Fractured Light'],
    ['⚡', 'Rede Elétrica', 'Power Grid', 'Oitocentos e Cinquenta', 'Eight Hundred Fifty'],
    ['🕷️', 'Teia do Mundo', 'World Web', 'A Tecelã', 'The Weaver'],
    ['🏯', 'Castelo Noturno', 'Night Castle', 'Conde Sem Sombra', 'Shadowless Count'],
    ['🌑', 'Vazio Interior', 'Inner Void', 'Eco do Nada', 'Echo of Nothing'],
    ['☀️', 'Sol Negro', 'Black Sun', 'Coroa Solar', 'Solar Crown'],
    ['💠', 'Núcleo Cristalino', 'Crystal Core', 'Novecentos', 'Nine Hundred'],
    ['🐲', 'Ninho Ancestral', 'Ancestral Nest', 'Dragão Ancestral', 'Ancestral Dragon'],
    ['☠️', 'Mar dos Mortos', 'Sea of the Dead', 'Capitão Fantasma', 'Ghost Captain'],
    ['🧠', 'Cérebro Coletivo', 'Collective Brain', 'Rainha Psíquica', 'Psychic Queen'],
    ['🌌', 'Borda do Universo', 'Edge of the Universe', 'Horizonte Final', 'Final Horizon'],
    ['⏳', 'Ampulheta Partida', 'Shattered Hourglass', 'Novecentos e Cinquenta', 'Nine Hundred Fifty'],
    ['🔱', 'Trono Submerso', 'Sunken Throne', 'Rei Abissal', 'Abyssal King'],
    ['🌠', 'Fim das Galáxias', 'End of Galaxies', 'Devorador de Estrelas', 'Star Eater'],
    ['🕳️', 'Singularidade', 'Singularity', 'Horizonte de Eventos', 'Event Horizon'],
    ['✴️', 'Grande Explosão', 'Big Bang', 'Primeira Luz', 'First Light'],
    ['♾️', 'Infinito', 'Infinity', 'O Milésimo', 'The Thousandth'],
    // 1001 a 2000: além do Milésimo
    ['🌫️', 'Névoa Primeva', 'Primeval Fog', 'Sopro Inicial', 'First Breath'],
    ['🪨', 'Rocha Viva', 'Living Rock', 'Coração de Granito', 'Granite Heart'],
    ['🌊', 'Oceano de Tinta', 'Ink Ocean', 'Polvo Escriba', 'Scribe Octopus'],
    ['🔥', 'Chama Azul', 'Blue Flame', 'Fênix Sombria', 'Shadow Phoenix'],
    ['🌒', 'Lua Rachada', 'Cracked Moon', 'Mil e Cinquenta', 'One Thousand Fifty'],
    ['🧊', 'Espelho de Gelo', 'Ice Mirror', 'Reflexo Congelado', 'Frozen Reflection'],
    ['🕸️', 'Teia de Estrelas', 'Star Web', 'Aranha Cósmica', 'Cosmic Spider'],
    ['⚙️', 'Engrenagem Mestra', 'Master Gear', 'Relojoeiro', 'The Watchmaker'],
    ['🌵', 'Deserto Cantante', 'Singing Desert', 'Duna Viva', 'Living Dune'],
    ['🩸', 'Veias do Mundo', 'World Veins', 'Mil e Cem', 'One Thousand One Hundred'],
    ['🌌', 'Berço de Nebulosas', 'Nebula Cradle', 'Mãe das Estrelas', 'Mother of Stars'],
    ['🐉', 'Céu dos Dragões', 'Dragon Sky', 'Dragão de Neon', 'Neon Dragon'],
    ['🏙️', 'Cidade Invertida', 'Inverted City', 'Arranha-Chão', 'Ground-Scraper'],
    ['⚡', 'Raio Parado', 'Frozen Lightning', 'Trovão Mudo', 'Silent Thunder'],
    ['🕳️', 'Poço das Almas', 'Well of Souls', 'Mil Cento e Cinquenta', 'One Thousand One Hundred Fifty'],
    ['🦠', 'Colmeia Viral', 'Viral Hive', 'Rainha Vírus', 'Virus Queen'],
    ['🪞', 'Mundo Espelhado', 'Mirrored World', 'Seu Reflexo', 'Your Reflection'],
    ['⛓️', 'Correntes do Tempo', 'Chains of Time', 'Prisioneiro Eterno', 'Eternal Prisoner'],
    ['🌋', 'Manto Derretido', 'Molten Mantle', 'Núcleo da Terra', 'Earth Core'],
    ['💀', 'Reino dos Ossos', 'Bone Kingdom', 'Mil e Duzentos', 'One Thousand Two Hundred'],
    ['🌀', 'Redemoinho Final', 'Final Maelstrom', 'Olho do Redemoinho', 'Eye of the Maelstrom'],
    ['🦑', 'Abismo Marinho', 'Marine Abyss', 'Lula Colossal', 'Colossal Squid'],
    ['🔮', 'Bola de Cristal', 'Crystal Ball', 'Vidente Final', 'Final Seer'],
    ['🧬', 'Hélice Torta', 'Twisted Helix', 'Mutante Alfa', 'Alpha Mutant'],
    ['☄️', 'Cinturão de Asteroides', 'Asteroid Belt', 'Mil Duzentos e Cinquenta', 'One Thousand Two Hundred Fifty'],
    ['🌑', 'Sombra da Lua', 'Moon Shadow', 'Eclipse Total', 'Total Eclipse'],
    ['🗿', 'Ilha dos Gigantes', 'Island of Giants', 'Guardião de Pedra', 'Stone Guardian'],
    ['🕯️', 'Velório Eterno', 'Eternal Wake', 'Última Chama', 'Last Flame'],
    ['⏳', 'Areia Negra', 'Black Sand', 'Ampulheta Viva', 'Living Hourglass'],
    ['👁️', 'Mil Olhos', 'Thousand Eyes', 'Mil e Trezentos', 'One Thousand Three Hundred'],
    ['🪐', 'Planeta Errante', 'Rogue Planet', 'Viajante Solitário', 'Lone Wanderer'],
    ['🌪️', 'Tornado Eterno', 'Eternal Tornado', 'Coração do Vento', 'Heart of the Wind'],
    ['🧿', 'Amuleto Partido', 'Broken Amulet', 'Maldição Antiga', 'Ancient Curse'],
    ['🦂', 'Ninho de Ferrões', 'Stinger Nest', 'Rainha Escorpião', 'Scorpion Queen'],
    ['⚱️', 'Cripta Real', 'Royal Crypt', 'Mil Trezentos e Cinquenta', 'One Thousand Three Hundred Fifty'],
    ['🧲', 'Tempestade Magnética', 'Magnetic Storm', 'Polo Invertido', 'Inverted Pole'],
    ['🐍', 'Ouroboros', 'Ouroboros', 'Cauda Devorada', 'Eaten Tail'],
    ['🏔️', 'Teto do Mundo', 'Roof of the World', 'Gigante do Gelo', 'Frost Giant'],
    ['💎', 'Caverna de Joias', 'Jewel Cave', 'Rei Diamante', 'Diamond King'],
    ['🌘', 'Meia-Noite Eterna', 'Eternal Midnight', 'Mil e Quatrocentos', 'One Thousand Four Hundred'],
    ['🦇', 'Catedral dos Morcegos', 'Bat Cathedral', 'Conde Noturno', 'Night Count'],
    ['🔩', 'Fábrica Fantasma', 'Ghost Factory', 'Operário de Aço', 'Steel Worker'],
    ['🌺', 'Jardim Venenoso', 'Poison Garden', 'Orquídea Carnívora', 'Carnivorous Orchid'],
    ['📡', 'Estática Infinita', 'Endless Static', 'Sinal Perdido', 'Lost Signal'],
    ['🔥', 'Inferno Branco', 'White Inferno', 'Mil Quatrocentos e Cinquenta', 'One Thousand Four Hundred Fifty'],
    ['🛰️', 'Estação Abandonada', 'Abandoned Station', 'Comandante Fantasma', 'Ghost Commander'],
    ['🎭', 'Baile de Máscaras', 'Masquerade', 'Arlequim', 'Harlequin'],
    ['🌊', 'Mar Vertical', 'Vertical Sea', 'Cachoeira Infinita', 'Endless Waterfall'],
    ['🗡️', 'Coliseu Eterno', 'Eternal Colosseum', 'Gladiador Imortal', 'Immortal Gladiator'],
    ['🌗', 'Meio do Caminho', 'Halfway Point', 'Mil e Quinhentos', 'One Thousand Five Hundred'],
    ['🦅', 'Picos das Águias', 'Eagle Peaks', 'Fênix Branca', 'White Phoenix'],
    ['🧪', 'Caldeirão Alquímico', 'Alchemic Cauldron', 'Pedra Filosofal', 'Philosopher Stone'],
    ['🏰', 'Castelo nas Nuvens', 'Cloud Castle', 'Rei Celeste', 'Sky King'],
    ['🕰️', 'Minuto Eterno', 'Eternal Minute', 'Ponteiro Final', 'Final Hand'],
    ['🌋', 'Erupção Sem Fim', 'Endless Eruption', 'Mil Quinhentos e Cinquenta', 'One Thousand Five Hundred Fifty'],
    ['❄️', 'Inverno Nuclear', 'Nuclear Winter', 'Floco Mortal', 'Deadly Snowflake'],
    ['🐙', 'Tentáculos do Fundo', 'Tentacles Below', 'Kraken Rei', 'Kraken King'],
    ['🌀', 'Labirinto Vivo', 'Living Maze', 'Arquiteto Louco', 'Mad Architect'],
    ['🔭', 'Lente do Infinito', 'Lens of Infinity', 'Astrônomo Cego', 'Blind Astronomer'],
    ['🌕', 'Lua Cheia Eterna', 'Eternal Full Moon', 'Mil e Seiscentos', 'One Thousand Six Hundred'],
    ['🦖', 'Vale Jurássico', 'Jurassic Valley', 'Tirano Rei', 'Tyrant King'],
    ['🧱', 'Fortaleza Infinita', 'Endless Fortress', 'Muro Vivo', 'Living Wall'],
    ['🪦', 'Campo dos Heróis', 'Field of Heroes', 'Herói Caído', 'Fallen Hero'],
    ['🌈', 'Arco-Íris Negro', 'Black Rainbow', 'Prisma Sombrio', 'Dark Prism'],
    ['⚡', 'Usina Estelar', 'Star Plant', 'Mil Seiscentos e Cinquenta', 'One Thousand Six Hundred Fifty'],
    ['🕷️', 'Bosque das Teias', 'Web Grove', 'Mãe Aranha', 'Mother Spider'],
    ['🏯', 'Pagode do Vazio', 'Void Pagoda', 'Mestre Sem Nome', 'Nameless Master'],
    ['🌑', 'Silêncio Absoluto', 'Absolute Silence', 'Voz do Nada', 'Voice of Nothing'],
    ['☀️', 'Sol Duplo', 'Twin Suns', 'Gêmeos Solares', 'Solar Twins'],
    ['💠', 'Geometria Sagrada', 'Sacred Geometry', 'Mil e Setecentos', 'One Thousand Seven Hundred'],
    ['🐲', 'Montanha do Dragão', 'Dragon Mountain', 'Dragão Imperador', 'Emperor Dragon'],
    ['☠️', 'Navio Fantasma', 'Ghost Ship', 'Almirante Morto', 'Dead Admiral'],
    ['🧠', 'Sonho Coletivo', 'Collective Dream', 'O Sonhador', 'The Dreamer'],
    ['🌌', 'Fios do Cosmo', 'Cosmic Threads', 'Tecelão Estelar', 'Star Weaver'],
    ['⏳', 'Fim da Areia', 'End of Sand', 'Mil Setecentos e Cinquenta', 'One Thousand Seven Hundred Fifty'],
    ['🔱', 'Reino Afogado', 'Drowned Kingdom', 'Rainha das Marés', 'Tide Queen'],
    ['🌠', 'Cometa Eterno', 'Eternal Comet', 'Cauda de Fogo', 'Fire Tail'],
    ['🕳️', 'Buraco Branco', 'White Hole', 'Fonte de Tudo', 'Source of All'],
    ['🧭', 'Rosa dos Ventos', 'Compass Rose', 'Norte Perdido', 'Lost North'],
    ['✴️', 'Estrela Nascente', 'Newborn Star', 'Mil e Oitocentos', 'One Thousand Eight Hundred'],
    ['🦄', 'Bosque Encantado', 'Enchanted Grove', 'Unicórnio Sombrio', 'Dark Unicorn'],
    ['🎲', 'Mesa do Destino', 'Table of Fate', 'Jogador Eterno', 'Eternal Gambler'],
    ['🗝️', 'Porta Trancada', 'Locked Door', 'Chaveiro do Fim', 'Keeper of Keys'],
    ['🎼', 'Sinfonia do Caos', 'Chaos Symphony', 'Maestro Louco', 'Mad Conductor'],
    ['🌐', 'Rede do Mundo', 'World Net', 'Mil Oitocentos e Cinquenta', 'One Thousand Eight Hundred Fifty'],
    ['🪬', 'Mão Protetora', 'Guarding Hand', 'Guardiã Final', 'Final Warden'],
    ['🧊', 'Cristal do Tempo', 'Time Crystal', 'Instante Eterno', 'Eternal Instant'],
    ['🌋', 'Forja dos Mundos', 'Forge of Worlds', 'Ferreiro Cósmico', 'Cosmic Smith'],
    ['🌪️', 'Furacão de Estrelas', 'Star Hurricane', 'Olho Estelar', 'Stellar Eye'],
    ['👑', 'Trono Vazio', 'Empty Throne', 'Mil e Novecentos', 'One Thousand Nine Hundred'],
    ['🔥', 'Chama Primeira', 'First Flame', 'Faísca Original', 'Original Spark'],
    ['🌊', 'Águas Primordiais', 'Primordial Waters', 'Mar de Origem', 'Sea of Origin'],
    ['⚡', 'Raio do Começo', 'First Lightning', 'Primeiro Trovão', 'First Thunder'],
    ['🌑', 'Antes da Luz', 'Before the Light', 'Escuridão Inicial', 'First Darkness'],
    ['💫', 'Poeira de Estrelas', 'Stardust', 'Mil Novecentos e Cinquenta', 'One Thousand Nine Hundred Fifty'],
    ['🪐', 'Dança dos Planetas', 'Planet Dance', 'Órbita Perfeita', 'Perfect Orbit'],
    ['🌌', 'Véu Final', 'Final Veil', 'Atrás do Véu', 'Behind the Veil'],
    ['🕳️', 'Nada Absoluto', 'Absolute Nothing', 'O Zero', 'The Zero'],
    ['✨', 'Transcendência', 'Transcendence', 'Além de Tudo', 'Beyond Everything'],
    ['♾️', 'Dois Mil', 'Two Thousand', 'O Fim do Abismo', 'The End of the Abyss'],
  ];
  const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
  // penalidade no jogador que roda nas casas 5 e 9 de cada reino
  const PEN = [{ heal: 0.98 }, { parm: 0.98 }, { regen: 0.95 }, { php: 0.99 }];
  // 1001 a 2000: penalidade mais leve (uma só por reino) e, no lugar da outra, o caos: mais velocidade, ataques e tiros
  const DPEN = [{ heal: 0.99 }, { parm: 0.99 }, { regen: 0.98 }, { php: 0.995 }];
  const CHAOS = [{ shot: 1.01 }, { espd: 1.01 }, { eatk: 0.99 }, { shot: 1.01 }, { count: 1.01 }];
  const out = [];
  REALMS.forEach(([icon, pt, en, cpt, cen], b) => {
    const k = Math.floor(b / 10); // 0 = CCI–CCC, 1 = CCCI–CD, 2 = CDI–D, 3 a 7 = 501 a 1000, 8+ = 1001 a 2000
    const r2 = (v) => Math.round(v * 1000) / 1000;
    const lvl = 210 + b * 10;
    // 1001 a 2000: a mesma vida do 501–1000 (o equipamento acompanha), mais inimigos em todo reino e dano maior:
    // o equipamento transcendente dá muita vida e blindagem, e com 1,03 um chefe do 2000 precisava de ~10 mil golpes para matar
    const steps = k >= 8 ? [
      { ehp: 1.05 },
      { edmg: 1.05 },
      { bel: 1.02 },
      { ehp: 1.05 },
      DPEN[b % 4],
      { count: 1.01 },
      { ehp: 1.04 },
      { edmg: 1.05 },
      CHAOS[b % 5],
    ] : k >= 3 ? [
      { ehp: r2(1.05 + 0.005 * (k - 3)) },
      { edmg: 1.03 },
      { bel: 1.02 },
      { ehp: r2(1.05 + 0.005 * (k - 3)) },
      PEN[(b * 2) % 4],
      { edmg: 1.03 },
      { ehp: 1.04 },
      { edmg: 1.03 },
      PEN[(b * 2 + 1) % 4],
    ] : [
      { ehp: r2(1.04 + 0.01 * k) },
      { edmg: r2(1.03 + 0.005 * k) },
      { bel: r2(1.05 + 0.01 * k) },
      { ehp: r2(1.04 + 0.01 * k) },
      PEN[(b * 2) % 4],
      { edmg: r2(1.03 + 0.005 * k) },
      // CDI–D: vida de inimigo (o equipamento acompanha) em vez de vida só de chefe. Com bhp aqui e nas coroas
      // do CDL e do D o chefe ficava ~6× mais duro do CD ao D com o equipamento do nível e virava parede
      k === 2 ? { ehp: 1.06 } : { bhp: r2(1.06 + 0.01 * k) },
      { beldmg: r2(1.03 + 0.005 * k) },
      PEN[(b * 2 + 1) % 4],
    ];
    steps.forEach((fx, j) => out.push(fxRule(icon, `${pt} ${ROM[j]}`, `${en} ${ROM[j]}`, fx)));
    // coroas do 1001 a 2000: a cada 250 um salto com mais inimigos, elites e afixos; no 1500 e no 2000 os chefes se enfurecem cedo
    const crown = lvl === 2000 ? { ehp: 1.2, edmg: 1.1, bel: 1.1, count: 1.05, elite: 0.05, affix: 1, enrage: 1 }
      : lvl === 1500 ? { ehp: 1.2, edmg: 1.1, bel: 1.1, count: 1.05, elite: 0.05, affix: 1, enrage: 0.9 }
      : k >= 8 && lvl % 250 === 0 ? { ehp: 1.2, edmg: 1.1, bel: 1.1, count: 1.05, elite: 0.05, affix: 1 }
      : lvl === 1000 ? { ehp: 1.2, edmg: 1.12, bel: 1.1, bhp: 1.1 }
      : k >= 3 ? (lvl % 50 === 0 ? { ehp: 1.12, edmg: 1.06, bel: 1.05, beldmg: 1.03 } : { ehp: 1.08, edmg: 1.04, beldmg: 1.01 })
      : lvl === 500 ? { ehp: 1.3, edmg: 1.12, bel: 1.2 }
      : lvl === 450 ? { ehp: 1.25, edmg: 1.1, bel: 1.16 }
      : lvl % 50 === 0 ? { ehp: r2(1.12 + 0.02 * k), edmg: r2(1.08 + 0.01 * k), bel: r2(1.12 + 0.02 * k), bhp: r2(1.12 + 0.02 * k) }
      : { ehp: r2(1.08 + 0.02 * k), edmg: r2(1.05 + 0.01 * k), bel: r2(1.08 + 0.02 * k) };
    out.push(fxRule(lvl % 500 === 0 ? '👑' : '🏆', cpt, cen, crown));
  });
  return out;
}
// efeitos somados das regras XI+ ligadas (guardado por nível: é lido em todo golpe, tiro e cura)
const FX_MUL = ['ehp', 'edmg', 'bhp', 'bel', 'beldmg', 'espd', 'eatk', 'count', 'heal', 'shot', 'php', 'parm', 'cd', 'regen'];
const fxCache = {};
export function abyssFx(n = abyssLvl()) {
  if (fxCache[n]) return fxCache[n];
  const o = { elite: 0, affix: 0, enrage: 0, boom: 0 };
  for (const k of FX_MUL) o[k] = 1;
  for (let i = 10; i < n; i++) {
    const fx = ABYSS_RULES[i].fx;
    for (const k in fx) {
      if (k === 'enrage') o.enrage = Math.max(o.enrage, fx.enrage);
      else if (FX_MUL.includes(k)) o[k] *= fx[k];
      else o[k] += fx[k];
    }
  }
  return (fxCache[n] = o);
}
// nível do Abismo em uso (0 = desligado; só existe na Morte)
export const abyssLvl = () => (G.settings.difficulty === 'death' ? Math.max(0, Math.min(ABYSS_MAX, G.settings.abyss | 0)) : 0);
// a regra do Abismo n está ligada?
export const abyssOn = (n) => abyssLvl() >= n;
// maior nível já liberado na conta (0 = fechado). Vencer um chefe no Morte abre os 10 de uma vez:
// o jogador escolhe qual tentar
export function abyssUnlocked() {
  const sets = G.save && G.save.stats && G.save.stats.sets;
  return sets && (sets.flags || {}).deathBoss ? ABYSS_MAX : 0;
}
// maior Abismo em que um chefe já caiu (medalhas)
export function abyssBest() {
  let n = 0;
  for (const k in (G.save && G.save.stats && G.save.stats.sets.abyss) || {}) n = Math.max(n, +k | 0);
  return n;
}
export const abyssName = (n) => `${L('Abismo', 'Abyss')} ${ABYSS_NUM[n] || ''}`;
// cor de cada nível: do violeta (I) ao vermelho-sangue (X)
// XI a XX: do vermelho ao laranja-fogo; XXI a XXX: do dourado ao branco do vazio; XXXI a L: do ciano gelado ao azul elétrico;
// LI a LXXV: do magenta ao rosa-choque; LXXVI a C: o arco-íris prismático até o branco;
// CI a CL: do verde-água ao anil; CLI a CC: do rosa-choque ao ouro;
// CCI a CCC: do ouro ao vermelho-brasa; CCCI a CD: do roxo ao azul-gelo; CDI a D: um arco-íris que vai desbotando até o prata;
// 501–600: do ciano ao violeta; 601–700: do magenta ao laranja; 701–800: do laranja ao verde; 801–900: do verde ao azul; 901–1000: do ouro ao branco;
// 1001–2000: um arco-íris inteiro a cada 250 níveis, cada volta mais clara, até o branco perolado do 2000
export const abyssColor = (n) => (n <= 10 ? `hsl(${268 + n * 9}, 100%, ${66 - n * 1.6}%)` : n <= 20 ? `hsl(${(n - 10) * 3}, 100%, ${50 + (n - 10) * 0.6}%)` : n <= 30 ? `hsl(${30 + (n - 20) * 2.5}, 100%, ${56 + (n - 20) * 2.6}%)` : n <= 50 ? `hsl(${180 + (n - 30) * 2}, 100%, ${76 - (n - 30) * 0.3}%)` : n <= 75 ? `hsl(${300 + (n - 50) * 1.2}, 100%, ${62 + (n - 50) * 0.3}%)` : n <= 100 ? `hsl(${(n - 75) * 14.4}, 100%, ${70 + (n - 75) * 1.2}%)` : n <= 150 ? `hsl(${160 + (n - 100) * 2}, 100%, ${62 + (n - 100) * 0.1}%)` : n <= 200 ? `hsl(${(330 + (n - 150) * 1.6) % 360}, 100%, ${62 + (n - 150) * 0.3}%)` : n <= 300 ? `hsl(${50 - (n - 200) * 0.5}, 100%, ${64 - (n - 200) * 0.06}%)` : n <= 400 ? `hsl(${280 - (n - 300) * 0.8}, 100%, ${66 + (n - 300) * 0.1}%)` : n <= 500 ? `hsl(${(n - 400) * 3.6}, ${100 - (n - 400) * 0.6}%, ${80 - (n - 400) * 0.1}%)` : n <= 600 ? `hsl(${180 + (n - 500) * 1.2}, 100%, 66%)` : n <= 700 ? `hsl(${(300 + (n - 600) * 0.9) % 360}, 100%, 64%)` : n <= 800 ? `hsl(${30 + (n - 700) * 0.9}, 100%, 60%)` : n <= 900 ? `hsl(${120 + (n - 800) * 1.2}, 100%, 66%)` : n <= 1000 ? `hsl(45, ${100 - (n - 900) * 0.8}%, ${70 + (n - 900) * 0.2}%)` : `hsl(${((n - 1000) * 1.44 + 200) % 360}, 100%, ${Math.min(90, 64 + (n - 1000) * 0.026)}%)`);

// posição na escada de dificuldade: Fácil = 0 ... Morte = 8, Abismo I = 9 ... Abismo L = 58 ... Abismo C = 108 ... Abismo CC = 208 ... Abismo D = 508 ... Abismo 1000 = 1008 ... Abismo 2000 = 2008
export const diffRank = () => Math.max(0, DIFF_ORDER.indexOf(G.settings.difficulty)) + abyssLvl();

// Recompensa por dificuldade (créditos e qualidade dos itens), interpolada pelo nível.
// Ao subir a dificuldade a recompensa sobe aos poucos: assim não dá para subir só na hora de abrir um
// baú e voltar. Sobe pelo menos 1 nível a cada 15s e, longe do alvo, fecha 5% da diferença por segundo
// (antes era sempre 1 a cada 15s: voltar ao Abismo 295 levava mais de uma hora com itens de nível ~80;
// agora qualquer salto chega em ~2 min). Ao baixar, cai na hora.
// acima do Brutal a recompensa sobe mais devagar que a dificuldade (para não inundar de míticos)
const REWARD = { cr: [0.7, 1, 1.6, 2.4, 3.5, 4.4, 5.3, 6.2, 7.2], loot: [0.75, 1, 1.5, 2.2, 3.2, 3.8, 4.4, 5.0, 5.6] };
// Abismo: +1 de créditos e +0,25 de itens por nível (Abismo X: ¢×17,2 e ★×8,1; Abismo C: ¢×107 e ★×30,6; Abismo CC: ¢×207 e ★×55,6; Abismo D: ¢×507 e ★×130,6; Abismo 1000: ¢×1007 e ★×255,6; Abismo 2000: ¢×2007 e ★×505,6)
for (let n = 1; n <= ABYSS_MAX; n++) {
  REWARD.cr.push(7.2 + n);
  REWARD.loot.push(5.6 + 0.25 * n);
}
let rewardLvl = -1;
let rewardChar = null;
export function tickReward(dt) {
  const r = diffRank();
  const c = G.char;
  // o nível da recompensa fica salvo no personagem (c.rwd): recarregar a página ou trocar
  // de personagem não zera mais a subida (antes voltava ao 1 e os itens caíam fracos por minutos)
  if (c !== rewardChar) {
    rewardChar = c;
    rewardLvl = Math.min(r, Math.max(1, (c && +c.rwd) || 0));
  }
  if (rewardLvl < 0) rewardLvl = Math.min(r, 1);
  rewardLvl = r < rewardLvl ? r : Math.min(r, rewardLvl + dt * Math.max(1 / 15, (r - rewardLvl) * 0.05));
  if (c) c.rwd = rewardLvl;
}
export function rewardK(kind) {
  const t = REWARD[kind];
  const lv = Math.max(0, rewardLvl < 0 ? Math.min(diffRank(), 1) : rewardLvl);
  const i = Math.min(t.length - 2, Math.floor(lv));
  return t[i] + (t[i + 1] - t[i]) * (lv - i);
}
// recompensa cheia de um degrau da escada (Fácil = 0 ... Morte = 8, Abismo n = 8 + n), para o seletor de dificuldade
export const rewardAt = (kind, r) => REWARD[kind][Math.max(0, Math.min(REWARD[kind].length - 1, r | 0))];
export const rewardRamping = () => rewardLvl >= 0 && rewardLvl < diffRank();
// nível de recompensa atual (sobe aos poucos, como o rewardK)
export const rewardRank = () => Math.max(0, Math.min(diffRank(), rewardLvl < 0 ? 1 : rewardLvl));
// bônus no nível dos itens: Caos +10, Apocalipse +20, Morte +30 e o Abismo 1,5x a profundidade dos inimigos
// (abyssDepth: os itens descem mais rápido que os inimigos para compensar as regras do Abismo que só
// fortalecem os inimigos; Abismo X +171, XXX +531), subindo aos poucos como o resto da recompensa.
// Cada vitória no Inferno soma mais (infernoIlvl).
export const diffIlvl = () => {
  const r = rewardRank();
  return Math.round(Math.min(30, Math.max(0, r - 5) * 10) + ABYSS_ILVL * abyssDepth(Math.max(0, r - 8))) + infernoIlvl();
};
export const ABYSS_ILVL = 1.5;
// o mesmo bônus para um degrau qualquer (seletor de dificuldade; sem o Inferno)
export const diffIlvlAt = (r) => Math.round(Math.min(30, Math.max(0, r - 5) * 10) + ABYSS_ILVL * abyssDepth(Math.max(0, r - 8)));
// Do Abismo XI em diante as regras multiplicam a vida dos inimigos (ehp) e a dos elites e chefes (bel), mas o
// nível dos itens só crescia junto com o andar: cada Abismo a mais deixava o jogador mais fraco (no CXXVI um
// elite levava ~100x mais golpes que no X). O dano cresce com o cubo do nível do item (arma × dano% × dano
// crítico), então os itens ganham a raiz cúbica dessas regras. Antes ganhavam ehp × bel inteiro: os comuns (sem bel)
// e os chefes (sem ehp) ficavam cada vez mais fáceis (no D um chefe caía ~100x mais rápido que no X e os comuns ~4000x).
// Agora os itens compensam a vida de todos (ehp, que os chefes também ganham) e só a raiz da vida extra de elites
// e chefes (bel): com equipamento do próprio nível os elites caem no mesmo ritmo e os chefes ficam mais duros aos poucos
// (ver tools/balance.mjs). Segue o nível da recompensa (sobe aos poucos, como o resto).
export function abyssGearOf(n) {
  if (n <= 10) return 1;
  const X = abyssFx(n);
  return Math.cbrt(X.ehp * Math.sqrt(X.bel));
}
export const abyssGear = () => abyssGearOf(Math.floor(Math.max(0, rewardRank() - 8)));
// nível dos itens que caem (chão, baús, eventos, vitória): base × abyssGear
export const lootIlvl = (base) => Math.max(1, Math.round(base * abyssGear()));
// Inferno de novo: cada vitória no Inferno (c.infWins) dá +15 no nível dos itens enquanto joga no Inferno (até +300)
export const INF_ILVL = 15;
export const infernoIlvl = (c = G.char) => (c && (c.tier | 0) >= MAX_TIER ? Math.min(300, INF_ILVL * (c.infWins | 0)) : 0);

// Troca de dificuldade (ou de Abismo) no meio do andar: os inimigos vivos mudam na hora
// (vida proporcional, dano, velocidade e ritmo de ataque das regras do Abismo)
function liveScale(e) {
  const D = diff();
  const ab = abyssLvl();
  const f = floorScale(effFloor());
  const X = abyssFx();
  const big = e.boss || e.elite;
  return {
    hp: f.hp * X.ehp * (e.boss ? D.bossHp * X.bhp : 1) * (ab >= 10 && big ? 1.5 : 1) * (big ? X.bel : 1),
    dmg: f.dmg * (e.boss ? D.bossDmg : 1) * X.edmg * (big ? X.beldmg : 1),
    speed: !e.boss ? (ab >= 2 ? 1.15 : 1) * X.espd : 1,
    atk: !e.boss ? (ab >= 8 ? 0.8 : 1) * X.eatk : 1,
  };
}
function rescaleLive(change) {
  const list = (G.enemies || []).filter((e) => e.alive && !e.inert && !e.decoy && e.maxHp > 1);
  const before = list.map(liveScale);
  change();
  list.forEach((e, i) => {
    const A = before[i];
    const B = liveScale(e);
    e.maxHp *= B.hp / A.hp;
    e.hp *= B.hp / A.hp;
    e.dmg *= B.dmg / A.dmg;
    e.speed *= B.speed / A.speed;
    e.atkCdMult *= B.atk / A.atk;
    // chefe: vale para liberar o próximo Abismo só o nível mais baixo usado durante a luta
    if (e.boss) e.abyMin = Math.min(e.abyMin ?? ABYSS_MAX, abyssLvl());
  });
}
export function setDifficulty(key) {
  if (!DIFFICULTY[key] || key === G.settings.difficulty) return false;
  rescaleLive(() => {
    G.settings.difficulty = key;
    // o Abismo fica embaixo da Morte: saindo dela, desliga
    if (key !== 'death') G.settings.abyss = 0;
  });
  keepCharDiff();
  return true;
}
// escolhe o nível do Abismo (liga a Morte junto, se precisar); só até o nível liberado
export function setAbyss(n) {
  n = Math.max(0, Math.min(abyssUnlocked(), n | 0));
  if (n === abyssLvl()) return false;
  rescaleLive(() => {
    if (n > 0) G.settings.difficulty = 'death';
    G.settings.abyss = n;
  });
  keepCharDiff();
  return true;
}
// a dificuldade fica salva no personagem em jogo (cada classe volta com a sua)
function keepCharDiff() {
  if (!G.char) return;
  G.char.diff = G.settings.difficulty;
  G.char.abyss = G.settings.abyss | 0;
}

export function floorScale(f) {
  const D = diff();
  // do 4º andar em diante o jogador cresce muito mais rápido que a curva básica
  // (nível, árvore, itens, implantes); a parte "deep" acompanha esse crescimento
  const deep = Math.max(0, f - 3);
  const hp = (1 + (f - 1) * 0.35 + Math.pow(f - 1, 2) * 0.025) * (1 + 0.11 * deep);
  const dmg = (1 + (f - 1) * 0.18) * (1 + 0.025 * deep);
  // Pesadelo e Inferno: além do andar mais fundo, inimigos com mais vida e dano
  const M = tierOf();
  return { hp: hp * D.hp * M.hp, dmg: dmg * D.dmg * M.dmg };
}

// Cada bioma favorece sua fauna; nos naturais quase não aparecem robôs
export function pickEnemyType(floor, theme = G.theme) {
  const fauna = (theme && theme.fauna) || [];
  const list = Object.keys(ETYPES).filter((k) => fauna.includes(k) || (ETYPES[k].minFloor <= floor && ETYPES[k].weight > 0));
  return weightedPick(list, (k) => (fauna.includes(k) ? (theme.natural ? 12 : 30) : ETYPES[k].weight * (theme && theme.natural ? 0.2 : 1)));
}

export function spawnEnemy(type, x, z, o = {}) {
  const T = ETYPES[type];
  const ef = effFloor();
  const sc = floorScale(ef);
  // elites fundos acumulam afixos: 2 a partir do andar efetivo 14, 3 a partir do 26 (+1 no Abismo IV)
  let affixes = null;
  if (o.elite) {
    const pool = shuffle(Object.keys(ELITE).filter((k) => ELITE[k].minF <= ef));
    affixes = pool.slice(0, 1 + (ef >= 14 ? 1 : 0) + (ef >= 26 ? 1 : 0) + (abyssOn(4) ? 1 : 0) + abyssFx().affix);
  }
  const eliteKey = affixes ? affixes[0] : null;
  const model = o.model || makeEnemyModel(type, eliteKey ? ELITE[eliteKey].color : null);
  const e = {
    type, T, x, z,
    r: T.r * (eliteKey ? 1.2 : 1),
    hp: T.hp * sc.hp, maxHp: T.hp * sc.hp,
    dmg: T.dmg * sc.dmg,
    speed: T.speed * rr(0.92, 1.08),
    alive: true, atkT: rr(0.6, 1.6), aggro: false, kx: 0, kz: 0, stun: 0, flash: 0,
    model, facing: rr(0, Math.PI * 2), phase: rr(0, 6), hpShow: 0,
    elite: eliteKey, boss: !!T.boss && !o.decoy, heavy: !!T.heavy, inert: !!T.inert, static: !!T.static,
    height: T.h * (eliteKey ? 1.2 : 1), xp: Math.round(T.xp * (1 + 0.3 * (ef - 1))),
    losT: rr(0, 0.3), los: false, strafe: chance(0.5) ? 1 : -1, strafeT: rr(1, 3),
    state: 'idle', bloodColor: T.blood, atkCdMult: 1, name: T.name, spawnX: x, spawnZ: z,
  };
  if (eliteKey) {
    // pesados (mechs, tanques, golens) já têm muita vida: o bônus de elite é menor neles
    e.hp *= (T.heavy ? 2.6 : 4) + (T.heavy ? 0.4 : 0.6) * (affixes.length - 1);
    e.maxHp = e.hp;
    e.dmg *= 1.4;
    e.xp *= 3 + affixes.length - 1;
    e.affixes = affixes;
    const names = affixes.map((k) => ELITE[k].name).join(' ');
    e.name = L(`${T.name} ${names}`, `${names} ${T.name}`);
    model.root.scale.setScalar(1.2);
    for (const k of affixes) ELITE[k].apply(e);
  }
  if (o.decoy) {
    e.decoy = true;
    e.hp = e.maxHp = 1;
    e.xp = 0;
    e.aggro = true;
  }
  if (T.inert) {
    e.hp = e.maxHp = 1;
    e.aggro = false;
  }
  if (T.dr) e.dr = T.dr;
  if (T.ai === 'sniper') {
    e.laser = new THREE.Mesh(laserGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2244).multiplyScalar(gk(2)), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    e.laser.visible = false;
    G.world.add(e.laser);
  }
  if (e.boss) {
    const D = diff();
    e.hp = e.maxHp = e.hp * D.bossHp;
    e.dmg *= D.bossDmg;
    e.bstate = 'intro';
    e.bt = 1.2;
    e.phase2 = false;
    e.lastAtk = null;
    e.abyMin = abyssLvl();
  }
  // regras do Abismo: mais rápidos (II), atacam mais rápido (VIII), chefes e elites com mais vida (X)
  if (abyssLvl() && !o.decoy && !T.inert) {
    if (abyssOn(2) && !e.boss) e.speed *= 1.15;
    if (abyssOn(8) && !e.boss) e.atkCdMult *= 0.8;
    if (abyssOn(10) && (e.boss || eliteKey)) e.hp = e.maxHp = e.hp * 1.5;
    // XI+: multiplicadores somados (abyssFx)
    if (abyssOn(11)) {
      const X = abyssFx();
      const big = e.boss || eliteKey;
      // "inimigos com mais vida" (ehp) vale para os chefes também; eles somam a regra própria (bhp)
      e.hp = e.maxHp = e.hp * X.ehp * (e.boss ? X.bhp : 1) * (big ? X.bel : 1);
      e.dmg *= X.edmg * (big ? X.beldmg : 1);
      if (!e.boss) {
        e.speed *= X.espd;
        e.atkCdMult *= X.eatk;
      }
    }
  }
  addShadow(model.root, e.r / (eliteKey ? 1.2 : 1));
  const bar = makeHpBar(e.boss || T.inert ? 0 : T.big ? 1.8 : 0.8, !!eliteKey || !!T.big);
  bar.position.y = T.h + 0.35;
  model.root.add(bar);
  e.bar = bar;
  model.root.position.set(x, 0, z);
  model.root.rotation.y = e.facing;
  G.world.add(model.root);
  G.enemies.push(e);
  // criado por um evento (events.js): a trava dos eventos de atenção não o afasta
  if (G.evSpawn) e.evOwn = true;
  // anomalia do andar (só nos inimigos do povoamento; a fenda aplica por conta própria)
  if (o.anomaly) applyAnomalyToEnemy(e);
  return e;
}

const laserGeo = new THREE.BoxGeometry(0.05, 0.05, 1).translate(0, 0, 0.5);

export function onEnemyKilled(e) {
  if (e.auraRing) e.auraRing.visible = false;
  if (e.nest) nestDown(e);
  // se a Ilusionista verdadeira morre, as cópias somem
  if (e.decoys) {
    for (const c of e.decoys) {
      if (!c.alive) continue;
      c.alive = false;
      c.selfDestruct = true;
      burst(c.x, 0.9, c.z, 0xd04dff, 14, 3, 0.07, 0.4);
      onEnemyKilled(c);
    }
  }
  if (e.decoy) burst(e.x, 0.9, e.z, 0xd04dff, 20, 4, 0.07, 0.45);
  if (e.pylons) for (const py of e.pylons) if (py.alive) killQuiet(py);
  if (e.beams) for (const b of e.beams) b.parent && b.parent.remove(b);
  if (e.zones) for (const z of e.zones) z.mesh.parent && z.mesh.parent.remove(z.mesh);
  if (e.walls) for (const w of e.walls) w.group.parent && w.group.parent.remove(w.group);
  if (e.laser) {
    e.laser.parent && e.laser.parent.remove(e.laser);
    e.laser.material.dispose();
    e.laser = null;
  }
  if (e.T.ai === 'boss2') {
    clearBoss2(e);
    e.model.root.visible = true;
  }
  if (e.boss) {
    G.bosses = G.bosses.filter((b) => b !== e);
    G.boss = G.bosses[0] || null;
    bossBar();
    if (G.final) finalBossDown(e);
    else {
      banner(L('ALVO NEUTRALIZADO', 'TARGET NEUTRALIZED'), L('O elevador foi liberado', 'The elevator is unlocked'));
      bossReward(e);
      sfx.levelup();
      G.dungeon.meshes.exit.locked = false;
    }
  }
  // animação de morte: afunda e some
  const root = e.model.root;
  e.bar.visible = false;
  let t = 0;
  const tick = () => {
    t += 0.016;
    root.rotation.x = Math.min(Math.PI / 2, t * 6) * (e.model.kind === 'drone' ? 0 : 1);
    root.position.y = -t * 1.2;
    root.scale.multiplyScalar(0.97);
    if (t < 0.5 && root.parent) requestAnimationFrame(tick);
    else root.parent && root.parent.remove(root);
  };
  requestAnimationFrame(tick);
}

export function enemyShoot(e, dx, dz, spread = 0) {
  const T = e.T;
  const a = Math.atan2(dz, dx) + spread;
  spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * (e.r + 0.15), z: e.z + Math.sin(a) * (e.r + 0.15), y: e.type === 'drone' ? 1.15 : 0.95, dx: Math.cos(a), dz: Math.sin(a), speed: T.proj.speed, life: 2.2, dmg: e.dmg, color: T.proj.color, size: T.proj.size, r: 0.16 });
  sfx.enemyShot();
}

export function meleeHit(e, dmg) {
  if (e.decoy) return; // reflexo do golem de vidro não machuca
  damagePlayer(dmg);
  if (e.T.steal) stealBuff(e);
  if (e.T.poison && G.player.invuln <= 0) G.player.poisonT = 4;
  if (e.T.chill && G.player.invuln <= 0) G.player.chillT = Math.max(G.player.chillT || 0, 1.4);
  if (e.vamp) {
    e.hp = Math.min(e.maxHp, e.hp + dmg * 1.5);
    floatText(e.x, e.height + 0.4, e.z, `+${short(dmg * 1.5)}`, 'heal');
  }
}

// ---------------- atualização ----------------
let flowTimer = 0;
const FEUD = { mvx: 0, mvz: 0, fx: 0, fz: 0 }; // saída da IA das gangues (world.js)
const AIX = {}; // contexto reutilizado pela IA dos inimigos novos (enemies2.js)
export function updateEnemies(dt, cam) {
  tickExtras(dt);
  const p = G.player;
  const d = G.dungeon;
  let anyAggro = false;
  const LK = G.evLock;
  for (const e of G.enemies) {
    if (!e.alive || e.inert) continue;
    const edt = G.warps.length ? dt * timeFactor(e.x, e.z) : dt;
    // a isca holográfica atrai os inimigos próximos
    const tgt = G.decoy && Math.hypot(G.decoy.x - e.x, G.decoy.z - e.z) < 14 ? G.decoy : p;
    const dx = tgt.x - e.x;
    const dz = tgt.z - e.z;
    const dist = Math.hypot(dx, dz);
    if (Math.hypot(p.x - e.x, p.z - e.z) > 30 && !e.boss && !e.fleeT && !e.hunter) continue;
    // evento de atenção rodando (G.evLock, events.js): quem não é do evento não caça o jogador e fica fora da área
    const held = !!LK && !e.evOwn && !e.boss && !e.T.prop && !e.T.breakable;
    if (held) {
      e.aggro = false;
      e.alerted = false;
      if (!holdOut(e, LK, d)) continue;
    }

    // queimadura / lentidão / congelamento
    if (e.burnT > 0) {
      e.burnT -= edt;
      e.burnTick = (e.burnTick || 0) - edt;
      if (Math.random() < edt * 12) burst(e.x, e.height * rr(0.3, 1), e.z, e.burnColor || 0xff6a00, 1, 1, 0.07, 0.4, { grav: -3 });
      if (e.burnTick <= 0) {
        e.burnTick = 0.5;
        damageEnemy(e, e.burnDps * 0.5, false, { dot: true });
        if (!e.alive) continue;
      }
    }
    if (e.slowT > 0) e.slowT -= edt;
    if (e.frozenT > 0) e.frozenT -= edt;
    if (e.wardT > 0) e.wardT -= edt;
    tickElems(e, edt); // choque, molhado, óleo e o piso embaixo (reações entre elementos)
    if (e.affixes && e.stun <= 0) eliteAura(e, edt, p);

    e.losT -= edt;
    if (e.losT <= 0) {
      e.losT = 0.25;
      e.los = dist < 16 && lineOfSight(d, e.x, e.z, tgt.x, tgt.z);
      // no capim alto (Selva de Cabos) só quem está bem perto vê o jogador
      if (!e.aggro && !held && (e.los || e.T.phase) && dist < (e.boss ? 9 : 10) && !(tgt === p && p.hideT > 0 && dist > 3.5 && !e.boss)) {
        e.aggro = true;
        e.alerted = true;
      }
    }
    if (e.alerted) {
      e.alerted = false;
      for (const o of G.enemies) if (o.alive && !o.aggro && !o.inert && Math.hypot(o.x - e.x, o.z - e.z) < 5) o.aggro = true;
      if (e.nest) wakeNest();
      if (e.boss) startBoss(e);
    }
    if (e.aggro && p.alive) anyAggro = true;

    e.atkT -= edt;
    e.flash -= edt;
    // chefes descansam menos entre um ataque e outro
    if (e.boss && e.bstate === 'walk' && e.bt > 0) e.bt -= edt * (diff().bossTempo - 1 + (e.enraged ? 0.6 : 0)) * (e.tempoK ?? 1);
    if (e.boss && !e.decoy) bossPressure(e, edt, tgt);
    if (e.hpShow > 0) e.hpShow -= edt;

    let mvx = 0;
    let mvz = 0;
    let speed = e.speed * (e.slowT > 0 ? 0.5 : 1);
    if (e.stun > 0) {
      e.stun -= edt;
      // atordoado no meio de um golpe avisado: cancela o golpe junto com o aviso no chão
      if (e.bm) {
        e.bm = null;
        if (e.tele) e.tele.cancelled = true;
        e.atkT = Math.max(e.atkT, 0.8);
      }
      if (Math.random() < 0.3) burst(e.x, e.height, e.z, 0x39ff14, 1, 1.5, 0.04, 0.3, { grav: 0 });
    } else if (e.gang && feud(e, edt, FEUD)) {
      // gangues rivais (world.js): briga com o rival mais perto
      mvx = FEUD.mvx;
      mvz = FEUD.mvz;
      e.faceX = FEUD.fx;
      e.faceZ = FEUD.fz;
    } else if (e.aggro && p.alive) {
      const ux = dx / (dist || 1);
      const uz = dz / (dist || 1);
      const chase = () => {
        if (e.los && dist < 7) return { x: ux, z: uz };
        return flowDir(d, e.x, e.z) || (e.los ? { x: ux, z: uz } : null);
      };
      switch (e.T.ai) {
        case 'sentinel':
          if (!e.called) {
            // fica parada sinalizando; se não morrer a tempo, chama o enxame
            speed = 0;
            e.callT = (e.callT || 0) + edt;
            e.sigT = (e.sigT ?? 0) - edt;
            if (e.sigT <= 0) {
              e.sigT = 1.1;
              ringFx(e.x, e.z, 2.6, 0xffc21a, 0.5, { from: 0.3 });
              floatText(e.x, e.height + 0.5, e.z, L('SINALIZANDO!', 'SIGNALING!'), 'hurt');
              sfx.alarm();
            }
            if (e.model.antenna) e.model.antenna.rotation.y += edt * 12;
            if (e.callT >= 3.2) {
              e.called = true;
              sentinelCall(e);
            }
            e.faceX = ux;
            e.faceZ = uz;
            break;
          }
        // falls through
        case 'melee': {
          if (e.T.blink) {
            e.blinkT = (e.blinkT ?? rr(1, 3)) - edt;
            if (e.blinkT <= 0 && dist > 2.6 && dist < 11 && e.los && !(e.windup > 0)) {
              e.blinkT = rr(3.5, 5);
              const bx = p.x - Math.sin(p.facing) * 1.3;
              const bz = p.z - Math.cos(p.facing) * 1.3;
              if (isWalkable(d, bx, bz)) {
                const bc = e.T.blinkColor || 0xb36bff;
                burst(e.x, 0.8, e.z, bc, 16, 4, 0.07, 0.4);
                if (e.T.mirror && !e.decoy) mirrorDecoy(e, e.x, e.z);
                e.x = bx;
                e.z = bz;
                burst(bx, 0.8, bz, bc, 16, 4, 0.07, 0.4);
                sfx.zap();
                e.atkT = Math.min(e.atkT, 0.25);
              }
            }
          }
          if (e.windup > 0) {
            e.windup -= edt;
            speed = 0;
            if (e.windup <= 0) {
              e.swing = 1;
              if (tgt === p && dist < e.T.range + e.r + p.r + 0.35) meleeHit(e, e.dmg);
              e.atkT = e.T.atkCd * e.atkCdMult;
            }
          } else if (dist < e.T.range + e.r + p.r) {
            if (e.atkT <= 0) e.windup = 0.3;
          } else {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'ranged': {
          const [kmin, kmax] = e.T.keep;
          e.strafeT -= edt;
          if (e.strafeT <= 0) {
            e.strafeT = rr(1.2, 2.8);
            e.strafe *= -1;
          }
          if (!e.los || dist > kmax) {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
          } else if (dist < kmin) {
            mvx = -ux;
            mvz = -uz;
            speed *= 0.8;
          } else {
            mvx = -uz * e.strafe;
            mvz = ux * e.strafe;
            speed *= 0.5;
          }
          if (e.los && dist < e.T.range && e.atkT <= 0) {
            e.atkT = e.T.atkCd * e.atkCdMult * rr(0.85, 1.15);
            const n = e.T.burst || 1;
            for (let k = 0; k < n; k++) {
              after(k * 0.13, () => {
                if (!e.alive) return;
                enemyShoot(e, tgt.x - e.x, tgt.z - e.z, rr(-0.06, 0.06));
              });
            }
            e.swing = 1;
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'bomber': {
          if (e.fuse !== undefined) {
            e.fuse -= edt;
            speed = 0;
            e.model.coreMat.color.setScalar(Math.floor(e.fuse * 16) % 2 ? 3 : 0.5);
            if (e.fuse <= 0) {
              e.selfDestruct = true;
              enemyExplosion(e.x, e.z, 2.2, e.dmg, 0xff3300);
              e.hp = 0;
              e.alive = false;
              burst(e.x, 0.4, e.z, 0xff3300, 20, 5, 0.08, 0.5);
              onEnemyKilled(e);
            }
          } else if (dist < 1.4) {
            e.fuse = 0.5;
            sfx.telegraph();
          } else {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'sniper': {
          const [kmin, kmax] = e.T.keep;
          if (e.aimT > 0) {
            e.aimT -= edt;
            speed = 0;
            if (e.aimT > 0.3) {
              e.lockX = tgt.x;
              e.lockZ = tgt.z;
            }
            updateLaser(e, e.lockX, e.lockZ, 1 - e.aimT / 1.3);
            if (e.aimT <= 0) {
              e.laser.visible = false;
              const ddx = e.lockX - e.x;
              const ddz = e.lockZ - e.z;
              const l = Math.hypot(ddx, ddz) || 1;
              spawnProjectile({ from: 'enemy', x: e.x + (ddx / l) * 0.5, z: e.z + (ddz / l) * 0.5, dx: ddx / l, dz: ddz / l, speed: 30, life: 1, dmg: e.dmg, color: 0xff2244, size: 0.11, r: 0.18 });
              sfx.laser();
              e.atkT = e.T.atkCd * e.atkCdMult;
              e.swing = 1;
            }
          } else {
            if (!e.los || dist > kmax) {
              const c = chase();
              if (c) { mvx = c.x; mvz = c.z; }
            } else if (dist < kmin) {
              mvx = -ux;
              mvz = -uz;
            }
            if (e.los && dist < e.T.range && e.atkT <= 0) {
              e.aimT = 1.3;
              e.lockX = tgt.x;
              e.lockZ = tgt.z;
              e.laser.visible = true;
              sfx.telegraph();
            }
          }
          e.faceX = (e.lockX ?? p.x) - e.x;
          e.faceZ = (e.lockZ ?? p.z) - e.z;
          break;
        }
        case 'ghost': {
          // flutua direto até o jogador, atravessando paredes, e drena vida
          mvx = ux;
          mvz = uz;
          if (dist < e.r + p.r + 0.35) {
            speed *= 0.3;
            if (e.atkT <= 0 && tgt === p) {
              e.atkT = e.T.atkCd;
              meleeHit(e, e.dmg);
              e.hp = Math.min(e.maxHp, e.hp + e.dmg);
              beamFx(p.x, 1, p.z, e.x, 1.2, e.z, 0xbfffff, 0.25, 4);
            }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'wisp': {
          // voo errático; explode perto do jogador e deixa ele lento
          e.wob = (e.wob || rr(0, 6)) + edt * 5;
          mvx = ux + Math.cos(e.wob) * 0.8;
          mvz = uz + Math.sin(e.wob) * 0.8;
          if (dist < 1.1) {
            e.selfDestruct = true;
            enemyExplosion(e.x, e.z, 1.8, e.dmg, e.T.wispColor || 0x7affc8);
            if (Math.hypot(p.x - e.x, p.z - e.z) < 2) p.chillT = 2;
            e.hp = 0;
            e.alive = false;
            onEnemyKilled(e);
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'thief': {
          if (!e.fleeT) {
            e.fleeT = 14;
            e.dropT = 0.6;
            sfx.rare();
            toast(L('💰 Um <b>Ladrão de Dados</b>! Pegue-o antes que ele fuja!', '💰 A <b>Data Thief</b>! Catch it before it escapes!'), 'leg', 'thief');
          }
          e.fleeT -= edt;
          // foge do jogador, contornando paredes
          e.wob = (e.wob || rr(0, 6)) + edt * 2.2;
          let fx = -ux + Math.cos(e.wob) * 0.45;
          let fz = -uz + Math.sin(e.wob) * 0.45;
          const fl = Math.hypot(fx, fz) || 1;
          fx /= fl;
          fz /= fl;
          if (!isWalkable(d, e.x + fx * 1.1, e.z + fz * 1.1)) {
            const side = e.side || (e.side = chance(0.5) ? 1 : -1);
            const ox = -fz * side;
            const oz = fx * side;
            if (isWalkable(d, e.x + ox * 1.1, e.z + oz * 1.1)) {
              fx = ox;
              fz = oz;
            } else {
              e.side = -side; // tenta o outro lado
              fx = -ox;
              fz = -oz;
            }
          }
          mvx = fx;
          mvz = fz;
          if (dist > 13) speed *= 0.45; // longe: anda devagar, para dar chance
          e.dropT -= edt;
          if (e.dropT <= 0 && dist < 10) {
            e.dropT = 1.1;
            spawnPickup('credits', e.x, e.z, { amount: Math.round(rr(2, 5) * (1 + G.floor * 0.5)) });
          }
          if (Math.random() < edt * 14) burst(e.x, rr(0.3, 1.3), e.z, 0xffd23d, 1, 1, 0.06, 0.4, { grav: -2 });
          // farol pulsando (mais forte quando falta pouco para ele fugir)
          const bc = e.model.beacon;
          if (bc) {
            const pulse = Math.sin(G.t * (e.fleeT < 5 ? 14 : 6));
            bc.mat.opacity = 0.32 + pulse * 0.14;
            bc.ring.scale.setScalar(1 + pulse * 0.18);
          }
          if (e.fleeT <= 0) {
            // escapou: teleporta para longe
            burst(e.x, 0.9, e.z, 0xffd23d, 40, 6, 0.08, 0.6, { up: 2 });
            ringFx(e.x, e.z, 1.6, 0xffd23d, 0.4);
            sfx.zap();
            toast(L('O Ladrão de Dados escapou…', 'The Data Thief got away…'), 'warn', 'thief');
            achAdd('thiefEscapes');
            contractFail('thief');
            e.selfDestruct = true;
            e.hp = 0;
            e.alive = false;
            onEnemyKilled(e);
          }
          e.faceX = mvx;
          e.faceZ = mvz;
          break;
        }
        case 'boar': {
          if (e.cstate === 'wind') {
            speed = 0;
            e.ct -= edt;
            if (Math.random() < 0.5) burst(e.x, 0.2, e.z, 0x8a6a44, 1, 2, 0.06, 0.3);
            if (e.ct <= 0) {
              e.cstate = 'charge';
              e.ct = 0.75;
              e.hitDone = false;
              sfx.dash();
            }
          } else if (e.cstate === 'charge') {
            mvx = e.cdx;
            mvz = e.cdz;
            speed = 13;
            e.ct -= edt;
            if (!e.hitDone && Math.hypot(p.x - e.x, p.z - e.z) < e.r + p.r + 0.2) {
              e.hitDone = true;
              meleeHit(e, e.dmg * 1.4);
              p.kx = (p.kx || 0) + e.cdx * 9;
              p.kz = (p.kz || 0) + e.cdz * 9;
            }
            if (e.ct <= 0 || !isWalkable(d, e.x + e.cdx * 0.7, e.z + e.cdz * 0.7)) {
              const hitWall = e.ct > 0;
              e.cstate = null;
              e.atkT = e.T.atkCd;
              e.stun = hitWall ? 0.9 : 0.2; // se bateu na parede fica tonto
            }
          } else {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
            if (e.los && dist < 8 && dist > 1.5 && e.atkT <= 0) {
              e.cstate = 'wind';
              e.ct = 0.6;
              e.cdx = ux;
              e.cdz = uz;
              lineTelegraph(e.x, e.z, Math.atan2(uz, ux), Math.min(12, dist + 3), 1.1, 0.6, 0xff8a00);
              sfx.telegraph();
            }
          }
          e.faceX = e.cstate ? e.cdx : ux;
          e.faceZ = e.cstate ? e.cdz : uz;
          break;
        }
        case 'toad': {
          // anda aos pulos e cospe ácido que deixa poças
          const [kmin, kmax] = e.T.keep;
          e.hopT = (e.hopT ?? rr(0, 0.8)) - edt;
          if (e.hopT < -0.9) e.hopT = rr(0.4, 0.9);
          const hopping = e.hopT < 0;
          if (hopping) {
            if (!e.los || dist > kmax) {
              const c = chase();
              if (c) { mvx = c.x; mvz = c.z; }
            } else if (dist < kmin) {
              mvx = -ux;
              mvz = -uz;
            }
            speed *= 1.6;
          }
          if (e.los && dist < e.T.range && e.atkT <= 0) {
            e.atkT = e.T.atkCd * rr(0.85, 1.15);
            const tx = tgt.x;
            const tz = tgt.z;
            const sc = e.T.spit || 0x9dff3a;
            telegraphFx(tx, tz, 1.3, 0.8, sc);
            lob({ x: e.x, z: e.z, tx, tz, time: 0.8, color: sc, onLand: (x, z) => spawnHazard(x, z, 1.3, 3.5, e.dmg * 0.7, { color: sc }) });
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'alien': {
          if (e.pstate === 'wind') {
            speed = 0;
            e.pt -= edt;
            if (e.pt <= 0) {
              e.pstate = 'leap';
              e.pt = 0.4;
              e.sx = e.x;
              e.sz = e.z;
            }
          } else if (e.pstate === 'leap') {
            e.pt -= edt;
            const k = 1 - Math.max(0, e.pt) / 0.4;
            e.x = e.sx + (e.lx - e.sx) * k;
            e.z = e.sz + (e.lz - e.sz) * k;
            e.model.body.position.y = Math.sin(k * Math.PI) * 1.2;
            speed = 0;
            if (e.pt <= 0) {
              e.model.body.position.y = 0;
              e.pstate = null;
              e.atkT = e.T.atkCd;
              if (Math.hypot(p.x - e.x, p.z - e.z) < 1.3 + p.r) meleeHit(e, e.dmg * 1.5);
              burst(e.x, 0.3, e.z, e.bloodColor, 12, 4, 0.06, 0.3);
            }
          } else if (dist < e.T.range + e.r + p.r) {
            if (e.windup > 0) {
              e.windup -= edt;
              speed = 0;
              if (e.windup <= 0) {
                e.swing = 1;
                if (tgt === p && dist < e.T.range + e.r + p.r + 0.3) meleeHit(e, e.dmg);
                e.biteT = 0.9;
              }
            } else if ((e.biteT = (e.biteT || 0) - edt) <= 0) e.windup = 0.25;
          } else {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
            if (e.los && dist > 2.5 && dist < 6.5 && e.atkT <= 0) {
              e.pstate = 'wind';
              e.pt = 0.35;
              e.lx = tgt.x;
              e.lz = tgt.z;
              telegraphFx(e.lx, e.lz, 1.3, 0.75, e.bloodColor);
              sfx.telegraph();
            }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'kamikaze': {
          if (e.kstate === 'lock') {
            speed = 0;
            e.kt -= edt;
            e.model.ring.material = glowMat(Math.floor(e.kt * 14) % 2 ? 0xffffff : 0xff3300, 3);
            if (e.kt <= 0) {
              e.kstate = 'dive';
              e.kt = 1.2;
              sfx.dash();
            }
          } else if (e.kstate === 'dive') {
            mvx = e.kdx;
            mvz = e.kdz;
            speed = 15;
            e.kt -= edt;
            if (Math.random() < 0.8) burst(e.x, 1.2, e.z, 0xff8800, 1, 1, 0.07, 0.3, { grav: 0 });
            const hitWall = !isWalkable(d, e.x + e.kdx * 0.5, e.z + e.kdz * 0.5);
            if (dist < e.r + p.r + 0.3 || hitWall || e.kt <= 0) {
              e.selfDestruct = true;
              enemyExplosion(e.x, e.z, 1.9, e.dmg, 0xff8800);
              e.hp = 0;
              e.alive = false;
              onEnemyKilled(e);
            }
          } else {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
            if (e.los && dist < 7.5 && e.atkT <= 0) {
              e.kstate = 'lock';
              e.kt = 0.65;
              e.kdx = ux;
              e.kdz = uz;
              lineTelegraph(e.x, e.z, Math.atan2(uz, ux), Math.min(16, dist + 4), 0.7, 0.65, 0xff8800);
              sfx.telegraph();
            }
          }
          e.faceX = e.kstate === 'dive' ? e.kdx : ux;
          e.faceZ = e.kstate === 'dive' ? e.kdz : uz;
          break;
        }
        case 'illusionist': {
          const [kmin, kmax] = e.T.keep;
          e.strafeT -= edt;
          if (e.strafeT <= 0) {
            e.strafeT = rr(1, 2.2);
            e.strafe *= -1;
          }
          if (!e.los || dist > kmax) {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
          } else if (dist < kmin) {
            mvx = -ux;
            mvz = -uz;
          } else {
            mvx = -uz * e.strafe;
            mvz = ux * e.strafe;
            speed *= 0.6;
          }
          if (e.los && dist < e.T.range && e.atkT <= 0) {
            e.atkT = e.T.atkCd * rr(0.8, 1.2);
            spawnProjectile({ from: 'enemy', x: e.x + ux * 0.5, z: e.z + uz * 0.5, y: 1.2, dx: ux, dz: uz, speed: 7, life: 2.5, dmg: e.decoy ? 0 : e.dmg, fake: !!e.decoy, color: 0xd04dff, size: 0.2, r: 0.2 });
            sfx.orb();
            e.swing = 1;
          }
          // a verdadeira cria cópias e troca de lugar com uma delas
          if (!e.decoy) {
            e.summonT = (e.summonT ?? 1.5) - edt;
            e.decoys = (e.decoys || []).filter((c) => c.alive);
            if (e.summonT <= 0 && e.los && dist < 12) {
              e.summonT = rr(6, 8);
              const n = Math.min(2, 3 - e.decoys.length);
              const spots = [];
              for (let k = 0; k < 12 && spots.length < n; k++) {
                const a = rr(0, Math.PI * 2);
                const x = e.x + Math.cos(a) * rr(1.5, 3);
                const z = e.z + Math.sin(a) * rr(1.5, 3);
                if (isWalkable(d, x, z)) spots.push({ x, z });
              }
              for (const sp of spots) {
                const c = spawnEnemy('illusionist', sp.x, sp.z, { decoy: true });
                c.summonT = 99;
                c.atkT = rr(0.3, 1.5);
                e.decoys.push(c);
                burst(sp.x, 0.9, sp.z, 0xd04dff, 12, 3, 0.06, 0.4);
              }
              // troca de lugar com uma cópia para confundir
              if (e.decoys.length) {
                const c = pick(e.decoys);
                [e.x, c.x] = [c.x, e.x];
                [e.z, c.z] = [c.z, e.z];
              }
              ringFx(e.x, e.z, 2, 0xd04dff, 0.4);
              sfx.zap();
            }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'tank': {
          const [kmin, kmax] = e.T.keep;
          if (!e.los || dist > kmax) {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
          } else if (dist < kmin) {
            mvx = -ux;
            mvz = -uz;
          }
          if (e.los && dist < e.T.range && e.atkT <= 0) {
            e.atkT = e.T.atkCd * e.atkCdMult;
            sfx.telegraph();
            for (let k = 0; k < 2; k++) {
              after(0.35 + k * 0.35, () => {
                if (!e.alive) return;
                const side = k ? 0.35 : -0.35;
                const a = Math.atan2(tgt.z - e.z, tgt.x - e.x) + (k ? 0.5 : -0.5);
                const px = e.x - Math.sin(a) * side;
                const pz = e.z + Math.cos(a) * side;
                spawnProjectile({ from: 'enemy', x: px, z: pz, y: 1.25, dx: Math.cos(a), dz: Math.sin(a), speed: 6.5, life: 4, dmg: e.dmg, color: 0xffaa00, size: 0.16, r: 0.24, homing: 1.7, shootable: true, explode: { r: 1.6, dmg: e.dmg } });
                burst(px, 1.3, pz, 0xffaa00, 8, 2, 0.06, 0.3);
                sfx.enemyShot();
              });
            }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'sentry': {
          speed = 0;
          if (e.los && dist < e.T.range && e.atkT <= 0) {
            e.atkT = e.T.atkCd * e.atkCdMult;
            for (let k = 0; k < e.T.burst; k++) {
              after(k * 0.15, () => {
                if (!e.alive) return;
                enemyShoot(e, tgt.x - e.x, tgt.z - e.z, rr(-0.1, 0.1));
              });
            }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'medic': {
          // fica longe do jogador e perto do aliado mais ferido
          let hurt = null;
          let worst = 0.98;
          for (const o of G.enemies) {
            if (!o.alive || o === e || o.inert || o.T.ai === 'medic' || o.T.big) continue;
            const od = Math.hypot(o.x - e.x, o.z - e.z);
            if (od > 10) continue;
            const k = o.hp / o.maxHp;
            if (k < worst) {
              worst = k;
              hurt = o;
            }
          }
          if (dist < 5) {
            mvx = -ux;
            mvz = -uz;
          } else if (hurt && Math.hypot(hurt.x - e.x, hurt.z - e.z) > 3) {
            const hx = hurt.x - e.x;
            const hz = hurt.z - e.z;
            const hl = Math.hypot(hx, hz);
            mvx = hx / hl;
            mvz = hz / hl;
          }
          if (e.atkT <= 0) {
            e.atkT = 2.2;
            let healed = false;
            for (const o of G.enemies) {
              if (!o.alive || o === e || o.inert || o.hp >= o.maxHp || !healable(o)) continue;
              if (Math.hypot(o.x - e.x, o.z - e.z) > 5.5) continue;
              const amt = o.maxHp * (o.boss || o.elite ? 0.03 : 0.15);
              allyHeal(o, amt);
              beamFx(e.x, 1.15, e.z, o.x, o.height * 0.6, o.z, 0x39ff88, 0.3);
              floatText(o.x, o.height + 0.3, o.z, `+${short(amt)}`, 'heal');
              healed = true;
            }
            if (healed) sfx.heal();
          }
          e.faceX = hurt ? hurt.x - e.x : ux;
          e.faceZ = hurt ? hurt.z - e.z : uz;
          break;
        }
        case 'scrap':
        case 'reaper':
        case 'gunship':
        case 'hackerboss':
        case 'omega':
        case 'pylon':
        case 'boss2': {
          const fn = { scrap: updateScrap, reaper: updateReaper, gunship: updateGunship, hackerboss: updateHackerBoss, omega: updateOmega, pylon: updatePylon, boss2: updateBoss2 }[e.T.ai];
          const r = fn(e, edt, dist, ux, uz);
          mvx = r.x;
          mvz = r.z;
          speed = r.speed;
          break;
        }
        case 'queen': {
          const r = updateQueen(e, edt, dist, ux, uz);
          mvx = r.x;
          mvz = r.z;
          speed = r.speed;
          break;
        }
        case 'eagle': {
          // circula em volta do jogador e dá rasantes em linha reta
          if (e.kstate === 'lock') {
            speed = 0;
            e.kt -= edt;
            if (e.kt <= 0) {
              e.kstate = 'dive';
              e.kt = 0.7;
              e.hitDone = false;
              sfx.dash();
            }
          } else if (e.kstate === 'dive') {
            mvx = e.kdx;
            mvz = e.kdz;
            speed = 15;
            e.kt -= edt;
            if (!e.hitDone && Math.hypot(p.x - e.x, p.z - e.z) < e.r + p.r + 0.3) {
              e.hitDone = true;
              meleeHit(e, e.dmg * 1.3);
            }
            if (e.kt <= 0 || !isWalkable(d, e.x + e.kdx * 0.6, e.z + e.kdz * 0.6)) {
              e.kstate = 'climb';
              e.kt = 0.9;
            }
          } else if (e.kstate === 'climb') {
            mvx = -ux;
            mvz = -uz;
            speed *= 0.8;
            e.kt -= edt;
            if (e.kt <= 0) {
              e.kstate = null;
              e.atkT = e.T.atkCd * e.atkCdMult;
            }
          } else {
            if (!e.los || dist > 7) {
              const c = chase();
              if (c) { mvx = c.x; mvz = c.z; }
            } else {
              const k = dist < 4 ? -0.6 : 0.2;
              mvx = -uz * e.strafe + ux * k;
              mvz = ux * e.strafe + uz * k;
            }
            if (e.los && dist < 8 && dist > 2 && e.atkT <= 0) {
              e.kstate = 'lock';
              e.kt = 0.6;
              e.kdx = ux;
              e.kdz = uz;
              lineTelegraph(e.x, e.z, Math.atan2(uz, ux), Math.min(12, dist + 3), 0.9, 0.6, 0xffe0a0);
              sfx.telegraph();
            }
          }
          e.faceX = e.kstate === 'dive' ? e.kdx : mvx || ux;
          e.faceZ = e.kstate === 'dive' ? e.kdz : mvz || uz;
          break;
        }
        case 'flamer': {
          // chega perto, avisa e solta um jato de fogo em cone
          if (e.fstate === 'wind' || e.fstate === 'fire') {
            speed = 0;
            e.ft -= edt;
            // vira devagar na direção do jogador
            const want = Math.atan2(uz, ux);
            let da = want - e.fa;
            while (da > Math.PI) da -= Math.PI * 2;
            while (da < -Math.PI) da += Math.PI * 2;
            e.fa += Math.max(-1, Math.min(1, da)) * edt * (e.fstate === 'fire' ? 0.9 : 0);
            const cx = Math.cos(e.fa);
            const cz = Math.sin(e.fa);
            if (e.fstate === 'wind' && e.ft <= 0) {
              e.fstate = 'fire';
              e.ft = 1.4;
              e.tick = 0;
            } else if (e.fstate === 'fire') {
              for (let k = 0; k < 3; k++) {
                const a = e.fa + rr(-0.32, 0.32);
                const sp = rr(6, 9);
                particle(e.x + cx * 0.6, 0.9, e.z + cz * 0.6, Math.cos(a) * sp, rr(0, 1), Math.sin(a) * sp, pick([0xff6a00, 0xffaa00, 0xff3300]), rr(0.08, 0.15), 0.45, -2, 1);
              }
              if (Math.random() < edt * 6) sfx.flame();
              e.tick -= edt;
              if (e.tick <= 0) {
                e.tick = 0.25;
                const px = p.x - e.x;
                const pz = p.z - e.z;
                const pd = Math.hypot(px, pz);
                const ang = Math.abs(Math.atan2(cx * pz - cz * px, cx * px + cz * pz));
                if (pd < e.T.range + 0.6 && ang < 0.42) damagePlayer(e.dmg);
              }
              if (e.ft <= 0) {
                e.fstate = null;
                e.atkT = e.T.atkCd * e.atkCdMult;
              }
            }
            e.faceX = cx;
            e.faceZ = cz;
          } else {
            if (!e.los || dist > e.T.range - 0.6) {
              const c = chase();
              if (c) { mvx = c.x; mvz = c.z; }
            }
            if (e.los && dist < e.T.range && e.atkT <= 0) {
              e.fstate = 'wind';
              e.ft = 0.55;
              e.fa = Math.atan2(uz, ux);
              lineTelegraph(e.x, e.z, e.fa, e.T.range + 0.6, 2.2, 0.55, 0xff6a00);
              sfx.telegraph();
            }
            e.faceX = ux;
            e.faceZ = uz;
          }
          break;
        }
        case 'tesla': {
          // fica rondando; carrega e descarrega um raio em quem estiver no círculo
          const [kmin, kmax] = e.T.keep;
          if (e.zapT > 0) {
            e.zapT -= edt;
            speed *= 0.2;
            if (Math.random() < 0.6) burst(e.x + rr(-0.3, 0.3), 1.5, e.z + rr(-0.3, 0.3), 0x00f0ff, 1, 1, 0.05, 0.2, { grav: 0 });
            if (e.zapT <= 0) {
              e.atkT = e.T.atkCd * e.atkCdMult * rr(0.9, 1.1);
              ringFx(e.x, e.z, e.T.range, 0x00f0ff, 0.25, { from: 0.4 });
              if (p.alive && Math.hypot(p.x - e.x, p.z - e.z) < e.T.range + p.r) {
                beamFx(e.x, 1.5, e.z, p.x, 1, p.z, 0x88eeff, 0.3, 3);
                damagePlayer(e.dmg);
              }
              sfx.zap();
            }
          } else {
            e.strafeT -= edt;
            if (e.strafeT <= 0) {
              e.strafeT = rr(1.2, 2.5);
              e.strafe *= -1;
            }
            if (!e.los || dist > kmax) {
              const c = chase();
              if (c) { mvx = c.x; mvz = c.z; }
            } else if (dist < kmin) {
              mvx = -ux;
              mvz = -uz;
            } else {
              mvx = -uz * e.strafe;
              mvz = ux * e.strafe;
              speed *= 0.6;
            }
            if (e.los && dist < e.T.range && e.atkT <= 0) {
              e.zapT = 0.8;
              telegraphFx(e.x, e.z, e.T.range, 0.8, 0x00f0ff);
              sfx.telegraph();
            }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'mortar': {
          // fica longe e lança 3 granadas com aviso no chão
          const [kmin, kmax] = e.T.keep;
          if (!e.los || dist > kmax) {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
          } else if (dist < kmin) {
            mvx = -ux;
            mvz = -uz;
          }
          if (e.los && dist < e.T.range && e.atkT <= 0) {
            e.atkT = e.T.atkCd * e.atkCdMult * rr(0.9, 1.1);
            e.swing = 1;
            for (let k = 0; k < 3; k++) {
              const tx = tgt.x + (k ? rr(-2, 2) : 0);
              const tz = tgt.z + (k ? rr(-2, 2) : 0);
              after(k * 0.25, () => {
                if (!e.alive) return;
                telegraphFx(tx, tz, 1.6, 1.2, 0xffaa00);
                lob({ x: e.x, z: e.z, tx, tz, time: 1.2, color: 0xffaa00, onLand: (x, z) => enemyExplosion(x, z, 1.6, e.dmg, 0xffaa00) });
                sfx.enemyShot();
              });
            }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'brute':
        case 'yeti': {
          // golem de magma deixa um rastro de fogo
          if (e.T.trail && e.moving) {
            e.trailT = (e.trailT ?? 0.6) - edt;
            if (e.trailT <= 0) {
              e.trailT = 0.6;
              spawnHazard(e.x, e.z, 0.9, 2.6, e.dmg * 0.25, { color: 0xff5a1a, opacity: 0.45 });
            }
          }
          // yeti arremessa bolas de neve de longe
          e.throwT = (e.throwT ?? rr(1, 3)) - edt;
          if (e.T.ai === 'yeti' && e.throwT <= 0 && !(e.slamT > 0) && e.los && dist > 4 && dist < 10) {
            e.throwT = rr(3.5, 5);
            e.swing = 1;
            const tx = tgt.x;
            const tz = tgt.z;
            telegraphFx(tx, tz, 1.5, 0.9, 0x8ad8ff);
            lob({ x: e.x, z: e.z, tx, tz, time: 0.9, color: 0xffffff, onLand: (x, z) => {
              enemyExplosion(x, z, 1.5, e.dmg * 0.8, 0xdff4ff);
              if (G.player.alive && Math.hypot(G.player.x - x, G.player.z - z) < 1.6) G.player.chillT = Math.max(G.player.chillT || 0, 2);
            } });
          }
          if (e.slamT > 0) {
            e.slamT -= edt;
            speed = 0;
            if (e.slamT <= 0) {
              e.swing = 1;
              if (Math.hypot(p.x - e.x, p.z - e.z) < e.T.range + p.r) meleeHit(e, e.dmg);
              ringFx(e.x, e.z, e.T.range, e.bloodColor, 0.35, { from: 0.5 });
              burst(e.x, 0.3, e.z, e.bloodColor, 24, 6, 0.08, 0.5, { up: 0.4 });
              sfx.explode();
              G.shake = Math.max(G.shake, 0.3);
              e.atkT = e.T.atkCd * e.atkCdMult;
            }
          } else if (dist < e.T.range + p.r - 0.2 && e.atkT <= 0) {
            e.slamT = 0.95;
            telegraphFx(e.x, e.z, e.T.range, 0.95, 0xffaa00);
            sfx.telegraph();
          } else {
            const c = chase();
            if (c) { mvx = c.x; mvz = c.z; }
          }
          e.faceX = ux;
          e.faceZ = uz;
          break;
        }
        case 'boss': {
          const r = updateBoss(e, edt, dist, ux, uz);
          mvx = r.x;
          mvz = r.z;
          speed = r.speed;
          break;
        }
        case 'behemoth': {
          const r = updateBehemoth(e, edt, dist, ux, uz, chase, speed);
          mvx = r.x;
          mvz = r.z;
          speed = r.speed;
          break;
        }
        default: {
          // inimigos novos (Fase E)
          const c = AIX;
          c.p = p; c.tgt = tgt; c.dx = dx; c.dz = dz; c.dist = dist; c.ux = ux; c.uz = uz; c.edt = edt; c.chase = chase; c.speed = speed; c.mvx = 0; c.mvz = 0;
          if (aiNew(e, c)) {
            mvx = c.mvx;
            mvz = c.mvz;
            speed = c.speed;
            e.faceX = c.fx;
            e.faceZ = c.fz;
          }
          break;
        }
      }
    }

    // movimento
    const ge = !e.T.fly && !e.static ? groundEffect(d, e.x, e.z) : null;
    if (ge && ge.hurt && !e.T.fireproof) speed *= 0.75;
    if (ge && ge.eSpeed) speed *= ge.eSpeed;
    const push = ge && ge.push ? ge.push : { x: 0, z: 0 };
    e.x += (mvx * speed + e.kx + push.x) * edt;
    e.z += (mvz * speed + e.kz + push.z) * edt;
    // gravidade baixa (Lua): o empurrão demora mais para parar, então voam bem mais longe
    const kd = Math.max(0, 1 - edt * (d.lowGrav ? 3.2 : 8));
    e.kx *= kd;
    e.kz *= kd;
    if (!e.T.phase) resolveCircle(d, e);
    e.moving = Math.abs(mvx * speed) + Math.abs(mvz * speed) > 0.3;
  }

  // separação entre inimigos e com o jogador
  const list = G.enemies;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const r = a.r + b.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r && d2 > 1e-6) {
        const dd = Math.sqrt(d2);
        const push = Math.min(0.15, (r - dd) * 0.5);
        const wa = a.static ? 0 : a.heavy ? 0.2 : 1;
        const wb = b.static ? 0 : b.heavy ? 0.2 : 1;
        a.x -= (dx / dd) * push * wa;
        a.z -= (dz / dd) * push * wa;
        b.x += (dx / dd) * push * wb;
        b.z += (dz / dd) * push * wb;
      }
    }
    if (p.alive && !p.dash) {
      const dx = p.x - a.x;
      const dz = p.z - a.z;
      const r = a.r + p.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r && d2 > 1e-6) {
        const dd = Math.sqrt(d2);
        const push = Math.min(0.12, r - dd);
        const wa = a.static ? 0 : a.heavy ? 0.15 : 0.5;
        a.x -= (dx / dd) * push * wa;
        a.z -= (dz / dd) * push * wa;
        p.x += (dx / dd) * push * (1 - wa);
        p.z += (dz / dd) * push * (1 - wa);
      }
    }
  }
  // a separação pode empurrar corpos contra paredes: corrige
  for (const e of list) {
    if (!e.alive || e.T.phase) continue;
    resolveCircle(d, e);
    if (isWalkable(d, e.x, e.z)) {
      e.safeX = e.x;
      e.safeZ = e.z;
    } else {
      e.x = e.safeX ?? e.spawnX;
      e.z = e.safeZ ?? e.spawnZ;
    }
  }
  if (p.alive) resolveCircle(d, p);

  // visual
  for (const e of G.enemies) {
    if (!e.alive) continue;
    const m = e.model;
    m.root.position.x = e.x;
    m.root.position.z = e.z;
    if (e.faceX !== undefined && e.stun <= 0) {
      const want = Math.atan2(e.faceX, e.faceZ);
      let diff = want - e.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      e.facing += diff * Math.min(1, dt * (e.boss ? 4 : e.T.shield ? 2.2 : 10));
    }
    m.root.rotation.y = e.facing;
    e.phase += dt * e.speed * 2.6 * (e.moving ? 1 : 0);
    if (m.kind === 'humanoid') {
      animWalk(m, e.phase, e.moving);
      if (e.windup > 0) m.armR.rotation.x = -2.2;
      if (e.slamT > 0) {
        m.armR.rotation.x = -2.8;
        m.armL.rotation.x = -2.8;
      }
      if (e.swing > 0) {
        e.swing -= dt * 5;
        m.armR.rotation.x = 0.8 * e.swing;
      }
      if (e.T.ai === 'ranged' || e.T.ai === 'sniper' || e.T.ai === 'flamer') m.armR.rotation.x = -1.4;
      if (e.T.ai === 'flamer') m.armL.rotation.x = -1.2;
      if (e.T.ai === 'sniper') m.armL.rotation.x = -1.3;
      if (m.orbs) m.orbs.rotation.y += dt * (e.decoy ? 2.6 : 2);
      if (m.screens) m.screens.rotation.y += dt * 0.8;
      if (m.holo) {
        // assassino holográfico: tremula e fica quase invisível às vezes
        const op = 0.35 + Math.abs(Math.sin(G.t * 3 + e.phase)) * 0.45 + (Math.random() < 0.05 ? 0.3 : 0);
        for (const mt of m.mats) mt.opacity = op;
      }
    } else if (m.kind === 'tank') {
      m.turret.rotation.y = 0;
      m.treads.forEach((t) => (t.position.z = Math.sin(e.phase * 3) * 0.02));
    } else if (m.kind === 'sentry') {
      m.head.rotation.y = e.facing ? 0 : 0;
      m.head.position.y = 0.72 + (e.atkT > e.T.atkCd - 0.7 ? Math.sin(G.t * 50) * 0.02 : 0);
    } else if (m.kind === 'bigboss') {
      if (m.anim) m.anim(e, m, dt); // chefes dos biomas
      if (m.rotors) m.rotors.forEach((r) => (r.rotation.y += dt * 25));
      if (m.float) m.body.position.y = 0.2 + Math.sin(G.t * 2.5) * 0.15;
      if (m.rings) m.rings.forEach((r, k) => (r.rotation.y += dt * (0.6 + k * 0.4) * (k % 2 ? -1 : 1)));
      if (m.shield) {
        m.shield.visible = !!e.invulnerable;
        m.shieldMat.opacity = 0.14 + Math.sin(G.t * 4) * 0.05;
        m.coreMat.color.set(e.invulnerable ? 0x8a2244 : 0xff2244).multiplyScalar(gk(e.invulnerable ? 1.2 : 2.4));
      }
    } else if (m.kind === 'pylon') {
      m.top.rotation.y += dt * 2;
      m.top.position.y = 2.2 + Math.sin(G.t * 3 + e.phase) * 0.1;
    } else if (m.kind === 'queen') {
      m.legs.forEach((l, i) => (l.rotation.x = Math.sin(e.phase * 1.4 + i * 1.3) * 0.35));
      m.abdomen.scale.setScalar(1 + Math.sin(G.t * 3) * 0.04);
      m.eyes.material.color.set(e.phase2 ? 0xff2244 : 0x39ff14).multiplyScalar(gk(2.6));
    } else if (m.kind === 'ghost') {
      m.body.position.y = 0.3 + Math.sin(G.t * 2 + e.phase) * 0.15;
      m.sheet.rotation.y += dt * 1.5;
      const near = Math.hypot(p.x - e.x, p.z - e.z) < 7;
      m.mats[0].opacity = (near ? 0.6 : 0.35) + Math.sin(G.t * 4 + e.phase) * 0.1;
    } else if (m.kind === 'wisp') {
      m.body.position.y = 1.1 + Math.sin(G.t * 6 + e.phase) * 0.2;
      if (Math.random() < 0.5) burst(e.x, m.body.position.y, e.z, e.T.wispColor || 0x7affc8, 1, 0.5, 0.06, 0.4, { grav: -1 });
    } else if (m.kind === 'quad') {
      m.legs.forEach((l, k) => (l.rotation.x = e.moving ? Math.sin(e.phase * 2 + (k % 2) * Math.PI) * 0.6 : 0));
      if (m.tail) m.tail.rotation.x = -0.6 + Math.sin(G.t * 3 + e.phase) * 0.15;
      if (m.hop && !(e.pstate === 'leap')) m.body.position.y = e.moving ? Math.abs(Math.sin(e.phase * 1.4)) * 0.35 : 0;
    } else if (m.kind === 'bird') {
      const dive = e.kstate === 'dive';
      m.body.position.y = (dive ? 0.9 : 1.6) + Math.sin(G.t * 3 + e.phase) * 0.12;
      const fl = dive ? 0.15 : Math.sin(G.t * (e.kstate === 'lock' ? 4 : 11) + e.phase) * 0.55;
      m.wings[0].rotation.z = fl;
      m.wings[1].rotation.z = -fl;
    } else if (m.kind === 'drone') {
      m.body.position.y = 1.15 + Math.sin(G.t * 3 + e.phase) * 0.12;
      m.ring.rotation.z += dt * 4;
    } else if (m.kind === 'bomber') {
      m.legs.forEach((l, i) => (l.rotation.z = Math.sin(e.phase * 2 + i * 1.6) * 0.4));
      if (e.fuse === undefined) m.coreMat.color.setRGB(2.5, 0.5, 0).multiplyScalar(0.8 + Math.sin(G.t * 8) * 0.3);
    } else if (m.kind === 'boss') {
      m.ring.rotation.z += dt * (e.phase2 ? 3 : 1.2);
      m.body.position.y = Math.sin(G.t * 2) * 0.05;
    } else if (m.kind === 'beast') {
      // patas em diagonal, cabeça baixa na investida e o corpo empinando antes da pancada
      const sw = e.moving ? Math.sin(e.phase * 1.2) * (e.bm === 'charge' ? 0.8 : 0.5) : 0;
      m.legs.forEach((l, k) => (l.rotation.x = k === 0 || k === 3 ? sw : -sw));
      const rear = e.bm === 'slam' ? -0.42 * Math.min(1, 1.3 - e.bt / e.slamDur) : e.bm === 'roar' ? -0.22 : 0;
      m.body.rotation.x += (rear - m.body.rotation.x) * Math.min(1, dt * (rear ? 6 : 14));
      const headK = e.bm === 'wind' || e.bm === 'charge' ? 0.45 : e.bm === 'roar' ? -0.35 : Math.sin(G.t * 2.2 + e.phase) * 0.05;
      m.headM.rotation.x += (headK - m.headM.rotation.x) * Math.min(1, dt * 10);
      if (m.tail) m.tail.rotation.y = Math.sin(G.t * 3 + e.phase) * 0.35;
      // brilho das placas: pulsa mais forte quando está furioso
      const gl = e.enraged ? 2.6 + Math.sin(G.t * 9) * 0.8 : 1.5 + Math.sin(G.t * 2.5) * 0.25;
      m.rageMat.color.setHex(0xff3a1a).multiplyScalar(gk(gl));
      if (e.enraged && Math.random() < dt * 14) burst(e.x + rr(-0.5, 0.5), e.height * 0.85, e.z + rr(-0.5, 0.5), 0xff3a1a, 1, 1, 0.08, 0.5, { grav: -3 });
    }
    if (e.T.x2) tickVisual(e, m, dt);
    // flash ao tomar dano
    const fl = e.flash > 0 ? 1 : 0;
    for (const mt of m.mats) {
      if (fl) mt.emissive.setScalar(0.55);
      else if (e.frozenT > 0) mt.emissive.setRGB(0.15, 0.35, 0.7);
      else if (e.slowT > 0) mt.emissive.setRGB(0.05, 0.12, 0.3);
      else if (e.burnT > 0) mt.emissive.setRGB(0.35 + Math.sin(G.t * 20) * 0.1, 0.1, 0);
      else if (e.shockT > 0) mt.emissive.setRGB(0, 0.2 + (Math.sin(G.t * 31 + e.phase) > 0.6 ? 0.3 : 0), 0.28);
      else if (e.oilT > 0) mt.emissive.setRGB(0.04, 0.02, 0.08);
      else mt.emissive.setScalar(0);
    }
    // barra de vida
    if (e.bar) {
      const show = !e.boss && e.hpShow > 0 && e.hp < e.maxHp;
      e.bar.visible = show || ((!!e.elite || !!e.T.big) && e.aggro);
      if (e.bar.visible) {
        e.bar.quaternion.copy(cam.quaternion);
        e.bar.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -e.facing));
        const fg = e.bar.userData.fg;
        fg.scale.x = Math.max(0.001, (e.hp / e.maxHp) * e.bar.userData.width);
      }
    }
  }

  // limpa mortos
  for (let i = G.enemies.length - 1; i >= 0; i--) if (!G.enemies[i].alive) G.enemies.splice(i, 1);
  if (anyAggro) p.inCombat = Math.max(p.inCombat || 0, 2);
}

// trava do evento de atenção: o inimigo que entrou na área volta para onde estava fora; o que nasceu dentro vai
// para a borda (ou some, se não houver chão livre). Devolve false se sumiu
function holdOut(e, LK, d) {
  const K = LK.lockK;
  const ox = e.x - LK.x;
  const oz = e.z - LK.z;
  const od = Math.hypot(ox, oz);
  if (od >= K) {
    e.shX = e.x;
    e.shZ = e.z;
    return true;
  }
  let to = null;
  if (e.shX != null && Math.hypot(e.shX - LK.x, e.shZ - LK.z) >= K) to = { x: e.shX, z: e.shZ };
  const a0 = od > 0.01 ? Math.atan2(oz, ox) : rr(0, Math.PI * 2);
  for (let k = 0; k < 24 && !to; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.27;
    const r = K + 1 + (k % 3) * 1.5;
    const x = LK.x + Math.cos(a) * r;
    const z = LK.z + Math.sin(a) * r;
    if (isWalkable(d, x, z)) to = { x, z };
  }
  if (!to) {
    e.alive = false;
    G.world.remove(e.model.root);
    if (e.laser) G.world.remove(e.laser);
    return false;
  }
  e.x = e.shX = to.x;
  e.z = e.shZ = to.z;
  if (e.bm) {
    e.bm = null;
    if (e.tele) e.tele.cancelled = true;
  }
  e.model.root.position.x = to.x;
  e.model.root.position.z = to.z;
  return true;
}

// ---------------- Behemoth Furioso ----------------
// Fera rara: pancada no chão em área e investida em linha reta (que o deixa tonto se acertar a parede).
// Abaixo de metade da vida fica furioso: mais rápido, bate mais forte e emenda dois golpes.
// Todo golpe tem aviso no chão, para dar para desviar.
const BEAST_COLOR = 0xff3a1a;
function beastRoar(e, rage) {
  const p = G.player;
  e.bm = 'roar';
  e.bt = rage ? 1.0 : 0.8;
  sfx.roar();
  G.shake = Math.max(G.shake, rage ? 0.5 : 0.3);
  ringFx(e.x, e.z, rage ? 5 : 3.5, BEAST_COLOR, 0.5, { from: 0.6 });
  burst(e.x, e.height * 0.8, e.z, BEAST_COLOR, rage ? 40 : 20, 5, 0.08, 0.6, { up: 1 });
  // o rugido da fúria empurra quem estiver perto (sem dano)
  const dx = p.x - e.x;
  const dz = p.z - e.z;
  const l = Math.hypot(dx, dz) || 1;
  if (rage && p.alive && l < 5) {
    p.kx = (p.kx || 0) + (dx / l) * 10;
    p.kz = (p.kz || 0) + (dz / l) * 10;
  }
}
function beastSlam(e, R) {
  const p = G.player;
  const dx = p.x - e.x;
  const dz = p.z - e.z;
  const l = Math.hypot(dx, dz) || 1;
  if (p.alive && l < R + p.r) {
    meleeHit(e, e.dmg);
    p.kx = (p.kx || 0) + (dx / l) * 7;
    p.kz = (p.kz || 0) + (dz / l) * 7;
  }
  ringFx(e.x, e.z, R, BEAST_COLOR, 0.4, { from: 0.4 });
  burst(e.x, 0.3, e.z, 0xffaa55, 30, 7, 0.09, 0.55, { up: 0.5 });
  sfx.explode();
  G.shake = Math.max(G.shake, 0.45);
}
function beastTelegraph(e, R, t) {
  e.bm = 'slam';
  e.slamR = R;
  e.bt = e.slamDur = t;
  e.tele = telegraphFx(e.x, e.z, R, t, BEAST_COLOR);
  sfx.telegraph();
}
function updateBehemoth(e, dt, dist, ux, uz, chase, baseSpeed) {
  const p = G.player;
  const d = G.dungeon;
  const out = { x: 0, z: 0, speed: baseSpeed * (e.enraged ? 1.35 : 1) };
  e.faceX = ux;
  e.faceZ = uz;
  // primeiro contato: rugido de aviso
  if (!e.roared) {
    e.roared = true;
    beastRoar(e, false);
    toast(L('🦏 Um <b>Behemoth Furioso</b>! Muito resistente e bate muito forte, mas paga muitos créditos. Saia dos avisos no chão!', '🦏 A <b>Raging Behemoth</b>! Very tough and hits extremely hard, but it pays a lot of credits. Get out of the warnings on the ground!'), 'leg', 'beast');
    return out;
  }
  // fúria: abaixo de metade da vida (cancela o que estava fazendo)
  if (!e.enraged && e.hp < e.maxHp * 0.5) {
    e.enraged = true;
    e.atkCdMult *= 0.6;
    e.dmg *= 1.15;
    if (e.tele) e.tele.cancelled = true;
    beastRoar(e, true);
    e.atkT = Math.min(e.atkT, 0.4);
    toast(L('O Behemoth ficou <b>FURIOSO</b>!', 'The Behemoth is <b>ENRAGED</b>!'), 'warn', 'beast');
    return out;
  }
  switch (e.bm) {
    case 'roar':
      out.speed = 0;
      e.bt -= dt;
      if (e.bt <= 0) e.bm = null;
      return out;
    case 'slam':
      out.speed = 0;
      e.bt -= dt;
      if (e.bt <= 0) {
        beastSlam(e, e.slamR);
        e.bm = null;
        e.atkT = e.T.atkCd * e.atkCdMult;
        // furioso: emenda uma segunda pancada, maior
        if (e.enraged && !e.second) {
          e.second = true;
          beastTelegraph(e, e.T.range + 1.3, 0.65);
        } else e.second = false;
      }
      return out;
    case 'wind':
      out.speed = 0;
      e.bt -= dt;
      e.faceX = e.cdx;
      e.faceZ = e.cdz;
      if (Math.random() < 0.6) burst(e.x - e.cdx * 0.9, 0.2, e.z - e.cdz * 0.9, 0x8a6a44, 1, 2.5, 0.08, 0.35); // cava o chão
      if (e.bt <= 0) {
        e.bm = 'charge';
        e.bt = 1.2;
        e.hitDone = false;
        sfx.dash();
      }
      return out;
    case 'charge': {
      e.faceX = e.cdx;
      e.faceZ = e.cdz;
      out.x = e.cdx;
      out.z = e.cdz;
      out.speed = e.enraged ? 15 : 13;
      e.bt -= dt;
      if (Math.random() < 0.7) burst(e.x, 0.3, e.z, BEAST_COLOR, 1, 1.5, 0.08, 0.3, { grav: 0 });
      if (!e.hitDone && p.alive && Math.hypot(p.x - e.x, p.z - e.z) < e.r + p.r + 0.3) {
        e.hitDone = true;
        meleeHit(e, e.dmg * 1.3);
        p.kx = (p.kx || 0) + e.cdx * 12;
        p.kz = (p.kz || 0) + e.cdz * 12;
        G.shake = Math.max(G.shake, 0.45);
      }
      const wall = !isWalkable(d, e.x + e.cdx * (e.r + 0.25), e.z + e.cdz * (e.r + 0.25));
      if (wall || e.bt <= 0) {
        e.bm = null;
        e.charges = (e.charges || 1) - 1;
        if (wall) {
          // bateu na parede: fica tonto (a hora de bater nele)
          e.charges = 0;
          e.stun = 1.6;
          G.shake = Math.max(G.shake, 0.5);
          sfx.explode();
          burst(e.x + e.cdx * e.r, 1.2, e.z + e.cdz * e.r, 0xffaa55, 26, 6, 0.09, 0.5);
          floatText(e.x, e.height + 0.5, e.z, L('ATORDOADO', 'STUNNED'), 'shield');
        }
        // furioso: segunda investida logo em seguida
        e.atkT = e.charges > 0 ? 0.2 : e.T.atkCd * e.atkCdMult;
      }
      return out;
    }
  }
  // andando: chega perto e escolhe o golpe
  const c = chase();
  if (c) {
    out.x = c.x;
    out.z = c.z;
  }
  if (e.atkT <= 0) {
    if (dist < e.T.range + p.r - 0.4) {
      e.second = false;
      e.charges = 0;
      beastTelegraph(e, e.T.range, e.enraged ? 0.75 : 0.95);
    } else if (e.los && dist > 4 && dist < 13) {
      e.bm = 'wind';
      e.bt = e.enraged ? 0.6 : 0.8;
      e.cdx = ux;
      e.cdz = uz;
      if (!(e.charges > 0)) e.charges = e.enraged ? 2 : 1;
      lineTelegraph(e.x, e.z, Math.atan2(uz, ux), Math.min(18, dist + 5), 2.2, e.bt, BEAST_COLOR);
      sfx.telegraph();
    }
  }
  return out;
}

// ---------------- Chefe ----------------
const BOSS_SUB = {
  boss: L('Unidade de execução corporativa', 'Corporate execution unit'),
  queen: L('Mãe de todas as aranhas-bomba', 'Mother of all bomb spiders'),
  scrap: L('Cuidado com o ímã e as ondas de choque — pule ou desvie delas', 'Beware the magnet and the shockwaves — dodge through them'),
  reaper: L('Ela some e reaparece nas suas costas', 'She vanishes and reappears behind you'),
  gunship: L('Fica vulnerável quando pousa para recarregar', 'Vulnerable when it lands to reload'),
  hacker: L('Fique fora dos quadrados vermelhos', 'Stay off the red tiles'),
  omega: L('Destrua os pilares para derrubar o escudo', 'Destroy the pylons to drop its shield'),
  rootcol: L('Raízes saem do chão em linha: saia da faixa', 'Roots burst out in lines: step off the strip'),
  leviathan: L('Ele mergulha no lodo e sai embaixo de você', 'It dives into the sludge and comes up under you'),
  cgolem: L('As ondas de cristal têm brechas: passe por elas', 'The crystal waves have gaps: go through them'),
  wyrm: L('O sopro gelado congela: saia do cone', 'Its icy breath freezes: get out of the cone'),
  stoneking: L('Ele se enterra: fuja do círculo antes que saia', 'It burrows: leave the circle before it bursts out'),
  stormlord: L('Raios caem onde o chão acende; o vento empurra', 'Lightning falls where the floor lights up; the wind pushes'),
  magma: L('Meteoros deixam lava no chão', 'Meteors leave lava on the floor'),
  toyking: L('Bonecos, bombas e um pião que avança', 'Toy soldiers, bombs and a charging spinning top'),
  clockmaster: L('Os ponteiros giram: fique fora da linha', 'The clock hands spin: stay off the line'),
  kraken: L('Tentáculos caem em volta e ele puxa você para perto', 'Tentacles slam around and it pulls you in'),
};
// Chefe de cada bioma (andares pares). Os biomas que não estão aqui (tecnológicos) usam os 7 chefes clássicos
export const BOSS_BY_THEME = {
  forest: 'rootcol', jungle: 'rootcol', meadow: 'queen', garden: 'rootcol', mushroom: 'rootcol', uprain: 'stormlord',
  sewer: 'leviathan', hive: 'queen', starswamp: 'leviathan',
  glass: 'cgolem', crystalcave: 'cgolem', salt: 'stoneking', desert: 'stoneking', stonesea: 'stoneking', tomb: 'stoneking', bones: 'stoneking',
  cryo: 'wyrm', snow: 'wyrm', aurora: 'wyrm', ashwinter: 'wyrm',
  storm: 'stormlord', mountain: 'stormlord', titan: 'magma',
  volcano: 'magma', lavafall: 'magma',
  candy: 'toyking', carnival: 'toyking', toybox: 'clockmaster', arcade: 'toyking', moon: 'omega', web: 'queen', beach: 'kraken', disco: 'hacker', casino: 'scrap',
  library: 'clockmaster', clock: 'clockmaster', atelier: 'clockmaster',
  coral: 'kraken', springs: 'kraken', mirrorlake: 'reaper',
  armory: 'boss', space: 'gunship', junkyard: 'scrap', station: 'hacker', data: 'omega', factory: 'boss', neon: 'hacker', market: 'scrap',
};
export const BIOME_BOSSES = ['rootcol', 'leviathan', 'cgolem', 'wyrm', 'stoneking', 'stormlord', 'magma', 'toyking', 'clockmaster', 'kraken'];
// chefe do andar: o do bioma; sem bioma na tabela, a rotação dos 7 clássicos
function bossForFloor(f) {
  const t = themeFor(f);
  return BOSS_BY_THEME[t && t.id] || BOSS_ORDER[(Math.round(f / BOSS_EVERY) - 1) % BOSS_ORDER.length];
}
export const BOSS_ORDER = ['boss', 'queen', 'scrap', 'reaper', 'gunship', 'hacker', 'omega'];

function startBoss(e) {
  if (G.bosses.includes(e)) return;
  G.bosses.push(e);
  G.boss = G.bosses[0];
  e.fightT0 = G.t;
  if (G.final && G.final.t0 == null) G.final.t0 = G.t; // o cronômetro da batalha final começa no primeiro chefe
  bossBar();
  sfx.boss();
  banner(e.name.toUpperCase(), BOSS_SUB[e.type] || '');
  G.shake = 0.4;
}

function updateBoss(e, dt, dist, ux, uz) {
  const p = G.player;
  const out = { x: 0, z: 0, speed: 0 };
  e.faceX = ux;
  e.faceZ = uz;
  if (!e.phase2 && e.hp < e.maxHp * 0.5) {
    e.phase2 = true;
    e.speed *= 1.25;
    toast(L('ARC-9: PROTOCOLO DE EXTERMÍNIO ATIVADO', 'ARC-9: EXTERMINATION PROTOCOL ENGAGED'), 'warn');
    sfx.boss();
    ringFx(e.x, e.z, 5, 0xff2244, 0.6);
    G.shake = 0.4;
    e.bstate = 'walk';
    e.bt = 0.6;
  }
  e.bt -= dt;
  switch (e.bstate) {
    case 'intro':
      if (e.bt <= 0) {
        e.bstate = 'walk';
        e.bt = 1.0;
      }
      break;
    case 'walk':
      if (dist > 3) {
        out.x = ux;
        out.z = uz;
        out.speed = e.speed;
      }
      if (e.bt <= 0) chooseBossAttack(e, dist);
      break;
    case 'ring': {
      if (e.bt <= 0) {
        const n = e.phase2 ? 22 : 16;
        const off = e.wave * 0.35;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + off;
          spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * 1.2, z: e.z + Math.sin(a) * 1.2, y: 1.2, dx: Math.cos(a), dz: Math.sin(a), speed: 6.5, life: 3.5, dmg: e.dmg, color: 0xff2244, size: 0.2, r: 0.2 });
        }
        sfx.enemyShot();
        e.wave++;
        e.bt = 0.5;
        if (e.wave >= (e.phase2 ? 4 : 3)) toWalk(e);
      }
      break;
    }
    case 'spray': {
      // metralhadora: a mira começa travada (com aviso) e só acompanha o jogador devagar,
      // então andar para o lado escapa da rajada
      if (e.bt <= 0) {
        const want = Math.atan2(p.z - e.z, p.x - e.x);
        let d = want - e.sprayA;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const turn = e.phase2 ? 0.14 : 0.09;
        e.sprayA += Math.max(-turn, Math.min(turn, d));
        const half = e.phase2 ? 2 : 1;
        for (let k = -half; k <= half; k++) {
          const a = e.sprayA + k * 0.17;
          spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * 1.3, z: e.z + Math.sin(a) * 1.3, y: 1.6, dx: Math.cos(a), dz: Math.sin(a), speed: 9.5, life: 2.4, dmg: e.dmg * 0.65, color: 0xffaa00, size: 0.14, r: 0.18 });
        }
        sfx.enemyShot();
        e.wave++;
        e.bt = 0.3;
        if (e.wave >= (e.phase2 ? 5 : 3)) toWalk(e);
      }
      break;
    }
    case 'chargeWind':
      e.faceX = e.cdx;
      e.faceZ = e.cdz;
      if (e.bt <= 0) {
        e.bstate = 'charge';
        e.bt = 0.75;
        e.chargeHit = false;
        sfx.dash();
      }
      break;
    case 'charge': {
      e.faceX = e.cdx;
      e.faceZ = e.cdz;
      out.x = e.cdx;
      out.z = e.cdz;
      out.speed = 15;
      if (Math.random() < 0.7) burst(e.x, 0.4, e.z, 0xff2244, 2, 2, 0.08, 0.4);
      if (!e.chargeHit && dist < e.r + p.r + 0.3) {
        e.chargeHit = true;
        damagePlayer(e.dmg * 1.7);
        p.kx = (p.kx || 0) + e.cdx * 10;
        p.kz = (p.kz || 0) + e.cdz * 10;
      }
      const nx = e.x + e.cdx * 1.4;
      const nz = e.z + e.cdz * 1.4;
      if (e.bt <= 0 || !isWalkable(G.dungeon, nx, nz)) {
        e.bstate = 'recover';
        e.bt = e.phase2 ? 0.6 : 1.0;
        G.shake = 0.3;
        burst(e.x, 0.5, e.z, 0xffffff, 16, 5, 0.07, 0.4);
        sfx.explode();
      }
      break;
    }
    case 'recover':
      if (e.bt <= 0) toWalk(e);
      break;
    case 'slam':
      if (e.bt <= 0) {
        if (Math.hypot(p.x - e.x, p.z - e.z) < 3.8 + p.r) damagePlayer(e.dmg * 1.5);
        ringFx(e.x, e.z, 3.8, 0xff2244, 0.4, { from: 0.5 });
        burst(e.x, 0.3, e.z, 0xff2244, 40, 8, 0.09, 0.6, { up: 0.4 });
        sfx.explode();
        G.shake = 0.45;
        toWalk(e);
      }
      break;
    case 'summon':
      if (e.bt <= 0) {
        const alive = G.enemies.filter((o) => o.alive && !o.boss && !o.inert).length;
        const n = Math.max(0, Math.min(3, 8 - alive));
        for (let k = 0; k < n; k++) {
          const a = (k / 3) * Math.PI * 2 + rr(0, 1);
          let x = e.x + Math.cos(a) * 2.2;
          let z = e.z + Math.sin(a) * 2.2;
          if (!isWalkable(G.dungeon, x, z)) {
            x = e.x;
            z = e.z;
          }
          const m = spawnEnemy(chance(0.5) ? 'drone' : 'bomber', x, z);
          m.aggro = true;
          burst(x, 1, z, 0xff3355, 12, 4, 0.06, 0.4);
        }
        toWalk(e);
      }
      break;
  }
  return out;
}

function toWalk(e) {
  e.bstate = 'walk';
  e.bt = e.phase2 ? rr(0.45, 0.85) : rr(0.8, 1.3);
}

// Pressão extra de todo chefe: com 30% de vida (60% no Abismo V) fica enfurecido (mais rápido e forte),
// e entre os ataques dispara rajadas mirando o jogador (com aviso, para continuar justo)
function bossPressure(e, dt, tgt) {
  if (!e.enraged && e.hp < e.maxHp * Math.max(abyssOn(5) ? 0.6 : 0.3, abyssFx().enrage) && e.bstate !== 'intro') {
    e.enraged = true;
    e.speed *= 1.15;
    e.dmg *= 1.15;
    toast(L(`${e.name.toUpperCase()} ESTÁ ENFURECIDO!`, `${e.name.toUpperCase()} IS ENRAGED!`), 'warn');
    ringFx(e.x, e.z, 4.5, 0xff2200, 0.6);
    burst(e.x, e.height * 0.6, e.z, 0xff2200, 50, 7, 0.09, 0.7, { up: 1 });
    sfx.boss();
    G.shake = Math.max(G.shake, 0.4);
  }
  if (e.enraged && Math.random() < dt * 10) burst(e.x + rr(-e.r, e.r), e.height * rr(0.3, 1), e.z + rr(-e.r, e.r), 0xff2200, 1, 1, 0.08, 0.4, { grav: -3 });
  if (e.bstate === 'intro' || e.invulnerable || !e.aggro) return;
  e.volT = (e.volT ?? rr(2, 3.5)) - dt;
  if (e.volT > 0 || e.bstate !== 'walk') return;
  e.volT = e.enraged ? rr(1.8, 2.6) : e.phase2 ? rr(2.6, 3.6) : rr(3.6, 5);
  if (!lineOfSight(G.dungeon, e.x, e.z, tgt.x, tgt.z)) return;
  const col = e.bloodColor || 0xff2244;
  const n = e.enraged ? 5 : 3;
  ringFx(e.x, e.z, e.r + 0.8, col, 0.45, { from: e.r });
  sfx.telegraph();
  after(0.45, () => {
    if (!e.alive || !G.player) return;
    const base = Math.atan2(G.player.z - e.z, G.player.x - e.x);
    for (let k = 0; k < n; k++) {
      const a = base + (k - (n - 1) / 2) * 0.2;
      spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * (e.r + 0.3), z: e.z + Math.sin(a) * (e.r + 0.3), y: 1.2, dx: Math.cos(a), dz: Math.sin(a), speed: 9, life: 2.4, dmg: e.dmg * 0.7, color: col, size: 0.17, r: 0.19 });
    }
    sfx.enemyShot();
  });
}

function chooseBossAttack(e, dist) {
  const opts = ['ring', 'spray', 'charge'];
  if (dist < 4.5) opts.push('slam', 'slam');
  if (e.phase2) opts.push('summon');
  let a = pick(opts);
  if (a === e.lastAtk) a = pick(opts);
  e.lastAtk = a;
  e.wave = 0;
  const p = G.player;
  switch (a) {
    case 'ring':
      e.bstate = 'ring';
      e.bt = 0.4;
      break;
    case 'spray':
      e.bstate = 'spray';
      e.bt = e.phase2 ? 0.5 : 0.7;
      e.sprayA = Math.atan2(p.z - e.z, p.x - e.x);
      lineTelegraph(e.x, e.z, e.sprayA, 10, 2.6, e.bt, 0xffaa00);
      sfx.telegraph();
      break;
    case 'charge': {
      const dx = p.x - e.x;
      const dz = p.z - e.z;
      const l = Math.hypot(dx, dz) || 1;
      e.cdx = dx / l;
      e.cdz = dz / l;
      e.bstate = 'chargeWind';
      e.bt = e.phase2 ? 0.6 : 0.85;
      lineTelegraph(e.x, e.z, Math.atan2(e.cdz, e.cdx), 11, 2.2, e.bt, 0xff2244);
      sfx.telegraph();
      break;
    }
    case 'slam':
      e.bstate = 'slam';
      e.bt = 1.0;
      telegraphFx(e.x, e.z, 3.8, 1.0, 0xff2244);
      sfx.telegraph();
      break;
    case 'summon':
      e.bstate = 'summon';
      e.bt = 0.6;
      ringFx(e.x, e.z, 2.5, 0xff3355, 0.6);
      break;
  }
}

const BOSS_HP_K = 1.3;
const BEAST_CHANCE = 0.35; // chance de um Behemoth Furioso por andar (fora os de chefe)
const NEST_CHANCE = 0.3; // chance de um Ninho (sala lotada de inimigos que acordam juntos) por andar

// ---------------- Ninho ----------------
// uma sala grande lotada de inimigos mais fracos; quando um acorda, todos vêm juntos (ótimo para combos)
function spawnNest(d, r, floor) {
  const D = diff();
  const types = [];
  for (let k = 0; k < 20 && types.length < 2; k++) {
    const t = pickEnemyType(floor);
    const T = ETYPES[t];
    if (!T.solo && !T.static && t !== 'medic' && !types.includes(t)) types.push(t);
  }
  if (!types.length) return;
  const n = Math.round(Math.min(55, 26 + floor * 1.1) * Math.min(1.3, D.count));
  const N = { x: r.x + r.w / 2, z: r.y + r.h / 2, n: 0, left: 0, woke: false, done: false };
  for (let i = 0; i < n; i++) {
    const pt = randomFloorInRoom(d, r, 1);
    if (!isWalkable(d, pt.x, pt.z) || npcNear(d, pt.x, pt.z, 2.5)) continue;
    const e = spawnEnemy(types[i % types.length], pt.x, pt.z, { elite: i === 0, anomaly: true });
    e.nest = true;
    if (!e.elite) {
      e.hp = e.maxHp = e.hp * 0.6;
      e.xp = Math.round(e.xp * 0.7);
    }
    N.n++;
  }
  N.left = N.n;
  if (N.n) G.nest = N;
}
// algum inimigo do ninho viu o jogador: o ninho inteiro acorda
function wakeNest() {
  const N = G.nest;
  if (!N || N.woke) return;
  N.woke = true;
  for (const o of G.enemies) if (o.alive && o.nest) o.aggro = true;
  banner(L('O NINHO DESPERTOU!', 'THE NEST AWAKENS!'), L(`${N.left} inimigos vindo de uma vez: hora do combo!`, `${N.left} enemies at once: combo time!`));
  sfx.boss();
}
function nestDown(e) {
  const N = G.nest;
  if (!N || N.done || !e.nest) return;
  if (!N.woke) wakeNest();
  N.left = G.enemies.filter((o) => o.alive && o.nest && o !== e).length;
  if (N.left > 0) return;
  N.done = true;
  banner(L('NINHO DESTRUÍDO', 'NEST DESTROYED'), L('Um cofre apareceu no meio do ninho', 'A cache appeared in the middle of the nest'));
  sfx.legendary();
  const pt = isWalkable(G.dungeon, N.x, N.z) ? N : { x: e.x, z: e.z };
  ringFx(pt.x, pt.z, 4, 0xff4466, 0.7);
  spawnChest(pt.x, pt.z);
  for (let k = 0; k < 6; k++) spawnPickup('credits', pt.x, pt.z, { amount: Math.round(rr(4, 8) * (1 + G.floor * 0.5)) });
}

// ---------------- Povoamento do andar ----------------
// ponto aleatório da sala longe do mercador e do ferreiro (null se não achar)
function spotAwayFromNpc(d, r, margin) {
  for (let t = 0; t < 12; t++) {
    const pt = randomFloorInRoom(d, r, margin);
    if (!npcNear(d, pt.x, pt.z, 2.5)) return pt;
  }
  return null;
}

export function populateFloor(d, floor, boss) {
  // Abismo IX (Enxame): +20% de inimigos
  // XI+ (Maré Viva, Infinitos): mais ainda
  const D = abyssOn(9) ? { ...diff(), count: diff().count * 1.2 * abyssFx().count } : diff();
  // Abismo I (Horda de Elites): +15% de chance de elite, já no andar 1
  const ab1 = abyssOn(1);
  const eliteChance = floor <= 1 && !tierOf().off && !ab1 ? 0 : Math.min(ab1 ? 0.75 + abyssFx().elite : 0.6, (Math.min(0.3, 0.04 + floor * 0.025) + tierOf().elite + (ab1 ? 0.15 + abyssFx().elite : 0)) * amod('elite'));
  const emptyChance = Math.max(0, 0.15 - floor * 0.05); // algumas salas vazias nos primeiros andares
  const perPack = Math.max(32, 52 - floor * 5); // área por grupo (menor = mais grupos)
  // mapas abertos (deserto, floresta, pradaria...) são 2-4x maiores: mais inimigos para não ficarem vazios
  let walk = 0;
  for (const t of d.grid) if (t === 1) walk++;
  // andar gigante: aceita mais área (e o teto de inimigos sobe 30%)
  const areaK = Math.max(1, Math.min(d.huge ? 3.4 : 2.4, walk / 1800));
  // orçamento de inimigos por andar
  const final = isFinalFloor(floor);
  // no andar final o foco são os chefes: metade dos inimigos comuns
  // Maré Viva e Infinitos (Abismo XIV e XXIX) também sobem o teto (até 180)
  const budget = Math.round(Math.min(Math.min(abyssLvl() >= ABYSS_DEEP ? 220 : 180, 140 * abyssFx().count) * (d.huge ? 1.3 : 1), Math.round((15 + floor * 8) * D.count * areaK)) * (final ? 0.5 : 1) * amod('count'));
  // Ninho: escolhe uma sala grande longe do início (os inimigos dele contam no orçamento do andar)
  G.nest = null;
  let nestRoom = null;
  if (floor >= 4 && !final && !boss && chance(NEST_CHANCE)) {
    const big = d.rooms.filter((r) => r !== d.rooms[0] && r !== d.exitRoom && !r.safe && !r.hall && !r.plaza && r.w >= 8 && r.h >= 8 && Math.hypot(r.x + r.w / 2 - d.start.x, r.y + r.h / 2 - d.start.z) > 16);
    if (big.length) nestRoom = pick(big);
  }
  const quotas = new Map();
  for (const r of d.rooms) {
    if (r === d.rooms[0] || r === nestRoom) continue;
    if (boss && r === d.exitRoom) continue;
    if (r.safe) continue;
    if (chance(emptyChance)) continue;
    quotas.set(r, Math.max(1, Math.round(((r.w * r.h) / perPack) * D.count * areaK * Math.max(1, amod('count')))));
  }
  // distribui os grupos em rodadas para espalhar pelo mapa
  const slots = [];
  while (quotas.size) {
    for (const [r, q] of shuffle([...quotas])) {
      slots.push(r);
      if (q <= 1) quotas.delete(r);
      else quotas.set(r, q - 1);
    }
  }
  const startCount = G.enemies.length;
  if (nestRoom) spawnNest(d, nestRoom, floor);
  for (const r of slots) {
    if (G.enemies.length - startCount >= budget) break;
    const i0 = G.enemies.length;
    {
      const c0 = randomFloorInRoom(d, r, 1);
      const cx = c0.x;
      const cz = c0.z;
      const type = pickEnemyType(floor);
      const base = ETYPES[type].solo ? 1 : type === 'bomber' || type === 'kamikaze' ? 2 + Math.floor(rr(0, 1 + floor / 3)) : 1 + Math.floor(rr(0, 2.2 + floor / 2.5));
      const n = Math.max(1, Math.round(base * D.count * 1.15));
      const elite = chance(eliteChance);
      for (let i = 0; i < n; i++) {
        let x = cx + rr(-1.5, 1.5);
        let z = cz + rr(-1.5, 1.5);
        if (!isWalkable(d, x, z)) {
          x = cx;
          z = cz;
        }
        if (!isWalkable(d, x, z)) continue;
        spawnEnemy(type, x, z, { elite: elite && i === 0, anomaly: true });
      }
      // médico de campo acompanhando o grupo
      if (floor >= 2 && !(G.theme && G.theme.natural) && !ETYPES[type].solo && chance(Math.min(0.3, 0.1 + floor * 0.03))) {
        const x = cx + rr(-1, 1);
        const z = cz + rr(-1, 1);
        if (isWalkable(d, x, z)) spawnEnemy('medic', x, z, { anomaly: true });
      }
      // mistura alguns inimigos de outro tipo
      if (floor >= 3 && chance(0.4)) {
        const t2 = pickEnemyType(floor);
        if (!ETYPES[t2].solo) {
          const x = cx + rr(-1, 1);
          const z = cz + rr(-1, 1);
          if (isWalkable(d, x, z)) spawnEnemy(t2, x, z, { anomaly: true });
        }
      }
    }
    // gangues rivais (world.js): o grupo inteiro da sala é da mesma gangue
    if (G.gangs) for (let k = i0; k < G.enemies.length; k++) setGang(G.enemies[k], roomGang(r), r);
  }
  balanceGangs();
  // barris explosivos e cofres
  for (const r of d.rooms) {
    if (r === d.rooms[0] || !chance(G.theme && G.theme.natural ? 0 : 0.45)) continue;
    const n = 1 + Math.floor(rr(0, 2.5));
    for (let k = 0; k < n; k++) {
      const pt = randomFloorInRoom(d, r, 1);
      if (Math.hypot(pt.x - d.exit.x, pt.z - d.exit.z) > 2.5) spawnEnemy('barrel', pt.x, pt.z);
    }
  }
  // biomas selvagens: pilhas de ossos, cristais de sal e sentinelas da colmeia
  if (d.wild) wildPopulate(d, floor);
  // na masmorra, cofres e santuários ficam pelos corredores: as salas sobram para lutas e eventos
  const hallsFar = d.maze ? d.rooms.filter((r) => r.hall && Math.hypot(r.cx - d.start.x, r.cy - d.start.z) > 12) : [];
  const chestRooms = shuffle(hallsFar.length >= 2 ? hallsFar.slice() : d.rooms.filter((r) => r !== d.rooms[0] && r !== d.exitRoom));
  // eventos: Ladrão de Dados e Santuário Neon em salas longe do início
  const far = d.rooms.filter((r) => r !== d.rooms[0] && !(boss && r === d.exitRoom) && Math.hypot(r.x + r.w / 2 - d.start.x, r.y + r.h / 2 - d.start.z) > 12);
  if (floor >= 2 && !final && far.length && chance(boss ? 0.15 : 0.35)) {
    const pt = randomFloorInRoom(d, pick(far), 1);
    spawnEnemy('thief', pt.x, pt.z);
  }
  // Behemoth Furioso: aparece de vez em quando (não nos andares de chefe), numa sala grande longe do início e da saída
  const beastRooms = far.filter((r) => !r.safe && !r.hall && r.w >= 7 && r.h >= 7 && r !== d.exitRoom && r !== nestRoom);
  if ((floor >= 3 || tierOf().off) && !final && !boss && beastRooms.length && chance(abyssLvl() >= ABYSS_DEEP ? BEAST_CHANCE * 2 : BEAST_CHANCE)) {
    const pt = spotAwayFromNpc(d, pick(beastRooms), 2.5);
    if (pt && Math.hypot(pt.x - d.exit.x, pt.z - d.exit.z) > 5 && Math.hypot(pt.x - d.start.x, pt.z - d.start.z) > 16) spawnEnemy('behemoth', pt.x, pt.z);
  }
  // Santuários Neon: 3 ou 4 por andar (2 no começo), de tipos diferentes e em salas diferentes.
  // Do andar 2 em diante um deles é especial (super) e às vezes um é o Santuário Supremo (dois efeitos)
  if (!final) {
    // embaralha antes de filtrar: o andar salvo é refeito com a mesma semente, então o sorteio não pode depender dos atalhos do personagem
    const sup = shuffle(SUPER_SHRINES.slice()).filter(shrineOk);
    const all = shuffle(Object.keys(SHRINES));
    const kinds = floor >= 2 && sup.length ? [sup[0], ...all.filter((k) => k !== sup[0] && shrineOk(k))] : all.filter((k) => !SHRINES[k].super);
    const rooms = shuffle((hallsFar.length >= 3 ? hallsFar : far.length ? far : d.rooms.filter((r) => r !== d.rooms[0])).slice());
    const n = Math.min(rooms.length, floor < 3 ? 2 : chance(0.5) ? 4 : 3);
    const supreme = floor >= 3 && chance(0.25) ? 1 + Math.floor(Math.random() * Math.max(1, n - 1)) : -1;
    for (let k = 0; k < n; k++) {
      const pt = spotAwayFromNpc(d, rooms[k], 2);
      if (pt && Math.hypot(pt.x - d.exit.x, pt.z - d.exit.z) > 3) spawnShrine(pt.x, pt.z, kinds[k], k === supreme);
    }
  }
  const nChests = Math.min(chestRooms.length, (floor < 3 ? 1 : 2) + (d.huge ? 1 : 0)); // andar gigante: baú extra
  for (let k = 0; k < nChests; k++) {
    const pt = spotAwayFromNpc(d, chestRooms[k], 1);
    if (pt) spawnChest(pt.x, pt.z);
  }
  // Fenda de Desafio e contrato do andar
  setupFloorEvents(d, floor, boss, far.length ? far : d.rooms.filter((r) => r !== d.rooms[0] && r !== d.exitRoom));
  if (final) {
    // batalha final: os 7 chefes em ondas de 2 (quando os dois caem, entram os próximos 2; o OMEGA vem por último)
    const waves = [];
    for (let k = 0; k < BOSS_ORDER.length; k += 2) waves.push(BOSS_ORDER.slice(k, k + 2));
    G.final = { queue: waves.slice(1), wave: 1, waves: waves.length, killed: 0, total: BOSS_ORDER.length, t0: null, deaths: 0, lastKillT: -99, won: false };
    spawnFinalBoss(waves[0][0], -3.5);
    spawnFinalBoss(waves[0][1], 3.5);
    G.dungeon.meshes.exit.locked = true;
  } else if (boss) {
    const idx = Math.round(floor / BOSS_EVERY) - 1; // 0 no primeiro chefe (andar 2)
    const kind = bossForFloor(floor);
    // quantas vezes esse chefe já apareceu antes neste modo (II, III...)
    let cycle = 0;
    for (let f = BOSS_EVERY; f < floor; f += BOSS_EVERY) if (bossForFloor(f) === kind) cycle++;
    // a vida extra de cada chefe segue o andar (a mesma curva de quando era a cada 3 andares)
    const prog = Math.max(0, (floor - 3) / 3);
    const e = spawnEnemy(kind, d.exit.x, kind === 'omega' ? d.exit.z : d.exit.z - 2.5);
    // curva dos chefes: o primeiro bate bem menos e ataca com mais calma (o jogador ainda está fraco);
    // cada chefe seguinte vem mais resistente, porque o jogador cresce mais rápido que eles
    // (a curva dos andares já cresce bastante; aqui é só o empurrão extra de cada chefe)
    // no Pesadelo/Inferno o primeiro chefe não tem desconto
    if (idx === 0 && !tierOf().off) {
      e.hp = e.maxHp = e.maxHp * 0.9;
      e.dmg *= 0.55;
      e.tempoK = 0.6;
    } else if (idx === 1 && !tierOf().off) {
      // o segundo (andar 4) ainda alivia um pouco
      e.hp = e.maxHp = e.maxHp * BOSS_HP_K;
      e.dmg *= 0.8;
      e.tempoK = 0.8;
    } else {
      e.hp = e.maxHp = e.maxHp * (BOSS_HP_K + 0.1 * prog);
      e.dmg *= 1 + 0.03 * prog;
    }
    if (kind === 'boss') e.name = cycle ? `Executor ARC-${9 + cycle}` : 'Executor ARC-9';
    else if (cycle) e.name = `${e.name} ${['', 'II', 'III', 'IV', 'V'][cycle] || cycle + 1}`;
    G.dungeon.meshes.exit.locked = true;
  }
}

// ---------------- Batalha final ----------------
// Chefes da batalha final: um pouco menos de vida, porque são 2 de cada vez e 7 no total
function spawnFinalBoss(kind, ox = 0, oz = 0) {
  const d = G.dungeon;
  const c = arenaCenter();
  // o Núcleo OMEGA (o último) ocupa o centro da arena
  let x = kind === 'omega' ? c.x : c.x + ox;
  let z = kind === 'omega' ? c.z : c.z + oz - 2.5;
  if (!isWalkable(d, x, z)) {
    x = c.x;
    z = c.z;
  }
  const e = spawnEnemy(kind, x, z);
  // mais resistentes que antes (o jogador chega aqui com todos os implantes);
  // o OMEGA luta sozinho na última onda: vida cheia
  e.hp = e.maxHp = e.maxHp * (kind !== 'omega' ? 1.9 : 2.3);
  e.dmg *= 1.2;
  e.finalBoss = true;
  return e;
}

const inArenaNow = (x, z) => {
  const a = G.dungeon.arena;
  return a && x >= a.x - 1 && x <= a.x + a.w + 1 && z >= a.y - 1 && z <= a.y + a.h + 1;
};

function finalBossDown(e) {
  const F = G.final;
  F.killed++;
  // dois chefes derrubados quase juntos
  if (G.t - F.lastKillT < 5) achMark('flags', 'finalDuo');
  F.lastKillT = G.t;
  bossBar();
  sfx.levelup();
  // a próxima onda só entra quando todos os chefes da onda atual caírem
  if (G.enemies.some((o) => o.alive && o.boss && o !== e)) {
    banner(L(`CHEFE ${F.killed}/${F.total} DERROTADO`, `BOSS ${F.killed}/${F.total} DEFEATED`), L('Falta mais um nesta onda!', 'One more left in this wave!'));
    return;
  }
  if (!F.queue.length) return finalVictory();
  const next = F.queue.shift();
  F.wave++;
  const names = next.map((k) => ETYPES[k].name).join(' + ');
  banner(L(`ONDA ${F.wave - 1}/${F.waves} CONCLUÍDA`, `WAVE ${F.wave - 1}/${F.waves} CLEARED`), L(`Próxima onda: ${names}`, `Next wave: ${names}`));
  // avisos no chão de onde os próximos vão aparecer
  const c = arenaCenter();
  const offs = next.length > 1 ? [-3.5, 3.5] : [0];
  next.forEach((k, i) => {
    const x = k === 'omega' ? c.x : c.x + offs[i];
    const z = k === 'omega' ? c.z : c.z - 2.5;
    telegraphFx(x, z, 2.4, 3, 0xff2bd6);
  });
  sfx.telegraph();
  after(3, () => {
    if (!G.final || G.final !== F) return;
    next.forEach((k, i) => {
      const b = spawnFinalBoss(k, offs[i]);
      ringFx(b.x, b.z, 4, 0xff2bd6, 0.7);
      burst(b.x, 1.5, b.z, 0xff2bd6, 60, 7, 0.09, 0.8);
      // se o jogador está na arena, o chefe já entra lutando
      if (G.player && G.player.alive && inArenaNow(G.player.x, G.player.z)) {
        b.aggro = true;
        startBoss(b);
      }
    });
    G.shake = 0.5;
  });
}

// Todos os chefes caíram: a corporação desmorona e o elevador sobe para a superfície
function finalVictory() {
  const F = G.final;
  F.won = true;
  F.time = G.t - (F.t0 ?? G.t);
  const p = G.player;
  p.invuln = 9999;
  for (const pr of G.projectiles) if (pr.from === 'enemy') pr.alive = false;
  // os inimigos que sobraram entram em curto-circuito
  for (const o of G.enemies) {
    if (!o.alive || o.inert) continue;
    o.alive = false;
    o.selfDestruct = true;
    burst(o.x, 1, o.z, o.bloodColor, 18, 5, 0.07, 0.5);
    onEnemyKilled(o);
  }
  const c = arenaCenter();
  const legend = (G.char.tier | 0) >= MAX_TIER; // venceu o Inferno: final verdadeiro
  sfx.victory();
  G.shake = 1;
  if (legend) banner(L('O INFERNO CAIU', 'THE INFERNO HAS FALLEN'), L('A lenda está completa. Suba no elevador!', 'The legend is complete. Take the elevator up!'));
  else banner(L('SISTEMA DERRUBADO', 'SYSTEM TAKEN DOWN'), L('A corporação caiu. Suba no elevador!', 'The corporation has fallen. Take the elevator up!'));
  // fogos de artifício neon com as cores dos 7 chefes (o dobro no final verdadeiro)
  const cols = [0xff2244, 0x39ff14, 0xffaa00, 0xb36bff, 0x00f0ff, 0x39ff88, 0xff2bd6, 0xffd23d];
  const nFw = legend ? 52 : 26;
  for (let k = 0; k < nFw; k++) {
    after(0.3 + k * (legend ? 0.16 : 0.22), () => {
      const x = c.x + rr(-8, 8);
      const z = c.z + rr(-8, 8);
      const col = pick(cols);
      burst(x, rr(3, 5.5), z, col, 46, 7, 0.09, 1.1, { grav: 3 });
      ringFx(x, z, rr(1.5, 3), col, 0.5);
      if (k % 3 === 0) sfx.explode();
    });
  }
  G.dungeon.meshes.exit.locked = false;
  G.dungeon.meshes.exit.golden = true;
  // medalhas e registro da vitória
  const ch = G.char;
  ch.wins = (ch.wins || 0) + 1;
  if ((ch.tier | 0) >= MAX_TIER) ch.infWins = (ch.infWins | 0) + 1; // itens melhores no próximo Inferno (infernoIlvl)
  achAdd('wins');
  achMark('winClasses', ch.cls);
  if (!F.deaths) achMark('flags', 'winNoDeath');
  if (diffRank() >= 2) achMark('flags', 'winHard');
  if (diffRank() >= 5) achMark('flags', 'winInsane');
  if (diffRank() >= 6) achMark('flags', 'winChaos');
  if (diffRank() >= 7) achMark('flags', 'winApocalypse');
  if (diffRank() >= 8) achMark('flags', 'winDeath');
  if (abyssLvl() >= 10) {
    // primeira vitória no Abismo X: um item primordial garantido (uma vez por conta; a flag sincroniza)
    const fl = G.save.stats.sets.flags || {};
    if (!fl.primGift) {
      achMark('flags', 'primGift');
      const p = G.player;
      const it = makeItem({ ilvl: lootIlvl(G.floor + tierOf().off + diffIlvl() + 2), rarity: PRIMORDIAL, cls: ch.cls });
      after(3, () => spawnPickup('item', p.x, p.z, { item: it }));
    }
    achMark('flags', 'winAbyss');
  }
  if (abyssLvl() >= ABYSS_DEEP) {
    // primeira vitória no Abismo 1000 ou mais: um item transcendente garantido (uma vez por conta)
    const fl = G.save.stats.sets.flags || {};
    if (!fl.transGift) {
      achMark('flags', 'transGift');
      const p = G.player;
      const it = makeItem({ ilvl: lootIlvl(G.floor + tierOf().off + diffIlvl() + 2), rarity: TRANSCENDENT, cls: ch.cls });
      after(3.5, () => spawnPickup('item', p.x + 1.5, p.z, { item: it }));
    }
    achMark('flags', 'winAbyss1000');
  }
  if (F.time < 600) achMark('flags', 'winFast');
  if (ch.tier >= 1) achMark('flags', 'winNightmare');
  if (ch.tier >= 2) achMark('flags', 'winInferno');
  ch.bestTier = Math.max(ch.bestTier | 0, (ch.tier | 0) + 1); // libera o próximo modo
}

// ---------------- Laser do franco-atirador ----------------
function updateLaser(e, tx, tz, k) {
  const L = e.laser;
  if (!L) return;
  L.visible = true;
  L.position.set(e.x, 1.0, e.z);
  L.lookAt(tx, 1.0, tz);
  L.scale.set(1 + k * 1.5, 1 + k * 1.5, Math.hypot(tx - e.x, tz - e.z) + 2);
  L.material.opacity = 0.25 + k * 0.6 + (k > 0.75 ? Math.sin(G.t * 60) * 0.2 : 0);
}

// ---------------- Chefe 2: Matriarca Aracnídea ----------------
function updateQueen(e, dt, dist, ux, uz) {
  const p = G.player;
  const out = { x: 0, z: 0, speed: 0 };
  e.faceX = ux;
  e.faceZ = uz;
  if (!e.phase2 && e.hp < e.maxHp * 0.5) {
    e.phase2 = true;
    e.speed *= 1.2;
    toast(L('A MATRIARCA ESTÁ FURIOSA!', 'THE MATRIARCH IS ENRAGED!'), 'warn');
    sfx.boss();
    ringFx(e.x, e.z, 5, 0x39ff14, 0.6);
    G.shake = 0.4;
    e.bstate = 'walk';
    e.bt = 0.5;
  }
  e.bt -= dt;
  switch (e.bstate) {
    case 'intro':
      if (e.bt <= 0) {
        e.bstate = 'walk';
        e.bt = 1;
      }
      break;
    case 'walk':
      if (dist > 2.8) {
        out.x = ux;
        out.z = uz;
        out.speed = e.speed;
      }
      if (e.bt <= 0) {
        const opts = ['spit', 'leap', 'brood'];
        if (dist < 4) opts.push('sweep', 'sweep');
        let a = pick(opts);
        if (a === e.lastAtk) a = pick(opts);
        if (a === 'brood' && G.enemies.filter((o) => o.alive && o.type === 'bomber').length > 5) a = 'spit';
        e.lastAtk = a;
        e.wave = 0;
        if (a === 'spit') {
          e.bstate = 'spit';
          e.bt = 0.3;
        } else if (a === 'leap') {
          e.bstate = 'leapWind';
          e.bt = 0.55;
          e.lx = p.x;
          e.lz = p.z;
          e.sx = e.x;
          e.sz = e.z;
          telegraphFx(e.lx, e.lz, 2.7, 0.55 + 0.75, 0x39ff14);
          sfx.telegraph();
        } else if (a === 'brood') {
          e.bstate = 'brood';
          e.bt = 0.7;
          ringFx(e.x, e.z, 2.5, 0x39ff14, 0.7);
        } else {
          e.bstate = 'sweep';
          e.bt = 0.85;
          telegraphFx(e.x, e.z, 3.4, 0.85, 0x39ff14);
          sfx.telegraph();
        }
      }
      break;
    case 'spit':
      if (e.bt <= 0) {
        const n = e.phase2 ? 5 : 3;
        for (let k = 0; k < n; k++) {
          const tx = p.x + (k === 0 ? 0 : rr(-3, 3));
          const tz = p.z + (k === 0 ? 0 : rr(-3, 3));
          if (!isWalkable(G.dungeon, tx, tz)) continue;
          telegraphFx(tx, tz, 1.6, 0.8, 0x39ff14);
          lob({ x: e.x, z: e.z, tx, tz, time: 0.8, color: 0x39ff14, onLand: (x, z) => spawnHazard(x, z, 1.6, 5, e.dmg * 0.6) });
        }
        sfx.enemyShot();
        e.wave++;
        e.bt = 0.9;
        if (e.wave >= (e.phase2 ? 2 : 1)) toWalk(e);
      }
      break;
    case 'leapWind':
      e.faceX = e.lx - e.x;
      e.faceZ = e.lz - e.z;
      if (e.bt <= 0) {
        e.bstate = 'leap';
        e.bt = 0.75;
        sfx.dash();
      }
      break;
    case 'leap': {
      const k = 1 - Math.max(0, e.bt) / 0.75;
      e.x = e.sx + (e.lx - e.sx) * k;
      e.z = e.sz + (e.lz - e.sz) * k;
      e.model.body.position.y = Math.sin(k * Math.PI) * 3;
      if (e.bt <= 0) {
        e.model.body.position.y = 0;
        if (Math.hypot(p.x - e.x, p.z - e.z) < 2.7 + p.r) damagePlayer(e.dmg * 1.6);
        ringFx(e.x, e.z, 2.7, 0x39ff14, 0.4, { from: 0.4 });
        burst(e.x, 0.3, e.z, 0x39ff14, 40, 8, 0.09, 0.6, { up: 0.4 });
        sfx.explode();
        G.shake = 0.45;
        if (e.phase2 && !e.leapedTwice) {
          e.leapedTwice = true;
          e.bstate = 'leapWind';
          e.bt = 0.45;
          e.lx = p.x;
          e.lz = p.z;
          e.sx = e.x;
          e.sz = e.z;
          telegraphFx(e.lx, e.lz, 2.7, 1.2, 0x39ff14);
        } else {
          e.leapedTwice = false;
          toWalk(e);
        }
      }
      break;
    }
    case 'brood':
      if (e.bt <= 0) {
        const n = e.phase2 ? 4 : 3;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + rr(0, 1);
          let x = e.x + Math.cos(a) * 1.8;
          let z = e.z + Math.sin(a) * 1.8;
          if (!isWalkable(G.dungeon, x, z)) {
            x = e.x;
            z = e.z;
          }
          const m = spawnEnemy('bomber', x, z);
          m.aggro = true;
          m.xp = 2;
          burst(x, 0.5, z, 0x39ff14, 10, 3, 0.06, 0.4);
        }
        toWalk(e);
      }
      break;
    case 'sweep':
      if (e.bt <= 0) {
        if (Math.hypot(p.x - e.x, p.z - e.z) < 3.4 + p.r) damagePlayer(e.dmg * 1.4);
        ringFx(e.x, e.z, 3.4, 0x39ff14, 0.35, { from: 0.6 });
        burst(e.x, 0.4, e.z, 0x39ff14, 30, 7, 0.08, 0.5, { up: 0.3 });
        sfx.slash();
        G.shake = 0.3;
        toWalk(e);
      }
      break;
  }
  return out;
}

// =====================================================================
// Chefes novos
// =====================================================================
export function killQuiet(o) {
  o.alive = false;
  o.selfDestruct = true;
  burst(o.x, 1, o.z, o.bloodColor, 16, 4, 0.07, 0.4);
  onEnemyKilled(o);
}

function arenaCenter() {
  const d = G.dungeon;
  return d.arena ? { x: d.arena.cx, z: d.arena.cz } : { x: d.exit.x, z: d.exit.z };
}

function enterPhase2(e, msg, color) {
  e.phase2 = true;
  e.speed *= 1.2;
  toast(msg, 'warn');
  sfx.boss();
  ringFx(e.x, e.z, 5, color, 0.6);
  G.shake = 0.4;
  e.bstate = 'walk';
  e.bt = 0.6;
}

function minions(type, n, x, z, cap = 8) {
  const alive = G.enemies.filter((o) => o.alive && !o.boss && !o.inert && o.type !== 'pylon').length;
  for (let k = 0; k < Math.max(0, Math.min(n, cap - alive)); k++) {
    const a = rr(0, Math.PI * 2);
    let mx = x + Math.cos(a) * 2.2;
    let mz = z + Math.sin(a) * 2.2;
    if (!isWalkable(G.dungeon, mx, mz)) {
      mx = x;
      mz = z;
    }
    const m = spawnEnemy(type, mx, mz);
    m.aggro = true;
    m.xp = Math.round(m.xp * 0.3);
    burst(mx, 0.8, mz, m.bloodColor, 10, 3, 0.06, 0.4);
  }
}

function chooseAttack(e, opts) {
  let a = pick(opts);
  if (a === e.lastAtk) a = pick(opts);
  e.lastAtk = a;
  e.wave = 0;
  return a;
}

// ---------------- Rei do Ferro-Velho ----------------
function updateScrap(e, dt, dist, ux, uz) {
  const p = G.player;
  const out = { x: 0, z: 0, speed: 0 };
  e.faceX = ux;
  e.faceZ = uz;
  if (!e.phase2 && e.hp < e.maxHp * 0.5) enterPhase2(e, L('O REI DO FERRO-VELHO ESTÁ FURIOSO!', 'THE SCRAP KING IS ENRAGED!'), 0xffaa00);
  e.bt -= dt;
  // ondas de choque: atingem quem estiver na borda do anel (dá para atravessar com esquiva/salto)
  if (e.waves) {
    for (const w of e.waves) {
      w.r += dt * 6.5;
      if (!w.hit && p.alive && p.invuln <= 0 && !p.leap && Math.abs(Math.hypot(p.x - w.x, p.z - w.z) - w.r) < 0.45) {
        w.hit = true;
        damagePlayer(e.dmg * 1.3);
      }
    }
    e.waves = e.waves.filter((w) => w.r < 11);
  }
  switch (e.bstate) {
    case 'intro':
      if (e.bt <= 0) {
        e.bstate = 'walk';
        e.bt = 1;
      }
      break;
    case 'walk':
      if (dist > 2.5) {
        out.x = ux;
        out.z = uz;
        out.speed = e.speed;
      }
      if (e.bt <= 0) {
        const a = chooseAttack(e, e.phase2 ? ['throw', 'magnet', 'stomp', 'junk'] : ['throw', 'magnet', 'stomp']);
        if (a === 'throw') {
          e.bstate = 'throw';
          e.bt = 0.4;
        } else if (a === 'magnet') {
          e.bstate = 'magnet';
          e.bt = 1.8;
          toast(L('O ímã está puxando você!', 'The magnet is pulling you in!'), 'warn', 'mag');
          sfx.telegraph();
        } else if (a === 'stomp') {
          e.bstate = 'stomp';
          e.bt = 0.9;
          telegraphFx(e.x, e.z, 2.4, 0.9, 0xffaa00);
          sfx.telegraph();
        } else {
          e.bstate = 'junk';
          e.bt = 0.5;
        }
      }
      break;
    case 'throw':
      if (e.bt <= 0) {
        const n = e.phase2 ? 5 : 3;
        for (let k = 0; k < n; k++) {
          const tx = p.x + (k ? rr(-2.8, 2.8) : 0);
          const tz = p.z + (k ? rr(-2.8, 2.8) : 0);
          if (!isWalkable(G.dungeon, tx, tz)) continue;
          telegraphFx(tx, tz, 1.6, 0.9, 0xffaa00);
          lob({ x: e.x, z: e.z, tx, tz, time: 0.9, color: 0xffaa00, onLand: (x, z) => enemyExplosion(x, z, 1.6, e.dmg, 0xffaa00) });
        }
        sfx.enemyShot();
        e.wave++;
        e.bt = 0.75;
        if (e.wave >= 2) toWalk(e);
      }
      break;
    case 'magnet':
      if (p.alive && dist < 14 && p.invuln <= 0 && !p.dash && !p.leap) {
        p.x -= ux * 3.6 * dt;
        p.z -= uz * 3.6 * dt;
        resolveCircle(G.dungeon, p);
      }
      if (Math.random() < 0.8) {
        const k = Math.random();
        burst(p.x + (e.x - p.x) * k, 1.2, p.z + (e.z - p.z) * k, Math.random() < 0.5 ? 0xff2244 : 0x2b8cff, 1, 0.5, 0.06, 0.3, { grav: 0 });
      }
      e.model.mag.scale.setScalar(1 + Math.sin(G.t * 30) * 0.12);
      if (e.bt <= 0) {
        e.model.mag.scale.setScalar(1);
        e.bstate = 'stomp';
        e.bt = 0.55;
        telegraphFx(e.x, e.z, 2.4, 0.55, 0xffaa00);
      }
      break;
    case 'stomp':
      if (e.bt <= 0) {
        if (dist < 2.4 + p.r) damagePlayer(e.dmg * 1.6);
        const wave = () => {
          if (!e.alive) return;
          (e.waves = e.waves || []).push({ x: e.x, z: e.z, r: 1, hit: false });
          ringFx(e.x, e.z, 11, 0xffaa00, (11 - 1) / 6.5, { from: 1, linear: true, opacity: 1 });
        };
        wave();
        if (e.phase2) after(0.6, wave);
        burst(e.x, 0.3, e.z, 0xffaa00, 40, 8, 0.09, 0.6, { up: 0.4 });
        sfx.explode();
        G.shake = 0.45;
        toWalk(e);
      }
      break;
    case 'junk':
      if (e.bt <= 0) {
        minions(pick(['punk', 'shield', 'bomber']), 3, e.x, e.z);
        toWalk(e);
      }
      break;
  }
  return out;
}

// ---------------- Ceifadora Fantasma ----------------
function updateReaper(e, dt, dist, ux, uz) {
  const p = G.player;
  const out = { x: 0, z: 0, speed: 0 };
  e.faceX = ux;
  e.faceZ = uz;
  if (!e.decoy && !e.phase2 && e.hp < e.maxHp * 0.5) {
    enterPhase2(e, L('A CEIFADORA SE DIVIDIU!', 'THE REAPER SPLIT APART!'), 0xb36bff);
    e.decoys = [];
    for (let k = 0; k < 2; k++) {
      const a = rr(0, Math.PI * 2);
      let x = e.x + Math.cos(a) * 3;
      let z = e.z + Math.sin(a) * 3;
      if (!isWalkable(G.dungeon, x, z)) {
        x = e.x;
        z = e.z;
      }
      const c = spawnEnemy('reaper', x, z, { decoy: true });
      c.bstate = 'walk';
      c.bt = rr(0.5, 1.5);
      e.decoys.push(c);
      burst(x, 1.2, z, 0xb36bff, 20, 4, 0.07, 0.4);
    }
  }
  const hurt = (amt) => {
    if (!e.decoy) damagePlayer(amt);
  };
  e.bt -= dt;
  switch (e.bstate) {
    case 'intro':
      if (e.bt <= 0) {
        e.bstate = 'walk';
        e.bt = 1;
      }
      break;
    case 'walk':
      if (dist > 3) {
        out.x = ux;
        out.z = uz;
        out.speed = e.speed * 0.7;
      }
      if (e.bt <= 0) {
        const a = chooseAttack(e, ['dash', 'vanish', 'scythes']);
        if (a === 'dash') {
          e.dashes = e.phase2 ? 3 : 2;
          startReaperDash(e);
        } else if (a === 'vanish') {
          e.bstate = 'vanish';
          e.bt = 1.5;
          burst(e.x, 1.2, e.z, 0xb36bff, 24, 4, 0.07, 0.5);
          sfx.zap();
        } else {
          e.bstate = 'scythes';
          e.bt = 0.35;
        }
      }
      break;
    case 'dashWind':
      e.faceX = e.cdx;
      e.faceZ = e.cdz;
      if (e.bt <= 0) {
        e.bstate = 'dash';
        e.bt = 0.5;
        e.dashHit = false;
        sfx.dash();
      }
      break;
    case 'dash':
      e.faceX = e.cdx;
      e.faceZ = e.cdz;
      out.x = e.cdx;
      out.z = e.cdz;
      out.speed = 18;
      if (Math.random() < 0.8) burst(e.x, 1, e.z, 0xb36bff, 2, 1.5, 0.08, 0.35, { grav: 0 });
      if (!e.dashHit && dist < e.r + p.r + 0.3) {
        e.dashHit = true;
        hurt(e.dmg * 1.4);
      }
      if (e.bt <= 0 || !isWalkable(G.dungeon, e.x + e.cdx * 1.1, e.z + e.cdz * 1.1)) {
        e.dashes--;
        if (e.dashes > 0) startReaperDash(e);
        else toWalk(e);
      }
      break;
    case 'vanish':
      e.model.root.visible = false;
      if (e.bt <= 0) {
        // reaparece nas costas do jogador
        let bx = p.x - Math.sin(p.facing) * 1.8;
        let bz = p.z - Math.cos(p.facing) * 1.8;
        if (!isWalkable(G.dungeon, bx, bz)) {
          bx = p.x + rr(-2, 2);
          bz = p.z + rr(-2, 2);
        }
        if (isWalkable(G.dungeon, bx, bz)) {
          e.x = bx;
          e.z = bz;
        }
        e.model.root.visible = true;
        burst(e.x, 1.2, e.z, 0xb36bff, 24, 4, 0.07, 0.5);
        telegraphFx(e.x, e.z, 2.4, 0.5, 0xb36bff);
        e.bstate = 'reap';
        e.bt = 0.5;
        sfx.telegraph();
      }
      break;
    case 'reap':
      if (e.bt <= 0) {
        if (Math.hypot(p.x - e.x, p.z - e.z) < 2.4 + p.r) hurt(e.dmg * 1.6);
        slashFx(e.x, e.z, 0, 2.4, Math.PI * 2, 0xb36bff, 0.9);
        sfx.slash();
        toWalk(e);
      }
      break;
    case 'scythes':
      if (e.bt <= 0) {
        const n = e.phase2 ? 8 : 5;
        const base = Math.atan2(uz, ux);
        for (let k = 0; k < n; k++) {
          const a = base + (k - (n - 1) / 2) * 0.22;
          spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * 0.9, z: e.z + Math.sin(a) * 0.9, y: 1.3, dx: Math.cos(a), dz: Math.sin(a), speed: 9, life: 2.4, dmg: e.dmg * 0.8, fake: !!e.decoy, color: 0xb36bff, size: 0.18, r: 0.2 });
        }
        sfx.enemyShot();
        toWalk(e);
      }
      break;
  }
  return out;
}

function startReaperDash(e) {
  const p = G.player;
  const dx = p.x - e.x;
  const dz = p.z - e.z;
  const l = Math.hypot(dx, dz) || 1;
  e.cdx = dx / l;
  e.cdz = dz / l;
  e.bstate = 'dashWind';
  e.bt = e.phase2 ? 0.38 : 0.5;
  lineTelegraph(e.x, e.z, Math.atan2(e.cdz, e.cdx), 9, 1.4, e.bt, 0xb36bff);
}

// ---------------- Nave de Ataque ----------------
function updateGunship(e, dt, dist, ux, uz) {
  const p = G.player;
  const out = { x: 0, z: 0, speed: 0 };
  const c = arenaCenter();
  const body = e.model.body;
  e.faceX = ux;
  e.faceZ = uz;
  if (!e.phase2 && e.hp < e.maxHp * 0.5) enterPhase2(e, L('A NAVE ATIVOU OS PROPULSORES DE COMBATE!', 'THE GUNSHIP ENGAGED COMBAT THRUSTERS!'), 0x00f0ff);
  e.bt -= dt;
  e.vulnerable = e.bstate === 'hover';
  const targetY = e.bstate === 'hover' ? 0.9 : 2.4;
  body.position.y += (targetY - body.position.y) * Math.min(1, dt * 3);
  const orbit = () => {
    e.orb = (e.orb ?? 0) + dt * (e.phase2 ? 0.8 : 0.6);
    const tx = c.x + Math.cos(e.orb) * 6;
    const tz = c.z + Math.sin(e.orb) * 6;
    const dx = tx - e.x;
    const dz = tz - e.z;
    const l = Math.hypot(dx, dz);
    if (l > 0.2) {
      out.x = dx / l;
      out.z = dz / l;
      out.speed = Math.min(e.speed, l * 3);
    }
  };
  switch (e.bstate) {
    case 'intro':
      if (e.bt <= 0) {
        e.bstate = 'walk';
        e.bt = 1;
      }
      break;
    case 'walk':
      orbit();
      if (e.bt <= 0) {
        const a = chooseAttack(e, ['strafe', 'bombRun', 'missiles', 'bombRun']);
        e.bstate = a;
        e.bt = a === 'bombRun' ? 2.6 : 0.3;
        if (a === 'bombRun') {
          const dx = p.x - e.x;
          const dz = p.z - e.z;
          const l = Math.hypot(dx, dz) || 1;
          e.cdx = dx / l;
          e.cdz = dz / l;
          e.endX = p.x + e.cdx * 4;
          e.endZ = p.z + e.cdz * 4;
          e.dropT = 0;
          sfx.telegraph();
        }
      }
      break;
    case 'strafe':
      orbit();
      if (e.bt <= 0) {
        e.wave++;
        e.bt = 0.11;
        const a = Math.atan2(p.z - e.z, p.x - e.x) + rr(-0.12, 0.12);
        spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * 1.2, z: e.z + Math.sin(a) * 1.2, y: 1.6, dx: Math.cos(a), dz: Math.sin(a), speed: 13, life: 1.6, dmg: e.dmg * 0.55, color: 0x00f0ff, size: 0.1, r: 0.16 });
        sfx.shoot();
        if (e.wave >= (e.phase2 ? 16 : 10)) toWalk(e);
      }
      break;
    case 'bombRun': {
      const dx = e.endX - e.x;
      const dz = e.endZ - e.z;
      const l = Math.hypot(dx, dz);
      e.faceX = dx;
      e.faceZ = dz;
      if (l > 0.6) {
        out.x = dx / l;
        out.z = dz / l;
        out.speed = 10;
      }
      e.dropT -= dt;
      if (e.dropT <= 0) {
        e.dropT = e.phase2 ? 0.16 : 0.22;
        const bx = e.x;
        const bz = e.z;
        telegraphFx(bx, bz, 1.5, 0.8, 0xff3355);
        after(0.8, () => enemyExplosion(bx, bz, 1.5, e.dmg, 0xff3355));
      }
      if (l < 0.6 || e.bt <= 0) {
        e.bstate = 'hover';
        e.bt = 3.5;
        toast(L('A nave pousou! Ataque agora!', 'The gunship landed! Attack now!'), 'heal', 'land');
      }
      break;
    }
    case 'hover':
      if (Math.random() < 0.3) burst(e.x, 0.5, e.z, 0x00f0ff, 1, 2, 0.06, 0.4);
      if (e.bt <= 0) toWalk(e);
      break;
    case 'missiles':
      orbit();
      if (e.bt <= 0) {
        e.wave++;
        e.bt = 0.35;
        for (const side of [-1, 1]) {
          const a = Math.atan2(p.z - e.z, p.x - e.x) + side * 0.8;
          spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * 1.2, z: e.z + Math.sin(a) * 1.2, y: 1.8, dx: Math.cos(a), dz: Math.sin(a), speed: 6.5, life: 4, dmg: e.dmg, color: 0xffaa00, size: 0.16, r: 0.24, homing: 1.6, shootable: true, explode: { r: 1.5, dmg: e.dmg } });
        }
        sfx.enemyShot();
        if (e.wave >= (e.phase2 ? 3 : 2)) toWalk(e);
      }
      break;
  }
  return out;
}

// ---------------- Hacker Supremo ----------------
const zoneGeo = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
function updateHackerBoss(e, dt, dist, ux, uz) {
  const p = G.player;
  const out = { x: 0, z: 0, speed: 0 };
  const c = arenaCenter();
  e.faceX = ux;
  e.faceZ = uz;
  if (!e.phase2 && e.hp < e.maxHp * 0.5) enterPhase2(e, L('SISTEMA COMPROMETIDO: MODO ROOT ATIVADO', 'SYSTEM COMPROMISED: ROOT MODE ENGAGED'), 0x39ff14);
  e.bt -= dt;
  updateZones(e, dt);
  updateFirewalls(e, dt);
  switch (e.bstate) {
    case 'intro':
      if (e.bt <= 0) {
        e.bstate = 'walk';
        e.bt = 1;
      }
      break;
    case 'walk':
      if (dist > 8) {
        out.x = ux;
        out.z = uz;
        out.speed = e.speed;
      }
      if (e.atkT <= 0 && e.los) {
        e.atkT = 1.4;
        spawnProjectile({ from: 'enemy', x: e.x + ux * 0.6, z: e.z + uz * 0.6, y: 1.4, dx: ux, dz: uz, speed: 8, life: 2.5, dmg: e.dmg * 0.7, color: 0x39ff14, size: 0.16, r: 0.18, homing: 0.8 });
      }
      if (e.bt <= 0) {
        const a = chooseAttack(e, ['grid', 'firewall', 'grid', 'virus', 'blink']);
        if (a === 'grid') {
          spawnZone(e, pick(['checker', 'rings', 'cross', 'stripes']));
          if (e.phase2) after(0.9, () => e.alive && spawnZone(e, pick(['checker', 'cross'])));
          e.bt = 2.2;
        } else if (a === 'firewall') {
          spawnFirewall(e, c);
          if (e.phase2) after(1.4, () => e.alive && spawnFirewall(e, c));
          e.bt = 2.6;
        } else if (a === 'virus') {
          minions(pick(['kamikaze', 'drone']), 3, e.x, e.z);
          e.bt = 1.8;
        } else {
          for (let k = 0; k < 12; k++) {
            const x = c.x + rr(-6, 6);
            const z = c.z + rr(-6, 6);
            if (isWalkable(G.dungeon, x, z) && Math.hypot(x - p.x, z - p.z) > 4) {
              burst(e.x, 1.2, e.z, 0x39ff14, 20, 4, 0.06, 0.4);
              e.x = x;
              e.z = z;
              burst(x, 1.2, z, 0x39ff14, 20, 4, 0.06, 0.4);
              sfx.zap();
              break;
            }
          }
          e.bt = 1;
        }
      }
      break;
  }
  return out;
}

function spawnZone(e, pattern) {
  const d = G.dungeon;
  const p = G.player;
  const c = arenaCenter();
  const tiles = [];
  const pi = Math.floor(p.x);
  const pj = Math.floor(p.z);
  const off = Math.floor(rr(0, 2));
  for (let j = Math.floor(c.z) - 9; j <= c.z + 9; j++)
    for (let i = Math.floor(c.x) - 9; i <= c.x + 9; i++) {
      if (!isWalkableTile(d, i, j)) continue;
      let on = false;
      if (pattern === 'checker') on = (Math.floor(i / 2) + Math.floor(j / 2) + off) % 2 === 0;
      else if (pattern === 'rings') on = Math.floor(Math.hypot(i + 0.5 - c.x, j + 0.5 - c.z) / 1.6 + off) % 2 === 0;
      else if (pattern === 'cross') on = Math.abs(i - pi) <= 1 || Math.abs(j - pj) <= 1;
      else on = (Math.floor((i + j) / 2) + off) % 2 === 0;
      if (on) tiles.push([i, j]);
    }
  if (!tiles.length) return;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2244).multiplyScalar(gk(1.3)), transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending });
  const mesh = new THREE.InstancedMesh(zoneGeo, mat, tiles.length);
  const m4 = new THREE.Matrix4();
  tiles.forEach(([i, j], k) => mesh.setMatrixAt(k, m4.makeTranslation(i + 0.5, 0.035, j + 0.5)));
  G.world.add(mesh);
  const set = new Set(tiles.map(([i, j]) => j * d.W + i));
  (e.zones = e.zones || []).push({ mesh, mat, set, t: 0, warn: 1.3, hit: false });
  sfx.telegraph();
}

function updateZones(e, dt) {
  if (!e.zones) return;
  const p = G.player;
  const d = G.dungeon;
  for (const z of e.zones) {
    z.t += dt;
    if (z.t < z.warn) {
      z.mat.opacity = Math.floor(z.t * 8) % 2 ? 0.45 : 0.2;
    } else {
      z.mat.opacity = 0.85;
      if (!z.flashed) {
        z.flashed = true;
        sfx.zap();
      }
      if (!z.hit && p.alive && z.set.has(Math.floor(p.z) * d.W + Math.floor(p.x))) {
        z.hit = true;
        damagePlayer(e.dmg * 1.5);
      }
    }
  }
  e.zones = e.zones.filter((z) => {
    if (z.t > z.warn + 0.45) {
      z.mesh.parent && z.mesh.parent.remove(z.mesh);
      z.mat.dispose();
      return false;
    }
    return true;
  });
}

const fireSegGeo = new THREE.BoxGeometry(0.9, 1.1, 0.25).translate(0, 0.55, 0);
function spawnFirewall(e, c) {
  const dir = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
  const gap = rr(-5, 5);
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x39ff14).multiplyScalar(gk(1.6)), transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let k = -10; k <= 10; k++) {
    if (Math.abs(k - gap) < 1.6) continue;
    const seg = new THREE.Mesh(fireSegGeo, mat);
    seg.position.x = k;
    group.add(seg);
  }
  group.rotation.y = dir[0] ? Math.PI / 2 : 0;
  G.world.add(group);
  const w = { dir, gap, pos: -10, group, mat, cx: c.x, cz: c.z, hit: false };
  (e.walls = e.walls || []).push(w);
  toast(L('Firewall! Passe pela abertura.', 'Firewall! Go through the gap.'), 'warn', 'fw');
  sfx.telegraph();
}

function updateFirewalls(e, dt) {
  if (!e.walls) return;
  const p = G.player;
  for (const w of e.walls) {
    w.pos += dt * 4.2;
    const [dx, dz] = w.dir;
    w.group.position.set(w.cx + dx * w.pos, 0, w.cz + dz * w.pos);
    if (Math.random() < 0.7) burst(w.group.position.x + (dz ? rr(-10, 10) : 0), 0.5, w.group.position.z + (dx ? rr(-10, 10) : 0), 0x39ff14, 1, 1, 0.07, 0.4, { grav: -2 });
    if (!w.hit && p.alive) {
      const rx = p.x - w.cx;
      const rz = p.z - w.cz;
      const along = rx * dx + rz * dz;
      const across = dx ? rz : rx;
      const acrossLocal = dx ? -across : across; // compensa a rotação do grupo
      if (Math.abs(along - w.pos) < 0.45 && Math.abs(acrossLocal - w.gap) > 1.5 && Math.abs(across) < 10.5) {
        w.hit = true;
        damagePlayer(e.dmg * 1.6);
      }
    }
  }
  e.walls = e.walls.filter((w) => {
    if (w.pos > 10.5) {
      w.group.parent && w.group.parent.remove(w.group);
      w.mat.dispose();
      return false;
    }
    return true;
  });
}

// ---------------- Núcleo OMEGA ----------------
const beamGeo = new THREE.BoxGeometry(0.22, 0.22, 1).translate(0, 0, 0.5);
function updateOmega(e, dt, dist, ux, uz) {
  const p = G.player;
  const out = { x: 0, z: 0, speed: 0 };
  if (!e.pylons) spawnPylons(e);
  if (!e.phase2 && e.hp < e.maxHp * 0.5) {
    e.phase2 = true;
    toast(L('OMEGA: SOBRECARGA DO NÚCLEO', 'OMEGA: CORE OVERLOAD'), 'warn');
    sfx.boss();
  }
  // escudo: imune enquanto houver pilares
  const pylonsAlive = e.pylons.filter((o) => o.alive).length;
  if (e.invulnerable && pylonsAlive === 0) {
    e.invulnerable = false;
    e.vulnerable = true;
    e.vulnT = 12;
    toast(L('ESCUDO DESATIVADO! Ataque o núcleo!', 'SHIELD DOWN! Attack the core!'), 'heal');
    ringFx(e.x, e.z, 3, 0x00f0ff, 0.5);
    sfx.levelup();
  } else if (!e.invulnerable) {
    e.vulnT -= dt;
    if (e.vulnT <= 0) spawnPylons(e);
  }
  // feixes giratórios
  if (e.beamT > 0) {
    e.beamT -= dt;
    e.beamCool = (e.beamCool || 0) - dt;
    const warm = e.beamT > e.beamDur - 1.1;
    e.beamAng += dt * (warm ? 0.1 : e.phase2 ? 0.8 : 0.55) * e.beamDir;
    const n = e.beamsActive;
    for (let k = 0; k < n; k++) {
      const b = e.beams[k];
      const a = e.beamAng + (k / n) * Math.PI * 2;
      b.rotation.y = -a + Math.PI / 2;
      b.material.opacity = warm ? (Math.floor(G.t * 12) % 2 ? 0.35 : 0.1) : 0.9;
      b.scale.set(warm ? 0.4 : 1, warm ? 0.4 : 1, 12);
      if (!warm && p.alive && e.beamCool <= 0) {
        const rx = p.x - e.x;
        const rz = p.z - e.z;
        const along = rx * Math.cos(a) + rz * Math.sin(a);
        const across = Math.abs(-rx * Math.sin(a) + rz * Math.cos(a));
        if (along > 0 && along < 12 && across < 0.4 + p.r) {
          e.beamCool = 0.5;
          damagePlayer(e.dmg * 1.2);
        }
      }
    }
    if (e.beamT <= 0) for (const b of e.beams) b.visible = false;
  }
  e.bt -= dt;
  if (e.spiralT > 0) {
    e.spiralT -= dt;
    e.spT = (e.spT || 0) - dt;
    if (e.spT <= 0) {
      e.spT = 0.1;
      e.spA = (e.spA || 0) + 0.33;
      for (const s of e.phase2 ? [0, Math.PI * 0.66, Math.PI * 1.33] : [0, Math.PI]) {
        const a = e.spA + s;
        spawnProjectile({ from: 'enemy', x: e.x + Math.cos(a) * 1.6, z: e.z + Math.sin(a) * 1.6, y: 1.6, dx: Math.cos(a), dz: Math.sin(a), speed: 6, life: 3, dmg: e.dmg * 0.6, color: 0xff2244, size: 0.15, r: 0.18 });
      }
    }
  }
  if (e.bstate === 'intro') {
    if (e.bt <= 0) {
      e.bstate = 'walk';
      e.bt = 1.5;
    }
  } else if (e.bt <= 0 && !(e.beamT > 0) && !(e.spiralT > 0)) {
    const a = chooseAttack(e, ['beams', 'spiral', 'beams', 'drones']);
    if (a === 'beams') {
      if (!e.beams) {
        e.beams = [];
        for (let k = 0; k < 3; k++) {
          const b = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2244).multiplyScalar(gk(2)), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
          b.position.set(e.x, 1.1, e.z);
          G.world.add(b);
          e.beams.push(b);
        }
      }
      e.beamsActive = e.phase2 ? 3 : 2;
      e.beams.forEach((b, k) => (b.visible = k < e.beamsActive));
      e.beamAng = Math.atan2(p.z - e.z, p.x - e.x) + 0.9;
      e.beamDir = chance(0.5) ? 1 : -1;
      e.beamDur = e.beamT = 5.5;
      sfx.telegraph();
      e.bt = 6.5;
    } else if (a === 'spiral') {
      e.spiralT = 3;
      e.bt = 4;
    } else {
      minions('drone', 2, e.x, e.z, 6);
      e.bt = 2;
    }
  }
  e.faceX = ux;
  e.faceZ = uz;
  return out;
}

function spawnPylons(e) {
  const d = G.dungeon;
  e.pylons = (e.pylons || []).filter((o) => o.alive);
  const n = e.phase2 ? 5 : 4;
  for (let k = e.pylons.length; k < n; k++) {
    let placed = false;
    for (let rad = 6; rad >= 3 && !placed; rad -= 1) {
      const a = (k / n) * Math.PI * 2 + 0.4;
      const x = e.x + Math.cos(a) * rad;
      const z = e.z + Math.sin(a) * rad;
      if (!isWalkable(d, x, z)) continue;
      const py = spawnEnemy('pylon', x, z);
      py.aggro = true;
      py.core = e;
      e.pylons.push(py);
      burst(x, 1, z, 0x00f0ff, 16, 4, 0.06, 0.4);
      placed = true;
    }
  }
  e.invulnerable = true;
  e.vulnerable = false;
  if (e.pylons.length === 0) e.invulnerable = false;
}

function updatePylon(e, dt) {
  e.faceX = 0;
  e.faceZ = 1;
  e.beamT = (e.beamT || rr(0, 0.5)) - dt;
  if (e.core && e.core.alive && e.beamT <= 0) {
    e.beamT = 0.45;
    beamFx(e.x, 2.2, e.z, e.core.x, 2.2, e.core.z, 0x00f0ff, 0.3, 6);
  }
  return { x: 0, z: 0, speed: 0 };
}
