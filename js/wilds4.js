// Biomas selvagens, quinta leva: Boate Neon, Cassino Neon, Praia Neon, Ninho de Teias e Superfície Lunar.
// wilds3.js chama placeWild4 (e este chama o wilds5.js, a sexta leva) / buildWilds4 / updateWilds4 / wildGround4 / obstStyle4.
// Mesmas regras: o posicionamento usa só rr/ri/pick/chance (semente), o resto pode usar Math.random.
import * as THREE from 'three';
import { G, TILE, gk } from './state.js';
import { rr, ri, pick, chance } from './utils.js';
import { isWalkable, randomFloorInRoom } from './dungeon.js';
import { damagePlayer, damageEnemy, healPlayer } from './combat.js';
import { burst, ringFx, particle, floatText, telegraphFx, lineTelegraph } from './fx.js';
import { sfx } from './audio.js';
import { L } from './i18n.js';
import { glowMat, merged } from './models.js';
import { FEAT, featAt } from './biomes.js';
import { forDisc, blobs, spots, layer, layerHide, discGeo, ringGeo, lam, basic } from './wilds.js';
import { obstacles } from './wilds2.js';
import { spawnPickup } from './loot.js';
import { spawnEnemy } from './enemies.js';
import { placeWild5, wildGround5, buildWilds5, updateWilds5, obstStyle5 } from './wilds5.js';

export const WILD4_IDS = ['disco', 'casino', 'beach', 'web', 'moon'];
const TAU = Math.PI * 2;

// ------------------------------------------------------------------
// Efeito do piso
// ------------------------------------------------------------------
const GE = {
  dance: { speed: 1.06 },
  surf: { speed: 0.82, eSpeed: 0.7 },
  web: { speed: 0.6, eSpeed: 0.3 },
};
export function wildGround4(d, f) {
  switch (f) {
    case FEAT.DANCE:
      return GE.dance;
    case FEAT.SURF:
      return GE.surf;
    case FEAT.WEB:
      return GE.web;
  }
  return wildGround5(d, f);
}

// ------------------------------------------------------------------
// Posicionamento (estágio com semente)
// ------------------------------------------------------------------
// pista de dança: um retângulo no meio da sala
function danceFloors(d, h) {
  for (const r of h.rooms) {
    if (r.w < 6 || r.h < 6 || r.plaza || !chance(0.75)) continue;
    const w = Math.min(r.w - 2, ri(5, 8));
    const hh = Math.min(r.h - 2, ri(5, 8));
    const x0 = Math.floor(r.cx - w / 2);
    const y0 = Math.floor(r.cy - hh / 2);
    for (let j = y0; j < y0 + hh; j++) for (let i = x0; i < x0 + w; i++) if (!d.feat[j * d.W + i]) h.set(i, j, FEAT.DANCE);
  }
}
// ondas: cada sala grande ganha uma onda que atravessa pelo lado mais comprido
function waves(d, h) {
  for (const r of h.rooms) {
    if (r.w < 7 || r.h < 7 || !chance(0.6)) continue;
    const horiz = r.w >= r.h;
    d.props.push({
      type: 'wave', x: r.cx, z: r.cy, horiz, dir: chance(0.5) ? 1 : -1,
      a0: horiz ? r.x : r.y, a1: horiz ? r.x + r.w : r.y + r.h,
      s0: horiz ? r.y : r.x, s1: horiz ? r.y + r.h : r.x + r.w,
      st: 'idle', t: rr(3, 9), pos: 0,
    });
  }
}
export function placeWild4(d, theme, f, h) {
  const { rooms } = h;
  switch (f) {
    // ---- Boate Neon ----
    case 'dancefloor':
      danceFloors(d, h);
      break;
    case 'subwoofers':
      spots(d, h, rooms, 0.6, 1, 2, (pt) => d.props.push({ type: 'sub', x: pt.x, z: pt.z, st: 'idle', t: rr(2, 6) }));
      break;
    case 'discoballs':
      spots(d, h, rooms, 0.6, 1, 1, (pt) => d.props.push({ type: 'discoball', x: pt.x, z: pt.z, ph: rr(0, 6) }));
      break;
    case 'amps':
      obstacles(d, h, FEAT.AMP, 0.025, 40);
      break;
    // ---- Cassino Neon ----
    case 'roulettes':
      for (const r of rooms) {
        if (r.w < 7 || r.h < 7 || !chance(0.6)) continue;
        const pt = randomFloorInRoom(d, r, 3);
        if (h.nearKey(d, pt.x, pt.z, 5) || !isWalkable(d, pt.x, pt.z)) continue;
        d.props.push({ type: 'roulette', x: pt.x, z: pt.z, r: rr(2.1, 2.6), a: rr(0, 6), st: 'spin', t: rr(2, 5), win: 0, wins: 0 });
      }
      break;
    case 'dice':
      spots(d, h, rooms, 0.5, 1, 1, (pt) => d.props.push({ type: 'die', x: pt.x, z: pt.z, bx: pt.x, bz: pt.z, st: 'idle', t: rr(2, 5), vx: 0, vz: 0, len: 0 }));
      break;
    case 'chips':
      spots(d, h, rooms, 0.4, 1, 1, (pt) => d.props.push({ type: 'chips', x: pt.x, z: pt.z, got: false, ph: rr(0, 6) }));
      break;
    case 'slots':
      obstacles(d, h, FEAT.SLOTM, 0.02, 30);
      break;
    // ---- Praia Neon ----
    case 'shallows':
      blobs(d, h, FEAT.SURF, 0.6, 1, 2, 1.6, 3);
      break;
    case 'surfwaves':
      waves(d, h);
      break;
    case 'sandcastles':
      spots(d, h, rooms, 0.5, 1, 1, (pt) => d.props.push({ type: 'castle', x: pt.x, z: pt.z, broken: false, rot: rr(0, 6) }));
      break;
    case 'beachballs':
      spots(d, h, rooms, 0.55, 1, 1, (pt) => d.props.push({ type: 'bchball', x: pt.x, z: pt.z, bx: pt.x, bz: pt.z, vx: 0, vz: 0, cd: 0, hop: 0 }));
      break;
    case 'palms':
      obstacles(d, h, FEAT.PALM, 0.03, 50);
      break;
    // ---- Ninho de Teias ----
    case 'webs':
      blobs(d, h, FEAT.WEB, 0.75, 1, 3, 1.3, 2.6);
      break;
    case 'cocoons':
      spots(d, h, rooms, 0.7, 1, 2, (pt) => d.props.push({ type: 'cocoon', x: pt.x, z: pt.z, open: false, prize: chance(0.65), rot: rr(0, 6) }));
      break;
    case 'droppers':
      spots(d, h, rooms, 0.6, 1, 2, (pt) => d.props.push({ type: 'dropper', x: pt.x, z: pt.z, st: 'idle', t: 0, n: ri(1, 2) }));
      break;
    case 'silk':
      obstacles(d, h, FEAT.SILK, 0.03, 50);
      break;
    // ---- Superfície Lunar ----
    case 'lowgrav':
      d.lowGrav = true;
      d.stars = true; // estrelas debaixo das crateras de vácuo
      break;
    case 'moonjumps':
      spots(d, h, rooms, 0.65, 1, 2, (pt) => d.props.push({ type: 'mcrater', x: Math.floor(pt.x) + 0.5, z: Math.floor(pt.z) + 0.5, cd: 0 }));
      break;
    case 'meteors':
      d.meteor = { t: rr(4, 7) };
      break;
    case 'moonrocks':
      obstacles(d, h, FEAT.MOONROCK, 0.035, 60);
      break;
    default:
      placeWild5(d, theme, f, h);
  }
}

// ------------------------------------------------------------------
// Obstáculos (instanciados): kind -> estilo
// ------------------------------------------------------------------
export const obstStyle4 = (kind) => ({ [FEAT.AMP]: 'amp', [FEAT.SLOTM]: 'slotm', [FEAT.PALM]: 'palm', [FEAT.SILK]: 'silk', [FEAT.MOONROCK]: 'moonrock' })[kind] || obstStyle5(kind);
export const OBST_STYLES4 = {
  amp: () => [
    [merged('w4_am0', (b) => {
      b(1.0, 0.9, 0.8, 0, 0.45, 0);
      b(0.9, 0.8, 0.75, 0.05, 1.3, -0.02, 0, 0.15, 0);
    }), lam(0x1a1a22, 0x060608)],
    [merged('w4_am1', (b, a) => {
      a(new THREE.TorusGeometry(0.26, 0.05, 6, 16), 0, 0.45, 0.41);
      a(new THREE.TorusGeometry(0.22, 0.05, 6, 16), 0.11, 1.3, 0.36, 0, 0.15, 0);
    }), 'glow:0xff2bd6'],
  ],
  slotm: () => [
    [merged('w4_sm0', (b, a) => {
      b(0.9, 1.7, 0.7, 0, 0.85, 0);
      a(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 5), 0.52, 1.25, 0);
    }), lam(0x8a1a2a, 0x200408)],
    [merged('w4_sm1', (b) => {
      b(0.62, 0.36, 0.04, 0, 1.25, 0.36);
      b(0.7, 0.08, 0.04, 0, 1.62, 0.36);
    }), 'glow:0xffd23d'],
    [merged('w4_sm2', (b, a) => a(new THREE.SphereGeometry(0.09, 6, 4), 0.52, 1.58, 0)), 'glow:0xff3355'],
  ],
  palm: () => [
    [merged('w4_pa0', (b, a) => {
      for (let k = 0; k < 6; k++) a(new THREE.CylinderGeometry(0.13 - k * 0.01, 0.16 - k * 0.01, 0.5, 7), k * k * 0.012, 0.25 + k * 0.48, 0, 0, 0, -k * 0.05);
    }), lam(0x8a6a44, 0x140e06)],
    [merged('w4_pa1', (b, a) => {
      for (let k = 0; k < 6; k++) {
        const an = (k / 6) * TAU;
        a(new THREE.ConeGeometry(0.22, 1.6, 4), 0.3 + Math.cos(an) * 0.6, 2.85, Math.sin(an) * 0.6, Math.sin(an) * 1.2, 0, -Math.cos(an) * 1.2, 1, 1, 0.3);
      }
    }), lam(0x2a9a4a, 0x062010)],
    [merged('w4_pa2', (b, a) => {
      for (let k = 0; k < 3; k++) a(new THREE.SphereGeometry(0.11, 6, 4), 0.3 + Math.cos(k * 2.1) * 0.16, 2.78, Math.sin(k * 2.1) * 0.16);
    }), 'glow:0xffb35a'],
  ],
  silk: () => [
    [merged('w4_sk0', (b, a) => {
      a(new THREE.ConeGeometry(0.42, 2.2, 7), 0, 1.1, 0);
      a(new THREE.ConeGeometry(0.22, 1.1, 6), 0.38, 0.55, 0.12, 0, 0, -0.25);
    }), lam(0x3a3a34, 0x0a0a08)],
    [merged('w4_sk1', (b, a) => {
      for (let k = 0; k < 4; k++) a(new THREE.TorusGeometry(0.34 - k * 0.06, 0.025, 4, 12), 0, 0.35 + k * 0.42, 0, Math.PI / 2 + (k % 2 ? 0.3 : -0.3), 0, 0);
    }), lam(0xe8e8f0, 0x2a2a30)],
    [merged('w4_sk2', (b, a) => {
      for (let k = 0; k < 4; k++) a(new THREE.SphereGeometry(0.08, 6, 4), Math.cos(k * 1.7) * 0.4, 0.1, Math.sin(k * 1.7) * 0.4);
    }), 'glow:0xb8ff5a'],
  ],
  moonrock: () => [
    [merged('w4_mr0', (b, a) => {
      a(new THREE.DodecahedronGeometry(0.62, 0), 0, 0.35, 0, 0, 0, 0, 1, 0.65, 1);
      a(new THREE.DodecahedronGeometry(0.32, 0), 0.5, 0.2, -0.3);
    }), lam(0x7a7a84, 0x101014)],
    [merged('w4_mr1', (b, a) => {
      a(new THREE.OctahedronGeometry(0.14, 0), -0.25, 0.72, 0.15);
      a(new THREE.OctahedronGeometry(0.1, 0), 0.55, 0.42, -0.3);
    }), 'glow:0x8ad8ff'],
  ],
};

// ------------------------------------------------------------------
// Construção (visual)
// ------------------------------------------------------------------
// textura de teia (desenhada uma vez)
let webTex = null;
function webTexture() {
  if (webTex) return webTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineWidth = 1.2;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    g.beginPath();
    g.moveTo(32, 32);
    g.lineTo(32 + Math.cos(a) * 46, 32 + Math.sin(a) * 46);
    g.stroke();
  }
  for (let r = 6; r < 46; r += 8) {
    g.beginPath();
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * TAU;
      if (k) g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
      else g.moveTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
    }
    g.stroke();
  }
  webTex = new THREE.CanvasTexture(c);
  return webTex;
}
const DANCE_COLS = [0xff2bd6, 0x3dffe0, 0xffd23d, 0x8a5aff].map((c) => new THREE.Color(c));
const DANCE_OFF = new THREE.Color(0x140a22);
// ladrilho aceso da pista em cada batida (muda o desenho a cada 8 batidas)
function danceLit(i, j, beat) {
  const pat = Math.floor(beat / 8) % 3;
  if (pat === 0) return (i + j + beat) % 3 === 0;
  if (pat === 1) return (i + j + beat) % 2 === 0;
  return (i * 7 + j * 13 + beat * 5) % 5 === 0;
}
function wedgeGeo(key, n, off) {
  return merged(key, (b, a) => {
    for (let k = off; k < n; k += 2) a(new THREE.CircleGeometry(1, 3, (k / n) * TAU, TAU / n).rotateX(-Math.PI / 2), 0, 0.1, 0);
  });
}

export function buildWilds4(d, theme, group, B, W) {
  buildWilds5(d, theme, group, B, W);
  const add = (Lr) => {
    if (Lr) group.add(Lr.im);
    return Lr;
  };
  W.dance = add(layer(d, FEAT.DANCE, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(gk(1.3)), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }), 0.024));
  if (W.dance) {
    W.dance.beat = -1;
    for (const n of W.dance.idx.values()) W.dance.im.setColorAt(n, DANCE_OFF);
  }
  W.surf = add(layer(d, FEAT.SURF, basic(0x3dd8ff, 1.1, 0.42, true), 0.024));
  W.web = add(layer(d, FEAT.WEB, new THREE.MeshBasicMaterial({ map: webTexture(), color: new THREE.Color(0xe8f0e0).multiplyScalar(gk(1.1)), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }), 0.026));
  // meteoros: poucos reaproveitados
  if (d.meteor) {
    W.mets = [];
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), glowMat(0xff8a3d, 2.6));
      m.visible = false;
      group.add(m);
      W.mets.push(m);
    }
    d.meteors = [];
  }

  for (const p of d.props) {
    const g = p.group;
    if (!g) continue;
    switch (p.type) {
      case 'sub': {
        const box = new THREE.Mesh(merged('w4_sub0', (b) => b(1.1, 1.3, 1.1, 0, 0.65, 0)), lam(0x1a1a24, 0x06060a));
        const cone = new THREE.Mesh(merged('w4_sub1', (b, a) => {
          for (let k = 0; k < 4; k++) {
            const an = (k / 4) * TAU;
            a(new THREE.TorusGeometry(0.32, 0.06, 6, 16), Math.sin(an) * 0.56, 0.7, Math.cos(an) * 0.56, 0, an, 0);
          }
        }), glowMat(0xff2bd6, 1.6));
        const pad = new THREE.Mesh(ringGeo, basic(0xff2bd6, 1.4, 0.25, true));
        pad.scale.setScalar(3.2);
        pad.position.y = 0.03;
        g.add(box, cone, pad);
        p.cone = cone;
        p.pad = pad;
        break;
      }
      case 'discoball': {
        const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshLambertMaterial({ color: 0xd8d8e8, emissive: new THREE.Color(0x3a3a4a), flatShading: true }));
        ball.position.y = 3.4;
        const str = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.6, 4), lam(0x8a8a9a, 0x101014));
        str.position.y = 5.1;
        const spots = new THREE.Group();
        for (let k = 0; k < 7; k++) {
          const s = new THREE.Mesh(discGeo, basic(DANCE_COLS[k % 4].getHex(), 1.6, 0.4, true));
          const a = (k / 7) * TAU;
          s.scale.setScalar(0.32);
          s.position.set(Math.cos(a) * (1 + (k % 3) * 0.5), 0.035, Math.sin(a) * (1 + (k % 3) * 0.5));
          spots.add(s);
        }
        g.add(ball, str, spots);
        p.ball = ball;
        p.spots = spots;
        break;
      }
      case 'roulette': {
        const spin = new THREE.Group();
        spin.add(new THREE.Mesh(wedgeGeo('w4_rl0', 8, 0), lam(0xc81a2a, 0x2a0408)));
        spin.add(new THREE.Mesh(wedgeGeo('w4_rl1', 8, 1), lam(0x141418, 0x040406)));
        const hub = new THREE.Mesh(merged('w4_rlh', (b, a) => {
          a(new THREE.CylinderGeometry(0.16, 0.22, 0.25, 10), 0, 0.2, 0);
          a(new THREE.ConeGeometry(0.08, 0.3, 6), 0, 0.45, 0);
          for (let k = 0; k < 4; k++) b(0.5, 0.04, 0.04, Math.cos((k / 4) * TAU) * 0.2, 0.36, Math.sin((k / 4) * TAU) * 0.2, 0, (k / 4) * TAU, 0);
        }), lam(0xd8b050, 0x2a1e08));
        hub.scale.setScalar(1 / p.r);
        spin.add(hub);
        spin.scale.setScalar(p.r);
        const rim = new THREE.Mesh(ringGeo, basic(0xffd23d, 1.8, 0.8, true));
        rim.scale.setScalar(p.r + 0.08);
        rim.position.y = 0.12;
        const hi = new THREE.Mesh(new THREE.CircleGeometry(1, 6, -Math.PI / 8, Math.PI / 4).rotateX(-Math.PI / 2), basic(0xffd23d, 2.2, 0.6, true));
        hi.scale.setScalar(p.r);
        hi.position.y = 0.13;
        hi.visible = false;
        g.add(spin, rim, hi);
        p.spin = spin;
        p.hi = hi;
        break;
      }
      case 'die': {
        const cube = new THREE.Group();
        cube.add(new THREE.Mesh(merged('w4_die0', (b) => b(1.2, 1.2, 1.2, 0, 0, 0)), lam(0xf4f0e8, 0x2a2824)));
        cube.add(new THREE.Mesh(merged('w4_die1', (b) => {
          // pintas nas seis faces (1 a 6)
          const P = [[[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];
          const F = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
          P.forEach((dots, fi) => {
            const [nx, ny, nz] = F[fi];
            for (const [u, v] of dots) {
              const s = 0.3;
              if (nz) b(0.16, 0.16, 0.03, u * s, v * s, nz * 0.6);
              else if (nx) b(0.03, 0.16, 0.16, nx * 0.6, v * s, u * s);
              else b(0.16, 0.03, 0.16, u * s, ny * 0.6, v * s);
            }
          });
        }), glowMat(0xff3355, 1.8)));
        cube.position.y = 0.6;
        g.add(cube);
        p.cube = cube;
        break;
      }
      case 'chips': {
        const st = new THREE.Mesh(merged('w4_ch0', (b, a) => {
          for (let k = 0; k < 3; k++) for (let n = 0; n < 4 + k; n++) a(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), (k - 1) * 0.36, 0.04 + n * 0.07, (k % 2) * 0.2);
        }), glowMat(0xffd23d, 1.5));
        const halo = new THREE.Mesh(discGeo, basic(0xffd23d, 1.2, 0.25, true));
        halo.scale.setScalar(0.8);
        halo.position.y = 0.03;
        g.add(st, halo);
        p.mesh = st;
        break;
      }
      case 'wave': {
        const len = p.s1 - p.s0;
        const foam = new THREE.Mesh(merged('w4_foam', (b, a) => {
          a(new THREE.CylinderGeometry(0.45, 0.45, 1, 10, 1, false, 0, Math.PI), 0, 0, 0, 0, 0, Math.PI / 2);
        }), basic(0xbff6ff, 1.3, 0.55, true));
        foam.scale.set(1, len, 1);
        foam.rotation.set(0, p.horiz ? 0 : Math.PI / 2, 0);
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), basic(0x3dd8ff, 1.2, 0.3, true));
        sheet.scale.set(p.horiz ? 2.4 : len, 1, p.horiz ? len : 2.4);
        const w = new THREE.Group();
        w.add(foam, sheet);
        foam.position.y = 0.1;
        sheet.position.y = 0.03;
        w.visible = false;
        g.add(w);
        p.mesh = w;
        break;
      }
      case 'castle': {
        const c = new THREE.Mesh(merged('w4_cs0', (b, a) => {
          b(1.1, 0.4, 1.1, 0, 0.2, 0);
          for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
            a(new THREE.CylinderGeometry(0.16, 0.2, 0.75, 7), x, 0.55, z);
            a(new THREE.ConeGeometry(0.19, 0.3, 7), x, 1.07, z);
          }
          a(new THREE.CylinderGeometry(0.24, 0.3, 1.0, 8), 0, 0.8, 0);
        }), lam(0xe0c890, 0x2a2010));
        const flag = new THREE.Mesh(merged('w4_cs1', (b) => {
          b(0.02, 0.5, 0.02, 0, 1.55, 0);
          b(0.22, 0.14, 0.02, 0.11, 1.72, 0);
        }), glowMat(0xff3355, 1.8));
        c.rotation.y = p.rot;
        g.add(c, flag);
        p.mesh = c;
        p.flag = flag;
        break;
      }
      case 'bchball': {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 9), lam(0xffffff, 0x2a2a2a));
        const str = new THREE.Mesh(merged('w4_bb1', (b, a) => {
          for (let k = 0; k < 3; k++) a(new THREE.TorusGeometry(0.505, 0.07, 4, 18), 0, 0, 0, 0, (k / 3) * Math.PI, 0);
        }), glowMat(0xff3355, 1.4));
        const s = new THREE.Group();
        s.add(ball, str);
        s.position.y = 0.5;
        g.add(s);
        p.mesh = s;
        break;
      }
      case 'cocoon': {
        const c = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), lam(0xe8e8e0, 0x1a1a18));
        c.scale.set(1, 1.6, 1);
        c.position.y = 0.7;
        const v = new THREE.Mesh(merged('w4_co1', (b, a) => {
          for (let k = 0; k < 3; k++) a(new THREE.TorusGeometry(0.43, 0.025, 4, 14), 0, 0.45 + k * 0.25, 0, Math.PI / 2 + (k - 1) * 0.3, 0, 0);
        }), glowMat(0xb8ff5a, 1.6));
        const str = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3, 4), lam(0xe8e8f0, 0x2a2a30));
        str.position.y = 2.6;
        g.add(c, v, str);
        g.rotation.y = p.rot;
        p.mesh = c;
        p.veins = v;
        break;
      }
      case 'dropper': {
        const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 4), basic(0xffffff, 1.2, 0.6, true));
        const spider = new THREE.Group();
        spider.add(new THREE.Mesh(merged('w4_sp0', (b, a) => {
          a(new THREE.SphereGeometry(0.28, 8, 6), 0, 0, -0.1);
          a(new THREE.SphereGeometry(0.18, 8, 6), 0, 0, 0.22);
          for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) b(0.5, 0.04, 0.04, sx * 0.32, -0.08, -0.2 + k * 0.14, 0, sx * (k - 1.5) * 0.25, sx * -0.5);
        }), lam(0x1a1a14, 0x060604)));
        spider.add(new THREE.Mesh(merged('w4_sp1', (b, a) => {
          for (const sx of [-1, 1]) a(new THREE.SphereGeometry(0.04, 5, 4), sx * 0.07, 0.06, 0.38);
          b(0.12, 0.02, 0.2, 0, 0.27, -0.12);
        }), glowMat(0xb8ff5a, 2.4)));
        g.add(thread, spider);
        p.thread = thread;
        p.spider = spider;
        p.y = 4.6;
        break;
      }
      case 'mcrater': {
        const rim = new THREE.Mesh(merged('w4_mc0', (b, a) => a(new THREE.TorusGeometry(1.05, 0.22, 6, 20), 0, 0.04, 0, Math.PI / 2, 0, 0, 1, 1, 0.45)), lam(0x7a7a84, 0x101014));
        const hole = new THREE.Mesh(discGeo, basic(0x1a1a24, 1, 0.6, false));
        hole.scale.setScalar(0.95);
        hole.position.y = 0.02;
        const glow = new THREE.Mesh(ringGeo, basic(0x8ad8ff, 1.6, 0.5, true));
        glow.scale.setScalar(0.7);
        glow.position.y = 0.03;
        g.add(rim, hole, glow);
        p.glow = glow;
        break;
      }
    }
  }
}

// ------------------------------------------------------------------
// Atualização
// ------------------------------------------------------------------
let acc = 0;
let slowT = 0;
export const nearCam = (x, z, r) => Math.abs(x - G.camFocus.x) < r && Math.abs(z - G.camFocus.z) < r;
export const dmgBase = (p) => p.stats.maxHp * 0.08 + G.floor * 1.5;
export const foeDmg = (p, k) => p.stats.wMax * k + G.floor * 4;
export const credits = (k) => Math.round(rr(4, 8) * k * (1 + G.floor * 0.5));
// inimigos que objetos do bioma podem mover/ferir
export const movable = (e) => e.alive && !e.inert && !e.static && !e.decoy && !e.T.prop && !e.T.breakable;
export function knock(o, fx, fz, k) {
  const dx = o.x - fx;
  const dz = o.z - fz;
  const l = Math.hypot(dx, dz) || 1;
  o.kx = (o.kx || 0) + (dx / l) * k;
  o.kz = (o.kz || 0) + (dz / l) * k;
}
const BUFFS = () => [
  ['haste', 6, L('PRESSA!', 'HASTE!')],
  ['fury', 6, L('FÚRIA!', 'FURY!')],
  ['regen', 6, L('REGENERAÇÃO!', 'REGEN!')],
  ['guard', 5, L('ESCUDO!', 'SHIELD!')],
];
export function giveBuff(p, k) {
  const [key, t, name] = BUFFS()[k];
  p.buffs[key] = Math.max(p.buffs[key] || 0, t);
  if (key === 'guard') p.guardK = Math.min(p.guardK ?? 1, 0.6);
  floatText(p.x, 2.3, p.z, name, 'info');
}
// encostou ou golpeou perto (quebrar castelo, abrir casulo)
export const touched = (p, x, z, r) => p && p.alive && (Math.hypot(p.x - x, p.z - z) < r || (p.swing > 0.4 && Math.hypot(p.x - x, p.z - z) < r + 0.8));
export const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// teia em chamas: queima a teia ligada ao ponto (até 48 ladrilhos) e fere quem está nela
function igniteWeb(d, W, x, z, p) {
  const start = Math.floor(z) * d.W + Math.floor(x);
  if (d.feat[start] !== FEAT.WEB) return;
  const seen = new Set([start]);
  const list = [start];
  for (let n = 0; n < list.length && list.length < 48; n++) {
    const k = list[n];
    for (const o of [1, -1, d.W, -d.W]) {
      const q = k + o;
      if (seen.has(q) || d.feat[q] !== FEAT.WEB) continue;
      seen.add(q);
      list.push(q);
    }
  }
  for (const k of list) {
    d.feat[k] = 0;
    layerHide(W.web, k);
    if (Math.random() < 0.5) burst((k % d.W) + 0.5, 0.4, Math.floor(k / d.W) + 0.5, pick([0xff6a1a, 0xffd23d]), 4, 3, 0.07, 0.5, { up: 2 });
  }
  sfx.flame && sfx.flame();
  if (nearCam(x, z, 14)) floatText(x, 2, z, L('TEIA EM CHAMAS!', 'WEB ABLAZE!'), 'crit');
  for (const e of G.enemies) {
    if (!movable(e) || !seen.has(Math.floor(e.z) * d.W + Math.floor(e.x))) continue;
    damageEnemy(e, foeDmg(p, 2.2), false, { noProc: true });
  }
}

export function updateWilds4(d, dt, p, W) {
  updateWilds5(d, dt, p, W);
  const alive = p && p.alive;
  const id = G.theme && G.theme.id;
  if (!WILD4_IDS.includes(id)) return;
  const cx = G.camFocus.x;
  const cz = G.camFocus.z;
  acc += dt;
  slowT -= dt;
  const slow = slowT <= 0;
  if (slow) slowT = 0.25;
  const fp = alive ? featAt(d, p.x, p.z) : 0;

  // partículas do ambiente
  if (acc > 0.08) {
    acc = 0;
    if (id === 'disco') { if (Math.random() < 0.6) particle(cx + rr(-13, 13), rr(1.5, 4), cz + rr(-12, 12), 0, rr(-0.2, 0.2), 0, DANCE_COLS[ri(0, 3)].getHex(), 0.05, 1.2, 0, 0); }
    else if (id === 'casino') { if (Math.random() < 0.35) particle(cx + rr(-13, 13), rr(2.5, 4.5), cz + rr(-12, 12), rr(-0.2, 0.2), rr(-0.9, -0.5), 0, 0xffd23d, 0.05, 3, 0, 0); }
    else if (id === 'beach') { if (Math.random() < 0.4) particle(cx + rr(-13, 13), rr(0.1, 0.5), cz + rr(-12, 12), rr(0.4, 0.9), rr(0, 0.2), rr(-0.2, 0.2), 0xf0e0b0, 0.04, 2, 0, 0); }
    else if (id === 'web') { if (Math.random() < 0.3) particle(cx + rr(-13, 13), rr(2, 4), cz + rr(-12, 12), rr(-0.1, 0.1), rr(-0.3, -0.1), 0, 0xe8f0e0, 0.04, 4, 0, 0); }
    else if (id === 'moon') { if (Math.random() < 0.5) particle(cx + rr(-13, 13), rr(0.05, 0.4), cz + rr(-12, 12), rr(-0.2, 0.2), rr(0.1, 0.3), rr(-0.2, 0.2), 0xc8c8d4, 0.05, 3.5, 0, 0); }
  }

  // ---- pista de dança: acende no ritmo (120 batidas por minuto) ----
  if (W.dance) {
    const beat = Math.floor(G.t * 2);
    if (beat !== W.dance.beat) {
      W.dance.beat = beat;
      const im = W.dance.im;
      for (const [k, n] of W.dance.idx) im.setColorAt(n, danceLit(k % d.W, Math.floor(k / d.W), beat) ? DANCE_COLS[(beat + (k % 4)) % 4] : DANCE_OFF);
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      // no ritmo: o jogador num ladrilho aceso ganha fúria (e a cada 8 passos certos, pressa e vida)
      if (alive && fp === FEAT.DANCE && danceLit(Math.floor(p.x), Math.floor(p.z), beat)) {
        p.buffs.fury = Math.max(p.buffs.fury || 0, 0.9);
        p.groove = (p.groove || 0) + 1;
        burst(p.x, 0.2, p.z, DANCE_COLS[beat % 4].getHex(), 4, 2, 0.05, 0.3, { up: 1 });
        if (p.groove % 8 === 0) {
          p.buffs.haste = Math.max(p.buffs.haste || 0, 5);
          healPlayer(p.stats.maxHp * 0.06, false);
          floatText(p.x, 2.4, p.z, L('NO RITMO!', 'ON BEAT!'), 'crit');
          sfx.perfect();
        }
      }
      // os inimigos num ladrilho aceso perdem o passo (ficam lentos)
      for (const e of G.enemies) {
        if (!movable(e) || e.boss || !nearCam(e.x, e.z, 16) || featAt(d, e.x, e.z) !== FEAT.DANCE) continue;
        if (danceLit(Math.floor(e.x), Math.floor(e.z), beat)) e.slowT = Math.max(e.slowT || 0, 0.6);
      }
    }
  }

  // ---- teias: inimigo pegando fogo em cima de teia incendeia a teia ----
  if (W.web && slow)
    for (const e of G.enemies) {
      if (!e.alive || !(e.burnT > 0) || e.burnKind !== 'fire' || featAt(d, e.x, e.z) !== FEAT.WEB) continue;
      igniteWeb(d, W, e.x, e.z, p);
    }

  // ---- meteoros ----
  if (d.meteor && W.mets && alive) {
    const m = d.meteor;
    m.t -= dt;
    if (m.t <= 0) {
      m.t = rr(3.5, 6.5);
      let x = p.x;
      let z = p.z;
      if (Math.random() > 0.4)
        for (let k = 0; k < 8; k++) {
          const a = Math.random() * TAU;
          const r = rr(2, 7);
          if (!isWalkable(d, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r)) continue;
          x = p.x + Math.cos(a) * r;
          z = p.z + Math.sin(a) * r;
          break;
        }
      const mesh = W.mets.find((o) => !o.visible && !d.meteors.some((q) => q.mesh === o));
      if (mesh) {
        telegraphFx(x, z, 1.9, 1.5, 0xff8a3d);
        d.meteors.push({ x, z, t: 1.5, mesh, ox: rr(-3, 3) });
      }
    }
  }
  if (d.meteors)
    for (let n = d.meteors.length - 1; n >= 0; n--) {
      const mt = d.meteors[n];
      mt.t -= dt;
      if (mt.t < 0.5 && mt.t > 0) {
        const k = mt.t / 0.5;
        mt.mesh.visible = true;
        mt.mesh.position.set(mt.x + mt.ox * k, 0.4 + 14 * k, mt.z - 3 * k);
        mt.mesh.rotation.x += dt * 8;
        particle(mt.mesh.position.x, mt.mesh.position.y, mt.mesh.position.z, 0, 1, 0, 0xffb35a, 0.08, 0.4, 0, 0);
      }
      if (mt.t > 0) continue;
      // impacto
      mt.mesh.visible = false;
      d.meteors.splice(n, 1);
      ringFx(mt.x, mt.z, 2.2, 0xff8a3d, 0.45);
      burst(mt.x, 0.5, mt.z, 0xff8a3d, 26, 7, 0.09, 0.6, { up: 3 });
      if (nearCam(mt.x, mt.z, 14)) sfx.explode();
      if (alive && Math.hypot(p.x - mt.x, p.z - mt.z) < 1.9) {
        damagePlayer(dmgBase(p) * 1.1);
        knock(p, mt.x, mt.z, 8);
      }
      for (const e of G.enemies) {
        if (!movable(e) || Math.hypot(e.x - mt.x, e.z - mt.z) > 1.9) continue;
        damageEnemy(e, foeDmg(p, 3.5) + (e.boss ? 0 : e.maxHp * 0.1), false, { noProc: true });
        if (!e.boss) knock(e, mt.x, mt.z, 12);
      }
      if (Math.random() < 0.3) {
        spawnPickup('credits', mt.x, mt.z, { amount: credits(0.6) });
        floatText(mt.x, 1.6, mt.z, L('POEIRA ESTELAR', 'STARDUST'), 'info');
      }
    }

  for (const pr of d.props) {
    switch (pr.type) {
      // ---- Boate ----
      case 'sub': {
        if (!pr.cone) break;
        pr.t -= dt;
        const s = 1 + Math.max(0, Math.sin(G.t * TAU * 2)) * 0.06;
        pr.cone.scale.set(s, s, s);
        if (pr.st === 'idle') {
          pr.pad.material.opacity = 0.2;
          if (pr.t > 0) break;
          if (!nearCam(pr.x, pr.z, 15)) {
            pr.t = 2;
            break;
          }
          pr.st = 'warn';
          pr.t = 1.0;
          telegraphFx(pr.x, pr.z, 3.2, 1.0, 0xff2bd6);
        } else {
          pr.pad.material.opacity = Math.floor(pr.t * 10) % 2 ? 0.6 : 0.2;
          if (pr.t > 0) break;
          // grave: empurra todo mundo; inimigos se ferem e ficam tontos
          pr.st = 'idle';
          pr.t = rr(4, 7);
          ringFx(pr.x, pr.z, 3.4, 0xff2bd6, 0.4);
          burst(pr.x, 1, pr.z, 0xff2bd6, 18, 6, 0.07, 0.4);
          sfx.punch();
          if (alive && Math.hypot(p.x - pr.x, p.z - pr.z) < 3.2) knock(p, pr.x, pr.z, 7);
          for (const e of G.enemies) {
            if (!movable(e) || Math.hypot(e.x - pr.x, e.z - pr.z) > 3.2) continue;
            damageEnemy(e, foeDmg(p, 1.5), false, { noProc: true });
            if (!e.boss) {
              e.stun = Math.max(e.stun || 0, 0.6);
              knock(e, pr.x, pr.z, 14);
            }
          }
        }
        break;
      }
      case 'discoball': {
        if (!pr.ball || !nearCam(pr.x, pr.z, 18)) break;
        pr.ball.rotation.y += dt * 1.2;
        pr.spots.rotation.y -= dt * 0.8;
        // debaixo do globo: regeneração
        if (alive && Math.hypot(p.x - pr.x, p.z - pr.z) < 2.2) p.buffs.regen = Math.max(p.buffs.regen || 0, 0.5);
        break;
      }
      // ---- Cassino ----
      case 'roulette': {
        if (!pr.spin) break;
        pr.t -= dt;
        const near = nearCam(pr.x, pr.z, 16);
        if (pr.st === 'spin') {
          const sp = Math.min(1, pr.t) * 3.2 + 0.4;
          pr.a += dt * sp;
          pr.spin.rotation.y = -pr.a;
          if (near) {
            if (alive && Math.hypot(p.x - pr.x, p.z - pr.z) < pr.r) {
              const dx = p.x - pr.x;
              const dz = p.z - pr.z;
              const l = Math.hypot(dx, dz) || 1;
              p.kx += (-dz / l) * 8 * dt;
              p.kz += (dx / l) * 8 * dt;
            }
            for (const e of G.enemies) {
              if (!movable(e) || e.boss || e.T.fly) continue;
              const dx = e.x - pr.x;
              const dz = e.z - pr.z;
              const l = Math.hypot(dx, dz);
              if (l > pr.r || l < 0.2) continue;
              e.kx += (dx / l) * 25 * dt + (-dz / l) * 20 * dt;
              e.kz += (dz / l) * 25 * dt + (dx / l) * 20 * dt;
            }
          }
          if (pr.t > 0) break;
          // parou: uma casa acende
          pr.st = 'stop';
          pr.t = 2.6;
          pr.win = Math.random() * TAU;
          pr.hi.rotation.y = -pr.win;
          pr.hi.visible = true;
          if (near) sfx.click();
        } else {
          pr.hi.material.opacity = Math.floor(pr.t * 6) % 2 ? 0.75 : 0.35;
          if (pr.t > 0) break;
          // quem estiver na casa acesa leva o prêmio (os inimigos levam um choque)
          const inWin = (o) => Math.hypot(o.x - pr.x, o.z - pr.z) < pr.r && Math.abs(wrapA(Math.atan2(o.z - pr.z, o.x - pr.x) - pr.win)) < Math.PI / 8 + 0.08;
          if (alive && inWin(p)) {
            pr.wins++;
            if (pr.wins <= 4) spawnPickup('credits', p.x, p.z, { amount: credits(1.4) });
            giveBuff(p, Math.floor(Math.random() * 4));
            floatText(pr.x, 2.6, pr.z, L('NA MOSCA!', 'JACKPOT!'), 'crit');
            burst(p.x, 1, p.z, 0xffd23d, 24, 6, 0.08, 0.6, { up: 3 });
            sfx.coin();
          }
          for (const e of G.enemies) {
            if (!movable(e) || !inWin(e)) continue;
            damageEnemy(e, foeDmg(p, 2.5), false, { noProc: true });
            burst(e.x, 1, e.z, 0xffd23d, 8, 4, 0.06, 0.4);
          }
          pr.st = 'spin';
          pr.t = rr(3.5, 5);
          pr.hi.visible = false;
        }
        break;
      }
      case 'die': {
        if (!pr.cube) break;
        if (pr.st === 'idle') {
          pr.t -= dt;
          if (pr.t > 0 || !alive || !nearCam(pr.bx, pr.bz, 14) || Math.hypot(p.x - pr.bx, p.z - pr.bz) > 10) break;
          // mira no eixo que mais aproxima do jogador e mede até a parede
          const dx = p.x - pr.bx;
          const dz = p.z - pr.bz;
          const ax = Math.abs(dx) >= Math.abs(dz);
          const ux = ax ? Math.sign(dx) || 1 : 0;
          const uz = ax ? 0 : Math.sign(dz) || 1;
          let len = 0;
          while (len < 16 && isWalkable(d, pr.bx + ux * (len + 0.8), pr.bz + uz * (len + 0.8))) len += 0.5;
          if (len < 2) {
            pr.t = 1.5;
            break;
          }
          pr.st = 'warn';
          pr.t = 1.0;
          pr.vx = ux * 9;
          pr.vz = uz * 9;
          pr.hitP = false;
          lineTelegraph(pr.bx, pr.bz, Math.atan2(uz, ux), len, 1.5, 1.0, 0xff3355);
        } else if (pr.st === 'warn') {
          pr.t -= dt;
          pr.cube.position.y = 0.6 + Math.abs(Math.sin(G.t * 20)) * 0.08;
          if (pr.t <= 0) {
            pr.st = 'roll';
            sfx.dash();
          }
        } else {
          const nx = pr.bx + pr.vx * dt;
          const nz = pr.bz + pr.vz * dt;
          if (!isWalkable(d, nx + Math.sign(pr.vx) * 0.65, nz + Math.sign(pr.vz) * 0.65)) {
            // bateu: mostra o número (6 dá créditos)
            pr.st = 'idle';
            pr.t = rr(3, 6);
            pr.cube.rotation.set(0, 0, 0);
            pr.cube.position.y = 0.6;
            const face = 1 + Math.floor(Math.random() * 6);
            burst(pr.bx, 0.6, pr.bz, 0xf4f0e8, 10, 4, 0.06, 0.4);
            if (nearCam(pr.bx, pr.bz, 14)) floatText(pr.bx, 2, pr.bz, face === 6 ? L('SEIS!', 'SIX!') : String(face), face === 6 ? 'crit' : 'info');
            if (face === 6) {
              spawnPickup('credits', pr.bx, pr.bz, { amount: credits(1) });
              sfx.coin();
            } else sfx.punch();
            break;
          }
          pr.bx = nx;
          pr.bz = nz;
          pr.group.position.set(pr.bx, 0, pr.bz);
          pr.cube.rotation.x += pr.vz * dt * 1.6;
          pr.cube.rotation.z -= pr.vx * dt * 1.6;
          pr.cube.position.y = 0.6 + Math.abs(Math.sin(G.t * 9)) * 0.15;
          if (alive && !pr.hitP && Math.hypot(p.x - pr.bx, p.z - pr.bz) < 0.75 + p.r) {
            pr.hitP = true;
            damagePlayer(dmgBase(p));
            knock(p, pr.bx, pr.bz, 10);
          }
          for (const e of G.enemies) {
            if (!movable(e) || e.dieHit === pr || Math.hypot(e.x - pr.bx, e.z - pr.bz) > 0.75 + e.r) continue;
            e.dieHit = pr;
            damageEnemy(e, foeDmg(p, 3) + (e.boss ? 0 : e.maxHp * 0.12), false, { noProc: true });
            if (!e.boss) knock(e, pr.bx, pr.bz, 14);
            burst(e.x, 0.8, e.z, 0xff3355, 8, 4, 0.06, 0.4);
          }
          if (pr.st === 'idle') for (const e of G.enemies) if (e.dieHit === pr) e.dieHit = null;
        }
        if (pr.st === 'idle') for (const e of G.enemies) if (e.dieHit === pr) e.dieHit = null;
        break;
      }
      case 'chips': {
        if (pr.got || !pr.mesh) break;
        pr.mesh.rotation.y += dt;
        if (!alive || Math.hypot(p.x - pr.x, p.z - pr.z) > 1) break;
        pr.got = true;
        pr.group.visible = false;
        spawnPickup('credits', pr.x, pr.z, { amount: credits(1) });
        floatText(pr.x, 1.8, pr.z, L('FICHAS!', 'CHIPS!'), 'info');
        burst(pr.x, 0.5, pr.z, 0xffd23d, 16, 4, 0.07, 0.5, { up: 2 });
        sfx.coin();
        break;
      }
      // ---- Praia ----
      case 'wave': {
        if (!pr.mesh) break;
        pr.t -= dt;
        const midS = (pr.s0 + pr.s1) / 2;
        if (pr.st === 'idle') {
          if (pr.t > 0) break;
          // fora da tela ou com evento de atenção rodando (G.evStill): a onda espera
          if (!nearCam(pr.x, pr.z, 16) || G.evStill) {
            pr.t = 2;
            break;
          }
          pr.st = 'warn';
          pr.t = 1.1;
          pr.pos = pr.dir > 0 ? pr.a0 : pr.a1;
          const inRoom = alive && (pr.horiz ? p.z > pr.s0 && p.z < pr.s1 : p.x > pr.s0 && p.x < pr.s1);
          if (inRoom) floatText(pr.horiz ? pr.pos : midS, 2.2, pr.horiz ? midS : pr.pos, L('ONDA!', 'WAVE!'), 'info');
          pr.mesh.visible = true;
        }
        const ax = pr.horiz ? pr.pos : midS;
        const az = pr.horiz ? midS : pr.pos;
        pr.mesh.position.set(ax - pr.x, 0, az - pr.z);
        if (pr.st === 'warn') {
          pr.mesh.scale.y = Math.max(0.1, 1 - pr.t);
          if (pr.t > 0) break;
          pr.st = 'run';
          sfx.steam && sfx.steam();
          break;
        }
        if (pr.st !== 'run') break;
        pr.mesh.scale.y = 1;
        pr.pos += pr.dir * dt * 7;
        // a onda empurra para o lado em que corre e molha os inimigos
        const inBand = (o) => {
          const along = pr.horiz ? o.x : o.z;
          const perp = pr.horiz ? o.z : o.x;
          return perp > pr.s0 && perp < pr.s1 && Math.abs(along - pr.pos) < 1.1;
        };
        if (Math.random() < dt * 20) particle(pr.horiz ? pr.pos : rr(pr.s0, pr.s1), 0.5, pr.horiz ? rr(pr.s0, pr.s1) : pr.pos, 0, rr(1, 2), 0, 0xdff8ff, 0.07, 0.5, 2, 0);
        if (alive && inBand(p)) {
          if (pr.horiz) p.kx += pr.dir * 30 * dt;
          else p.kz += pr.dir * 30 * dt;
        }
        for (const e of G.enemies) {
          if (!movable(e) || e.boss || !inBand(e)) continue;
          if (pr.horiz) e.kx += pr.dir * 60 * dt;
          else e.kz += pr.dir * 60 * dt;
          e.wetT = 4;
        }
        if ((pr.dir > 0 && pr.pos > pr.a1) || (pr.dir < 0 && pr.pos < pr.a0)) {
          pr.st = 'idle';
          pr.t = rr(6, 10);
          pr.mesh.visible = false;
          pr.dir = Math.random() < 0.5 ? 1 : -1;
        }
        break;
      }
      case 'castle': {
        if (pr.broken || !pr.mesh || !touched(p, pr.x, pr.z, 0.95)) break;
        pr.broken = true;
        pr.group.visible = false;
        burst(pr.x, 0.6, pr.z, 0xe0c890, 26, 5, 0.08, 0.6, { up: 2 });
        sfx.punch();
        const r = Math.random();
        if (r < 0.55) spawnPickup('credits', pr.x, pr.z, { amount: credits(0.8) });
        else if (r < 0.85) spawnPickup('orb', pr.x, pr.z, {});
        else {
          // surpresa: um caranguejo morava no castelo
          const e = spawnEnemy('fossilcrab', pr.x, pr.z, { anomaly: true });
          e.aggro = true;
          floatText(pr.x, 2, pr.z, L('CARANGUEJO!', 'CRAB!'), 'hurt');
        }
        break;
      }
      case 'bchball': {
        if (!pr.mesh || !nearCam(pr.bx, pr.bz, 20)) break;
        pr.cd = Math.max(0, pr.cd - dt);
        if (alive) {
          const dx = pr.bx - p.x;
          const dz = pr.bz - p.z;
          const l = Math.hypot(dx, dz) || 1;
          const reach = 0.5 + p.r + (p.swing > 0.4 ? 0.8 : 0.05);
          if (l < reach) {
            // bola de praia é leve: voa mais longe que a bola gigante
            const v = p.swing > 0.4 ? 14 : Math.max(6, Math.hypot(pr.vx, pr.vz));
            pr.vx = (dx / l) * v;
            pr.vz = (dz / l) * v;
            pr.hop = 1;
            if (p.swing > 0.4 && pr.cd <= 0) {
              pr.cd = 0.3;
              sfx.punch();
            }
          }
        }
        const sp = Math.hypot(pr.vx, pr.vz);
        pr.hop = Math.max(0, pr.hop - dt * 1.2);
        pr.mesh.position.y = 0.5 + Math.abs(Math.sin(G.t * 7)) * pr.hop * 1.2;
        if (sp > 0.05) {
          const f = Math.max(0, sp - 3 * dt) / sp;
          pr.vx *= f;
          pr.vz *= f;
          const nx = pr.bx + pr.vx * dt;
          const nz = pr.bz + pr.vz * dt;
          if (!isWalkable(d, nx + Math.sign(pr.vx) * 0.5, pr.bz)) pr.vx = -pr.vx * 0.85;
          else pr.bx = nx;
          if (!isWalkable(d, pr.bx, nz + Math.sign(pr.vz) * 0.5)) pr.vz = -pr.vz * 0.85;
          else pr.bz = nz;
          if (sp > 4)
            for (const e of G.enemies) {
              if (!movable(e) || e.ballCd > G.t || Math.hypot(e.x - pr.bx, e.z - pr.bz) > 0.5 + e.r) continue;
              e.ballCd = G.t + 0.5;
              damageEnemy(e, foeDmg(p, 1 + sp * 0.12), false, { noProc: true });
              if (!e.boss) {
                knock(e, pr.bx, pr.bz, sp * 1.1);
                e.stun = Math.max(e.stun || 0, 0.5);
              }
              pr.vx *= -0.6;
              pr.vz *= -0.6;
              pr.hop = 1;
              burst(e.x, 0.8, e.z, 0xff3355, 10, 4, 0.06, 0.4);
            }
          pr.group.position.set(pr.bx, 0, pr.bz);
          pr.mesh.rotation.x += pr.vz * dt * 2;
          pr.mesh.rotation.z -= pr.vx * dt * 2;
        }
        break;
      }
      // ---- Ninho de Teias ----
      case 'cocoon': {
        if (pr.open || !pr.mesh) break;
        pr.mesh.scale.set(1 + Math.sin(G.t * 2 + pr.x) * 0.04, 1.6, 1 + Math.sin(G.t * 2 + pr.x) * 0.04);
        if (!touched(p, pr.x, pr.z, 0.9)) break;
        pr.open = true;
        pr.group.visible = false;
        burst(pr.x, 0.8, pr.z, 0xe8e8e0, 22, 4, 0.07, 0.5, { up: 2 });
        if (pr.prize) {
          spawnPickup('credits', pr.x, pr.z, { amount: credits(1.2) });
          spawnPickup('orb', pr.x + 0.6, pr.z, {});
          floatText(pr.x, 2, pr.z, L('PRÊMIO!', 'PRIZE!'), 'info');
          sfx.coin();
        } else {
          // surpresa: aranhas
          for (let k = 0; k < 2; k++) {
            const a = Math.random() * TAU;
            const x = pr.x + Math.cos(a) * 0.8;
            const z = pr.z + Math.sin(a) * 0.8;
            const e = spawnEnemy('bomber', isWalkable(d, x, z) ? x : pr.x, isWalkable(d, x, z) ? z : pr.z, { anomaly: true });
            e.aggro = true;
          }
          floatText(pr.x, 2, pr.z, L('ARANHAS!', 'SPIDERS!'), 'hurt');
          sfx.roar();
        }
        break;
      }
      case 'dropper': {
        if (!pr.spider || pr.n <= 0) break;
        // fio do teto até a aranha
        const top = 7.5;
        pr.thread.scale.y = Math.max(0.01, top - pr.y);
        pr.thread.position.y = (top + pr.y) / 2;
        pr.spider.position.y = pr.y;
        if (pr.st === 'idle') {
          pr.y = 4.6 + Math.sin(G.t * 1.5 + pr.x) * 0.15;
          if (!alive || Math.hypot(p.x - pr.x, p.z - pr.z) > 3) break;
          pr.st = 'warn';
          pr.t = 1.1;
          telegraphFx(pr.x, pr.z, 1.5, 1.1, 0xb8ff5a);
          floatText(pr.x, 3, pr.z, '!', 'hurt');
        } else if (pr.st === 'warn') {
          pr.t -= dt;
          pr.y = 0.35 + 4.25 * Math.max(0, pr.t / 1.1);
          if (pr.t > 0) break;
          // pousou: fere quem está embaixo e vira um inimigo de verdade
          burst(pr.x, 0.4, pr.z, 0xb8ff5a, 16, 4, 0.06, 0.4);
          sfx.punch();
          if (alive && Math.hypot(p.x - pr.x, p.z - pr.z) < 1.5) damagePlayer(dmgBase(p) * 0.8);
          const e = spawnEnemy(Math.random() < 0.7 ? 'bomber' : 'mortar', pr.x, pr.z, { anomaly: true });
          e.aggro = true;
          pr.n--;
          pr.st = 'cd';
          pr.t = 8;
          pr.spider.visible = false;
          if (pr.n <= 0) pr.group.visible = false;
        } else {
          pr.t -= dt;
          pr.y = 7.4;
          if (pr.t > 0) break;
          pr.st = 'idle';
          pr.spider.visible = true;
        }
        break;
      }
      // ---- Lua ----
      case 'mcrater': {
        if (!pr.glow) break;
        pr.cd = Math.max(0, pr.cd - dt);
        pr.glow.material.opacity = pr.cd > 0 ? 0.12 : 0.35 + Math.sin(G.t * 3 + pr.x) * 0.15;
        if (pr.cd > 0 || !alive || p.leap || p.dash || Math.hypot(p.x - pr.x, p.z - pr.z) > 0.8) break;
        // salto lunar: vai longe na direção em que você anda e cai com um impacto
        let dx = p.ivx || 0;
        let dz = p.ivz || 0;
        let l = Math.hypot(dx, dz);
        if (l < 0.5) {
          dx = Math.sin(p.facing);
          dz = Math.cos(p.facing);
          l = 1;
        }
        let r = 6.5;
        while (r > 0.5 && !isWalkable(d, pr.x + (dx / l) * r, pr.z + (dz / l) * r)) r -= 0.5;
        p.leap = { sx: p.x, sz: p.z, tx: pr.x + (dx / l) * r, tz: pr.z + (dz / l) * r, t: 0, dur: 1.1, mult: 2.2, color: 0xd8e0ff, radius: 3 };
        p.invuln = Math.max(p.invuln || 0, 1.1);
        pr.cd = 2.5;
        burst(pr.x, 0.3, pr.z, 0xc8c8d4, 24, 4, 0.08, 0.6, { up: 2 });
        floatText(p.x, 2.4, p.z, L('SALTO LUNAR!', 'MOON JUMP!'), 'info');
        sfx.dash();
        break;
      }
    }
  }
}
