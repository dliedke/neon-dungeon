// Mundo vivo: gangues rivais que brigam entre si e a Invasão (um Caçador que persegue o jogador pelo andar).
// As gangues são sorteadas com a semente do andar (rollGangs, numa etapa própria do buildFloor), então o andar
// salvo volta com as mesmas gangues. A Invasão é uma anomalia (ANOMALIES.invasion em run.js).
import * as THREE from 'three';
import { G, gk } from './state.js';
import { rr, chance, pick } from './utils.js';
import { L } from './i18n.js';
import { lineOfSight, flowDir, distFrom, isWalkable } from './dungeon.js';
import { damageEnemy, spawnProjectile } from './combat.js';
import { burst, floatText, ringFx } from './fx.js';
import { spawnEnemy, ETYPES } from './enemies.js';
import { toast, banner } from './ui.js';
import { sfx } from './audio.js';
import { achAdd } from './ach.js';
import { amod } from './run.js';
import { dropLoot } from './loot.js';

// ------------------------------------------------------------------
// Gangues
// ------------------------------------------------------------------
export const GANGS = [
  null,
  { name: L('Chacais Cromados', 'Chrome Jackals'), css: '#ff8a1a', color: 0xff8a1a, dot: '🟠' },
  { name: L('Víboras Neon', 'Neon Vipers'), css: '#3db8ff', color: 0x3db8ff, dot: '🔵' },
];
const GANG_CHANCE = 0.22; // andares com gangues sem a anomalia Guerra de Gangues
const ringGeo = new THREE.RingGeometry(0.82, 1, 24).rotateX(-Math.PI / 2);
let ringMats = null;
const ringMat = (k) => {
  if (!ringMats) ringMats = [0, 1, 2, 3].map((i) => new THREE.MeshBasicMaterial({ color: new THREE.Color(i === 3 ? 0xff2244 : i ? GANGS[i].color : 0xffffff).multiplyScalar(gk(1.5)), transparent: true, opacity: 0.8, depthWrite: false }));
  return ringMats[k];
};
function addRing(e, k, s = 1.3) {
  const m = new THREE.Mesh(ringGeo, ringMat(k));
  m.position.y = 0.04;
  // o modelo do elite já vem escalado: o anel acompanha o raio original
  m.scale.setScalar(e.T.r * s);
  e.model.root.add(m);
  return m;
}

// sorteio do andar (chamado com a semente de uma etapa só dele, antes de povoar)
export function rollGangs(floor, boss, final) {
  G.gangs = false;
  if (boss || final || floor < 3) return false;
  G.gangs = !!amod('gangs', false) || chance(GANG_CHANCE);
  return G.gangs;
}

// gangue de cada sala: xadrez de blocos de 14 m (salas vizinhas costumam ser de gangues diferentes)
export function roomGang(r) {
  return 1 + ((Math.floor(r.cx / 14) + Math.floor(r.cy / 14)) & 1);
}

// quem entra numa gangue: inimigos que lutam (fora chefes, feras, ladrão, médicos, objetos e o Caçador)
const gangable = (e) => e.alive && !e.boss && !e.inert && !e.decoy && !e.nest && !e.hunter && !e.T.big && e.type !== 'thief' && e.type !== 'pylon' && e.T.dmg > 0;
export function setGang(e, g, room) {
  if (!gangable(e)) return;
  e.gang = g;
  e.gangRoom = room;
  addRing(e, g);
}

// equilibra as gangues: se o xadrez deixou uma bem maior, salas inteiras da maior trocam de lado
export function balanceGangs() {
  if (!G.gangs) return;
  const list = G.enemies.filter((e) => e.gang);
  const n = [0, 0, 0];
  const rooms = new Map();
  for (const e of list) {
    n[e.gang]++;
    if (!rooms.has(e.gangRoom)) rooms.set(e.gangRoom, []);
    rooms.get(e.gangRoom).push(e);
  }
  const big = n[1] >= n[2] ? 1 : 2;
  for (const grp of rooms.values()) {
    if (n[big] - n[3 - big] <= list.length * 0.2) break;
    if (grp[0].gang !== big || grp.length * 2 > n[big] - n[3 - big]) continue;
    for (const e of grp) {
      e.gang = 3 - big;
      const ring = e.model.root.children.find((o) => o.geometry === ringGeo);
      if (ring) ring.material = ringMat(e.gang);
    }
    n[big] -= grp.length;
    n[3 - big] += grp.length;
  }
}

const isRanged = (T) => !!(T.proj || T.keep || T.spit);

// IA da briga: devolve true quando o inimigo está brigando com um rival (F recebe movimento e direção)
export function feud(e, edt, F) {
  const p = G.player;
  if (e.fuse !== undefined || e.stun > 0) return false;
  const pd = Math.hypot(p.x - e.x, p.z - e.z);
  // o jogador acabou de bater nele: o jogador vem primeiro
  if (e.pHitT != null && G.t - e.pHitT < 2.5 && pd < 8) {
    e.foe = null;
    return false;
  }
  let f = e.foe;
  if (f && (!f.alive || Math.hypot(f.x - e.x, f.z - e.z) > 12)) f = e.foe = null;
  e.fdT = (e.fdT ?? Math.random() * 0.4) - edt;
  if (e.fdT <= 0) {
    e.fdT = 0.4;
    const d = G.dungeon;
    if (!f) {
      const R = e.aggro ? 7 : 5.5;
      let best = R * R;
      for (const o of G.enemies) {
        if (!o.alive || !o.gang || o.gang === e.gang) continue;
        const d2 = (o.x - e.x) ** 2 + (o.z - e.z) ** 2;
        if (d2 < best && lineOfSight(d, e.x, e.z, o.x, o.z)) {
          best = d2;
          f = o;
        }
      }
      if (f) {
        e.foe = f;
        if (!f.foe || !f.foe.alive) f.foe = e;
        if (e.laser) e.laser.visible = false;
        e.aimT = 0;
        if (G.t - (e.cryT ?? -9) > 8) {
          e.cryT = G.t;
          floatText(e.x, e.height + 0.5, e.z, '⚔', 'hurt');
        }
        feudNotice();
      }
    } else if (!lineOfSight(d, e.x, e.z, f.x, f.z)) f = e.foe = null;
  }
  if (!f) return false;
  const fx = f.x - e.x;
  const fz = f.z - e.z;
  const fd = Math.hypot(fx, fz) || 1;
  // jogador colado e o rival longe: briga com o jogador
  if (e.aggro && p.alive && pd < 2.2 && fd > 3.5) return false;
  const T = e.T;
  const ranged = isRanged(T);
  const reach = ranged ? Math.min(T.range || 7, 7) : (T.range || 1) + e.r + f.r;
  F.fx = fx;
  F.fz = fz;
  F.mvx = 0;
  F.mvz = 0;
  if (fd > reach) {
    F.mvx = fx / fd;
    F.mvz = fz / fd;
  } else if (e.atkT <= 0) {
    e.atkT = (T.atkCd || 1.2) * e.atkCdMult * rr(0.9, 1.1);
    e.swing = 1;
    // dano relativo à vida do rival (não à do jogador): a briga dura o mesmo em qualquer andar e dificuldade
    const dmg = Math.min(f.maxHp * 0.35, f.maxHp * 0.07 * Math.min(2.2, Math.max(0.5, Math.sqrt(e.maxHp / f.maxHp))) * Math.min(2.5, Math.max(0.6, (T.atkCd || 1.2) / 1.2)));
    if (ranged) {
      const ux = fx / fd;
      const uz = fz / fd;
      spawnProjectile({ from: 'feud', gang: e.gang, src: e, x: e.x + ux * (e.r + 0.15), z: e.z + uz * (e.r + 0.15), dx: ux, dz: uz, speed: (T.proj && T.proj.speed) || 9, life: 1.3, dmg, color: GANGS[e.gang].color, size: 0.13, r: 0.2 });
      sfx.enemyShot();
    } else feudHit(e, f, dmg);
  }
  return true;
}

function feudHit(a, b, dmg) {
  if (!b.alive) return;
  damageEnemy(b, dmg, false, { quiet: true, feud: true, kx: a.x, kz: a.z, knock: 1.2 });
  burst(b.x, b.height * 0.6, b.z, GANGS[a.gang] ? GANGS[a.gang].color : 0xffffff, 5, 3, 0.05, 0.3);
  if (b.alive) {
    if (!b.foe || !b.foe.alive) b.foe = a;
    return;
  }
  achAdd('feudKills');
  if (G.t - lastKillTxt > 1.2) {
    lastKillTxt = G.t;
    floatText(b.x, b.height + 0.6, b.z, L('ABATIDO PELO RIVAL', 'RIVAL KILL'), 'info');
  }
}
let lastKillTxt = -9;

// tiro de um inimigo contra a gangue rival (combat.js chama a cada passo do projétil)
export function feudShot(pr, pos) {
  for (const e of G.enemies) {
    if (!e.alive || !e.gang || e.gang === pr.gang) continue;
    const r = pr.r + e.r;
    if ((e.x - pos.x) ** 2 + (e.z - pos.z) ** 2 < r * r) {
      pr.alive = false;
      feudHit(pr.src, e, pr.dmg);
      return;
    }
  }
}

// primeira briga vista: explica que dá para usar isso
let feudTold = false;
function feudNotice() {
  if (feudTold || !G.player) return;
  const p = G.player;
  feudTold = true;
  toast(L('⚔ As gangues estão brigando! Inimigos derrubados pelos rivais também contam para você (experiência e itens).', '⚔ The gangs are fighting! Enemies taken down by their rivals still count for you (experience and items).'), 'leg', 'feud');
  ringFx(p.x, p.z, 1.5, 0xff8a1a, 0.4);
}

function gangCounts() {
  let a = 0;
  let b = 0;
  for (const e of G.enemies) {
    if (!e.alive || !e.gang) continue;
    if (e.gang === 1) a++;
    else b++;
  }
  return [a, b];
}

// ------------------------------------------------------------------
// Invasão: um Caçador da corporação chega depois de um tempo e persegue o jogador pelo andar todo
// ------------------------------------------------------------------
const HUNTER_TYPES = [['brute', 1], ['ninja', 5], ['shield', 3], ['flamer', 6], ['datareaper', 11]];
const HUNTER_HP = 2.4;
const HUNTER_SPEED = 4.3; // abaixo da velocidade do jogador (5,2+): dá para fugir, mas ele não desiste

export function setupInvasion() {
  G.inv = amod('invasion', false) ? { t: rr(20, 30), e: null, dead: false, warned: false, lost: 0, chk: 1 } : null;
}

function hunterSpot(d, p, lo, hi) {
  const dist = distFrom(d, p.x, p.z);
  const opts = [];
  for (let k = 0; k < dist.length; k += 3) {
    const v = dist[k];
    if (v < lo || v > hi) continue;
    const x = (k % d.W) + 0.5;
    const z = Math.floor(k / d.W) + 0.5;
    if (isWalkable(d, x, z)) opts.push({ x, z });
  }
  if (!opts.length) return null;
  // de preferência fora da vista do jogador
  for (let k = 0; k < 12; k++) {
    const o = pick(opts);
    if (!lineOfSight(d, p.x, p.z, o.x, o.z)) return o;
  }
  return pick(opts);
}

function spawnHunter(I) {
  const d = G.dungeon;
  const p = G.player;
  const pt = hunterSpot(d, p, 22, 32) || hunterSpot(d, p, 12, 40);
  if (!pt) return;
  const types = HUNTER_TYPES.filter(([, f]) => G.floor >= f).map(([t]) => t);
  const type = pick(types);
  const e = spawnEnemy(type, pt.x, pt.z, { elite: true });
  e.hunter = true;
  e.hp = e.maxHp = e.maxHp * HUNTER_HP;
  e.dmg *= 1.1;
  e.speed = Math.min(HUNTER_SPEED, Math.max(3.4, e.speed));
  e.heavy = true;
  e.aggro = true;
  e.r *= 1.15;
  e.height *= 1.25;
  e.model.root.scale.multiplyScalar(1.25);
  e.bar.scale.setScalar(1.4);
  e.name = L(`☠ Caçador · ${ETYPES[type].name}`, `☠ Hunter · ${ETYPES[type].name}`);
  addRing(e, 3, 1.8);
  I.e = e;
  burst(pt.x, 1, pt.z, 0xff2244, 40, 6, 0.08, 0.7, { up: 2 });
  ringFx(pt.x, pt.z, 3, 0xff2244, 0.6);
  banner(L('INVASÃO!', 'INVASION!'), L('Um Caçador da corporação entrou no andar e está atrás de você', 'A corporate Hunter entered the floor and is coming for you'));
  sfx.alarm();
  sfx.roar();
}

function relocateHunter(I) {
  const e = I.e;
  const pt = hunterSpot(G.dungeon, G.player, 15, 22);
  if (!pt) return;
  burst(e.x, 1, e.z, 0xff2244, 20, 4, 0.07, 0.5);
  e.x = e.safeX = pt.x;
  e.z = e.safeZ = pt.z;
  burst(pt.x, 1, pt.z, 0xff2244, 30, 5, 0.07, 0.6, { up: 2 });
  ringFx(pt.x, pt.z, 2.5, 0xff2244, 0.5);
}

function updateInvasion(dt) {
  const I = G.inv;
  const p = G.player;
  if (!I || I.dead || !p || !p.alive) return;
  // evento de atenção rodando (G.evLock): o Caçador espera ele acabar para chegar
  if (G.evLock) return;
  if (!I.e) {
    I.t -= dt;
    if (I.t <= 8 && !I.warned) {
      I.warned = true;
      toast(L('☠ <b>Sinal hostil detectado.</b> Um Caçador está a caminho deste andar.', '☠ <b>Hostile signal detected.</b> A Hunter is on its way to this floor.'), 'warn', 'inv');
    }
    if (I.t <= 0) spawnHunter(I);
    return;
  }
  const e = I.e;
  if (!e.alive) return;
  e.aggro = true;
  // longe demais para o campo de fluxo (ou preso): encurta o caminho por um atalho da corporação
  I.chk -= dt;
  if (I.chk > 0) return;
  I.chk = 1;
  const far = Math.hypot(p.x - e.x, p.z - e.z) > 30 || !flowDir(G.dungeon, e.x, e.z);
  I.lost = far ? I.lost + 1 : 0;
  if (I.lost >= 4) {
    I.lost = 0;
    relocateHunter(I);
  }
}

// inimigo derrubado (run.js chama em runKill)
export function worldKill(e) {
  const I = G.inv;
  if (!e.hunter || !I || I.e !== e) return;
  I.dead = true;
  achAdd('hunters');
  dropLoot(e.x, e.z, { beast: true });
  banner(L('CAÇADOR ABATIDO!', 'HUNTER DOWN!'), L('A corporação vai pensar duas vezes antes de mandar outro', 'The corporation will think twice before sending another'));
  sfx.legendary();
  G.shake = Math.max(G.shake || 0, 0.5);
}

// retrato do andar (save): o Caçador volta (com a vida cheia) se ainda estava vivo
export function worldSnapshot() {
  const I = G.inv;
  if (!I) return null;
  return { dead: I.dead, t: I.e ? 4 : Math.max(4, Math.round(I.t)) };
}
export function worldRestore(s) {
  if (!s || !G.inv) return;
  G.inv.dead = !!s.dead;
  G.inv.t = s.t || 4;
  G.inv.warned = G.inv.t <= 8;
}

// ------------------------------------------------------------------
// Ganchos
// ------------------------------------------------------------------
export function announceWorld(floor) {
  if (!G.gangs) return;
  setTimeout(() => G.floor === floor && G.gangs && toast(L(`⚔ <b>Guerra de gangues</b>: os <b style="color:${GANGS[1].css}">${GANGS[1].name}</b> (anel laranja) e as <b style="color:${GANGS[2].css}">${GANGS[2].name}</b> (anel azul) disputam este andar. Quando se encontram, brigam: leve um bando até o outro.`, `⚔ <b>Gang war</b>: the <b style="color:${GANGS[1].css}">${GANGS[1].name}</b> (orange ring) and the <b style="color:${GANGS[2].css}">${GANGS[2].name}</b> (blue ring) fight over this floor. When they meet, they brawl: lead one pack into the other.`), 'leg', 'gangs'), 2600);
}

export function updateWorld(dt) {
  updateInvasion(dt);
}

// HUD do computador
export function worldHud() {
  let h = '';
  const I = G.inv;
  if (I && !I.dead) {
    const e = I.e;
    if (!e) h += `<div class="ri-con ri-inv">☠ ${L('Caçador chega em', 'Hunter arrives in')}<b> ${Math.max(0, Math.ceil(I.t))}s</b></div>`;
    else if (e.alive) h += `<div class="ri-con ri-inv">☠ ${L('Caçador', 'Hunter')}<b> ${Math.ceil((e.hp / e.maxHp) * 100)}% · ${Math.round(Math.hypot(e.x - G.player.x, e.z - G.player.z))}m</b></div>`;
  }
  if (G.gangs) {
    const [a, b] = gangCounts();
    if (a || b) h += `<div class="ri-con ri-gang">⚔ ${L('Gangues', 'Gangs')}<b> <span style="color:${GANGS[1].css}">${a}</span> × <span style="color:${GANGS[2].css}">${b}</span></b></div>`;
  }
  return h;
}

// HUD do celular (lista de missões de run.js)
export function worldMissions(out, px, pz) {
  const I = G.inv;
  if (I && !I.dead) {
    const e = I.e;
    if (!e) out.push({ id: 'inv', icon: '☠', css: '#ff2244', text: L('Caçador chega em', 'Hunter arrives in'), prog: `${Math.max(0, Math.ceil(I.t))}s`, d2: Infinity });
    else if (e.alive) out.push({ id: 'inv', icon: '☠', css: '#ff2244', text: L('Caçador', 'Hunter'), prog: `${Math.ceil((e.hp / e.maxHp) * 100)}%`, d2: (e.x - px) ** 2 + (e.z - pz) ** 2 });
  }
  if (G.gangs) {
    const [a, b] = gangCounts();
    if (a || b) out.push({ id: 'gang', icon: '⚔', css: '#ff8a1a', text: L('Gangues', 'Gangs'), prog: `${a} × ${b}`, d2: Infinity, quiet: true });
  }
}

// minimapa: o Caçador sempre aparece, pulsando
export function drawWorldMarks(ctx) {
  const I = G.inv;
  if (!I || I.dead || !I.e || !I.e.alive) return;
  const e = I.e;
  const k = 1.5 + Math.sin(G.t * 6) * 0.4;
  ctx.fillStyle = '#ff2244';
  ctx.fillRect(e.x - k, e.z - k, k * 2, k * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 0.4;
  ctx.strokeRect(e.x - k, e.z - k, k * 2, k * 2);
}
export function worldArrows(arrow) {
  const I = G.inv;
  if (I && !I.dead && I.e && I.e.alive) arrow(I.e.x, I.e.z, '#ff2244', 1.15);
}

