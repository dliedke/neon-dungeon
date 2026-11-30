// Runas: pedras engastadas nos poderes da árvore (uma por poder ativo, inclusive o ataque básico).
// Cada runa muda o que os golpes daquele poder fazem: eco, raios, gelo, brasa, sangue, vazio, estilhaços, tempo.
// Contexto: enquanto o poder roda (tryUseSkill / ataque básico), runeCtx() é a runa dele; after(), os
// projéteis do jogador e o pouso dos lançados guardam o contexto, então golpes atrasados também contam.
// Os golpes automáticos (o.auto: míticos, gemas, aliados, poças) e os da própria runa não disparam runa.
// Save: c.runes = { tipo: [qtd por nível] } (bolsa), c.srune = { [índice do poder]: [tipo, nível] }.
import * as THREE from 'three';
import { G, gk } from './state.js';
import { rr, chance, pick, fmt } from './utils.js';
import { L } from './i18n.js';
import { burst, ringFx, particle, floatText, beamFx } from './fx.js';
import { sfx } from './audio.js';
import { damageEnemy, chainFrom, explosion, enemiesInRadius, capHeal, healPlayer, spawnProjectile, after, hitEnemy } from './combat.js';
import { spawnPickup } from './loot.js';
import { toast } from './ui.js';
import { achAdd, achMark } from './ach.js';
import { effFloor } from './run.js';
import { CLASSES } from './classes.js';

export const RUNE_TIERS = 5;
export const RUNE_ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const tv = (arr, t) => arr[Math.max(0, Math.min(arr.length - 1, t))];

// glifo de cada runa (viewBox 32, dentro de um hexágono)
const HEX = 'M16 2 L28 9 L28 23 L16 30 L4 23 L4 9 Z';
export const RUNES = {
  echo: {
    css: '#c08aff', hex: 0xc08aff, glyph: 'M11 9 L11 23 M11 9 L21 14 L11 19 M21 16 L21 24',
    name: L('Eco', 'Echo'), of: 'do Eco',
    k: [0.3, 0.38, 0.46, 0.55, 0.66],
    desc: (t) => L(`Cada golpe do poder ecoa 0,45s depois no mesmo inimigo com ${Math.round(tv(RUNES.echo.k, t) * 100)}% do dano.`, `Every hit of the power echoes 0.45s later on the same enemy for ${Math.round(tv(RUNES.echo.k, t) * 100)}% of the damage.`),
  },
  storm: {
    css: '#00f0ff', hex: 0x00f0ff, glyph: 'M18 6 L11 17 L17 17 L13 27 L22 14 L16 14 Z',
    name: L('Tempestade', 'Storm'), of: 'da Tempestade',
    ch: [0.2, 0.25, 0.3, 0.36, 0.45], n: [2, 3, 3, 4, 5],
    desc: (t) => L(`${Math.round(tv(RUNES.storm.ch, t) * 100)}% de chance por golpe de soltar um raio que pula para ${tv(RUNES.storm.n, t)} inimigos.`, `${Math.round(tv(RUNES.storm.ch, t) * 100)}% chance per hit to release lightning that jumps to ${tv(RUNES.storm.n, t)} enemies.`),
  },
  frost: {
    css: '#9fe8ff', hex: 0x9fe8ff, glyph: 'M16 6 L16 26 M7 11 L25 21 M25 11 L7 21',
    name: L('Geada', 'Frost'), of: 'da Geada',
    f: [0.8, 1, 1.2, 1.4, 1.7],
    desc: (t) => L(`Os golpes deixam o inimigo lento e cada 3º golpe no mesmo inimigo congela por ${tv(RUNES.frost.f, t).toFixed(1).replace('.', ',')}s (chefes só ficam lentos).`, `Hits slow the enemy and every 3rd hit on the same enemy freezes it for ${tv(RUNES.frost.f, t).toFixed(1)}s (bosses are only slowed).`),
  },
  ember: {
    css: '#ff7a1a', hex: 0xff7a1a, glyph: 'M16 6 C22 13 23 18 20 23 C18 26 14 26 12 23 C10 19 13 16 14 12 C15 15 17 16 17 16 C18 12 17 9 16 6 Z',
    name: L('Brasa', 'Ember'), of: 'da Brasa',
    b: [0.25, 0.35, 0.45, 0.6, 0.8], x: [0.6, 0.8, 1, 1.25, 1.6],
    desc: (t) => L(`Os golpes queimam o inimigo e quem morre pelo poder explode em chamas (${Math.round(tv(RUNES.ember.x, t) * 100)}% de dano em volta).`, `Hits set the enemy on fire, and anything killed by the power bursts into flames (${Math.round(tv(RUNES.ember.x, t) * 100)}% damage around it).`),
  },
  blood: {
    css: '#ff2b5a', hex: 0xff2b5a, glyph: 'M16 6 C21 13 23 17 23 20 C23 24 20 27 16 27 C12 27 9 24 9 20 C9 17 11 13 16 6 Z',
    name: L('Sangue', 'Blood'), of: 'do Sangue',
    h: [1.5, 2, 2.5, 3, 4],
    desc: (t) => L(`Recupera ${tv(RUNES.blood.h, t)}% do dano dos golpes do poder como vida (até 4% da vida por segundo).`, `Heals ${tv(RUNES.blood.h, t)}% of the power's hit damage as health (up to 4% of your health per second).`),
  },
  void: {
    css: '#8a3aff', hex: 0x8a3aff, glyph: 'M16 9 A7 7 0 1 1 15.9 9 M16 13 A3 3 0 1 1 15.9 13',
    name: L('Vazio', 'Void'), of: 'do Vazio',
    m: [0.25, 0.35, 0.45, 0.6, 0.8],
    desc: (t) => L(`Quem morre pelo poder abre uma singularidade por 1,8s que puxa os inimigos em volta e causa ${Math.round(tv(RUNES.void.m, t) * 100)}% de dano a cada 0,4s.`, `Anything killed by the power opens a singularity for 1.8s that pulls nearby enemies in and deals ${Math.round(tv(RUNES.void.m, t) * 100)}% damage every 0.4s.`),
  },
  shard: {
    css: '#ffd23d', hex: 0xffd23d, glyph: 'M16 5 L19 13 L27 16 L19 19 L16 27 L13 19 L5 16 L13 13 Z',
    name: L('Estilhaço', 'Shard'), of: 'do Estilhaço',
    ch: [0.25, 0.3, 0.35, 0.4, 0.5], m: [0.35, 0.45, 0.55, 0.65, 0.8],
    desc: (t) => L(`${Math.round(tv(RUNES.shard.ch, t) * 100)}% de chance por golpe de estourar 4 estilhaços de luz que atravessam inimigos (${Math.round(tv(RUNES.shard.m, t) * 100)}% de dano cada).`, `${Math.round(tv(RUNES.shard.ch, t) * 100)}% chance per hit to burst into 4 light shards that pierce enemies (${Math.round(tv(RUNES.shard.m, t) * 100)}% damage each).`),
  },
  chrono: {
    css: '#39ff88', hex: 0x39ff88, glyph: 'M16 7 A9 9 0 1 1 15.9 7 M16 11 L16 16 L20 19',
    name: L('Cronos', 'Chrono'), of: 'de Cronos',
    r: [0.04, 0.05, 0.06, 0.07, 0.08], e: [2, 2.5, 3, 3.5, 4],
    desc: (t) => L(`Cada inimigo atingido tira ${Math.round(tv(RUNES.chrono.r, t) * 100)}% da recarga do poder (até 40% por uso) e cada abate devolve ${tv(RUNES.chrono.e, t)} de energia.`, `Every enemy hit takes ${Math.round(tv(RUNES.chrono.r, t) * 100)}% off the power's cooldown (up to 40% per use) and every kill gives back ${tv(RUNES.chrono.e, t)} energy.`),
  },
};
export const RUNE_KEYS = Object.keys(RUNES);
export const runeName = (k, t) => `${L(`Runa ${RUNES[k].of}`, `${RUNES[k].name} Rune`)} ${RUNE_ROMAN[t]}`;
export const runeSvg = (k, t = 0) => `<svg viewBox="0 0 32 32" class="rune-svg" style="--rc:${RUNES[k].css}"><path d="${HEX}" fill="color-mix(in srgb, ${RUNES[k].css} ${14 + t * 6}%, #05050d)" stroke="${RUNES[k].css}" stroke-width="${1.6 + t * 0.25}"/><path d="${RUNES[k].glyph}" fill="none" stroke="${RUNES[k].css}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>${t ? `<text x="16" y="31.5" text-anchor="middle" font-size="7" font-weight="700" fill="#fff">${RUNE_ROMAN[t]}</text>` : ''}</svg>`;

// ------------------------------------------------------------------
// Save
// ------------------------------------------------------------------
export function sanitizeRunes(c) {
  if (!c.runes || typeof c.runes !== 'object') c.runes = {};
  for (const k of Object.keys(c.runes)) if (!RUNES[k] || !Array.isArray(c.runes[k])) delete c.runes[k];
  for (const k of Object.keys(c.runes)) {
    const a = c.runes[k];
    while (a.length < RUNE_TIERS) a.push(0);
    c.runes[k] = a.slice(0, RUNE_TIERS).map((v) => Math.max(0, v | 0));
  }
  if (!c.srune || typeof c.srune !== 'object') c.srune = {};
  const n = CLASSES[c.cls] ? CLASSES[c.cls].skills.length : 0;
  for (const i of Object.keys(c.srune)) {
    const v = c.srune[i];
    const sk = CLASSES[c.cls] && CLASSES[c.cls].skills[+i];
    if (!Array.isArray(v) || !RUNES[v[0]] || +i >= n || !sk || sk.passive) delete c.srune[i];
    else c.srune[i] = [v[0], Math.max(0, Math.min(RUNE_TIERS - 1, v[1] | 0))];
  }
}
export function addRune(c, k, t, n = 1) {
  if (!c.runes) c.runes = {};
  const a = (c.runes[k] = c.runes[k] || Array(RUNE_TIERS).fill(0));
  a[t] = (a[t] || 0) + n;
}
export const runeCount = (c) => RUNE_KEYS.reduce((s, k) => s + ((c.runes && c.runes[k]) || []).reduce((a, b) => a + b, 0), 0) + Object.keys(c.srune || {}).length;

export function runeOf(i) {
  const c = G.char;
  const v = c && c.srune && c.srune[i];
  return v ? { k: v[0], t: v[1], i, cdRed: 0, hits: 0 } : null;
}

// ------------------------------------------------------------------
// Contexto do poder que está rodando
// ------------------------------------------------------------------
// O contexto também marca "ação do jogador": sem runa no poder ele vale NO_RUNE (runeCtx() devolve null),
// e actCtx() diz se o golpe nasceu de um ataque/poder usado agora (ou atrasado com after/projétil/lançado).
// Alvos de evento (e.aimed) só contam golpes assim: os automáticos nunca mexem em nada dos eventos.
export const NO_RUNE = { k: null };
let RC = null;
export const runeCtx = () => (RC === NO_RUNE ? null : RC);
export const actCtx = () => RC; // contexto cru (guardar/restaurar); verdadeiro = ação do jogador
export function setRune(r) {
  const prev = RC;
  RC = r;
  return prev;
}
export function withRune(r, fn) {
  const prev = RC;
  RC = r;
  try {
    return fn();
  } finally {
    RC = prev;
  }
}

// o poder foi usado com runa: brilho no chão e recarga do Cronos acumulada durante o uso
export function runeCast(p, r, i) {
  if (!r) return;
  const R = RUNES[r.k];
  ringFx(p.x, p.z, 1.3 + r.t * 0.15, R.hex, 0.35, { from: 0.4 });
  if (Math.random() < 0.6) burst(p.x, 0.3, p.z, R.hex, 5 + r.t * 2, 2.5, 0.05, 0.45, { up: 1.5 });
  r.cast = true;
  if (r.k === 'chrono' && r.cdRed > 0 && i > 0) applyChrono(p, r, i);
}
function applyChrono(p, r, i) {
  if (!(p.cds[i] > 0)) return;
  const k = Math.min(0.4, r.cdRed);
  r.cdRed = 0;
  r.cdDone = (r.cdDone || 0) + k;
  p.cds[i] *= 1 - k;
}

// ------------------------------------------------------------------
// Efeitos nos golpes (chamado por hitEnemy com o dano que entrou)
// ------------------------------------------------------------------
const pend = []; // ecos agendados
export const RSTAT = {}; // golpes com runa por tipo (depuração: __dbg / testes)
export function runeHit(e, r, dealt, crit) {
  const R = RUNES[r.k];
  RSTAT[r.k] = (RSTAT[r.k] || 0) + 1;
  const t = r.t;
  const prev = setRune(null);
  try {
    // faíscas da cor da runa (no máximo a cada 0,15s por inimigo)
    if (G.t - (e.rnT ?? -9) > 0.15) {
      e.rnT = G.t;
      burst(e.x, e.height * 0.6, e.z, R.hex, 4 + t, 3, 0.05, 0.3);
    }
    const ready = (key, cd) => {
      const f = 'rn_' + key;
      if (G.t - (e[f] ?? -9) < cd) return false;
      e[f] = G.t;
      return true;
    };
    switch (r.k) {
      case 'echo': {
        if (!ready('echo', 0.25) || pend.length > 40) break;
        const amt = dealt * tv(R.k, t);
        pend.push({ e, amt, t: 0.45, crit });
        break;
      }
      case 'storm':
        if (ready('storm', 0.3) && chance(tv(R.ch, t))) {
          beamFx(e.x, e.height + 2.5, e.z, e.x, e.height * 0.6, e.z, 0x9ff8ff);
          chainFrom(e, tv(R.n, t), 0.45 + t * 0.1, 6, 0x66f6ff, true);
        }
        break;
      case 'frost': {
        if (!e.alive) break;
        e.slowT = Math.max(e.slowT || 0, e.boss ? 1 : 2);
        e.rnFrost = (e.rnFrost || 0) + 1;
        if (e.rnFrost >= 3 && ready('frost', 0.8)) {
          e.rnFrost = 0;
          if (!e.boss) {
            e.stun = Math.max(e.stun, tv(R.f, t) * (e.heavy ? 0.5 : 1));
            e.frozenT = e.stun;
          }
          burst(e.x, e.height * 0.5, e.z, 0xdff8ff, 14, 3.5, 0.07, 0.5, { up: 2 });
          ringFx(e.x, e.z, 1.2, 0x9fe8ff, 0.3);
          sfx.cryo();
        }
        break;
      }
      case 'ember': {
        if (!e.alive) break;
        const s = G.player.stats;
        const avg = ((s.wMin + s.wMax) / 2) * (1 + s.dmgPct / 100) * (s.dmgMul || 1);
        e.burnT = Math.max(e.burnT || 0, 3);
        e.burnKind = e.burnKind || 'fire';
        e.burnDps = Math.max(e.burnDps || 0, avg * tv(R.b, t));
        break;
      }
      case 'blood': {
        const p = G.player;
        const amt = capHeal('rune', (dealt * tv(R.h, t)) / 100, p.stats.maxHp * 0.04);
        if (amt > 0) healPlayer(amt, false);
        if (ready('blood', 0.2)) {
          const dx = p.x - e.x;
          const dz = p.z - e.z;
          const l = Math.hypot(dx, dz) || 1;
          for (let k = 0; k < 3; k++) particle(e.x + rr(-0.2, 0.2), e.height * 0.6, e.z + rr(-0.2, 0.2), (dx / l) * rr(5, 8), rr(1, 2.5), (dz / l) * rr(5, 8), 0xff2b5a, rr(0.07, 0.11), Math.min(0.6, l / 7), 0, 0);
        }
        break;
      }
      case 'shard':
        if (ready('shard', 0.5) && chance(tv(R.ch, t))) {
          const a0 = rr(0, Math.PI / 2);
          for (let k = 0; k < 4; k++) {
            const a = a0 + (k / 4) * Math.PI * 2;
            const sp = spawnProjectile({ from: 'player', rune: null, auto: true, noProc: true, x: e.x + Math.cos(a) * (e.r + 0.2), z: e.z + Math.sin(a) * (e.r + 0.2), dx: Math.cos(a), dz: Math.sin(a), speed: 16, life: 0.5, mult: tv(R.m, t), color: 0xffe066, size: 0.11, r: 0.22, pierce: 2 });
            sp.hit.add(e); // não acerta de novo quem estourou
          }
          burst(e.x, e.height * 0.6, e.z, 0xffe066, 10, 4, 0.06, 0.35);
          sfx.zap();
        }
        break;
      case 'chrono': {
        const p = G.player;
        if (r.i > 0) {
          if (r.cast) {
            // golpes depois do uso (projéteis, golpes atrasados): direto na recarga
            if ((r.cdDone || 0) < 0.4 && p.cds[r.i] > 0) {
              const k = Math.min(tv(R.r, t), 0.4 - (r.cdDone || 0));
              r.cdDone = (r.cdDone || 0) + k;
              p.cds[r.i] *= 1 - k;
            }
          } else r.cdRed += tv(R.r, t);
        } else if (ready('chrono', 0.5)) p.en = Math.min(p.stats.maxEn, p.en + tv(R.e, t) * 0.5);
        if (ready('chronofx', 0.4)) ringFx(e.x, e.z, 0.9, 0x39ff88, 0.25, { from: 0.2 });
        break;
      }
    }
    if (!e.alive) runeKill(e, r);
  } finally {
    setRune(prev);
  }
}

function runeKill(e, r) {
  const R = RUNES[r.k];
  const t = r.t;
  const x = e.x;
  const z = e.z;
  if (r.k === 'ember') {
    after(0.05, () => explosion(x, z, 2.6, tv(R.x, t), { color: 0xff7a1a, noProc: true, auto: true, small: true, knock: 2 }));
  } else if (r.k === 'void') {
    if (holes.length < 4) spawnHole(x, z, t);
  } else if (r.k === 'chrono') {
    const p = G.player;
    p.en = Math.min(p.stats.maxEn, p.en + tv(R.e, t));
    floatText(p.x, 2.1, p.z, '⏱', 'up');
  }
}

// ------------------------------------------------------------------
// Singularidade da runa do Vazio
// ------------------------------------------------------------------
const holes = [];
let holeGeo = null;
let ringGeo = null;
function spawnHole(x, z, t) {
  if (!holeGeo) {
    holeGeo = new THREE.SphereGeometry(0.45, 14, 10);
    ringGeo = new THREE.RingGeometry(0.94, 1, 40).rotateX(-Math.PI / 2);
  }
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const core = new THREE.Mesh(holeGeo, new THREE.MeshBasicMaterial({ color: 0x05000a }));
  core.position.y = 1;
  const halo = new THREE.Mesh(holeGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8a3aff).multiplyScalar(gk(2)), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.y = 1;
  halo.scale.setScalar(1.5);
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc08aff).multiplyScalar(gk(1.4)), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.position.y = 0.05;
  ring.scale.setScalar(4.5);
  g.add(core, halo, ring);
  G.world.add(g);
  holes.push({ x, z, t: 1.8, tick: 0.1, k: t, g, halo, ring });
  sfx.nova();
}

export function updateRunes(dt) {
  for (let i = pend.length - 1; i >= 0; i--) {
    const q = pend[i];
    q.t -= dt;
    if (q.t > 0) continue;
    pend.splice(i, 1);
    const e = q.e;
    if (!e.alive) continue;
    // eco: um golpe fantasma roxo no mesmo lugar
    damageEnemy(e, q.amt, q.crit, { quiet: true, kx: G.player.x, kz: G.player.z });
    burst(e.x, e.height * 0.6, e.z, 0xc08aff, 10, 3, 0.07, 0.4);
    ringFx(e.x, e.z, 0.9, 0xc08aff, 0.25, { from: 0.3 });
  }
  for (let i = holes.length - 1; i >= 0; i--) {
    const h = holes[i];
    h.t -= dt;
    h.tick -= dt;
    h.halo.scale.setScalar(1.4 + Math.sin(G.t * 12) * 0.2);
    h.ring.rotation.y += dt * 4;
    h.ring.scale.setScalar(4.5 * Math.max(0.2, h.t / 1.8));
    if (Math.random() < dt * 30) {
      const a = rr(0, Math.PI * 2);
      particle(h.x + Math.cos(a) * 3.5, rr(0.3, 1.6), h.z + Math.sin(a) * 3.5, -Math.cos(a) * 7, 0, -Math.sin(a) * 7, 0xb36bff, 0.08, 0.5, 0, 0);
    }
    for (const e of enemiesInRadius(h.x, h.z, 4.5)) {
      if (e.boss || e.static || e.T.big) continue;
      const dx = h.x - e.x;
      const dz = h.z - e.z;
      const l = Math.hypot(dx, dz) || 1;
      if (l > 0.6) {
        e.kx += (dx / l) * dt * 14 * (e.heavy ? 0.3 : 1);
        e.kz += (dz / l) * dt * 14 * (e.heavy ? 0.3 : 1);
      }
    }
    if (h.tick <= 0) {
      h.tick = 0.4;
      for (const e of enemiesInRadius(h.x, h.z, 2.6)) hitEnemy(e, tv(RUNES.void.m, h.k), { noProc: true, auto: true, quiet: true, rune: null, kx: h.x, kz: h.z });
    }
    if (h.t <= 0) {
      burst(h.x, 1, h.z, 0xb36bff, 24, 5, 0.07, 0.5);
      h.g.parent && h.g.parent.remove(h.g);
      holes.splice(i, 1);
    }
  }
}
// andar novo: some com o que estava em andamento
export function clearRunes() {
  pend.length = 0;
  for (const h of holes) h.g.parent && h.g.parent.remove(h.g);
  holes.length = 0;
  RC = null;
}

// ------------------------------------------------------------------
// Drops e bolsa
// ------------------------------------------------------------------
function dropTier(o) {
  const ef = effFloor();
  let t = ef < 15 ? 0 : ef < 32 ? 1 : ef < 60 ? 2 : ef < 110 ? 3 : 4;
  if ((o.boss || o.rift || o.beast) && chance(0.25)) t++;
  return Math.min(RUNE_TIERS - 1, t);
}
export function dropRunes(x, z, o) {
  const c = G.char;
  if (!c) return;
  // a primeira runa cai no primeiro chefe (para o jogador descobrir)
  const first = o.boss && !runeCount(c) && !c.runeSeen;
  const ch = first ? 1 : o.boss ? 0.55 : o.rift || o.beast || o.thief ? 0.35 : o.contract ? 0.25 : o.chest ? 0.12 : o.elite ? 0.06 : 0;
  if (!ch || !chance(ch)) return;
  spawnPickup('rune', x + rr(-0.3, 0.3), z + rr(-0.3, 0.3), { rk: pick(RUNE_KEYS), rt: dropTier(o) });
}
export function pickRune(c, pk) {
  addRune(c, pk.rk, pk.rt, 1);
  achAdd('runes');
  const R = RUNES[pk.rk];
  const p = G.player;
  burst(pk.x, 0.6, pk.z, R.hex, 18, 3, 0.07, 0.5, { grav: -2 });
  ringFx(p.x, p.z, 1.6, R.hex, 0.4);
  floatText(p.x, 2.2, p.z, '+ᚱ', 'info');
  sfx.rare();
  const tip = c.runeSeen ? '' : ` <small>${G.isTouch ? L('— engaste num poder: menu do personagem, aba Habilidades', '— socket it in a power: character menu, Skills tab') : L('— engaste num poder: árvore de habilidades (K), escolha o poder', '— socket it in a power: skill tree (K), pick the power')}</small>`;
  toast(`<span style="color:${R.css}">ᚱ ${runeName(pk.rk, pk.rt)}</span>${tip}`, 'myth');
  c.runeSeen = 1;
}

// fundir 3 iguais em 1 do nível seguinte
export const runeFuseCost = (t) => Math.round(250 * Math.pow(4, t));
export function fuseRune(c, k, t) {
  const a = c.runes && c.runes[k];
  if (!a || a[t] < 3 || t >= RUNE_TIERS - 1 || c.credits < runeFuseCost(t)) return false;
  c.credits -= runeFuseCost(t);
  a[t] -= 3;
  a[t + 1]++;
  if (t + 1 === RUNE_TIERS - 1) achMark('flags', 'runeV');
  return true;
}
export function socketRune(c, i, k, t) {
  const a = c.runes && c.runes[k];
  if (!a || !(a[t] > 0)) return false;
  unsocketRune(c, i);
  a[t]--;
  c.srune[i] = [k, t];
  achAdd('runeSockets');
  achMark('runeKinds', k);
  return true;
}
export function unsocketRune(c, i) {
  const v = c.srune && c.srune[i];
  if (!v) return false;
  addRune(c, v[0], v[1], 1);
  delete c.srune[i];
  return true;
}

// ------------------------------------------------------------------
// Caixa da runa no detalhe do poder (árvore de habilidades)
// ------------------------------------------------------------------
export function runeBoxHtml(c, i, pg) {
  const cur = c.srune && c.srune[i];
  let h = `<div class="rune-box"><div class="rb-title">ᚱ ${L('Runa do poder', 'Power rune')}</div>`;
  if (cur) {
    const R = RUNES[cur[0]];
    h += `<div class="rb-cur" style="--rc:${R.css}">${runeSvg(cur[0], cur[1])}<div><b>${runeName(cur[0], cur[1])}</b><span>${R.desc(cur[1])}</span></div><button class="btn small ghost" data-nav data-rune="off">${L('Remover', 'Remove')}</button></div>`;
  } else h += `<div class="rb-none">${L('Nenhuma runa engastada. Escolha uma da bolsa:', 'No rune socketed. Pick one from your pouch:')}</div>`;
  let opts = '';
  let fuse = '';
  for (const k of RUNE_KEYS) {
    const a = (c.runes && c.runes[k]) || [];
    for (let t = 0; t < RUNE_TIERS; t++) {
      if (!a[t]) continue;
      const R = RUNES[k];
      opts += `<button class="rb-opt" data-nav data-rune="put:${k}:${t}" style="--rc:${R.css}" title="${R.desc(t).replace(/"/g, '&quot;')}">${runeSvg(k, t)}<span>${R.name} ${RUNE_ROMAN[t]}</span><small>×${a[t]}</small></button>`;
      if (a[t] >= 3 && t < RUNE_TIERS - 1) fuse += `<button class="btn small" data-nav data-rune="fuse:${k}:${t}" ${c.credits < runeFuseCost(t) ? 'disabled' : ''}>${L('Fundir', 'Fuse')} 3× ${R.name} ${RUNE_ROMAN[t]} → ${RUNE_ROMAN[t + 1]} · ${fmt(runeFuseCost(t))}¢</button>`;
    }
  }
  if (opts) h += `<div class="rb-opts">${opts}</div>`;
  else if (!cur) h += `<div class="rb-hint">${L('Runas caem de chefes, fendas, feras, contratos, baús e elites.', 'Runes drop from bosses, rifts, beasts, contracts, chests and elites.')}</div>`;
  if (fuse) h += `<div class="rb-fuse">${fuse}</div>`;
  return h + '</div>';
}

// ação de um botão da caixa (ui.js chama e redesenha)
export function runeAction(c, i, act) {
  if (act === 'off') {
    if (!unsocketRune(c, i)) return false;
    sfx.click();
    return true;
  }
  const [kind, k, ts] = act.split(':');
  const t = +ts;
  if (kind === 'put') {
    if (!socketRune(c, i, k, t)) return false;
    sfx.gemSocket();
    const p = G.player;
    if (p) {
      ringFx(p.x, p.z, 2, RUNES[k].hex, 0.5);
      burst(p.x, 1, p.z, RUNES[k].hex, 24, 4, 0.07, 0.6, { up: 2 });
    }
    return true;
  }
  if (kind === 'fuse') {
    if (!fuseRune(c, k, t)) return false;
    sfx.gemFuse(t + 1);
    toast(`ᚱ <span style="color:${RUNES[k].css}">${runeName(k, t + 1)}</span>`, 'myth');
    return true;
  }
  return false;
}

// {RS} na árvore (controle): troca a runa do poder pela próxima da bolsa; depois da última, tira
export function cycleRune(c, i) {
  const sk = CLASSES[c.cls].skills[i];
  if (!sk || sk.passive || !(c.skills[i] > 0)) return false;
  const all = [];
  for (const k of RUNE_KEYS) for (let t = 0; t < RUNE_TIERS; t++) all.push([k, t]);
  const cur = c.srune && c.srune[i];
  const at = cur ? all.findIndex(([k, t]) => k === cur[0] && t === cur[1]) : -1;
  for (let j = at + 1; j < all.length; j++) {
    const [k, t] = all[j];
    if (c.runes && c.runes[k] && c.runes[k][t] > 0) return runeAction(c, i, `put:${k}:${t}`);
  }
  return cur ? runeAction(c, i, 'off') : false;
}
