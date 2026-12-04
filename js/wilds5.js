// Biomas selvagens, sexta leva: Estufa Gigante, Cozinha Gigante, Mundo Pixelado, Reino das Nuvens e Mansão Assombrada.
// wilds4.js chama placeWild5 / buildWilds5 / updateWilds5 / wildGround5 / obstStyle5.
// Mesmas regras: o posicionamento usa só rr/ri/pick/chance (semente), o resto pode usar Math.random.
import * as THREE from 'three';
import { G, gk } from './state.js';
import { rr, ri, chance } from './utils.js';
import { isWalkable, randomFloorInRoom } from './dungeon.js';
import { damagePlayer, damageEnemy, applyStatus, spawnProjectile } from './combat.js';
import { burst, ringFx, particle, floatText, telegraphFx, lineTelegraph } from './fx.js';
import { sfx } from './audio.js';
import { L } from './i18n.js';
import { glowMat, merged } from './models.js';
import { FEAT, featAt } from './biomes.js';
import { blobs, spots, layer, discGeo, ringGeo, lam, basic } from './wilds.js';
import { obstacles } from './wilds2.js';
import { spawnPickup } from './loot.js';
import { nearCam, dmgBase, foeDmg, credits, movable, knock, touched, wrapA } from './wilds4.js';

export const WILD5_IDS = ['greenhouse', 'kitchen', 'pixel', 'sky', 'mansion'];
const TAU = Math.PI * 2;

// ------------------------------------------------------------------
// Efeito do piso
// ------------------------------------------------------------------
const GE = {
  slime: { speed: 0.68, eSpeed: 0.5 },
  grease: { speed: 1.05, eSpeed: 0.85, ice: true, slide: 1.6 },
  rainbow: { speed: 1.5, eSpeed: 1.1 },
  fluff: { speed: 0.9, eSpeed: 0.6 },
  rug: { speed: 1.08 },
};
export function wildGround5(d, f) {
  switch (f) {
    case FEAT.SLIME:
      return GE.slime;
    case FEAT.GREASE:
      return GE.grease;
    case FEAT.RAINBOW:
      return GE.rainbow;
    case FEAT.FLUFF:
      return GE.fluff;
    case FEAT.RUG:
      return GE.rug;
  }
  return null;
}

// ------------------------------------------------------------------
// Posicionamento (estágio com semente)
// ------------------------------------------------------------------
// retângulo de piso dentro da sala (chapas, tapetes)
function rect(d, h, r, w, hh, feat) {
  const x0 = Math.floor(r.x + 1 + rr(0, Math.max(0, r.w - w - 2)));
  const y0 = Math.floor(r.y + 1 + rr(0, Math.max(0, r.h - hh - 2)));
  for (let j = y0; j < y0 + hh; j++) for (let i = x0; i < x0 + w; i++) if (!d.feat[j * d.W + i]) h.set(i, j, feat);
}
// faixa de arco-íris atravessando a sala
function rainbow(d, h, r) {
  const horiz = r.w >= r.h;
  const len = Math.min((horiz ? r.w : r.h) - 2, ri(7, 12));
  const a0 = Math.floor((horiz ? r.cx : r.cy) - len / 2);
  const s = Math.floor((horiz ? r.cy : r.cx) + rr(-2, 2));
  for (let k = 0; k < len; k++) for (let w = 0; w < 2; w++) {
    const i = horiz ? a0 + k : s + w;
    const j = horiz ? s + w : a0 + k;
    if (!d.feat[j * d.W + i]) h.set(i, j, FEAT.RAINBOW);
  }
}
export function placeWild5(d, theme, f, h) {
  const { rooms } = h;
  switch (f) {
    // ---- Estufa ----
    case 'sprinklers':
      spots(d, h, rooms, 0.6, 1, 1, (pt) => d.props.push({ type: 'sprink', x: Math.floor(pt.x) + 0.5, z: Math.floor(pt.z) + 0.5, a: rr(0, 6), len: rr(3.8, 4.8), dir: chance(0.5) ? 1 : -1 }));
      break;
    case 'slimetrails':
      blobs(d, h, FEAT.SLIME, 0.5, 1, 3, 1.0, 1.8);
      break;
    case 'pollen':
      spots(d, h, rooms, 0.5, 1, 1, (pt) => d.props.push({ type: 'pollen', x: pt.x, z: pt.z, t: rr(2, 6), c: chance(0.5) ? 0xff5ad8 : 0xffd23d }));
      break;
    case 'planters':
      obstacles(d, h, FEAT.POT, 0.03, 50);
      break;
    // ---- Cozinha ----
    case 'griddles':
      for (const r of rooms) if (r.w >= 6 && r.h >= 6 && !r.plaza && chance(0.6)) rect(d, h, r, ri(3, 4), ri(3, 5), FEAT.GRILL);
      d.grill = { st: 'cold', t: rr(3, 5), tick: 0 };
      break;
    case 'grease':
      blobs(d, h, FEAT.GREASE, 0.5, 1, 2, 1.2, 2.2);
      break;
    case 'toasters':
      spots(d, h, rooms, 0.55, 1, 1, (pt) => d.props.push({ type: 'toaster', x: pt.x, z: pt.z, t: rr(2, 5), rot: rr(0, 6) }));
      break;
    case 'stoves':
      obstacles(d, h, FEAT.STOVE, 0.035, 30);
      break;
    // ---- Mundo Pixelado ----
    case 'qblocks':
      spots(d, h, rooms, 0.7, 1, 2, (pt) => d.props.push({ type: 'qblock', x: pt.x, z: pt.z, n: 3, cd: 0, hop: 0 }));
      break;
    case 'pxcoins':
      for (const r of rooms) {
        if (!chance(0.55)) continue;
        const c = randomFloorInRoom(d, r, 2);
        const horiz = chance(0.5);
        for (let k = -2; k <= 2; k++) {
          const x = c.x + (horiz ? k : 0);
          const z = c.z + (horiz ? 0 : k);
          if (h.nearKey(d, x, z, 3) || !isWalkable(d, x, z)) continue;
          d.props.push({ type: 'pxcoin', x, z, got: false });
        }
      }
      break;
    case 'warppipes': {
      // canos em pares, em salas diferentes e longe um do outro
      const pts = [];
      for (const r of rooms) {
        if (r.w < 6 || r.h < 6 || !chance(0.5)) continue;
        const pt = randomFloorInRoom(d, r, 2);
        if (h.nearKey(d, pt.x, pt.z, 4) || !isWalkable(d, pt.x, pt.z)) continue;
        pts.push({ x: Math.floor(pt.x) + 0.5, z: Math.floor(pt.z) + 0.5 });
      }
      for (let k = 0; k + 1 < pts.length && k < 6; k += 2) {
        const a = { type: 'pipe', ...pts[k], cd: 0, c: 0x39d84a };
        const b = { type: 'pipe', ...pts[k + 1], cd: 0, c: 0x39d84a };
        a.to = b;
        b.to = a;
        d.props.push(a, b);
      }
      break;
    }
    case 'pxtrees':
      obstacles(d, h, FEAT.PXTREE, 0.035, 60);
      break;
    // ---- Reino das Nuvens ----
    case 'rainbows':
      for (const r of rooms) if (r.w >= 8 && r.h >= 8 && chance(0.5)) rainbow(d, h, r);
      break;
    case 'fluffs':
      blobs(d, h, FEAT.FLUFF, 0.5, 1, 2, 1.1, 1.9);
      break;
    case 'skygusts':
      d.gust = { st: 'idle', t: rr(6, 9), dx: 1, dz: 0 };
      break;
    case 'puffs':
      obstacles(d, h, FEAT.PUFF, 0.025, 40);
      break;
    // ---- Mansão Assombrada ----
    case 'poltergeist':
      spots(d, h, rooms, 0.35, 1, 1, (pt) => d.props.push({ type: 'haunt', x: pt.x, z: pt.z, hx: pt.x, hz: pt.z, st: 'idle', t: rr(1, 4), rot: rr(0, 6), kind: chance(0.5) ? 0 : 1 }));
      break;
    case 'paintings':
      spots(d, h, rooms, 0.3, 1, 1, (pt) => d.props.push({ type: 'painting', x: pt.x, z: pt.z, st: 'idle', t: 0, cd: rr(1, 3), broken: false }));
      break;
    case 'chandeliers':
      spots(d, h, rooms, 0.3, 1, 1, (pt) => d.props.push({ type: 'chand', x: pt.x, z: pt.z, st: 'idle', t: 0, y: 4.2 }));
      break;
    case 'rugs':
      for (const r of rooms) if (r.w >= 7 && r.h >= 7 && !r.plaza && chance(0.55)) rect(d, h, r, ri(3, 5), ri(4, 6), FEAT.RUG);
      break;
    case 'armchairs':
      obstacles(d, h, FEAT.ARMCHAIR, 0.02, 30);
      break;
  }
}

// ------------------------------------------------------------------
// Obstáculos (instanciados): kind -> estilo
// ------------------------------------------------------------------
export const obstStyle5 = (kind) => ({ [FEAT.POT]: 'pot', [FEAT.STOVE]: 'stove', [FEAT.PXTREE]: 'pxtree', [FEAT.PUFF]: 'puff', [FEAT.ARMCHAIR]: 'armchair' })[kind] || null;
export const OBST_STYLES5 = {
  pot: () => [
    [merged('w5_po0', (b, a) => a(new THREE.CylinderGeometry(0.5, 0.36, 0.7, 10), 0, 0.35, 0)), lam(0xb8643a, 0x1a0a04)],
    [merged('w5_po1', (b, a) => {
      for (let k = 0; k < 5; k++) {
        const an = (k / 5) * TAU;
        a(new THREE.ConeGeometry(0.16, 0.9, 4), Math.cos(an) * 0.18, 1.0, Math.sin(an) * 0.18, Math.sin(an) * 0.35, 0, -Math.cos(an) * 0.35, 1, 1, 0.4);
      }
    }), lam(0x3aa84a, 0x062010)],
    [merged('w5_po2', (b, a) => a(new THREE.SphereGeometry(0.12, 6, 4), 0, 1.5, 0)), 'glow:0xff5ad8'],
  ],
  stove: () => [
    [merged('w5_st0', (b) => {
      b(1.1, 1.0, 0.9, 0, 0.5, 0);
      b(1.1, 0.08, 0.9, 0, 1.04, 0);
    }), lam(0xd8d8e0, 0x1a1a1e)],
    [merged('w5_st1', (b) => b(0.7, 0.45, 0.04, 0, 0.45, 0.46)), lam(0x1a1a20, 0x040406)],
    [merged('w5_st2', (b, a) => {
      for (const [x, z] of [[-0.27, -0.2], [0.27, -0.2], [-0.27, 0.2], [0.27, 0.2]]) a(new THREE.TorusGeometry(0.14, 0.03, 4, 12), x, 1.1, z, Math.PI / 2, 0, 0);
    }), 'glow:0xff6a1a'],
  ],
  pxtree: () => [
    [merged('w5_pt0', (b) => b(0.36, 1.2, 0.36, 0, 0.6, 0)), lam(0x8a5a2a, 0x140a04)],
    [merged('w5_pt1', (b) => {
      b(1.3, 0.6, 1.3, 0, 1.45, 0);
      b(0.9, 0.5, 0.9, 0, 1.95, 0);
      b(0.5, 0.4, 0.5, 0, 2.35, 0);
    }), lam(0x3ad84a, 0x063010)],
  ],
  puff: () => [
    [merged('w5_pf0', (b, a) => {
      a(new THREE.SphereGeometry(0.6, 9, 7), 0, 0.5, 0);
      a(new THREE.SphereGeometry(0.42, 8, 6), 0.5, 0.4, 0.1);
      a(new THREE.SphereGeometry(0.45, 8, 6), -0.42, 0.42, -0.15);
      a(new THREE.SphereGeometry(0.36, 8, 6), 0.1, 0.9, -0.1);
    }), lam(0xffffff, 0x4a4a5a)],
  ],
  armchair: () => [
    [merged('w5_ac0', (b) => {
      b(0.9, 0.45, 0.8, 0, 0.32, 0);
      b(0.9, 0.9, 0.2, 0, 0.75, -0.32);
      b(0.18, 0.35, 0.8, -0.42, 0.62, 0);
      b(0.18, 0.35, 0.8, 0.42, 0.62, 0);
    }), lam(0x6a1a3a, 0x14040a)],
    [merged('w5_ac1', (b) => b(0.94, 0.05, 0.04, 0, 1.2, -0.32)), 'glow:0xb88aff'],
  ],
};

// ------------------------------------------------------------------
// Construção (visual)
// ------------------------------------------------------------------
const RAINBOW = [0xff3355, 0xff8a3d, 0xffd23d, 0x5aff8a, 0x3dc7ff, 0xb88aff].map((c) => new THREE.Color(c));
const GRILL_COL = { cold: new THREE.Color(0x3a3a44), warm: new THREE.Color(0xff8a3d), hot: new THREE.Color(0xff2a1a) };
let qTex = null;
function qTexture() {
  if (qTex) return qTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#e8a020';
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#7a4a10';
  for (const [x, y] of [[2, 2], [27, 2], [2, 27], [27, 27]]) g.fillRect(x, y, 3, 3);
  g.fillStyle = '#ffffff';
  g.font = 'bold 24px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('?', 16, 17);
  qTex = new THREE.CanvasTexture(c);
  qTex.magFilter = THREE.NearestFilter;
  return qTex;
}
// moldura com rosto que muda (olhos acendem antes do tiro)
function chairGeo(kind) {
  return kind
    ? merged('w5_hc1', (b) => {
        b(0.5, 0.06, 0.5, 0, 0.5, 0);
        b(0.06, 0.5, 0.06, -0.2, 0.25, -0.2);
        b(0.06, 0.5, 0.06, 0.2, 0.25, -0.2);
        b(0.06, 0.5, 0.06, -0.2, 0.25, 0.2);
        b(0.06, 0.5, 0.06, 0.2, 0.25, 0.2);
        b(0.5, 0.6, 0.06, 0, 0.82, -0.22);
      })
    : merged('w5_hc0', (b, a) => {
        b(0.9, 0.5, 0.6, 0, 0.25, 0);
        a(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), 0, 0.75, 0);
        a(new THREE.ConeGeometry(0.35, 0.4, 8, 1, true), 0, 1.1, 0);
      });
}

export function buildWilds5(d, theme, group, B, W) {
  const add = (Lr) => {
    if (Lr) group.add(Lr.im);
    return Lr;
  };
  W.slime = add(layer(d, FEAT.SLIME, basic(0xb8ff5a, 1.2, 0.42, true), 0.024));
  W.grease = add(layer(d, FEAT.GREASE, basic(0xe8c860, 0.9, 0.55, false), 0.024));
  W.fluff = add(layer(d, FEAT.FLUFF, basic(0xffd8f4, 1.0, 0.8, false), 0.03));
  W.rug = add(layer(d, FEAT.RUG, basic(0x8a1a2a, 1, 0.85, false), 0.022));
  W.grill = add(layer(d, FEAT.GRILL, new THREE.MeshBasicMaterial({ color: GRILL_COL.cold.clone(), transparent: true, opacity: 0.85, depthWrite: false }), 0.026));
  W.rainbow = add(layer(d, FEAT.RAINBOW, new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(gk(1.15)), transparent: true, opacity: 0.85, depthWrite: false }), 0.028));
  if (W.rainbow) {
    // cada faixa de cor segue a diagonal, como um arco-íris de verdade
    for (const [k, n] of W.rainbow.idx) W.rainbow.im.setColorAt(n, RAINBOW[((k % d.W) + Math.floor(k / d.W)) % 6]);
    W.rainbow.im.instanceColor.needsUpdate = true;
  }
  // rajada: setas reaproveitadas
  if (d.gust) {
    W.arrows = new THREE.InstancedMesh(merged('w5_arrow', (b, a) => {
      a(new THREE.PlaneGeometry(1.2, 0.3).rotateX(-Math.PI / 2), 0, 0, 0);
      a(new THREE.CircleGeometry(0.45, 3).rotateX(-Math.PI / 2), 0.75, 0, 0);
    }), basic(0xffffff, 1.4, 0.5, true), 12);
    W.arrows.frustumCulled = false;
    W.arrows.visible = false;
    group.add(W.arrows);
  }
  // Mundo Pixelado: nuvens de blocos no alto
  if (theme.id === 'pixel') {
    const n = 14;
    const cl = new THREE.InstancedMesh(merged('w5_pcl', (b) => {
      b(3, 0.8, 1.6, 0, 0, 0);
      b(1.6, 0.8, 1.2, 0.3, 0.7, 0);
    }), lam(0xffffff, 0x8a8a9a), n);
    const m4 = new THREE.Matrix4();
    for (let k = 0; k < n; k++) cl.setMatrixAt(k, m4.makeTranslation(rr(0, d.W), rr(7, 9), rr(0, d.H)));
    cl.frustumCulled = false;
    group.add(cl);
  }

  for (const p of d.props) {
    const g = p.group;
    if (!g) continue;
    switch (p.type) {
      case 'sprink': {
        g.add(new THREE.Mesh(merged('w5_sp0', (b, a) => {
          a(new THREE.CylinderGeometry(0.22, 0.3, 0.3, 10), 0, 0.15, 0);
          a(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6), 0, 0.5, 0);
        }), lam(0x8a8a94, 0x101014)));
        const arm = new THREE.Group();
        arm.position.y = 0.72;
        arm.add(new THREE.Mesh(merged('w5_sp1', (b) => b(0.9, 0.07, 0.07, 0, 0, 0)), lam(0x5a5a64, 0x0a0a0c)));
        const jet = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.7).rotateX(-Math.PI / 2).translate(0.5, 0, 0), basic(0x8ae8ff, 1.3, 0.35, true));
        jet.scale.x = p.len;
        jet.position.y = -0.4;
        arm.add(jet);
        g.add(arm);
        p.arm = arm;
        break;
      }
      case 'pollen': {
        g.add(new THREE.Mesh(merged('w5_fl0', (b, a) => {
          a(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 5), 0, 0.55, 0);
          a(new THREE.ConeGeometry(0.2, 0.5, 4), 0.18, 0.4, 0, 0, 0, -0.8, 1, 1, 0.3);
        }), lam(0x3aa84a, 0x062010)));
        const head = new THREE.Mesh(merged('w5_fl1', (b, a) => {
          for (let k = 0; k < 6; k++) a(new THREE.SphereGeometry(0.2, 6, 4), Math.cos((k / 6) * TAU) * 0.26, 1.2, Math.sin((k / 6) * TAU) * 0.26, 0, 0, 0, 1, 0.4, 1);
        }), glowMat(p.c, 1.5));
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), glowMat(0xffd23d, 2));
        core.position.y = 1.22;
        const cloud = new THREE.Mesh(discGeo, basic(0xffe85a, 1.2, 0, true));
        cloud.position.y = 0.6;
        cloud.scale.setScalar(2.4);
        g.add(head, core, cloud);
        p.head = head;
        p.cloud = cloud;
        break;
      }
      case 'toaster': {
        const body = new THREE.Mesh(merged('w5_to0', (b) => {
          b(1.0, 0.7, 0.6, 0, 0.35, 0);
          b(0.08, 0.1, 0.3, 0.54, 0.45, 0);
        }), lam(0xc8c8d0, 0x1a1a1e));
        const slots = new THREE.Mesh(merged('w5_to1', (b) => {
          b(0.7, 0.04, 0.1, 0, 0.71, -0.12);
          b(0.7, 0.04, 0.1, 0, 0.71, 0.12);
        }), glowMat(0xff6a1a, 2));
        g.add(body, slots);
        g.rotation.y = p.rot;
        p.slots = slots;
        p.toast = new THREE.Mesh(merged('w5_to2', (b) => b(0.55, 0.62, 0.1, 0, 0, 0)), lam(0xd8a05a, 0x2a1408));
        p.toast.visible = false;
        group.add(p.toast);
        break;
      }
      case 'qblock': {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshLambertMaterial({ map: qTexture(), emissive: new THREE.Color(0x3a2a08) }));
        box.position.y = 1.9;
        const sh = new THREE.Mesh(discGeo, basic(0x000000, 1, 0.25, false));
        sh.scale.setScalar(0.5);
        sh.position.y = 0.025;
        g.add(box, sh);
        p.box = box;
        break;
      }
      case 'pxcoin': {
        const c = new THREE.Mesh(merged('w5_pc', (b) => {
          b(0.36, 0.5, 0.08, 0, 0, 0);
          b(0.5, 0.36, 0.08, 0, 0, 0);
        }), glowMat(0xffd23d, 1.6));
        c.position.y = 0.7;
        g.add(c);
        p.mesh = c;
        break;
      }
      case 'pipe': {
        g.add(new THREE.Mesh(merged('w5_pi0', (b, a) => {
          a(new THREE.CylinderGeometry(0.62, 0.62, 0.9, 14, 1, true), 0, 0.45, 0);
          a(new THREE.CylinderGeometry(0.78, 0.78, 0.35, 14, 1, true), 0, 1.05, 0);
          a(new THREE.TorusGeometry(0.7, 0.08, 6, 16), 0, 1.22, 0, Math.PI / 2, 0, 0);
        }), lam(0x39d84a, 0x063a10, { side: THREE.DoubleSide })));
        const hole = new THREE.Mesh(discGeo, basic(0x041008, 1, 0.95, false));
        hole.scale.setScalar(0.62);
        hole.position.y = 1.18;
        const ring = new THREE.Mesh(ringGeo, basic(0x5aff8a, 1.5, 0.5, true));
        ring.scale.setScalar(0.9);
        ring.position.y = 0.03;
        g.add(hole, ring);
        p.ring = ring;
        break;
      }
      case 'haunt': {
        const m = new THREE.Mesh(chairGeo(p.kind), lam(p.kind ? 0x6a4a2a : 0x4a3a5a, 0x0a0608));
        m.rotation.y = p.rot;
        const aura = new THREE.Mesh(ringGeo, basic(0xb88aff, 1.6, 0, true));
        aura.scale.setScalar(0.8);
        aura.position.y = 0.04;
        g.add(m, aura);
        p.mesh = m;
        p.aura = aura;
        break;
      }
      case 'painting': {
        const fr = new THREE.Group();
        fr.add(new THREE.Mesh(merged('w5_pa0', (b) => {
          b(1.3, 1.6, 0.1, 0, 1.4, 0);
          b(0.08, 1.4, 0.08, -0.4, 0.7, -0.2, 0.25, 0, 0);
          b(0.08, 1.4, 0.08, 0.4, 0.7, -0.2, 0.25, 0, 0);
        }), lam(0x8a6a2a, 0x1a1004)));
        fr.add(new THREE.Mesh(merged('w5_pa1', (b) => b(1.05, 1.35, 0.02, 0, 1.4, 0.06)), lam(0x5a4a7a, 0x1a1030)));
        const eyes = new THREE.Mesh(merged('w5_pa2', (b) => {
          b(0.22, 0.12, 0.02, -0.2, 1.6, 0.08);
          b(0.22, 0.12, 0.02, 0.2, 1.6, 0.08);
        }), glowMat(0x5affb8, 2.2));
        fr.add(eyes);
        // vira o quadro para a câmera (isométrica)
        fr.rotation.y = Math.PI / 4;
        g.add(fr);
        p.eyes = eyes;
        p.frame = fr;
        break;
      }
      case 'chand': {
        const ch = new THREE.Group();
        ch.add(new THREE.Mesh(merged('w5_ch0', (b, a) => {
          a(new THREE.TorusGeometry(0.75, 0.05, 5, 18), 0, 0, 0, Math.PI / 2, 0, 0);
          a(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5), 0, 0.45, 0);
          for (let k = 0; k < 4; k++) b(0.05, 0.05, 0.75, 0, 0.25, 0, 0.6, (k / 4) * TAU, 0);
        }), lam(0xd8b050, 0x2a1e08)));
        ch.add(new THREE.Mesh(merged('w5_ch1', (b, a) => {
          for (let k = 0; k < 6; k++) a(new THREE.SphereGeometry(0.09, 6, 4), Math.cos((k / 6) * TAU) * 0.75, 0.12, Math.sin((k / 6) * TAU) * 0.75);
        }), glowMat(0xffd88a, 2.2)));
        const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4, 4), lam(0x8a7a4a, 0x100c04));
        chain.position.y = p.y + 2.6;
        ch.position.y = p.y;
        const sh = new THREE.Mesh(discGeo, basic(0xffd88a, 1.2, 0.15, true));
        sh.scale.setScalar(1.3);
        sh.position.y = 0.03;
        g.add(ch, chain, sh);
        p.ch = ch;
        p.chain = chain;
        p.sh = sh;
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
const v3 = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const ATCHIM = () => L('ATCHIM!', 'ACHOO!');

export function updateWilds5(d, dt, p, W) {
  const alive = p && p.alive;
  const id = G.theme && G.theme.id;
  if (!WILD5_IDS.includes(id)) return;
  const cx = G.camFocus.x;
  const cz = G.camFocus.z;
  acc += dt;
  slowT -= dt;
  const slow = slowT <= 0;
  if (slow) slowT = 0.25;

  // partículas do ambiente
  if (acc > 0.08) {
    acc = 0;
    if (id === 'greenhouse') { if (Math.random() < 0.45) particle(cx + rr(-13, 13), rr(0.5, 3), cz + rr(-12, 12), rr(-0.2, 0.2), rr(0.05, 0.2), rr(-0.2, 0.2), 0xffe85a, 0.04, 3, 0, 0); }
    else if (id === 'kitchen') { if (Math.random() < 0.3) particle(cx + rr(-13, 13), rr(0.3, 1), cz + rr(-12, 12), 0, rr(0.4, 0.8), 0, 0xe8e8f0, 0.07, 2, 0, 0); }
    else if (id === 'sky') { if (Math.random() < 0.4) particle(cx + rr(-14, 14), rr(-1, 1), cz + rr(-13, 13), rr(0.3, 0.8), 0, 0, 0xffffff, 0.12, 3, 0, 0); }
    else if (id === 'mansion') { if (Math.random() < 0.25) particle(cx + rr(-13, 13), rr(0.5, 3), cz + rr(-12, 12), rr(-0.3, 0.3), rr(-0.1, 0.1), rr(-0.3, 0.3), 0xb88aff, 0.05, 2.5, 0, 0); }
  }

  // ---- chapas da cozinha: frio → aquecendo → quente ----
  if (d.grill && W.grill) {
    const gr = d.grill;
    gr.t -= dt;
    if (gr.t <= 0) {
      gr.st = gr.st === 'cold' ? 'warm' : gr.st === 'warm' ? 'hot' : 'cold';
      gr.t = gr.st === 'cold' ? rr(4, 6) : gr.st === 'warm' ? 1.3 : 2.6;
      W.grill.mat.color.copy(GRILL_COL[gr.st]);
      if (gr.st !== 'cold') W.grill.mat.color.multiplyScalar(gk(gr.st === 'hot' ? 1.8 : 1.2));
      if (gr.st === 'hot' && alive && nearCam(p.x, p.z, 1)) sfx.flame && sfx.flame();
    }
    if (gr.st === 'warm') W.grill.mat.opacity = 0.6 + Math.abs(Math.sin(G.t * 12)) * 0.35;
    else W.grill.mat.opacity = 0.85;
    gr.tick -= dt;
    if (gr.st === 'hot' && gr.tick <= 0) {
      gr.tick = 0.5;
      if (alive && featAt(d, p.x, p.z) === FEAT.GRILL) {
        damagePlayer(dmgBase(p) * 0.45);
        burst(p.x, 0.3, p.z, 0xff6a1a, 6, 3, 0.06, 0.4, { up: 2 });
      }
      for (const e of G.enemies) {
        if (!movable(e) || !nearCam(e.x, e.z, 18) || featAt(d, e.x, e.z) !== FEAT.GRILL) continue;
        damageEnemy(e, foeDmg(p, 0.9), false, { noProc: true });
        applyStatus(e, { burn: 0.6 });
        if (Math.random() < 0.5) burst(e.x, 0.4, e.z, 0xff6a1a, 5, 3, 0.06, 0.4, { up: 2 });
      }
    }
  }

  // ---- rajada de vento no céu ----
  if (d.gust && W.arrows) {
    const gu = d.gust;
    // evento de atenção rodando (G.evStill): sem vento (não começa e o que estava soprando para)
    if (G.evStill) {
      if (gu.st !== 'idle') {
        gu.st = 'idle';
        W.arrows.visible = false;
      }
      gu.t = Math.max(gu.t, 2);
    }
    gu.t -= dt;
    if (gu.st === 'idle' && gu.t <= 0) {
      const a = Math.floor(Math.random() * 4) * (Math.PI / 2);
      gu.dx = Math.round(Math.cos(a));
      gu.dz = Math.round(Math.sin(a));
      gu.st = 'warn';
      gu.t = 1.6;
      if (alive) floatText(p.x, 2.6, p.z, L('VENTO!', 'WIND!'), 'info');
      W.arrows.visible = true;
    } else if (gu.st === 'warn' && gu.t <= 0) {
      gu.st = 'blow';
      gu.t = 3;
    } else if (gu.st === 'blow') {
      if (alive) {
        p.kx += gu.dx * 12 * dt;
        p.kz += gu.dz * 12 * dt;
      }
      for (const e of G.enemies) {
        if (!movable(e) || e.boss || !nearCam(e.x, e.z, 20)) continue;
        e.kx += gu.dx * 45 * dt;
        e.kz += gu.dz * 45 * dt;
        // arrastado: se não sai do lugar, bateu em algo e se machuca
        if (slow && !isWalkable(d, e.x + gu.dx * (e.r + 0.3), e.z + gu.dz * (e.r + 0.3))) damageEnemy(e, foeDmg(p, 0.7), false, { noProc: true });
      }
      if (Math.random() < dt * 25) particle(cx - gu.dx * 13 + rr(-13, 13) * Math.abs(gu.dz), rr(0.3, 2), cz - gu.dz * 12 + rr(-12, 12) * Math.abs(gu.dx), gu.dx * 14, 0, gu.dz * 14, 0xffffff, 0.06, 1.6, 0, 0);
      if (gu.t <= 0) {
        gu.st = 'idle';
        gu.t = rr(7, 11);
        W.arrows.visible = false;
      }
    }
    if (W.arrows.visible) {
      // setas em volta da câmera, correndo na direção do vento
      const ang = Math.atan2(-gu.dz, gu.dx);
      const run = (G.t * 4) % 3;
      for (let k = 0; k < 12; k++) {
        const ox = ((k % 4) - 1.5) * 6;
        const oz = (Math.floor(k / 4) - 1) * 6;
        v3.set(cx + ox + gu.dx * run, 0.08, cz + oz + gu.dz * run);
        m4.makeRotationY(ang).setPosition(v3);
        W.arrows.setMatrixAt(k, m4);
      }
      W.arrows.instanceMatrix.needsUpdate = true;
      W.arrows.material.opacity = gu.st === 'warn' ? 0.25 + Math.abs(Math.sin(G.t * 10)) * 0.3 : 0.55;
    }
  }

  // ---- nuvens fofas: quicam o jogador para a frente ----
  if (W.fluff && alive && !p.leap && !p.dash && featAt(d, p.x, p.z) === FEAT.FLUFF && !(p.fluffCd > G.t)) {
    const l = Math.hypot(p.ivx || 0, p.ivz || 0);
    if (l > 0.5) {
      let r = 3;
      while (r > 0.5 && !isWalkable(d, p.x + (p.ivx / l) * r, p.z + (p.ivz / l) * r)) r -= 0.5;
      if (r > 1) {
        p.leap = { sx: p.x, sz: p.z, tx: p.x + (p.ivx / l) * r, tz: p.z + (p.ivz / l) * r, t: 0, dur: 0.55, mult: 0.8, color: 0xffffff, radius: 1.8 };
        p.fluffCd = G.t + 1.2;
        burst(p.x, 0.2, p.z, 0xffffff, 12, 3, 0.1, 0.5, { up: 2 });
        sfx.dash();
      }
    }
  }

  for (const pr of d.props) {
    switch (pr.type) {
      // ---- Estufa ----
      case 'sprink': {
        if (!pr.arm || !nearCam(pr.x, pr.z, 18)) break;
        pr.a += dt * 1.3 * pr.dir;
        pr.arm.rotation.y = -pr.a;
        if (Math.random() < dt * 14) {
          const r = rr(0.5, pr.len);
          particle(pr.x + Math.cos(pr.a) * r, 0.8, pr.z + Math.sin(pr.a) * r, 0, rr(0.5, 1.5), 0, 0x8ae8ff, 0.05, 0.5, 4, 0);
        }
        if (!slow) break;
        // quem está no jato fica molhado (choque ou gelo depois = reação)
        for (const e of G.enemies) {
          if (!e.alive || e.inert) continue;
          const dx = e.x - pr.x;
          const dz = e.z - pr.z;
          const l = Math.hypot(dx, dz);
          if (l > pr.len || Math.abs(wrapA(Math.atan2(dz, dx) - pr.a)) > 0.35) continue;
          e.wetT = Math.max(e.wetT || 0, 4);
          if (e.burnT > 0 && e.burnKind === 'fire') e.burnT = 0;
        }
        break;
      }
      case 'pollen': {
        if (!pr.head) break;
        pr.head.rotation.y += dt * 0.6;
        pr.t -= dt;
        const o = pr.cloud.material;
        if (o.opacity > 0) o.opacity = Math.max(0, o.opacity - dt * 0.25);
        if (pr.t > 0 || !nearCam(pr.x, pr.z, 15)) break;
        // puf: nuvem de pólen, os inimigos dentro espirram (ficam tontos)
        pr.t = rr(4, 7);
        o.opacity = 0.4;
        burst(pr.x, 1.2, pr.z, 0xffe85a, 26, 3, 0.09, 0.9, { up: 1 });
        let n = 0;
        for (const e of G.enemies) {
          if (!movable(e) || e.boss || Math.hypot(e.x - pr.x, e.z - pr.z) > 2.6) continue;
          e.stun = Math.max(e.stun || 0, 1.4);
          if (n++ < 3) floatText(e.x, 2, e.z, ATCHIM(), 'info');
        }
        break;
      }
      // ---- Cozinha ----
      case 'toaster': {
        if (!pr.slots) break;
        if (pr.fly) {
          const f = pr.fly;
          f.t += dt;
          const k = Math.min(1, f.t / f.dur);
          pr.toast.position.set(f.sx + (f.tx - f.sx) * k, 0.8 + Math.sin(k * Math.PI) * 4, f.sz + (f.tz - f.sz) * k);
          pr.toast.rotation.x += dt * 9;
          if (k < 1) break;
          // torrada caiu
          pr.toast.visible = false;
          pr.fly = null;
          ringFx(f.tx, f.tz, 1.5, 0xd8a05a, 0.35);
          burst(f.tx, 0.4, f.tz, 0xd8a05a, 14, 4, 0.08, 0.5, { up: 2 });
          if (nearCam(f.tx, f.tz, 14)) sfx.punch();
          if (alive && Math.hypot(p.x - f.tx, p.z - f.tz) < 1.4) damagePlayer(dmgBase(p) * 0.8);
          for (const e of G.enemies) {
            if (!movable(e) || Math.hypot(e.x - f.tx, e.z - f.tz) > 1.4) continue;
            damageEnemy(e, foeDmg(p, 2.4), false, { noProc: true });
            if (!e.boss) e.stun = Math.max(e.stun || 0, 0.6);
          }
          break;
        }
        pr.t -= dt;
        pr.slots.material.opacity = 1;
        if (pr.t > 0 || !alive || Math.hypot(p.x - pr.x, p.z - pr.z) > 10) break;
        pr.t = rr(3.5, 5.5);
        // mira perto do jogador (às vezes num inimigo perto dele)
        const tx = p.x + rr(-1.5, 1.5);
        const tz = p.z + rr(-1.5, 1.5);
        if (!isWalkable(d, tx, tz)) break;
        telegraphFx(tx, tz, 1.4, 1.1, 0xff8a3d);
        pr.fly = { sx: pr.x, sz: pr.z, tx, tz, t: 0, dur: 1.1 };
        pr.toast.visible = true;
        sfx.click();
        break;
      }
      // ---- Mundo Pixelado ----
      case 'qblock': {
        if (!pr.box) break;
        pr.cd = Math.max(0, pr.cd - dt);
        pr.hop = Math.max(0, pr.hop - dt * 4);
        pr.box.position.y = 1.9 + Math.sin(pr.hop * Math.PI) * 0.35;
        if (pr.n <= 0 || pr.cd > 0 || !touched(p, pr.x, pr.z, 0.8)) break;
        pr.n--;
        pr.cd = 0.5;
        pr.hop = 1;
        const heart = Math.random() < 0.25;
        if (heart) spawnPickup('orb', pr.x, pr.z, {});
        else spawnPickup('credits', pr.x, pr.z, { amount: credits(0.6) });
        burst(pr.x, 2.6, pr.z, heart ? 0xff3355 : 0xffd23d, 12, 3, 0.08, 0.5, { up: 3 });
        sfx.coin();
        if (pr.n <= 0) {
          // caixa usada: fica marrom
          pr.box.material = lam(0x7a4a20, 0x100804);
        }
        break;
      }
      case 'pxcoin': {
        if (pr.got || !pr.mesh) break;
        pr.mesh.rotation.y += dt * 4;
        if (!alive || Math.hypot(p.x - pr.x, p.z - pr.z) > 0.8) break;
        pr.got = true;
        pr.group.visible = false;
        spawnPickup('credits', p.x, p.z, { amount: Math.max(1, Math.round(credits(0.18))) });
        burst(pr.x, 0.7, pr.z, 0xffd23d, 6, 2, 0.06, 0.3, { up: 2 });
        sfx.coin();
        break;
      }
      case 'pipe': {
        if (!pr.ring) break;
        pr.cd = Math.max(0, pr.cd - dt);
        pr.ring.material.opacity = pr.cd > 0 ? 0.15 : 0.35 + Math.sin(G.t * 4) * 0.15;
        if (pr.cd > 0 || !alive || p.leap || p.dash || Math.hypot(p.x - pr.x, p.z - pr.z) > 0.7) break;
        // entra no cano e sai no outro
        const to = pr.to;
        let ox = 0;
        let oz = 0;
        for (const [a, b] of [[1.3, 0], [0, 1.3], [-1.3, 0], [0, -1.3]]) {
          if (!isWalkable(d, to.x + a, to.z + b)) continue;
          ox = a;
          oz = b;
          break;
        }
        burst(p.x, 1, p.z, 0x5aff8a, 14, 3, 0.08, 0.4, { up: 2 });
        p.x = to.x + ox;
        p.z = to.z + oz;
        p.kx = 0;
        p.kz = 0;
        pr.cd = to.cd = 2;
        burst(p.x, 1.2, p.z, 0x5aff8a, 18, 4, 0.08, 0.5, { up: 3 });
        floatText(p.x, 2.4, p.z, L('CANO!', 'WARP!'), 'info');
        sfx.dash();
        break;
      }
      // ---- Mansão ----
      case 'haunt': {
        if (!pr.mesh) break;
        if (pr.st === 'idle') {
          pr.t -= dt;
          pr.aura.material.opacity = 0;
          if (pr.t > 0 || !alive || !nearCam(pr.hx, pr.hz, 14) || Math.hypot(p.x - pr.hx, p.z - pr.hz) > 8) break;
          // levita e mira no jogador: mede até a parede
          const dx = p.x - pr.hx;
          const dz = p.z - pr.hz;
          const l = Math.hypot(dx, dz) || 1;
          pr.ux = dx / l;
          pr.uz = dz / l;
          let len = 0;
          while (len < 14 && isWalkable(d, pr.hx + pr.ux * (len + 0.6), pr.hz + pr.uz * (len + 0.6))) len += 0.5;
          if (len < 2.5) {
            pr.t = 1.5;
            break;
          }
          pr.st = 'lift';
          pr.t = 1.1;
          pr.hitP = false;
          lineTelegraph(pr.hx, pr.hz, Math.atan2(pr.uz, pr.ux), len, 1.2, 1.1, 0xb88aff);
          sfx.telegraph && sfx.telegraph();
        } else if (pr.st === 'lift') {
          pr.t -= dt;
          pr.aura.material.opacity = 0.6;
          pr.mesh.position.set(rr(-0.04, 0.04), 0.9 * (1 - pr.t / 1.1), rr(-0.04, 0.04));
          if (pr.t <= 0) pr.st = 'fly';
        } else if (pr.st === 'fly') {
          const nx = pr.x + pr.ux * 13 * dt;
          const nz = pr.z + pr.uz * 13 * dt;
          pr.mesh.rotation.y += dt * 10;
          if (!isWalkable(d, nx + pr.ux * 0.5, nz + pr.uz * 0.5)) {
            // bateu na parede: quebra e volta a montar depois
            pr.st = 'gone';
            pr.t = 7;
            pr.group.visible = false;
            burst(pr.x, 0.8, pr.z, 0x8a6a4a, 18, 5, 0.08, 0.5, { up: 2 });
            if (nearCam(pr.x, pr.z, 14)) sfx.punch();
            for (const e of G.enemies) if (e.hauntHit === pr) e.hauntHit = null;
            break;
          }
          pr.x = nx;
          pr.z = nz;
          pr.group.position.set(pr.x, 0, pr.z);
          if (alive && !pr.hitP && Math.hypot(p.x - pr.x, p.z - pr.z) < 0.6 + p.r) {
            pr.hitP = true;
            damagePlayer(dmgBase(p) * 0.9);
            knock(p, pr.x - pr.ux, pr.z - pr.uz, 8);
          }
          for (const e of G.enemies) {
            if (!movable(e) || e.hauntHit === pr || Math.hypot(e.x - pr.x, e.z - pr.z) > 0.6 + e.r) continue;
            e.hauntHit = pr;
            damageEnemy(e, foeDmg(p, 3) + (e.boss ? 0 : e.maxHp * 0.12), false, { noProc: true });
            if (!e.boss) knock(e, pr.x - pr.ux, pr.z - pr.uz, 12);
            burst(e.x, 0.8, e.z, 0xb88aff, 8, 4, 0.06, 0.4);
          }
        } else {
          pr.t -= dt;
          if (pr.t > 0) break;
          // o fantasma arruma o móvel de volta no lugar
          pr.st = 'idle';
          pr.t = rr(2, 4);
          pr.x = pr.hx;
          pr.z = pr.hz;
          pr.group.position.set(pr.x, 0, pr.z);
          pr.mesh.position.set(0, 0, 0);
          pr.group.visible = true;
        }
        break;
      }
      case 'painting': {
        if (pr.broken || !pr.eyes) break;
        // golpe quebra o quadro (e solta créditos)
        if (alive && p.swing > 0.4 && Math.hypot(p.x - pr.x, p.z - pr.z) < 1.6) {
          pr.broken = true;
          pr.group.visible = false;
          burst(pr.x, 1.4, pr.z, 0x8a6a2a, 22, 5, 0.08, 0.6, { up: 2 });
          spawnPickup('credits', pr.x, pr.z, { amount: credits(0.8) });
          sfx.punch();
          break;
        }
        pr.cd -= dt;
        if (pr.st === 'idle') {
          pr.eyes.material.opacity = 1;
          pr.eyes.scale.setScalar(1);
          if (pr.cd > 0 || !alive || Math.hypot(p.x - pr.x, p.z - pr.z) > 5) break;
          pr.st = 'aim';
          pr.t = 0.8;
        } else {
          pr.t -= dt;
          pr.eyes.scale.setScalar(1 + Math.abs(Math.sin(G.t * 16)) * 0.6);
          if (pr.t > 0) break;
          pr.st = 'idle';
          pr.cd = rr(2.5, 3.5);
          if (!alive) break;
          const dx = p.x - pr.x;
          const dz = p.z - pr.z;
          const l = Math.hypot(dx, dz) || 1;
          spawnProjectile({ from: 'enemy', x: pr.x + (dx / l) * 0.5, z: pr.z + (dz / l) * 0.5, y: 1.5, dx: dx / l, dz: dz / l, speed: 8, life: 1.6, dmg: dmgBase(p) * 0.6, color: 0x5affb8, size: 0.18, r: 0.2 });
          sfx.zap && sfx.zap();
        }
        break;
      }
      case 'chand': {
        if (!pr.ch || pr.st === 'down') break;
        if (pr.st === 'idle') {
          pr.ch.rotation.y += dt * 0.3;
          // cai quando o jogador ou 2 inimigos passam embaixo
          let under = alive && Math.hypot(p.x - pr.x, p.z - pr.z) < 1.8;
          if (!under && slow && nearCam(pr.x, pr.z, 14)) {
            let n = 0;
            for (const e of G.enemies) if (e.alive && !e.inert && Math.hypot(e.x - pr.x, e.z - pr.z) < 1.6) n++;
            under = n >= 2;
          }
          if (!under) break;
          pr.st = 'shake';
          pr.t = 1.0;
          telegraphFx(pr.x, pr.z, 1.8, 1.0, 0xffd88a);
        } else if (pr.st === 'shake') {
          pr.t -= dt;
          pr.ch.position.x = Math.sin(G.t * 40) * 0.08;
          if (pr.t <= 0) {
            pr.st = 'fall';
            pr.chain.visible = false;
          }
        } else if (pr.st === 'fall') {
          pr.y -= dt * 14;
          pr.ch.position.y = Math.max(0.15, pr.y);
          if (pr.y > 0.15) break;
          pr.st = 'down';
          pr.sh.visible = false;
          ringFx(pr.x, pr.z, 2, 0xffd88a, 0.4);
          burst(pr.x, 0.4, pr.z, 0xffd88a, 26, 6, 0.08, 0.6, { up: 3 });
          if (nearCam(pr.x, pr.z, 14)) sfx.explode();
          if (alive && Math.hypot(p.x - pr.x, p.z - pr.z) < 1.8) damagePlayer(dmgBase(p) * 1.1);
          for (const e of G.enemies) {
            if (!movable(e) || Math.hypot(e.x - pr.x, e.z - pr.z) > 1.8) continue;
            damageEnemy(e, foeDmg(p, 4) + (e.boss ? 0 : e.maxHp * 0.15), false, { noProc: true });
            if (!e.boss) e.stun = Math.max(e.stun || 0, 1);
          }
        }
        break;
      }
    }
  }
}
