// Personagem do jogador: atributos, movimento, ataques e progressão.
import * as THREE from 'three';
import { G, TILE } from './state.js';
import { Input } from './input.js';
import { CLASSES, SKILL_FN, passiveMods, updateAura, MAX_RANK } from './classes.js';
import { starterWeapon, SLOTS } from './items.js';
import { makePlayerModel, addShadow, animWalk } from './models.js';
import { resolveCircle, findPath, lineOfSight, revealAround, isWalkable } from './dungeon.js';
import { hitEnemy, enemiesInRadius, healPlayer, nearestEnemy, explosion, damagePlayer } from './combat.js';
import { groundEffect, openNpc } from './biomes.js';
import { formMods } from './powers.js';
import { DIFFICULTY, abyssFx, abyssLvl, ABYSS_DEEP } from './enemies.js';
import { achAdd, achTotal } from './ach.js';
import { amod, implantMods } from './run.js';
import { gemMods, gemPowers, GEM_POW } from './gems.js';
import { burst, ringFx, ghostFx, floatText } from './fx.js';
import { sfx } from './audio.js';
import { toast, showDead, markMinimap, levelUpFx, bossBar } from './ui.js';
import { screenToWorld, clamp } from './utils.js';
import { L } from './i18n.js';
import { padText } from './padglyphs.js';
import { primSkillWave } from './mythic.js';
import { eventStepZone, eventBoost } from './events.js';
import { runeOf, withRune, runeCast, NO_RUNE } from './runes.js';

// sem nível máximo: o personagem sobe para sempre (depois do 50 cada nível conta metade nos atributos)
export const MAX_LEVEL = Infinity;
// espaços de poderes na barra (o ataque básico fica fora): 7 + ataque = 8 ações, uma por botão do controle
export const SLOT_N = 7;
// pontos de habilidade por nível (eram 1; spV marca os personagens que já receberam a diferença)
export const SP_PER_LEVEL = 2;
export const xpNeeded = (lvl) => Math.floor(45 * Math.pow(lvl, 1.5));
export const stimPrice = () => 30 + G.floor * 6;
export const MAX_STIMS = 9;

export function newCharacter(cls) {
  return {
    cls, level: 1, xp: 0, credits: 0, stims: 4, floor: 1, maxFloor: 1,
    skills: CLASSES[cls].skills.map((_, i) => (i < 2 ? 1 : 0)), slots: [1, ...Array(SLOT_N - 1).fill(null)], atk: 0, skillPoints: 0, spV: 2,
    equip: { weapon: starterWeapon(cls) }, inv: [], kills: 0, created: Date.now(), gems: {}, sockets: {},
  };
}

export function computeStats(c) {
  const C = CLASSES[c.cls];
  const b = C.base;
  // depois do nível 50 cada nível dá metade dos atributos (o nível máximo é 200)
  const L = c.level <= 50 ? c.level : 50 + (c.level - 50) * 0.5;
  const s = {
    maxHp: b.hp + 20 * (L - 1),
    maxEn: b.en + 2 * (L - 1),
    armor: b.armor + 2 * (L - 1),
    speed: b.speed,
    wMin: b.wMin,
    wMax: b.wMax,
    dmgPct: 7 * (L - 1),
    crit: b.crit,
    critDmg: b.critDmg,
    atkRate: b.atkRate,
    atkSpd: 0,
    moveSpd: 0,
    hpRegen: b.hpRegen + 0.15 * (L - 1),
    enRegen: b.enRegen,
    lifeSteal: 0,
    cdr: 0,
    xpPct: 0,
    findPct: 0,
    // efeitos especiais dos poderes passivos
    dodge: 0, dmgRed: 0, killHeal: 0, killEn: 0, eliteDmg: 0, lowHpDmg: 0, burnPct: 0, chillDmg: 0, costRed: 0,
    bossDmg: 0, execDmg: 0, fullHpDmg: 0,
    legs: new Set(),
    myths: new Set(),
    divs: new Set(),
    prims: new Set(),
    trans: new Set(),
    gpow: gemPowers(c), // poderes das gemas Neon ou melhores: { tipo: força 1..4 }
  };
  for (const slot of SLOTS) {
    const it = c.equip[slot];
    if (!it) continue;
    if (slot === 'weapon') {
      // nunca abaixo da arma base da classe (protege saves antigos)
      s.wMin = Math.max(it.wMin, b.wMin);
      s.wMax = Math.max(it.wMax, b.wMax);
    }
    if (it.armor) s.armor += it.armor;
    for (const [k, v] of Object.entries(it.affixes)) {
      if (k === 'hp') s.maxHp += v;
      else if (k === 'en') s.maxEn += v;
      else s[k] = (s[k] || 0) + v;
    }
    if (it.leg) s.legs.add(it.leg);
    if (it.myth) s.myths.add(it.myth);
    if (it.div) s.divs.add(it.div);
    if (it.prim) s.prims.add(it.prim);
    if (it.trans) s.trans.add(it.trans);
  }
  // poderes divinos que são só atributos
  if (s.divs.has('olympus')) {
    s.crit += 12;
    s.critDmg += 60;
  }
  if (s.divs.has('hermes')) {
    s.moveSpd = (s.moveSpd || 0) + 20;
    s.dodge += 8;
  }
  // Passos de Érebo (primordial): mais esquiva e teto maior
  if (s.prims.has('erebus')) s.dodge += 10;
  // transcendentes que são só atributos: Olho do Oráculo e Rastro de Cometa
  if (s.trans.has('oracle')) {
    s.crit += 15;
    s.critDmg += 100;
  }
  if (s.trans.has('comet')) s.swiftSpd = (s.swiftSpd || 0) + 25;
  // poderes passivos da árvore
  const pm = { ...passiveMods(c) };
  // implantes escolhidos depois dos chefes
  for (const [k, v] of Object.entries(implantMods(c))) pm[k] = (pm[k] || 0) + v;
  // o dano% da árvore e dos implantes multiplica à parte: somado ao dano% dos itens (dezenas de milhares no
  // Abismo) os pontos da árvore não mudavam quase nada. As gemas seguem somando com os itens (crescem junto)
  s.treeDmg = pm.dmgPct || 0;
  s.dmgMul = 1 + s.treeDmg / 100;
  delete pm.dmgPct;
  // gemas engastadas no equipamento
  for (const [k, v] of Object.entries(gemMods(c))) pm[k] = (pm[k] || 0) + v;
  for (const [k, v] of Object.entries(pm)) {
    if (k === 'hpPct' || k === 'armorPct') continue;
    s[k] = (s[k] || 0) + v;
  }
  if (pm.hpPct) s.maxHp *= 1 + pm.hpPct / 100;
  if (pm.armorPct) s.armor *= 1 + pm.armorPct / 100;
  s.armor = Math.round(s.armor);
  s.dodge = Math.min(s.dodge, s.prims.has('erebus') ? 35 : 25);
  s.dmgRed = Math.min(s.dmgRed, 30);
  s.costRed = Math.min(s.costRed, 40);
  // dificuldade: no difícil o jogador tem menos vida, blindagem e regeneração; no fácil, mais
  const D = DIFFICULTY[G.settings.difficulty] || DIFFICULTY.normal;
  // Abismo XII+: Coração Frágil, Armadura Rachada e Sem Fôlego
  const X = abyssFx();
  s.maxHp *= D.pHp * X.php;
  s.armor = Math.round(s.armor * D.pArmor * X.parm);
  s.hpRegen *= D.pRegen * X.regen;
  s.crit = Math.min(s.crit, s.trans.has('oracle') ? 90 : 75);
  s.cdr = Math.min(s.cdr, 40);
  s.lifeSteal = Math.min(s.lifeSteal, 20);
  // Passos Velozes (swiftSpd) fica fora do teto de 50%
  s.speed *= 1 + (Math.min(s.moveSpd, 50) + (s.swiftSpd || 0)) / 100;
  s.atkRate *= 1 + s.atkSpd / 100;
  // Ascensão (6 transcendentes): dano ×2 e +30% de vida
  if (s.trans.size >= 6) {
    s.dmgMul *= 2;
    s.maxHp *= 1.3;
  }
  s.maxHp = Math.round(s.maxHp);
  s.maxEn = Math.round(s.maxEn);
  // Pele de Gaia (primordial): regenera 1% da vida máxima por segundo
  if (s.prims.has('gaia')) s.hpRegen += s.maxHp * 0.01 * D.pRegen;
  // Seiva Viva (gema Esmeralda Neon+): regenera % da vida máxima por segundo
  if (s.gpow.emerald) s.hpRegen += (s.maxHp * GEM_POW.emerald.regen[s.gpow.emerald - 1] / 100) * D.pRegen;
  return s;
}

export function createPlayer() {
  const c = G.char;
  const C = CLASSES[c.cls];
  const model = makePlayerModel(c.cls, C.accent);
  addShadow(model.root, 0.4);
  const light = new THREE.PointLight(C.accent, 22, 10, 1.3);
  light.position.set(0, 2.4, 0);
  model.root.add(light);
  const p = {
    x: 0, z: 0, r: 0.35, model, light, alive: true, facing: 0, phase: 0,
    atkT: 0, swing: 0, swingDir: 1, cds: C.skills.map(() => 0), buffs: {}, invuln: 0,
    dash: null, whirl: null, path: null, pathT: 0, target: null, combo: 0, hand: 0, sureCrit: 0,
    shield: 0, shieldCd: 0, stimCd: 0, hurtT: 0, inCombat: 0, kx: 0, kz: 0,
    aim: { dx: 0, dz: 1 }, aimPoint: { x: 0, z: 0 }, moveDir: { x: 0, z: 0 }, moving: false, revealT: 0,
    exitHold: 0,
  };
  p.stats = computeStats(c);
  p.hp = p.stats.maxHp;
  p.en = p.stats.maxEn;
  G.scene.add(model.root);
  G.player = p;
  return p;
}

export function refreshStats() {
  const p = G.player;
  const old = p.stats;
  p.stats = computeStats(G.char);
  if (old) {
    p.hp = Math.min(p.stats.maxHp, p.hp * (p.stats.maxHp / old.maxHp));
    p.en = Math.min(p.stats.maxEn, p.en);
  }
}

export function placePlayer(x, z) {
  const p = G.player;
  p.x = x;
  p.z = z;
  p.path = null;
  p.target = null;
  p.dash = null;
  p.whirl = null;
  p.aura = null;
  p.leap = null;
  p.kx = p.kz = 0;
  if (p.model) p.model.body.position.y = 0;
  p.model.root.position.set(x, 0, z);
  p.model.root.rotation.set(0, Math.PI * 1.25, 0);
  p.facing = Math.PI * 1.25;
}

export function skillCost(i) {
  const p = G.player;
  const base = CLASSES[G.char.cls].skills[i].cost;
  if (p.buffs && (p.buffs.arcane > 0 || p.buffs.surge > 0)) return 0; // Santuários Arcano e Superpoderes
  const id = CLASSES[G.char.cls].skills[i].id;
  if (p.buffs && p.buffs.phase > 0 && (id === 'warp' || id === 'blink')) return 0; // Superteleporte
  return Math.round(base * (p.stats.legs.has('overload') ? 0.7 : 1) * (1 - (p.stats.costRed || 0) / 100));
}

export function skillCd(i) {
  const sk = CLASSES[G.char.cls].skills[i];
  // Passos Velozes: o Teleporte (e o Salto de Rede) recarregam mais rápido
  const warp = sk.id === 'warp' || sk.id === 'blink' ? 1 - Math.min(G.player.stats.warpCd || 0, 80) / 100 : 1;
  // Abismo XVI: Mente Lenta
  // Mãos do Éon (transcendente): 25% mais rápido, fora do teto de recarga
  const aeon = G.player.stats.trans && G.player.stats.trans.has('aeon') ? 0.75 : 1;
  return sk.cd * (1 - G.player.stats.cdr / 100) * warp * aeon * amod('cd') * abyssFx().cd;
}

// Abismo Profundo (1000+): XP ×1,5 no 1000, subindo 1% por nível até ×11,5 no 2000 (a árvore cresce mais rápido)
export const deepXp = () => { const ab = abyssLvl(); return ab >= ABYSS_DEEP ? 1.5 + (ab - ABYSS_DEEP) * 0.01 : 1; };
// raw: XP fixo (missões), sem o bônus do Abismo Profundo
export function gainXp(n, raw) {
  const c = G.char;
  if (c.level >= MAX_LEVEL) return;
  const p = G.player;
  c.xp += Math.round(n * (1 + (p.stats.xpPct || 0) / 100) * (p.buffs && p.buffs.wisdom > 0 ? 2 : 1) * (raw ? 1 : deepXp()));
  let leveled = false;
  while (c.level < MAX_LEVEL && c.xp >= xpNeeded(c.level)) {
    c.xp -= xpNeeded(c.level);
    c.level++;
    c.skillPoints += SP_PER_LEVEL;
    leveled = true;
  }
  if (leveled) {
    refreshStats();
    p.hp = p.stats.maxHp;
    p.en = p.stats.maxEn;
    levelUpFx(c.level);
    // avisa quando um poder novo da árvore fica disponível
    const fresh = CLASSES[c.cls].skills.filter((sk) => sk.req === c.level);
    if (fresh.length) setTimeout(() => toast(`✨ ${L('Novo poder disponível', 'New power available')}: <b>${fresh.map((sk) => sk.name).join(', ')}</b> — ${L('abra a árvore (I)', 'open the tree (I)')}`, 'up'), 900);
    ringFx(p.x, p.z, 3, 0xffd23d, 0.6);
    burst(p.x, 1, p.z, 0xffd23d, 40, 6, 0.08, 0.8, { up: 1.2 });
    sfx.levelup();
  }
}

export function useStim() {
  const p = G.player;
  const c = G.char;
  if (!p.alive || p.stimCd > 0) return;
  if (c.stims <= 0) {
    toast(L('Sem stims! Compre no inventário.', 'No stims! Buy more in the inventory.'), 'warn');
    sfx.deny();
    return;
  }
  if (p.hp >= p.stats.maxHp) {
    sfx.deny();
    return;
  }
  c.stims--;
  achAdd('stims');
  p.stimCd = 1;
  healPlayer(p.stats.maxHp * 0.6);
  p.buffs.regen = 4;
  burst(p.x, 1, p.z, 0x39ff88, 20, 3, 0.06, 0.6, { up: 1.5, grav: -1 });
  sfx.stim();
}

// Dica de stim com vida baixa: só até o jogador pegar o jeito (15 stims usados), no máximo 1 a cada 40s
let stimHintCd = 8;
function stimHint(p, c, dt) {
  stimHintCd -= dt;
  if (stimHintCd > 0 || !p.alive || c.stims <= 0 || p.hp > p.stats.maxHp * 0.4 || achTotal('stims') >= 15) return;
  stimHintCd = 40;
  const how = G.isTouch ? L('Toque no botão verde de <b>Stim</b>', 'Tap the green <b>Stim</b> button') : G.lastInput === 'pad' ? padText(L('Aperte {LS} para usar um <b>Stim</b>', 'Press {LS} to use a <b>Stim</b>')) : L('Aperte <b>F</b> para usar um <b>Stim</b>', 'Press <b>F</b> to use a <b>Stim</b>');
  toast(L(`💉 Vida baixa! ${how}: cura 60% da vida na hora.`, `💉 Low health! ${how}: instantly heals 60% of your health.`), 'warn', 'stimhint');
}

export function playerDie() {
  const p = G.player;
  if (!p.alive) return;
  achAdd('deaths');
  G.char.deaths = (G.char.deaths || 0) + 1;
  if (G.final) G.final.deaths++;
  p.alive = false;
  p.dash = null;
  p.whirl = null;
  p.aura = null;
  sfx.playerDeath();
  burst(p.x, 1, p.z, CLASSES[G.char.cls].accent, 50, 6, 0.08, 1);
  G.mode = 'dying';
  setTimeout(() => {
    G.mode = 'dead';
    showDead();
  }, 1400);
}

export function respawn() {
  const p = G.player;
  p.alive = true;
  p.hp = p.stats.maxHp;
  p.en = p.stats.maxEn;
  p.invuln = 2;
  p.buffs = {};
  p.model.root.rotation.x = 0;
  p.model.root.position.y = 0;
  const spot = bossRespawnSpot();
  placePlayer(spot ? spot.x : G.dungeon.start.x, spot ? spot.z : G.dungeon.start.z);
  for (const e of G.enemies) {
    e.aggro = false;
    if (e.boss) {
      e.hp = e.maxHp;
      e.model.body.position.y = 0;
      e.phase2 = false;
      e.bstate = 'intro';
      e.bt = 1;
      e.x = e.spawnX ?? e.x;
      e.z = e.spawnZ ?? e.z;
    }
  }
  G.boss = null;
  G.bosses = [];
  bossBar();
  for (const pr of G.projectiles) pr.alive = false;
  for (const h of G.hazards) h.t = 0;
}

// Morreu num andar de chefe com o chefe vivo: volta perto da arena (do lado de fora,
// para a luta recomeçar com a introdução) em vez de atravessar o mapa todo de novo.
// Busca em largura a partir da entrada, então o ponto sempre é alcançável.
function bossRespawnSpot() {
  const d = G.dungeon;
  const a = d.arena;
  if (!a || !G.enemies.some((e) => e.alive && e.boss)) return null;
  const { W, H, grid } = d;
  const FLOOR = TILE.FLOOR;
  const SAFE_FEAT = [0, 2, 14, 16, 26, 29, 30, 42, 46, 48, 49, 50]; // chão normal, gelo, neve, vidro, cratera, capim alto e tinta (sem lodo, espinhos, lava, radiação ou obstáculos)
  const margin = 4; // distância mínima da borda da arena
  const outside = (i, j) => i < a.x - margin || i > a.x + a.w - 1 + margin || j < a.y - margin || j > a.y + a.h - 1 + margin;
  const clear = (i, j) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = (j + dy) * W + i + dx;
      if (grid[k] !== FLOOR || (d.feat && !SAFE_FEAT.includes(d.feat[k]))) return false;
    }
    return true;
  };
  const seen = new Uint8Array(W * H);
  const q = new Int32Array(W * H);
  let h = 0, t = 0, best = -1, bestD = Infinity;
  const s0 = Math.floor(d.start.z) * W + Math.floor(d.start.x);
  q[t++] = s0;
  seen[s0] = 1;
  while (h < t) {
    const k = q[h++];
    const i = k % W, j = (k / W) | 0;
    if (outside(i, j) && i > 1 && j > 1 && i < W - 2 && j < H - 2 && clear(i, j)) {
      const dd = Math.hypot(i + 0.5 - a.cx, j + 0.5 - a.cz);
      if (dd < bestD) { bestD = dd; best = k; }
    }
    for (const n of [k - 1, k + 1, k - W, k + W]) {
      if (n < 0 || n >= W * H || seen[n] || grid[n] !== FLOOR) continue;
      seen[n] = 1;
      q[t++] = n;
    }
  }
  if (best < 0) return null;
  const sd = Math.hypot(d.start.x - a.cx, d.start.z - a.cz);
  if (sd <= bestD + 2) return null; // a entrada já é tão perto quanto
  return { x: (best % W) + 0.5, z: ((best / W) | 0) + 0.5 };
}

// ------------------------------------------------------------------
// Atualização por quadro
// ------------------------------------------------------------------
// Mira: tiros e poderes sempre vão direto para um inimigo visível.
// O cursor (ou o analógico direito / a direção do personagem) só serve para
// desempatar qual inimigo escolher quando há vários.
export const AIM_RANGE = 12;
function computeAim(p) {
  // direção de preferência
  let pdx = Math.sin(p.facing);
  let pdz = Math.cos(p.facing);
  const st = Input.aimStick;
  if (G.lastInput === 'kb' && G.mouseWorld.ok) {
    const ax = G.mouseWorld.x - p.x;
    const az = G.mouseWorld.z - p.z;
    const l = Math.hypot(ax, az);
    if (l > 0.8) {
      pdx = ax / l;
      pdz = az / l;
    }
  } else if (G.lastInput === 'pad' && Math.hypot(st.x, st.y) > 0.3) {
    const w = screenToWorld(st.x, st.y);
    const l = Math.hypot(w.x, w.z);
    pdx = w.x / l;
    pdz = w.z / l;
  }
  // direção livre (cursor, analógico direito ou para onde anda), usada pelo Teleporte
  const mouse = G.lastInput === 'kb' && G.mouseWorld.ok;
  p.pref = { dx: pdx, dz: pdz, x: mouse ? G.mouseWorld.x : null, z: mouse ? G.mouseWorld.z : null };
  // alvo: o clicado, o que está sob o cursor, ou o melhor inimigo visível
  let t = (p.target && p.target.alive && p.target) || (G.lastInput === 'kb' && G.hoverEnemy && G.hoverEnemy.alive && G.hoverEnemy) || null;
  if (!t) t = assistTarget(p, pdx, pdz, -1);
  p.aimEnemy = t;
  if (t) {
    const ax = t.x - p.x;
    const az = t.z - p.z;
    const tl = Math.hypot(ax, az) || 1;
    p.aim.dx = ax / tl;
    p.aim.dz = az / tl;
    p.aimPoint.x = t.x;
    p.aimPoint.z = t.z;
  } else {
    p.aim.dx = pdx;
    p.aim.dz = pdz;
    if (G.lastInput === 'kb' && G.mouseWorld.ok) {
      p.aimPoint.x = G.mouseWorld.x;
      p.aimPoint.z = G.mouseWorld.z;
    } else {
      p.aimPoint.x = p.x + pdx * 6;
      p.aimPoint.z = p.z + pdz * 6;
    }
  }
}

function assistTarget(p, dx, dz, minDot) {
  let best = null;
  let bs = -Infinity;
  for (const e of G.enemies) {
    if (!e.alive || (e.inert && !e.T.prop) || e.invulnerable) continue;
    const ex = e.x - p.x;
    const ez = e.z - p.z;
    const d = Math.hypot(ex, ez);
    if (d > AIM_RANGE || d < 0.01) continue;
    const dot = (ex * dx + ez * dz) / d;
    if (dot < minDot) continue;
    // parede rachada: só quando não houver inimigo melhor. Alvo de evento (totem, sino...) bem na direção
    // apontada vale como inimigo; antes, com inimigos por perto, a mira nunca ia para ele no toque/controle
    const score = dot * 0.8 - d / 3 - (e.T.prop ? (e.aimed && dot > 0.92 ? 0 : 3) : 0);
    if (score > bs && lineOfSight(G.dungeon, p.x, p.z, e.x, e.z)) {
      bs = score;
      best = e;
    }
  }
  return best;
}

function setMoveTarget(p, x, z) {
  p.path = findPath(G.dungeon, p.x, p.z, x, z);
  p.target = null;
}

// quiet: segurando o botão de ataque com um poder nele, tenta de novo sem som de erro a cada quadro
function tryUseSkill(p, i, quiet = false) {
  const C = CLASSES[G.char.cls];
  const sk = C.skills[i];
  if (!sk || sk.passive || !(G.char.skills[i] > 0)) return;
  if (p.cds[i] > 0) {
    if (!quiet) sfx.deny();
    return;
  }
  const cost = skillCost(i);
  if (p.en < cost) {
    if (quiet) return;
    sfx.deny();
    toast(L('Energia insuficiente', 'Not enough energy'), 'warn', 'en');
    return;
  }
  computeAim(p);
  // runa do poder (runes.js): os golpes deste uso carregam a runa
  const rn = runeOf(i);
  const ok = withRune(rn || NO_RUNE, () => SKILL_FN[sk.id](p, G.char.skills[i]));
  if (ok === false) {
    if (!quiet) sfx.deny();
    return;
  }
  p.en -= cost;
  p.cds[i] = p.stats.legs.has('echo') && Math.random() < 0.25 ? 0.3 : skillCd(i);
  if (p.buffs.phase > 0 && (sk.id === 'warp' || sk.id === 'blink')) p.cds[i] = Math.min(p.cds[i], 0.35); // Superteleporte
  if (rn) runeCast(p, rn, i);
  // Gênese (6 primordiais): cada habilidade solta uma onda prismática
  if (p.stats.prims.size >= 6) primSkillWave();
  p.facing = Math.atan2(p.aim.dx, p.aim.dz);
  p.lockFace = 0.25;
  p.inCombat = 4;
}

function emptySlotWarn() {
  sfx.deny();
  toast(L('Espaço vazio: escolha um poder na árvore de habilidades (I).', 'Empty slot: pick a power in the skill tree (I).'), 'warn', 'slot');
}

// Rede de segurança: se o jogador terminar dentro de uma parede, volta ao chão mais próximo
function unstick(p) {
  const d = G.dungeon;
  if (isWalkable(d, p.x, p.z)) {
    p.safeX = p.x;
    p.safeZ = p.z;
    return;
  }
  if (p.safeX !== undefined && isWalkable(d, p.safeX, p.safeZ)) {
    p.x = p.safeX;
    p.z = p.safeZ;
    return;
  }
  const ci = Math.floor(p.x);
  const cj = Math.floor(p.z);
  for (let r = 1; r < 6; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++)
        if (isWalkable(d, ci + di + 0.5, cj + dj + 0.5)) {
          p.x = ci + di + 0.5;
          p.z = cj + dj + 0.5;
          return;
        }
  p.x = d.start.x;
  p.z = d.start.z;
}

export function updatePlayer(dt) {
  const p = G.player;
  if (!p.alive) {
    // queda
    const r = p.model.root;
    r.rotation.x = Math.min(Math.PI / 2, r.rotation.x + dt * 4);
    r.position.y = Math.max(-0.2, r.position.y - dt * 0.2);
    return;
  }
  const c = G.char;
  const C = CLASSES[c.cls];
  const s = p.stats;

  // temporizadores
  const cdt = dt * (p.buffs.chrono > 0 ? 2 : 1) * (p.buffs.surge > 0 ? 4 : 1); // Santuários de Cronos e Superpoderes
  for (let i = 0; i < p.cds.length; i++) p.cds[i] = Math.max(0, p.cds[i] - cdt);
  // esquiva perfeita (combat.js): quando o jogador ganhou uma invulnerabilidade (avanço, rolamento, salto, teleporte...)
  if (p.invuln > (p.invPrev || 0) + 0.02) {
    p.invT = G.t;
    p.invGrant = p.invuln;
  }
  p.invuln = Math.max(0, p.invuln - dt);
  p.invPrev = p.invuln;
  p.stimCd = Math.max(0, p.stimCd - dt);
  p.shieldCd = Math.max(0, p.shieldCd - dt);
  p.atkT -= dt;
  p.hurtT -= dt;
  p.inCombat = Math.max(0, (p.inCombat || 0) - dt);
  p.lockFace = Math.max(0, (p.lockFace || 0) - dt);
  for (const k in p.buffs) {
    p.buffs[k] -= dt;
    if (p.buffs[k] <= 0) delete p.buffs[k];
  }
  if (p.shield > 0) p.shield = Math.max(0, p.shield - dt * s.maxHp * 0.02);
  const oc = p.buffs.overclock > 0;

  // regeneração
  const regen = (s.hpRegen + (p.inCombat > 0 ? 0 : s.maxHp * 0.015)) * amod('regen') + (p.buffs.regen > 0 ? s.maxHp * 0.03 : 0);
  p.hp = Math.min(s.maxHp, p.hp + (regen + (p.buffs.mend > 0 ? s.maxHp * (p.mendRate || 0) : 0)) * dt);
  p.en = Math.min(s.maxEn, p.en + s.enRegen * dt);
  if (p.aura) updateAura(p, dt);

  // ---------- mouse: clique para mover / atacar ----------
  const mouse = Input.mouse;
  // perto do mercador/ferreiro/baú (sem inimigo perto) o {A} do controle abre ele em vez de atacar ou usar o poder do ⚔
  if (G.npcPad && G.npcNear && Input.held.primary) p.npcHold = true;
  if (!Input.held.primary) p.npcHold = false;
  let wantAttack = Input.held.primary && !p.npcHold;
  if (G.lastInput === 'kb' && G.mouseWorld.ok) {
    if (mouse.lmbPressed) {
      p.npcGo = null;
      if (G.hoverEnemy && G.hoverEnemy.alive) {
        p.target = G.hoverEnemy;
        p.path = null;
      } else if (G.hoverNpc && !mouse.shift) {
        // clicou no mercador/ferreiro/baú: abre se estiver perto, senão anda até ele e abre ao chegar
        const n = G.hoverNpc;
        if (G.npcNear === n) openNpc(n);
        else {
          const dx = p.x - n.x;
          const dz = p.z - n.z;
          const l = Math.hypot(dx, dz) || 1;
          setMoveTarget(p, n.x + (dx / l) * 1.1, n.z + (dz / l) * 1.1);
          p.npcGo = n;
          ringFx(n.x, n.z, 1, C.accent, 0.3, { from: 0.3 });
        }
      } else if (!mouse.shift) {
        setMoveTarget(p, G.mouseWorld.x, G.mouseWorld.z);
        p.pathT = 0.15;
        ringFx(G.mouseWorld.x, G.mouseWorld.z, 0.45, C.accent, 0.3, { from: 0.15 });
      }
    } else if (mouse.lmb && !p.target && !p.npcGo && !mouse.shift) {
      p.pathT -= dt;
      if (p.pathT <= 0) {
        p.pathT = 0.15;
        setMoveTarget(p, G.mouseWorld.x, G.mouseWorld.z);
      }
    }
    if (mouse.lmb && mouse.shift) {
      wantAttack = true;
      p.path = null;
      p.target = null;
    }
  }

  computeAim(p);

  // ---------- movimento ----------
  let vx = 0;
  let vz = 0;
  const mv = Input.move;
  const mag = Math.hypot(mv.x, mv.y);
  if (mag > 0.12) {
    p.path = null;
    p.target = null;
    p.npcGo = null;
    const w = screenToWorld(mv.x, mv.y);
    const l = Math.hypot(w.x, w.z);
    vx = (w.x / l) * Math.min(1, mag);
    vz = (w.z / l) * Math.min(1, mag);
  } else if (p.target) {
    const t = p.target;
    if (!t.alive) {
      p.target = null;
    } else {
      const d = Math.hypot(t.x - p.x, t.z - p.z);
      const range = C.melee ? C.range + t.r * 0.8 : C.range;
      const los = C.melee || lineOfSight(G.dungeon, p.x, p.z, t.x, t.z);
      if (d <= range && los) {
        wantAttack = true;
        p.path = null;
      } else {
        p.pathT -= dt;
        if (!p.path || p.pathT <= 0) {
          p.pathT = 0.3;
          p.path = findPath(G.dungeon, p.x, p.z, t.x, t.z);
          if (p.path && p.path.length) p.path[p.path.length - 1] = { x: t.x, z: t.z };
        }
      }
      if (!mouse.lmb && G.lastInput !== 'kb') p.target = null;
    }
  }
  if (!vx && !vz && p.path && p.path.length) {
    const wp = p.path[0];
    const dx = wp.x - p.x;
    const dz = wp.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.15) {
      p.path.shift();
      if (!p.path.length) p.path = null;
    } else {
      vx = dx / d;
      vz = dz / d;
    }
  }
  p.moveDir.x = vx;
  p.moveDir.z = vz;

  // ---------- ⚔ com outro poder ----------
  // o botão de ataque (Espaço/clique no inimigo, A no controle, botão grande no toque) pode ter um
  // poder no lugar do ataque básico; aí o ataque básico vai para um dos 7 botões e repete enquanto segura
  const atk = c.atk || 0;
  if (atk) {
    if (wantAttack) tryUseSkill(p, atk, !Input.pressed('primary'));
    const k0 = c.slots.indexOf(0);
    wantAttack = k0 >= 0 && !!Input.held['s' + (k0 + 1)];
  } else if (!(c.skills[0] > 0)) {
    // ataque básico devolvido e nada no ⚔: o botão está vazio
    if (Input.pressed('primary')) emptySlotWarn();
    wantAttack = false;
  }

  // ---------- ataque básico ----------
  // Lâmina: se o inimigo mirado estiver fora do alcance da espada, avança até ele
  if (wantAttack && (C.melee || C.range < 6) && p.aimEnemy && !vx && !vz && !p.dash && !p.leap) {
    const e = p.aimEnemy;
    const d = Math.hypot(e.x - p.x, e.z - p.z);
    if (d > C.range + e.r * 0.8 && d < 12) {
      vx = (e.x - p.x) / d;
      vz = (e.z - p.z) / d;
      p.moveDir.x = vx;
      p.moveDir.z = vz;
      wantAttack = false;
    }
  }
  // Colosso: a metralhadora acelera enquanto você segura o ataque
  if (C.spinUp) {
    if (wantAttack && !p.dash && !p.leap) p.spin = Math.min(1, (p.spin || 0) + dt / 1.5);
    else p.spin = Math.max(0, (p.spin || 0) - dt * 1.5);
  }
  if (wantAttack && p.atkT <= 0 && !p.dash && !p.leap) {
    const fm = formMods(p);
    p.atkT = 1 / (s.atkRate * (oc ? 1.5 : 1) * (C.spinUp ? 1 + 2 * p.spin : 1) * (fm && fm.rate ? fm.rate : 1) * (p.buffs.haste > 0 ? 1.3 : 1) * (p.buffs.blitz > 0 ? 1.4 : 1) * (p.buffs.avatar > 0 ? 1.3 : 1));
    const rn = runeOf(0);
    if (rn) {
      withRune(rn, () => SKILL_FN[C.skills[0].id](p, c.skills[0]));
      // ataque básico é rápido: o brilho no chão só de vez em quando
      if (Math.random() < 0.25) runeCast(p, rn, 0);
    } else withRune(NO_RUNE, () => SKILL_FN[C.skills[0].id](p, c.skills[0]));
    p.facing = Math.atan2(p.aim.dx, p.aim.dz);
    p.lockFace = 0.22;
    p.attackHold = 0.3;
  }
  p.attackHold = Math.max(0, (p.attackHold || 0) - dt);

  // ---------- habilidades ----------
  // 1–7 (X/Y/B/LB/RB/LT/RT no controle) usam os poderes colocados nos 7 espaços
  ['s1', 's2', 's3', 's4', 's5', 's6', 's7'].forEach((a, k) => {
    if (!Input.pressed(a)) return;
    const i = c.slots[k];
    if (i == null) return emptySlotWarn();
    if (i === 0) return; // ataque básico neste botão: dispara lá em cima, enquanto segura
    tryUseSkill(p, i);
  });
  if (Input.pressed('stim')) useStim();
  stimHint(p, c, dt);

  const fmv = formMods(p);
  let speed = s.speed * (oc ? 1.3 : 1) * (fmv ? fmv.speed : 1) * (p.buffs.haste > 0 ? 1.35 : 1) * (p.buffs.blitz > 0 ? 1.8 : 1) * (p.buffs.avatar > 0 ? 1.25 : 1);
  if (p.attackHold > 0) speed *= C.melee ? 0.45 : C.spinUp ? 0.55 : 0.8;
  if (p.whirl) speed *= 0.75;

  // ---------- salto (Jato Propulsor) ----------
  if (p.leap) {
    const lp = p.leap;
    lp.t += dt;
    const k = Math.min(1, lp.t / lp.dur);
    p.x = lp.sx + (lp.tx - lp.sx) * k;
    p.z = lp.sz + (lp.tz - lp.sz) * k;
    p.model.body.position.y = Math.sin(k * Math.PI) * 2.2;
    burst(p.x, 0.6 + Math.sin(k * Math.PI) * 2, p.z, lp.color, 2, 1.5, 0.08, 0.3, { grav: 2 });
    vx = vz = 0;
    p.path = null;
    if (k >= 1) {
      p.leap = null;
      p.model.body.position.y = 0;
      explosion(p.x, p.z, lp.radius || 2.3, lp.mult, { color: lp.color, burn: 0.5, knock: 5, act: true });
      if (lp.radius) G.shake = Math.max(G.shake, 0.45);
    }
  }

  // ---------- avanço / rolamento ----------
  if (p.dash) {
    const ds = p.dash;
    const step = ds.speed * dt;
    const ox = p.x;
    const oz = p.z;
    p.x += ds.dx * step;
    p.z += ds.dz * step;
    resolveCircle(G.dungeon, p);
    const moved = Math.hypot(p.x - ox, p.z - oz);
    if (ds.hit) {
      for (const e of enemiesInRadius(p.x, p.z, ds.radius)) {
        if (ds.hit.has(e)) continue;
        ds.hit.add(e);
        hitEnemy(e, ds.mult, { knock: 4, burn: ds.burn, stun: ds.stun, act: true });
      }
    }
    if (Math.random() < 0.6) ghostFx(p.model, ds.color);
    burst(p.x, 0.5, p.z, ds.color, 2, 1, 0.06, 0.3, { grav: 0 });
    ds.t -= dt;
    p.facing = Math.atan2(ds.dx, ds.dz);
    if (ds.t <= 0 || moved < step * 0.3) p.dash = null;
    vx = vz = 0;
    p.path = null;
  } else if (!p.leap) {
    // efeitos do piso do bioma
    const ge = groundEffect(G.dungeon, p.x, p.z);
    if (ge) speed *= ge.speed;
    // perto de evento de pisar em placas (Dança Neon, Piso de Luzes, Teclado...) anda devagar para dar para acertar
    const stepCap = eventStepZone(p.x, p.z);
    if (stepCap && speed > stepCap) speed = stepCap;
    // e na Dança das Cadeiras um pouco mais rápido, para ganhar dos robôs
    speed *= eventBoost(p.x, p.z);
    if (p.chillT > 0) {
      p.chillT -= dt;
      speed *= 0.55;
      if (Math.random() < dt * 10) burst(p.x, 1, p.z, 0x8ad8ff, 1, 1, 0.05, 0.4, { grav: -1 });
    }
    if (ge && ge.hurt) {
      p.sludgeT = (p.sludgeT || 0) - dt;
      if (p.sludgeT <= 0) {
        p.sludgeT = 0.5;
        damagePlayer((2 + G.floor * 0.8) * (ge.mult || 1), { tick: true });
      }
      if (Math.random() < dt * 8) burst(p.x, 0.2, p.z, ge.hurt, 1, 1, 0.05, 0.4, { grav: -1 });
    }
    // veneno (escorpiões)
    if (p.poisonT > 0) {
      p.poisonT -= dt;
      p.poisonTick = (p.poisonTick || 0) - dt;
      if (p.poisonTick <= 0) {
        p.poisonTick = 0.5;
        damagePlayer(1.5 + G.floor * 0.6, { tick: true });
      }
      if (Math.random() < dt * 10) burst(p.x, 1.2, p.z, 0x9dff3a, 1, 1, 0.05, 0.4, { grav: -2 });
    }
    // no gelo o movimento escorrega (inércia)
    const k = ge && ge.ice ? Math.min(1, dt * (ge.slide || 2.2)) : 1;
    p.ivx = (p.ivx || 0) + (vx * speed - (p.ivx || 0)) * k;
    p.ivz = (p.ivz || 0) + (vz * speed - (p.ivz || 0)) * k;
    const push = ge && ge.push ? ge.push : null;
    p.x += (p.ivx + p.kx + (push ? push.x : 0)) * dt;
    p.z += (p.ivz + p.kz + (push ? push.z : 0)) * dt;
  }
  const kd = Math.max(0, 1 - dt * 8);
  p.kx *= kd;
  p.kz *= kd;
  resolveCircle(G.dungeon, p);
  unstick(p);
  p.moving = Math.hypot(vx, vz) > 0.1;

  // ---------- turbilhão ----------
  if (p.whirl) {
    const w = p.whirl;
    w.t -= dt;
    w.tick -= dt;
    if (w.tick <= 0) {
      w.tick = 0.2;
      for (const e of enemiesInRadius(p.x, p.z, 2.6)) hitEnemy(e, w.mult, { knock: 1.5, energy: 1, act: true });
      ringFx(p.x, p.z, 2.6, C.accent, 0.22, { from: 1.8, opacity: 0.6 });
      sfx.slash();
    }
    burst(p.x + Math.cos(G.t * 25) * 1.6, 0.75, p.z + Math.sin(G.t * 25) * 1.6, C.accent, 1, 0.5, 0.07, 0.25, { grav: 0 });
    if (w.t <= 0) p.whirl = null;
  }

  // ---------- orientação ----------
  let want = p.facing;
  if (p.whirl) {
    p.facing += dt * 22;
  } else if (!p.dash) {
    if (p.lockFace > 0 || p.attackHold > 0) want = Math.atan2(p.aim.dx, p.aim.dz);
    else if (p.moving) want = Math.atan2(vx, vz);
    else if (G.lastInput === 'kb' && G.mouseWorld.ok && !C.melee) want = Math.atan2(p.aim.dx, p.aim.dz);
    let diff = want - p.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.facing += diff * Math.min(1, dt * 18);
  }

  // ---------- visual ----------
  const m = p.model;
  m.root.position.set(p.x, 0, p.z);
  m.root.rotation.y = p.facing;
  p.phase += dt * speed * 2.4 * (p.moving ? 1 : 0);
  animWalk(m, p.phase, p.moving);
  if (p.swing > 0) p.swing = Math.max(0, p.swing - dt * 6);
  if (c.cls === 'blade') {
    if (p.swing > 0) {
      const k = 1 - p.swing;
      m.armR.rotation.x = -2.4 + k * 3.2;
      m.armR.rotation.z = p.swingDir * (0.8 - k * 1.6);
      m.torso.rotation.y = p.swingDir * (0.5 - k);
    } else {
      m.armR.rotation.z *= 0.8;
      m.torso.rotation.y *= 0.8;
    }
  } else if (c.cls === 'gunner') {
    if (p.attackHold > 0 || p.swing > 0) {
      m.armR.rotation.x = -1.5 + (p.hand ? p.swing * 0.4 : 0);
      m.armL.rotation.x = -1.5 + (!p.hand ? p.swing * 0.4 : 0);
    }
    if (p.dash && p.dash.roll) m.body.rotation.x += dt * 25;
    else m.body.rotation.x = 0;
  } else if (c.cls === 'brawler') {
    if (p.swing > 0) {
      const arm = p.hand ? m.armR : m.armL;
      arm.rotation.x = -1.6 * p.swing;
      m.torso.rotation.y = (p.hand ? -0.4 : 0.4) * p.swing;
    } else m.torso.rotation.y *= 0.8;
  } else if (c.cls === 'lancer') {
    // estocada: braço vai pra frente e volta
    if (p.swing > 0) {
      m.armR.rotation.x = -1.55;
      m.armL.rotation.x = -0.9;
      m.weapon.position.y = -0.25 * Math.sin(p.swing * Math.PI);
      m.torso.rotation.y = -0.3 * p.swing;
    } else {
      m.armR.rotation.x += (-0.5 - m.armR.rotation.x) * 0.3;
      m.weapon.position.y = 0;
      m.torso.rotation.y *= 0.8;
    }
  } else if (c.cls === 'hunter') {
    if (p.attackHold > 0 || p.swing > 0) {
      m.armL.rotation.x = -1.5;
      m.armR.rotation.x = -1.35 + p.swing * 0.35;
    }
    if (p.dash && !p.dash.hit) m.body.rotation.x -= dt * 22;
    else m.body.rotation.x = 0;
  } else if (c.cls === 'pyro' || c.cls === 'frost' || c.cls === 'heavy' || c.cls === 'biohacker') {
    if (p.attackHold > 0 || p.swing > 0) {
      m.armR.rotation.x = -1.45;
      m.armL.rotation.x = -1.3;
    }
    if (m.barrels) m.barrels.rotation.z += dt * (4 + (p.spin || 0) * 40);
    if (m.flameTip) m.flameTip.visible = p.attackHold > 0;
  } else {
    m.deck.position.set(Math.cos(G.t * 2) * 0.55, 1.45 + Math.sin(G.t * 3) * 0.08, Math.sin(G.t * 2) * 0.55);
    m.deck.rotation.y += dt * 2;
    if (p.attackHold > 0) m.armR.rotation.x = -1.6;
  }
  // piscar quando invulnerável/ferido
  const flash = p.hurtT > 0 ? 0.8 : 0;
  for (const mt of m.mats) {
    if (flash) mt.emissive.setScalar(flash);
    else if (p.buffs.titan > 0 || p.buffs.guard > 0) mt.emissive.setRGB(0.25, 0.27, 0.32);
    else mt.emissive.setScalar(0);
  }
  m.root.visible = !(p.invuln > 0.5 && Math.floor(G.t * 20) % 2 === 0) || !!p.dash;
  p.light.intensity = 22 + (oc ? 12 : 0);

  // ---------- exploração ----------
  p.revealT -= dt;
  if (p.revealT <= 0) {
    p.revealT = 0.2;
    const newly = revealAround(G.dungeon, p.x, p.z, 8);
    if (newly.length) markMinimap(newly);
  }
}

export { clamp };

// ------------------------------------------------------------------
// Árvore de habilidades
// ------------------------------------------------------------------
export function skillReq(i) {
  return CLASSES[G.char.cls].skills[i].req || 1;
}

// Gasta 1 ponto: desbloqueia (nível 1) ou evolui a habilidade
export function spendPoint(i) {
  const c = G.char;
  if (c.skillPoints <= 0 || c.skills[i] >= MAX_RANK || c.level < skillReq(i)) return false;
  const wasLocked = !(c.skills[i] > 0);
  c.skills[i] = (c.skills[i] || 0) + 1;
  c.skillPoints--;
  // ao desbloquear, coloca no primeiro espaço livre (o ataque básico volta direto para o ⚔ se ele estiver vazio)
  if (wasLocked && !CLASSES[c.cls].skills[i].passive && !(i === 0 && !c.atk)) {
    const free = c.slots.indexOf(null);
    if (free >= 0) c.slots[free] = i;
  }
  return true;
}

// Devolve todos os pontos gastos num poder para reaplicar em outros, inclusive o nível 1 que o
// ataque básico e o primeiro poder ganham de graça. O poder volta a ficar bloqueado e sai do botão.
// Retorna quantos pontos voltaram.
export function refundSkill(i) {
  const c = G.char;
  const back = c.skills[i] || 0;
  if (back <= 0) return 0;
  c.skills[i] = 0;
  c.skillPoints += back;
  c.slots = c.slots.map((k) => (k === i ? null : k));
  // estava no ⚔: o ataque básico volta para ele (se ele também estiver bloqueado, o ⚔ fica vazio)
  if (c.atk === i) {
    c.atk = 0;
    c.slots = c.slots.map((k) => (k === 0 ? null : k));
  }
  refreshStats();
  return back;
}

// Coloca o poder i num botão: slot -1 é o ⚔ (botão de ataque), 0–6 são os 7 botões de poder.
// c.atk guarda o que está no ⚔ (0 = ataque básico) e ele nunca fica vazio. Se o poder já estava em
// outro botão, troca de lugar com o que estava no destino; o ataque básico não some da barra se houver espaço.
export function assignSlot(slot, i) {
  const c = G.char;
  if (!(c.skills[i] > 0)) return;
  if (CLASSES[c.cls].skills[i]?.passive) return;
  const atk = c.atk || 0;
  // ataque básico bloqueado: o ⚔ com 0 está vazio e não leva nada para outro botão
  const out = atk === 0 && !(c.skills[0] > 0) ? null : atk;
  // onde o poder está agora: -1 no ⚔, 0–6 num botão, null fora da barra
  // (antes o indexOf devolvia -1 também para "fora da barra" e o poder nunca ia para o ⚔)
  const k = c.slots.indexOf(i);
  const prev = atk === i ? -1 : k >= 0 ? k : null;
  if (prev === slot) return;
  if (slot < 0) {
    // para o ⚔: o que estava nele vai para o botão de onde o poder saiu (ou para um espaço livre)
    if (prev != null && prev >= 0) c.slots[prev] = out;
    else if (out != null && c.slots.includes(null)) c.slots[c.slots.indexOf(null)] = out;
    c.atk = i;
    return;
  }
  const old = c.slots[slot];
  if (i === 0 && atk === 0 && old == null) return; // o ⚔ nunca fica vazio
  c.slots[slot] = i;
  if (prev != null && prev >= 0) c.slots[prev] = old;
  else if (prev === -1 && atk === i) {
    // saiu do ⚔: o que estava no destino vai para ele (se o destino estava vazio, volta o ataque básico)
    c.atk = old ?? 0;
    if (old == null) c.slots = c.slots.map((k, j) => (k === 0 && j !== slot ? null : k));
  } else if (old === 0 && c.slots.includes(null)) c.slots[c.slots.indexOf(null)] = 0;
}
