// Eventos de andar, oitava leva (Plano 3, Fase F): Mapa do Tesouro, Foto Safári, Mancala, Laser Tag, Forca,
// Derruba Latas, Corredor dos Pêndulos, Choca o Ovo, Pinball Gigante e Labirinto Giratório.
// Mesmo contrato dos outros (setup/update/hud/save/load/intro), registrados em events.js (MAIN_EVENTS, EVENT_INFO, KIND).
// Só usam andar, ficar parado numa placa, encostar e atacar (teclado, controle e toque).
// Atenção: importa events.js, events3.js, events4.js e events6.js (circular): nada daqui roda no topo do módulo, só dentro das funções.
import * as THREE from 'three';
import { G } from './state.js';
import { L } from './i18n.js';
import { rr } from './utils.js';
import { box } from './models.js';
import { burst, ringFx } from './fx.js';
import { sfx } from './audio.js';
import { banner } from './ui.js';
import { mats, put, groupAt, lightMat, setLight, flatMat, near, findSpot, complete, failed, eventHurt, hitTarget, dropTarget } from './events.js';
import { tag, setTag, frame, bot, sphere } from './events3.js';
import { scrGroup, loc, toW, say, plate, plateAt, dwell, dwellHold, sendTo, cyl, rint, rpick } from './events4.js';
import { mk, hitsNow, wrongAns, TRIES } from './events6.js';

// matriz de apoio para os InstancedMesh (sementes): só THREE, pode ficar no topo
const DUMMY = new THREE.Object3D();
// placa "invisível" (só a área de pisar): o realce é uma peça só que acompanha a casa escolhida
const ghost = (x, z, w, h) => ({ x, z, w, h, fill: { opacity: 0 } });
function hiCell(E, need) {
  const q = E.dk >= 0 ? E.plates[E.dk] : null;
  E.hi.visible = !!q;
  if (!q) return;
  E.hi.position.set(q.x, 0.07, q.z);
  E.hiMat.opacity = E.fired ? 0.1 : 0.12 + Math.min(1, E.dw / need) * 0.45;
}
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// embaralha durante o jogo (rodada nova: não precisa da semente do andar)
function mix(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ==================================================================
// 171. Mapa do Tesouro: o mapa mostra os marcos e o X; cave na casa certa do campo de areia
// ==================================================================
const TR_COL = 0xffc23d;
const TR_N = 4;
const TR_CS = 0.8;
const TR_OZ = 0.5; // centro do campo (z local)
const TR_MS = 0.2; // casa do mapa
const TR_MZ = -2.0; // mapa (z local)
const TR_ROUNDS = 3;
const trCell = (k) => [(k % TR_N) * TR_CS - (TR_N * TR_CS) / 2 + TR_CS / 2, ((k / TR_N) | 0) * TR_CS - (TR_N * TR_CS) / 2 + TR_CS / 2 + TR_OZ];
const trMap = (k) => [(k % TR_N) * TR_MS - (TR_N * TR_MS) / 2 + TR_MS / 2, ((k / TR_N) | 0) * TR_MS - (TR_N * TR_MS) / 2 + TR_MS / 2 + TR_MZ];
// marcos: palmeira, pedra e caveira (o mesmo desenho no campo e no mapa)
function trMark(kind, s, M) {
  const m = new THREE.Group();
  if (kind === 0) {
    put(m, cyl(), M.wood, 0, 0.5, 0, 0.07, 1.0, 0.07);
    put(m, mats().oct, M.leaf, 0, 1.05, 0, 0.42, 0.14, 0.42);
  } else if (kind === 1) {
    put(m, mats().oct, M.rock, 0, 0.22, 0, 0.32, 0.26, 0.28);
  } else {
    put(m, sphere(), M.bone, 0, 0.22, 0, 0.2, 0.2, 0.2);
    put(m, box(0.06, 0.06, 0.03), mats().dark, -0.07, 0.25, 0.18);
    put(m, box(0.06, 0.06, 0.03), mats().dark, 0.07, 0.25, 0.18);
  }
  m.scale.setScalar(s);
  return m;
}
const treasure = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = scrGroup(s);
    const H = (TR_N * TR_CS) / 2;
    const fg = new THREE.Group();
    fg.position.z = TR_OZ;
    g.add(fg);
    put(fg, box(H * 2, 0.03, H * 2), flatMat(0xc9a25a, 0.45), 0, 0.02, 0);
    frame(fg, H, H, lightMat(TR_COL, 0.6));
    // do andar 12 em diante o campo e o mapa ficam sem a grade: só os marcos ajudam
    const grid = floor < 12;
    if (grid) {
      const gl = flatMat(0xffe7a0, 0.22);
      for (let t = 1; t < TR_N; t++) {
        put(fg, box(H * 2, 0.02, 0.03), gl, 0, 0.04, -H + t * TR_CS);
        put(fg, box(0.03, 0.02, H * 2), gl, -H + t * TR_CS, 0.04, 0);
      }
    }
    // mapa num cavalete
    const mh = (TR_N * TR_MS) / 2;
    put(g, cyl(), mats().metal, -mh - 0.05, 0.45, TR_MZ, 0.04, 0.9, 0.04);
    put(g, cyl(), mats().metal, mh + 0.05, 0.45, TR_MZ, 0.04, 0.9, 0.04);
    put(g, box(mh * 2 + 0.16, 0.04, mh * 2 + 0.16), new THREE.MeshLambertMaterial({ color: 0xe8d4a0 }), 0, 0.92, TR_MZ);
    const ml = new THREE.MeshBasicMaterial({ color: 0x8a6a3a });
    for (let t = 0; t <= TR_N; t++) {
      if (!grid && t > 0 && t < TR_N) continue;
      put(g, box(mh * 2, 0.01, 0.015), ml, 0, 0.945, TR_MZ - mh + t * TR_MS);
      put(g, box(0.015, 0.01, mh * 2), ml, -mh + t * TR_MS, 0.945, TR_MZ);
    }
    tag(g, '🗺️', 0xffffff, 0, 1.45, TR_MZ - 0.35, 0.55);
    const M = { wood: new THREE.MeshLambertMaterial({ color: 0x8a5a2a }), leaf: lightMat(0x39ff88, 0.9), rock: new THREE.MeshLambertMaterial({ color: 0x7a7a88 }), bone: lightMat(0xe8e8ff, 0.9) };
    const marks = [];
    const minis = [];
    for (let k = 0; k < 3; k++) {
      const m = trMark(k, 1, M);
      g.add(m);
      marks.push(m);
      const n = trMark(k, 0.2, M);
      g.add(n);
      minis.push(n);
    }
    const xg = new THREE.Group();
    const xm = lightMat(0xff3355, 1.6);
    put(xg, box(0.19, 0.02, 0.045), xm, 0, 0, 0).rotation.y = Math.PI / 4;
    put(xg, box(0.19, 0.02, 0.045), xm, 0, 0, 0).rotation.y = -Math.PI / 4;
    xg.visible = false;
    g.add(xg);
    const plates = [];
    for (let k = 0; k < TR_N * TR_N; k++) {
      const [x, z] = trCell(k);
      plates.push(ghost(x, z, TR_CS, TR_CS));
    }
    const hiMat = flatMat(0xffe7a0, 0);
    const hi = put(g, box(TR_CS - 0.08, 0.03, TR_CS - 0.08), hiMat, 0, 0.07, 0);
    hi.visible = false;
    const holes = [];
    for (let k = 0; k < TRIES + 2; k++) {
      const h = put(g, mats().disc, mats().dark, 0, 0.055, 0, 0.26, 1, 0.26);
      h.visible = false;
      holes.push(h);
    }
    const chest = new THREE.Group();
    put(chest, box(0.5, 0.32, 0.36), M.wood, 0, 0.16, 0);
    put(chest, box(0.52, 0.06, 0.38), lightMat(TR_COL, 1.4), 0, 0.34, 0);
    chest.visible = false;
    g.add(chest);
    return { kind: 'treasure', x: s.x, z: s.z, rot: true, g, plates, hi, hiMat, marks, minis, xg, holes, chest, lm: [], X: -1, dug: [], phase: 'play', t: 0, st: 'idle', miss: 0, ok: 0, dk: -1, dw: 0, fired: false };
  },
  round(E) {
    const cells = mix([...Array(TR_N * TR_N).keys()]);
    E.lm = cells.slice(0, 3);
    E.X = cells[3];
    E.lm.forEach((k, i) => {
      const [x, z] = trCell(k);
      E.marks[i].position.set(x, 0, z);
      const [mx, mz] = trMap(k);
      E.minis[i].position.set(mx, 0.94, mz);
    });
    const [mx, mz] = trMap(E.X);
    E.xg.position.set(mx, 0.955, mz);
    E.xg.visible = true;
    for (const h of E.holes) h.visible = false;
    E.dug = [];
    E.chest.visible = false;
    E.phase = 'play';
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('MAPA DO TESOURO!', 'TREASURE MAP!'), L('Cave onde o X marca', 'Dig where X marks the spot'));
      treasure.round(E);
      return;
    }
    if (E.phase === 'wait') {
      dwellHold(E, E.plates);
      E.hi.visible = false;
      E.t -= dt;
      E.chest.position.y = Math.min(0.05, E.chest.position.y + dt * 0.6);
      if (E.t <= 0) treasure.round(E);
      return;
    }
    const k = dwell(E, E.plates, dt, 0.6);
    hiCell(E, 0.6);
    if (k < 0) return;
    const [x, z] = trCell(k);
    if (E.lm.includes(k) || E.dug.includes(k)) {
      sfx.deny();
      say(E, E.lm.includes(k) ? L('NÃO DÁ PARA CAVAR AQUI', 'CANNOT DIG HERE') : L('JÁ CAVOU AQUI', 'ALREADY DUG'), 'up', x, z);
      return;
    }
    E.dug.push(k);
    const w = toW(E, x, z);
    burst(w.x, 0.3, w.z, 0xc9a25a, 14, 3, 0.06, 0.5, { up: 1 });
    if (k === E.X) {
      E.ok++;
      sfx.coin();
      E.chest.position.set(x, -0.3, z);
      E.chest.visible = true;
      burst(w.x, 0.6, w.z, TR_COL, 20, 4, 0.07, 0.6, { up: 1.4 });
      say(E, L('TESOURO!', 'TREASURE!'), 'crit', x, z);
      if (E.ok >= TR_ROUNDS) {
        treasure.dim(E);
        complete(E, 1.3 - E.miss * 0.05, L('TESOURO ACHADO!', 'TREASURE FOUND!'), L(`${E.miss} buracos vazios`, `${E.miss} empty holes`), E.x, E.z, { extra: E.miss === 0 });
        return;
      }
      E.phase = 'wait';
      E.t = 1.8;
      return;
    }
    // buraco vazio + dica de distância (quente/morno/frio)
    const h = E.holes.find((o) => !o.visible);
    if (h) {
      h.position.set(x, 0.055, z);
      h.visible = true;
    }
    const dd = Math.abs((k % TR_N) - (E.X % TR_N)) + Math.abs(((k / TR_N) | 0) - ((E.X / TR_N) | 0));
    E.miss++;
    sfx.deny();
    say(E, `${dd <= 1 ? L('QUENTE!', 'HOT!') : dd === 2 ? L('MORNO', 'WARM') : L('FRIO', 'COLD')} (${E.miss}/${TRIES})`, 'hurt', x, z);
    if (E.miss >= TRIES) {
      treasure.dim(E);
      failed(E, L('Cavou buracos demais e não achou o baú.', 'Too many holes and no chest.'));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no mapa', 'reach the map') : `${E.ok}/${TR_ROUNDS} 💰 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.xg.visible = false;
    E.hi.visible = false;
  },
  intro: () => L(`o mapa no cavalete mostra o campo de areia de cima: os marcos (palmeira, pedra, caveira) e um X vermelho. Fique parado na casa do campo que bate com o X para cavar. Errou? A dica diz se está quente (perto), morno ou frio. ${TR_ROUNDS} tesouros; ${TRIES} buracos vazios e acabou.`, `the map on the easel shows the sand field from above: the landmarks (palm, rock, skull) and a red X. Stand still on the field square that matches the X to dig. Missed? The hint says hot (close), warm or cold. ${TR_ROUNDS} treasures; ${TRIES} empty holes and it is over.`),
});

// ==================================================================
// 172. Foto Safári: bichinhos neon passeiam; fique parado e espere o pedido entrar no visor (sem intrusos)
// ==================================================================
const SF_COL = 0x7aff5a;
const SF_R = 2.9;
const SF_NEED = 5;
const SF_FR = 0.8; // raio do visor
const SF_STILL = 0.6;
const SF_SP = () => [
  { icon: '🦋', col: 0xff4df0, name: L('BORBOLETA', 'BUTTERFLY') },
  { icon: '🐸', col: 0x39ff88, name: L('SAPO', 'FROG') },
  { icon: '🐞', col: 0xff3355, name: L('JOANINHA', 'LADYBUG') },
];
function sfCritter(sp) {
  const m = new THREE.Group();
  const c = { m };
  if (sp === 0) {
    put(m, box(0.06, 0.06, 0.24), mats().dark, 0, 0, 0);
    const wing = lightMat(0xff4df0, 1.3);
    c.wl = put(m, box(0.26, 0.02, 0.22), wing, -0.14, 0, 0);
    c.wr = put(m, box(0.26, 0.02, 0.22), wing, 0.14, 0, 0);
  } else if (sp === 1) {
    put(m, sphere(), lightMat(0x39ff88, 0.9), 0, 0.14, 0, 0.2, 0.14, 0.22);
    const eye = lightMat(0xffffff, 1.2);
    put(m, sphere(), eye, -0.08, 0.27, 0.12, 0.05, 0.05, 0.05);
    put(m, sphere(), eye, 0.08, 0.27, 0.12, 0.05, 0.05, 0.05);
  } else {
    put(m, sphere(), lightMat(0xff3355, 1.1), 0, 0.08, 0, 0.16, 0.1, 0.19);
    put(m, sphere(), mats().dark, 0, 0.1, 0.17, 0.08, 0.07, 0.06);
    for (const [x, z] of [[-0.07, -0.05], [0.07, 0.03], [-0.05, 0.08]]) put(m, sphere(), mats().dark, x, 0.17, z, 0.035, 0.02, 0.035);
  }
  return c;
}
const safari = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.1);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().disc, flatMat(0x1a3a1a, 0.45), 0, 0.02, 0, SF_R, 1, SF_R);
    put(g, mats().ring, lightMat(SF_COL, 0.6), 0, 0.03, 0, SF_R, 1, SF_R);
    const bush = new THREE.MeshLambertMaterial({ color: 0x2a6a2a });
    for (let k = 0; k < 5; k++) {
      const a = rr(0, Math.PI * 2);
      const r = rr(1.3, 2.5);
      put(g, sphere(), bush, Math.cos(a) * r, 0.12, Math.sin(a) * r, 0.3, 0.2, 0.3);
    }
    const crit = [];
    for (let k = 0; k < 6; k++) {
      const c = sfCritter(k % 3);
      g.add(c.m);
      const a = rr(0, Math.PI * 2);
      const r = rr(0.8, 2.3);
      Object.assign(c, { sp: k % 3, x: Math.cos(a) * r, z: Math.sin(a) * r, h: rr(0, Math.PI * 2), ph: rr(0, 6), flee: 0 });
      c.m.position.set(c.x, 0, c.z);
      crit.push(c);
    }
    const vfMat = lightMat(0xffffff, 0.9);
    const vf = put(g, mats().ring, vfMat, 0, 0.06, 0, SF_FR, 1, SF_FR);
    vf.visible = false;
    const focMat = flatMat(0xffffff, 0);
    const foc = put(g, mats().disc, focMat, 0, 0.05, 0, SF_FR, 1, SF_FR);
    foc.visible = false;
    const want = tag(g, '', 0xffffff, 0, 2.5, 0, 0.7, 4);
    want.visible = false;
    return { kind: 'safari', x: s.x, z: s.z, g, crit, vf, vfMat, foc, focMat, want, w: 0, time: floor >= 12 ? 60 : 75, still: 0, calm: 0, cd: 0, lpx: 0, lpz: 0, st: 'idle', miss: 0, ok: 0 };
  },
  ask(E) {
    let w = rint(0, 2);
    if (w === E.w && Math.random() < 0.6) w = (w + 1) % 3;
    E.w = w;
    const sp = SF_SP()[w];
    setTag(E.want, `📷 ${sp.icon} ${sp.name}`, sp.col);
  },
  // os bichos passeiam sempre; fogem de quem corre perto e chegam perto de quem fica parado
  move(E, dt, lx, lz, mv) {
    const t = G.t;
    for (const c of E.crit) {
      const dx = c.x - lx;
      const dz = c.z - lz;
      const dd = Math.hypot(dx, dz);
      if (mv > 1.2 && dd < 1.7) c.flee = 1.2;
      c.flee -= dt;
      if (c.flee > 0 && dd > 0.01) c.h = Math.atan2(dz, dx);
      else {
        c.h += (Math.random() - 0.5) * 2.4 * dt;
        // curiosos: com o jogador parado faz tempo, chegam devagar
        if (E.calm > 1.5 && dd < 2.4 && dd > 0.5) c.h += wrapA(Math.atan2(-dz, -dx) - c.h) * Math.min(1, 0.6 * dt);
      }
      const r = Math.hypot(c.x, c.z);
      if (r > SF_R - 0.5) c.h += wrapA(Math.atan2(-c.z, -c.x) - c.h) * Math.min(1, 3 * dt);
      let v = (c.sp === 0 ? 0.75 : c.sp === 1 ? 0.55 : 0.4) * (c.flee > 0 ? 2.4 : 1);
      if (c.sp === 1) v *= Math.max(0, Math.sin(t * 5 + c.ph)) * 2; // sapo anda aos pulos
      c.x += Math.cos(c.h) * v * dt;
      c.z += Math.sin(c.h) * v * dt;
      const r2 = Math.hypot(c.x, c.z);
      if (r2 > SF_R - 0.25) {
        c.x *= (SF_R - 0.25) / r2;
        c.z *= (SF_R - 0.25) / r2;
      }
      const y = c.sp === 0 ? 0.6 + Math.sin(t * 2 + c.ph) * 0.15 : c.sp === 1 ? Math.max(0, Math.sin(t * 5 + c.ph)) * 0.25 : 0;
      c.m.position.set(c.x, y, c.z);
      c.m.rotation.y = Math.PI / 2 - c.h;
      if (c.wl) {
        const f = 0.35 + 0.65 * Math.abs(Math.sin(t * 14 + c.ph));
        c.wl.scale.x = c.wr.scale.x = f;
        c.wl.position.x = -0.03 - 0.11 * f;
        c.wr.position.x = 0.03 + 0.11 * f;
      }
    }
  },
  update(E, dt) {
    const p = G.player;
    const lx = p.x - E.x;
    const lz = p.z - E.z;
    const pr = Math.hypot(lx, lz);
    const mv = Math.hypot(p.x - E.lpx, p.z - E.lpz) / Math.max(dt, 1e-3);
    E.lpx = p.x;
    E.lpz = p.z;
    E.calm = mv < 0.3 ? E.calm + dt : 0;
    safari.move(E, dt, lx, lz, mv);
    if (E.st === 'idle') {
      if (pr > SF_R + 0.3 || !p.alive) return;
      E.st = 'run';
      banner(L('FOTO SAFÁRI!', 'PHOTO SAFARI!'), L('Fique parado e espere o bicho', 'Stand still and wait for the critter'));
      E.want.visible = true;
      safari.ask(E);
      return;
    }
    E.time -= dt;
    if (E.time <= 0) {
      safari.dim(E);
      failed(E, L('O tempo do safári acabou.', 'Safari time ran out.'));
      return;
    }
    const inside = pr < SF_R && p.alive;
    E.vf.position.set(lx, 0.06, lz);
    E.foc.position.set(lx, 0.05, lz);
    E.vf.visible = E.foc.visible = inside;
    E.cd -= dt;
    if (!inside || mv > 0.3 || E.cd > 0) {
      E.still = 0;
      E.focMat.opacity = 0;
      setLight(E.vfMat, 0xffffff, 0.9);
      return;
    }
    E.still += dt;
    let want = null;
    let other = false;
    for (const c of E.crit) {
      if (Math.hypot(c.x - lx, c.z - lz) >= SF_FR) continue;
      if (c.sp === E.w) want = c;
      else other = true;
    }
    E.focMat.opacity = Math.min(1, E.still / SF_STILL) * 0.2;
    // intruso no visor: a câmera espera (anel laranja) até ele sair
    setLight(E.vfMat, other ? 0xff9a3d : want ? 0x39ff88 : 0xffffff, want && !other ? 1.5 : 0.9);
    if (E.still < SF_STILL || !want || other) return;
    // clique! o flash espanta quem está no visor
    E.still = 0;
    E.cd = 1.0;
    burst(p.x, 1.2, p.z, 0xffffff, 16, 4, 0.06, 0.4, { up: 0.5 });
    ringFx(p.x, p.z, SF_FR, 0xffffff, 0.3);
    sfx.click();
    for (const c of E.crit) if (Math.hypot(c.x - lx, c.z - lz) < SF_FR + 0.4) c.flee = 1.0;
    E.ok++;
    sfx.coin();
    say(E, `${L('FOTO!', 'SNAP!')} ${E.ok}/${SF_NEED}`, 'crit', lx, lz);
    if (E.ok >= SF_NEED) {
      safari.dim(E);
      complete(E, 1.1 + Math.min(0.3, E.time / 150), L('ÁLBUM COMPLETO!', 'ALBUM COMPLETE!'), L(`sobraram ${Math.ceil(E.time)}s`, `${Math.ceil(E.time)}s left`), E.x, E.z, { extra: E.time > 30 });
      return;
    }
    safari.ask(E);
  },
  hud: (E) => (E.st === 'idle' ? L('entre no safári', 'enter the safari') : `${SF_SP()[E.w].icon} · ${E.ok}/${SF_NEED} 📷 · ⏱ ${Math.ceil(E.time)}s`),
  dim(E) {
    E.want.visible = false;
    E.vf.visible = false;
    E.foc.visible = false;
  },
  intro: () => L(`o letreiro pede um bicho (borboleta, sapo ou joaninha). Fique parado dentro da área: quando o bicho pedido entra no círculo do visor, a foto sai sozinha. Se outro bicho estiver no círculo junto, a câmera espera (anel laranja) ele sair. Correr perto espanta os bichos; parado, eles chegam perto. ${SF_NEED} fotos antes de o tempo acabar.`, `the sign asks for a critter (butterfly, frog or ladybug). Stand still inside the area: when the requested critter enters the viewfinder circle, the photo snaps by itself. If another critter is in the circle too, the camera waits (orange ring) until it leaves. Running nearby scares them; standing still makes them come closer. ${SF_NEED} photos before the time runs out.`),
});

// ==================================================================
// 173. Mancala: semeie as sementes de uma casa, uma por casa no sentido anti-horário; termine com mais no seu depósito
// ==================================================================
const MC_YOU = 0x3dc7ff;
const MC_BOT = 0xff3355;
const MC_SEEDS = 3;
const MC_GAMES = 3;
const MC_DX = 0.75;
const MC_BZ = 1.35; // botões (z local)
// casas 0–5: suas (embaixo, da esquerda para a direita), 6: seu depósito (direita),
// 7–12: do robô (em cima, da direita para a esquerda), 13: depósito do robô (esquerda)
function mcPos(k) {
  if (k < 6) return [(k - 2.5) * MC_DX, 0.45];
  if (k === 6) return [2.55, 0];
  if (k < 13) return [(2.5 - (k - 7)) * MC_DX, -0.45];
  return [-2.55, 0];
}
const mcOpp = (k) => 12 - k;
const mcStore = (who) => (who === 1 ? 6 : 13);
const mcSide = (who) => (who === 1 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);
// simula a jogada inteira (o robô escolhe com isso)
function mcSim(b0, k, who) {
  const b = b0.slice();
  let n = b[k];
  b[k] = 0;
  let at = k;
  while (n > 0) {
    at = (at + 1) % 14;
    if (at === mcStore(3 - who)) continue;
    b[at]++;
    n--;
  }
  const extra = at === mcStore(who);
  if (!extra && mcSide(who).includes(at) && b[at] === 1 && b[mcOpp(at)] > 0) {
    b[mcStore(who)] += b[mcOpp(at)] + 1;
    b[mcOpp(at)] = 0;
    b[at] = 0;
  }
  return { extra, gain: b[mcStore(who)] - b0[mcStore(who)] };
}
const mancala = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(5.8, 0.08, 1.75), new THREE.MeshLambertMaterial({ color: 0x5a3a22 }), 0, 0.04, 0);
    put(g, box(5.86, 0.03, 1.8), lightMat(0xffb347, 0.5), 0, 0.02, 0);
    const hole = flatMat(0x140a04, 0.9);
    for (let k = 0; k < 14; k++) {
      const [x, z] = mcPos(k);
      const store = k === 6 || k === 13;
      const col = k < 7 ? MC_YOU : MC_BOT;
      if (store) {
        put(g, box(0.5, 0.02, 1.3), hole, x, 0.09, z);
        put(g, box(0.54, 0.015, 1.34), lightMat(col, 0.8), x, 0.085, z);
      } else {
        put(g, mats().disc, hole, x, 0.09, z, 0.28, 1, 0.28);
        put(g, mats().ring, lightMat(col, 0.7), x, 0.095, z, 0.3, 1, 0.3);
      }
    }
    const seeds = new THREE.InstancedMesh(sphere(), new THREE.MeshBasicMaterial({ color: 0xffffff }), MC_SEEDS * 12);
    seeds.setColorAt(0, new THREE.Color(0xffffff));
    seeds.count = 0;
    seeds.frustumCulled = false;
    g.add(seeds);
    const tags = [];
    for (let k = 0; k < 14; k++) {
      const [x, z] = mcPos(k);
      const store = k === 6 || k === 13;
      tags.push(tag(g, '', 0xffffff, x, store ? 0.95 : 0.4, store ? 0 : z + (k < 6 ? 0.42 : -0.42), store ? 0.55 : 0.36));
    }
    const btn = [];
    for (let k = 0; k < 6; k++) btn.push(plate(g, (k - 2.5) * MC_DX, MC_BZ, 0.62, 0.62, MC_YOU, 0.7));
    bot(g, MC_BOT, 0, -1.4, 0.7);
    const turnT = tag(g, '', 0xffffff, 0, 2.0, -1.4, 0.55, 4);
    const cols = [0xffd23d, 0x7affc8, 0xff7ad7, 0x9a7aff].map((c) => new THREE.Color(c).multiplyScalar(1.3));
    return { kind: 'mancala', x: s.x, z: s.z, rot: true, g, seeds, tags, btn, turnT, cols, b: new Array(14).fill(0), turn: 'you', sow: null, phase: 'play', t: 0, st: 'idle', miss: 0, ok: 0, dk: -1, dw: 0, fired: false };
  },
  reset(E) {
    E.b.fill(MC_SEEDS);
    E.b[6] = 0;
    E.b[13] = 0;
    E.turn = 'you';
    E.phase = 'play';
    E.sow = null;
    mancala.paint(E);
  },
  paint(E) {
    let n = 0;
    for (let k = 0; k < 14; k++) {
      const [x, z] = mcPos(k);
      const store = k === 6 || k === 13;
      for (let i = 0; i < E.b[k] && n < MC_SEEDS * 12; i++) {
        const a = i * 2.4;
        const r = Math.min(0.2, 0.05 + 0.045 * Math.sqrt(i));
        const lay = store ? Math.floor(i / 14) : Math.floor(i / 8);
        DUMMY.position.set(x + Math.cos(a) * (store ? Math.min(r, 0.16) : r), 0.14 + lay * 0.06, z + Math.sin(a) * r * (store ? 2.6 : 1));
        DUMMY.scale.setScalar(0.065);
        DUMMY.updateMatrix();
        E.seeds.setMatrixAt(n, DUMMY.matrix);
        E.seeds.setColorAt(n, E.cols[(k * 7 + i) % 4]);
        n++;
      }
      setTag(E.tags[k], String(E.b[k]), store ? (k === 6 ? MC_YOU : MC_BOT) : 0xffffff);
    }
    E.seeds.count = n;
    E.seeds.instanceMatrix.needsUpdate = true;
    if (E.seeds.instanceColor) E.seeds.instanceColor.needsUpdate = true;
    const tx = E.phase === 'end' ? '' : E.turn === 'you' ? L('SUA VEZ', 'YOUR TURN') : E.turn === 'bot' ? L('VEZ DO ROBÔ', 'ROBOT TURN') : '';
    setTag(E.turnT, tx, E.turn === 'you' ? MC_YOU : MC_BOT);
    E.btn.forEach((q, k) => setLight(q.ring, E.turn === 'you' && E.b[k] ? MC_YOU : 0x334455, E.turn === 'you' && E.b[k] ? 0.9 : 0.4));
  },
  start(E, k, who) {
    E.sow = { who, at: k, n: E.b[k] };
    E.b[k] = 0;
    E.t = 0.2;
    E.turn = 'sow';
    sfx.click();
    mancala.paint(E);
  },
  land(E, who, at) {
    const [x, z] = mcPos(at);
    const w = toW(E, x, z);
    if (at === mcStore(who)) {
      say(E, who === 1 ? L('JOGUE DE NOVO!', 'GO AGAIN!') : L('ROBÔ DE NOVO', 'ROBOT AGAIN'), who === 1 ? 'crit' : 'up', x, z);
      if (who === 1) sfx.coin();
      if (!mancala.over(E)) mancala.turnTo(E, who);
      return;
    }
    if (mcSide(who).includes(at) && E.b[at] === 1 && E.b[mcOpp(at)] > 0) {
      const got = E.b[mcOpp(at)] + 1;
      E.b[mcStore(who)] += got;
      E.b[mcOpp(at)] = 0;
      E.b[at] = 0;
      say(E, `${who === 1 ? L('CAPTUROU', 'CAPTURED') : L('ROBÔ CAPTUROU', 'ROBOT CAPTURED')} +${got}`, who === 1 ? 'crit' : 'hurt', x, z);
      burst(w.x, 0.4, w.z, who === 1 ? MC_YOU : MC_BOT, 14, 3, 0.05, 0.4, { up: 0.8 });
      if (who === 1) sfx.coin();
      else sfx.deny();
    }
    if (!mancala.over(E)) mancala.turnTo(E, 3 - who);
  },
  turnTo(E, who) {
    E.turn = who === 1 ? 'you' : 'bot';
    E.t = 0.9;
    mancala.paint(E);
  },
  // um lado vazio: cada um guarda o que sobrou do seu lado e acaba a partida
  over(E) {
    const a = mcSide(1).every((k) => !E.b[k]);
    const b = mcSide(2).every((k) => !E.b[k]);
    if (!a && !b) return false;
    for (const k of mcSide(1)) {
      E.b[6] += E.b[k];
      E.b[k] = 0;
    }
    for (const k of mcSide(2)) {
      E.b[13] += E.b[k];
      E.b[k] = 0;
    }
    mancala.end(E);
    return true;
  },
  end(E) {
    const you = E.b[6];
    const rob = E.b[13];
    E.phase = 'end';
    mancala.paint(E);
    if (you > rob) {
      mancala.dim(E);
      complete(E, 1.3 - E.miss * 0.1, L('MANCALA!', 'MANCALA!'), `${you} × ${rob}`, E.x, E.z, { extra: E.miss === 0 && you >= 22 });
      return;
    }
    if (you === rob) {
      say(E, L('EMPATE: DE NOVO', 'DRAW: AGAIN'), 'up');
      E.t = 2.5;
      return;
    }
    E.miss++;
    sfx.deny();
    say(E, L(`O ROBÔ GANHOU (${E.miss}/${MC_GAMES})`, `THE ROBOT WON (${E.miss}/${MC_GAMES})`), 'hurt');
    if (E.miss >= MC_GAMES) {
      mancala.dim(E);
      failed(E, L(`O robô ganhou ${MC_GAMES} partidas.`, `The robot won ${MC_GAMES} games.`));
      return;
    }
    E.t = 2.5;
  },
  choose(E) {
    const list = mcSide(2).filter((k) => E.b[k]);
    if (Math.random() < (G.floor < 12 ? 0.4 : 0.2)) return rpick(list); // às vezes joga qualquer casa
    let best = list[0];
    let bv = -1e9;
    for (const k of list) {
      const r = mcSim(E.b, k, 2);
      const v = r.gain + (r.extra ? 2.5 : 0) + Math.random() * 0.6;
      if (v > bv) {
        bv = v;
        best = k;
      }
    }
    return best;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('MANCALA!', 'MANCALA!'), L('Semeie e guarde mais sementes', 'Sow and store more seeds'));
      mancala.reset(E);
      return;
    }
    if (E.phase === 'end') {
      dwellHold(E, E.btn);
      E.t -= dt;
      if (E.t <= 0) mancala.reset(E);
      return;
    }
    if (E.sow) {
      dwellHold(E, E.btn);
      E.t -= dt;
      if (E.t > 0) return;
      E.t = 0.15;
      const S = E.sow;
      S.at = (S.at + 1) % 14;
      if (S.at === mcStore(3 - S.who)) S.at = (S.at + 1) % 14;
      E.b[S.at]++;
      S.n--;
      sfx.seq(S.n % 6);
      mancala.paint(E);
      if (S.n > 0) return;
      E.sow = null;
      mancala.land(E, S.who, S.at);
      return;
    }
    if (E.turn === 'you') {
      const k = dwell(E, E.btn, dt, 0.45);
      if (k < 0) return;
      if (!E.b[k]) {
        sfx.deny();
        say(E, L('CASA VAZIA', 'EMPTY PIT'), 'up', ...mcPos(k));
        return;
      }
      mancala.start(E, k, 1);
      return;
    }
    dwellHold(E, E.btn);
    E.t -= dt;
    if (E.t > 0) return;
    mancala.start(E, mancala.choose(E), 2);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no tabuleiro', 'reach the board') : `🙂 ${E.b[6]} × ${E.b[13]} 🤖 · ${E.turn === 'you' ? L('sua vez', 'your turn') : L('robô', 'robot')} · ${E.miss}/${MC_GAMES} ✖`),
  dim(E) {
    E.turnT.visible = false;
    E.btn.forEach((q) => setLight(q.ring, 0x334455, 0.4));
  },
  intro: () => L(`você joga com as casas de baixo (azuis) e guarda no depósito da direita. Fique parado no botão embaixo de uma casa: as sementes dela vão uma por casa para a direita, sobem para o seu depósito e seguem pelas casas do robô. A última caiu no seu depósito? Jogue de novo. Caiu numa casa sua vazia? Captura as sementes da casa em frente. Quando um lado esvazia, ganha quem tem mais. ${MC_GAMES} derrotas e acabou.`, `you play the bottom pits (blue) and store in the right-hand store. Stand still on the button below a pit: its seeds go one per pit to the right, into your store and on through the robot's pits. Last seed in your store? Go again. Landed in an empty pit of yours? You capture the seeds across from it. When a side runs empty, whoever has more wins. ${MC_GAMES} losses and it is over.`),
});

// ==================================================================
// 174. Laser Tag: 3 robôs andam pela arena e atiram com aviso; esconda-se atrás das colunas e acerte cada um
// ==================================================================
const LT_COL = 0x3dc7ff;
const LT_R = 2.9;
const LT_COVERS = [[-1.0, -0.85], [1.0, -0.85], [-1.0, 0.85], [1.0, 0.85]];
const LT_CH = 0.3; // meio lado das colunas
const LT_BOTS = 3;
const ltCover = (x, z, m = 0) => LT_COVERS.some(([cx, cz]) => Math.abs(x - cx) < LT_CH + m && Math.abs(z - cz) < LT_CH + m);
const lasertag = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.1);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().disc, flatMat(0x0a1830, 0.5), 0, 0.02, 0, LT_R, 1, LT_R);
    put(g, mats().ring, lightMat(LT_COL, 0.6), 0, 0.03, 0, LT_R, 1, LT_R);
    const edge = lightMat(LT_COL, 1.2);
    for (const [x, z] of LT_COVERS) {
      put(g, box(LT_CH * 2, 0.9, LT_CH * 2), mats().metal, x, 0.45, z);
      put(g, box(LT_CH * 2 + 0.04, 0.05, LT_CH * 2 + 0.04), edge, x, 0.92, z);
    }
    const bots = [];
    for (let k = 0; k < LT_BOTS; k++) {
      const a = (k / LT_BOTS) * Math.PI * 2 + 0.5;
      const b = bot(g, 0xff3355, Math.cos(a) * 2.4, Math.sin(a) * 2.4, 0.75);
      b.vest = lightMat(0xff3355, 1.2);
      put(b.m, box(0.76, 0.12, 0.54), b.vest, 0, 0.95, 0);
      b.e = hitTarget(s.x + b.x, s.z + b.z, 0.38, 1.2, L('Robô', 'Robot'));
      Object.assign(b, { hits: 0, hp: floor >= 12 ? 4 : 3, a, tx: b.x, tz: b.z, ft: rr(1.5, 2.5), aim: 0, ax: 0, az: 0, out: false, fl: 0 });
      const aim = put(g, box(0.03, 0.02, 1), flatMat(0xff3355, 0.5), 0, 0.07, 0);
      aim.visible = false;
      b.line = aim;
      bots.push(b);
    }
    const bolts = [];
    for (let k = 0; k < 4; k++) {
      const m = put(g, box(0.1, 0.1, 0.4), lightMat(0xff3355, 2.2), 0, 0.75, 0);
      m.visible = false;
      bolts.push({ m, on: false, x: 0, z: 0, vx: 0, vz: 0 });
    }
    return { kind: 'lasertag', x: s.x, z: s.z, g, bots, bolts, pvx: 0, pvz: 0, plx: 0, plz: 0, st: 'idle', miss: 0, ok: 0 };
  },
  fire(E, b) {
    const q = E.bolts.find((o) => !o.on);
    if (!q) return;
    const dx = b.ax - b.x;
    const dz = b.az - b.z;
    const l = Math.hypot(dx, dz) || 1;
    const v = G.floor >= 12 ? 6.5 : 5.5;
    Object.assign(q, { on: true, x: b.x + (dx / l) * 0.45, z: b.z + (dz / l) * 0.45, vx: (dx / l) * v, vz: (dz / l) * v });
    q.m.visible = true;
    q.m.rotation.y = Math.atan2(dx, dz);
    sfx.laser();
  },
  update(E, dt) {
    const p = G.player;
    const lx = p.x - E.x;
    const lz = p.z - E.z;
    if (E.st === 'idle') {
      if (!near(E, LT_R + 0.3)) return;
      E.st = 'run';
      banner(L('LASER TAG!', 'LASER TAG!'), L('Acerte os 3 robôs e fuja dos tiros', 'Tag the 3 robots and dodge the shots'));
      for (const b of E.bots) hitsNow(b);
      return;
    }
    // colunas de verdade: o jogador não atravessa
    for (const [cx, cz] of LT_COVERS) {
      const ox = lx - cx;
      const oz = lz - cz;
      const px = LT_CH + p.r - Math.abs(ox);
      const pz = LT_CH + p.r - Math.abs(oz);
      if (px > 0 && pz > 0) {
        if (px < pz) p.x += Math.sign(ox || 1) * px;
        else p.z += Math.sign(oz || 1) * pz;
      }
    }
    const spd = G.floor >= 12 ? 1.3 : 1.0;
    // velocidade do jogador (suavizada) para a mira adiantar
    const k0 = Math.min(1, dt * 6);
    E.pvx += ((lx - E.plx) / Math.max(dt, 1e-3) - E.pvx) * k0;
    E.pvz += ((lz - E.plz) / Math.max(dt, 1e-3) - E.pvz) * k0;
    E.plx = lx;
    E.plz = lz;
    const bv = G.floor >= 12 ? 6.5 : 5.5;
    for (const b of E.bots) {
      if (b.out) continue;
      const h = hitsNow(b);
      if (h > 0) {
        b.hp -= h;
        b.fl = 0.25;
        // apanhar não cancela a mira: quem está colado leva o tiro
        if (b.aim <= 0) b.ft = Math.max(b.ft, 0.8);
        sfx.punch();
        if (b.hp <= 0) {
          b.out = true;
          E.ok++;
          const w = { x: E.x + b.x, z: E.z + b.z };
          burst(w.x, 0.9, w.z, 0xff3355, 24, 5, 0.07, 0.6, { up: 1.2 });
          ringFx(w.x, w.z, 1.2, 0xff3355, 0.4);
          sfx.explode();
          say(E, L('FORA!', 'OUT!'), 'crit', b.x, b.z);
          b.m.visible = false;
          dropTarget(b);
          if (E.ok >= LT_BOTS) {
            lasertag.dim(E);
            complete(E, 1.3 - E.miss * 0.05, L('ARENA LIMPA!', 'ARENA CLEARED!'), L(`atingido ${E.miss} vezes`, `tagged ${E.miss} times`), E.x, E.z, { extra: E.miss === 0 });
            return;
          }
          continue;
        }
        say(E, `${b.hp}`, 'up', b.x, b.z);
      }
      b.fl -= dt;
      setLight(b.vest, b.fl > 0 ? 0xffffff : 0xff3355, b.fl > 0 ? 2 : 1.2);
      if (b.aim > 0) {
        // mira: segue o jogador e trava no fim
        b.aim -= dt;
        if (b.aim > 0.15) {
          const tt = Math.hypot(lx - b.x, lz - b.z) / bv;
          const lead = G.floor >= 12 ? 0.8 : 0.6;
          b.ax = lx + E.pvx * tt * lead;
          b.az = lz + E.pvz * tt * lead;
        }
        const dx = b.ax - b.x;
        const dz = b.az - b.z;
        const l = Math.hypot(dx, dz);
        b.line.position.set(b.x + dx / 2, 0.07, b.z + dz / 2);
        b.line.scale.z = l;
        b.line.rotation.y = Math.atan2(dx, dz);
        b.m.rotation.y = Math.atan2(dx, dz);
        if (b.aim <= 0) {
          b.line.visible = false;
          lasertag.fire(E, b);
          b.ft = G.floor >= 12 ? rr(1.6, 2.6) : rr(2.2, 3.2);
        }
      } else {
        // jogador perto: foge pela borda para o lado oposto
        b.run = (b.run || 0) - dt;
        if (b.run <= 0 && Math.hypot(lx - b.x, lz - b.z) < 1.3) {
          b.run = 0.8;
          const ba = Math.atan2(b.z, b.x);
          b.a = ba + Math.sign(wrapA(ba - Math.atan2(lz, lx)) || 1) * 1.3;
          const r = 2.2 + Math.random() * 0.4;
          b.tx = Math.cos(b.a) * r;
          b.tz = Math.sin(b.a) * r;
        }
        const dx = b.tx - b.x;
        const dz = b.tz - b.z;
        const l = Math.hypot(dx, dz);
        if (l < 0.08) {
          b.a += (Math.random() - 0.5) * 2.2;
          const r = 2.2 + Math.random() * 0.4;
          b.tx = Math.cos(b.a) * r;
          b.tz = Math.sin(b.a) * r;
        } else {
          const v = b.run > 0 ? spd * 1.6 : spd;
          b.x += (dx / l) * Math.min(l, v * dt);
          b.z += (dz / l) * Math.min(l, v * dt);
          b.m.rotation.y = Math.atan2(dx, dz);
        }
        b.ft -= dt;
        if (b.ft <= 0 && p.alive) {
          b.aim = 0.65;
          b.line.visible = true;
          sfx.telegraph();
        }
      }
      b.m.position.set(b.x, 0, b.z);
      b.e.x = E.x + b.x;
      b.e.z = E.z + b.z;
    }
    for (const q of E.bolts) {
      if (!q.on) continue;
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      q.m.position.set(q.x, 0.75, q.z);
      if (ltCover(q.x, q.z, 0.05) || Math.hypot(q.x, q.z) > LT_R + 0.6) {
        if (ltCover(q.x, q.z, 0.05)) burst(E.x + q.x, 0.75, E.z + q.z, LT_COL, 6, 2, 0.04, 0.3);
        q.on = false;
        q.m.visible = false;
        continue;
      }
      if (Math.hypot(q.x - lx, q.z - lz) < p.r + 0.1) {
        q.on = false;
        q.m.visible = false;
        if (eventHurt(0.04, E.x + q.x, E.z + q.z, 3)) {
          wrongAns(E, L('ATINGIDO!', 'TAGGED!'));
          if (E.miss >= TRIES) {
            lasertag.dim(E);
            failed(E, L('Os robôs te acertaram demais.', 'The robots tagged you too many times.'));
            return;
          }
        }
      }
    }
  },
  hud: (E) => (E.st === 'idle' ? L('entre na arena', 'enter the arena') : `${E.ok}/${LT_BOTS} 🤖 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const b of E.bots) {
      b.line.visible = false;
      dropTarget(b);
      if (E.st === 'done') b.m.visible = false;
    }
    for (const q of E.bolts) {
      q.on = false;
      q.m.visible = false;
    }
  },
  intro: () => L(`3 robôs de colete andam pela arena. Antes de atirar, uma linha vermelha mostra a mira: saia dela ou se esconda atrás de uma coluna (as colunas seguram os tiros). Bata ou encoste em cada robô até o colete apagar. ${TRIES} tiros levados e acabou.`, `3 robots in vests walk around the arena. Before each shot a red line shows the aim: step out of it or hide behind a pillar (pillars block shots). Hit or touch each robot until its vest goes dark. ${TRIES} hits taken and it is over.`),
});

// ==================================================================
// 175. Forca: adivinhe as letras da palavra pela categoria; cada letra errada desce o robô na piscina de ácido
// ==================================================================
const HG_COL = 0xb06bff;
const HG_WORDS = 3;
const HG_LIVES = 4;
const HG_LOST = 3;
const HG_KEYS = 10; // letras na mesa (com 4 vidas, chutar tudo pode perder)
const HG_BANK = () =>
  L(
    {
      ANIMAL: ['GATO', 'PATO', 'SAPO', 'LOBO', 'URSO', 'COBRA', 'TIGRE', 'ZEBRA', 'PEIXE'],
      FRUTA: ['UVA', 'PERA', 'MANGA', 'KIWI', 'BANANA', 'AMORA', 'COCO'],
      COR: ['AZUL', 'ROXO', 'VERDE', 'ROSA', 'PRETO', 'CINZA'],
    },
    {
      ANIMAL: ['CAT', 'DOG', 'FROG', 'BEAR', 'LION', 'TIGER', 'ZEBRA', 'SHARK'],
      FRUIT: ['PEAR', 'PLUM', 'MANGO', 'LEMON', 'GRAPE', 'MELON', 'KIWI'],
      COLOR: ['BLUE', 'PINK', 'GREEN', 'BLACK', 'WHITE', 'GRAY'],
    },
  );
const HG_X = 2.05; // robô pendurado (x, z locais)
const HG_Z = -0.75;
const hangman = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = scrGroup(s);
    const btn = [];
    const lbl = [];
    for (let k = 0; k < HG_KEYS; k++) {
      const x = ((k % 5) - 2) * 0.8;
      const z = k < 5 ? 0.6 : 1.45;
      btn.push(plate(g, x, z, 0.7, 0.7, HG_COL, 0.7));
      lbl.push(tag(g, '', 0xffffff, x, 0.55, z, 0.6));
    }
    const wordT = tag(g, '', 0xffffff, -0.35, 1.7, -1.0, 0.75, 6);
    const catT = tag(g, '', HG_COL, -0.35, 2.35, -1.0, 0.5, 5);
    // guindaste sobre a piscina de ácido
    put(g, mats().disc, lightMat(0x39ff88, 0.8), HG_X, 0.04, HG_Z, 0.45, 1, 0.45);
    put(g, mats().ring, mats().metal, HG_X, 0.05, HG_Z, 0.5, 1, 0.5);
    put(g, box(0.1, 2.6, 0.1), mats().metal, HG_X + 0.6, 1.3, HG_Z);
    put(g, box(0.7, 0.08, 0.08), mats().metal, HG_X + 0.27, 2.6, HG_Z);
    const rope = put(g, cyl(), mats().dark, HG_X, 2.0, HG_Z, 0.02, 1, 0.02);
    const rb = bot(g, HG_COL, HG_X, HG_Z, 0.5);
    return { kind: 'hangman', x: s.x, z: s.z, rot: true, g, btn, lbl, wordT, catT, rope, rb, y: 1.2, W: '', keys: [], got: [], bad: [], used: [], wr: 0, phase: 'play', t: 0, st: 'idle', miss: 0, ok: 0, dk: -1, dw: 0, fired: false };
  },
  word(E) {
    const bank = HG_BANK();
    const cat = rpick(Object.keys(bank));
    let w = rpick(bank[cat]);
    for (let t = 0; t < 6 && E.used.includes(w); t++) w = rpick(bank[cat]);
    E.used.push(w);
    E.W = w;
    E.got = [];
    E.bad = [];
    E.wr = 0;
    const set = [...new Set(w)];
    const pool = mix('AEIOURSTLNMCDPBGV'.split('').filter((c) => !set.includes(c)));
    E.keys = mix(set.concat(pool.slice(0, HG_KEYS - set.length)));
    E.keys.forEach((c, i) => {
      setTag(E.lbl[i], c, 0xffffff);
      setLight(E.btn[i].ring, HG_COL, 0.7);
    });
    setTag(E.catT, cat, HG_COL);
    E.phase = 'play';
    E.rb.m.visible = true;
    hangman.show(E, false);
  },
  show(E, all) {
    setTag(E.wordT, E.W.split('').map((c) => (all || E.got.includes(c) ? c : '_')).join(' '), all ? 0xff3355 : 0xffffff);
  },
  update(E, dt) {
    // o robô desce um degrau por letra errada
    const ty = E.phase === 'lost' ? -0.6 : 1.25 - E.wr * 0.27;
    E.y += (ty - E.y) * Math.min(1, dt * 4);
    E.rb.m.position.y = E.y;
    const top = 2.6;
    const bot0 = E.y + 0.85;
    E.rope.scale.y = Math.max(0.05, top - bot0);
    E.rope.position.y = (top + bot0) / 2;
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('FORCA!', 'HANGMAN!'), L('Adivinhe a palavra letra por letra', 'Guess the word letter by letter'));
      hangman.word(E);
      return;
    }
    if (E.phase !== 'play') {
      dwellHold(E, E.btn);
      E.t -= dt;
      if (E.phase === 'lost' && E.y < 0.1) E.rb.m.visible = false;
      if (E.t <= 0) hangman.word(E);
      return;
    }
    const k = dwell(E, E.btn, dt, 0.45);
    if (k < 0) return;
    const c = E.keys[k];
    const q = E.btn[k];
    if (E.got.includes(c) || E.bad.includes(c)) {
      sfx.deny();
      return;
    }
    if (E.W.includes(c)) {
      E.got.push(c);
      setLight(q.ring, 0x39ff88, 1.3);
      sfx.coin();
      hangman.show(E, false);
      if (!E.W.split('').every((ch) => E.got.includes(ch))) return;
      E.ok++;
      say(E, L('PALAVRA CERTA!', 'WORD SOLVED!'), 'crit', -0.35, -1.0);
      const w = toW(E, -0.35, -1.0);
      burst(w.x, 1.6, w.z, HG_COL, 22, 4, 0.07, 0.6, { up: 1.2 });
      if (E.ok >= HG_WORDS) {
        hangman.dim(E);
        complete(E, 1.3 - E.miss * 0.1, L('VOCÊ SALVOU O ROBÔ!', 'YOU SAVED THE ROBOT!'), L(`${E.miss} palavras perdidas`, `${E.miss} words lost`), E.x, E.z, { extra: E.miss === 0 });
        return;
      }
      E.phase = 'win';
      E.t = 1.6;
      return;
    }
    E.bad.push(c);
    E.wr++;
    setLight(q.ring, 0x333344, 0.4);
    setTag(E.lbl[k], c, 0x555566);
    sfx.deny();
    say(E, `${L('NÃO TEM', 'NOT THERE')} (${E.wr}/${HG_LIVES})`, 'hurt', q.x, q.z);
    if (E.wr < HG_LIVES) return;
    // robô no ácido: palavra perdida
    E.miss++;
    E.phase = 'lost';
    E.t = 2.4;
    hangman.show(E, true);
    const w = toW(E, HG_X, HG_Z);
    burst(w.x, 0.3, w.z, 0x39ff88, 24, 4, 0.07, 0.6, { up: 1.4 });
    say(E, `${L('ERA', 'IT WAS')} ${E.W} (${E.miss}/${HG_LOST})`, 'hurt', HG_X, HG_Z);
    if (E.miss >= HG_LOST) {
      hangman.dim(E);
      failed(E, L(`Perdeu ${HG_LOST} palavras.`, `Lost ${HG_LOST} words.`));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nas letras', 'reach the letters') : `${E.ok}/${HG_WORDS} · ${E.wr}/${HG_LIVES} ✖ · ${E.miss}/${HG_LOST} 🤖`),
  dim(E) {
    E.wordT.visible = false;
    E.catT.visible = false;
    E.lbl.forEach((t) => (t.visible = false));
    E.btn.forEach((q) => setLight(q.ring, 0x334455, 0.4));
    if (E.st === 'done') E.wr = 0;
  },
  intro: () => L(`a palavra está escondida no painel e a categoria aparece em cima. Fique parado numa letra para chutar: se a palavra tem a letra, ela aparece; se não, o robô desce um pouco na piscina de ácido. ${HG_LIVES} letras erradas e ele cai (palavra perdida, vem outra). Acerte ${HG_WORDS} palavras; ${HG_LOST} perdidas e acabou.`, `the word is hidden on the panel and its category shows above it. Stand still on a letter to guess: if the word has it, it shows up; if not, the robot drops a bit toward the acid pool. ${HG_LIVES} wrong letters and it falls in (word lost, a new one comes). Solve ${HG_WORDS} words; ${HG_LOST} lost and it is over.`),
});

// ==================================================================
// 176. Derruba Latas: a mira passeia pela mesa; pise na placa para arremessar e derrube as 3 pirâmides
// ==================================================================
const CN_COL = 0xff4d75;
const CN_X = [-1.2, 0, 1.2];
const CN_TZ = -1.6; // mesa
const CN_PZ = 1.9; // placa de arremesso
const CN_AMP = 1.65;
const CN_ROUNDS = 3;
const CN_OFF = [[-0.28, 0], [0, 0], [0.28, 0], [-0.14, 1], [0.14, 1], [0, 2]]; // x, fileira
const cans = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.7);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(3.5, 0.5, 0.55), new THREE.MeshLambertMaterial({ color: 0x5a3a22 }), 0, 0.25, CN_TZ);
    put(g, box(3.55, 0.04, 0.6), lightMat(CN_COL, 0.8), 0, 0.51, CN_TZ);
    const cm = [lightMat(0xff4d75, 1.1), lightMat(0xffd23d, 1.1), lightMat(0x3dc7ff, 1.1)];
    const list = [];
    CN_X.forEach((sx, si) =>
      CN_OFF.forEach(([ox, row]) => {
        const m = put(g, cyl(), cm[si], 0, 0, 0, 0.12, 0.28, 0.12);
        list.push({ m, s: si, ox, hx: sx + ox, hy: 0.53 + 0.14 + row * 0.29, down: false, rest: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 });
      }),
    );
    const pad = plate(g, 0, CN_PZ, 0.9, 0.9, CN_COL, 0.9);
    const ret = put(g, mats().ring, lightMat(0xffffff, 1.6), 0, 0.54, CN_TZ, 0.2, 1, 0.2);
    const aim = put(g, box(0.035, 0.02, 1), flatMat(0xffffff, 0.3), 0, 0.06, 0);
    const ball = put(g, sphere(), lightMat(0xffffff, 1.3), 0, 0.5, CN_PZ, 0.12, 0.12, 0.12);
    ball.visible = false;
    const left = tag(g, '', 0xffffff, 1.25, 0.7, CN_PZ, 0.5, 3);
    const balls = floor >= 12 ? 5 : 6;
    return { kind: 'cans', x: s.x, z: s.z, rot: true, g, cans: list, pad, ret, aim, ball, left, ax: 0, ph: 0, w: floor >= 12 ? 1.4 : 1.1, fly: null, balls, max: balls, phase: 'play', t: 0, st: 'idle', miss: 0, ok: 0, dk: -1, dw: 0, fired: false };
  },
  reset(E) {
    for (const c of E.cans) {
      c.down = false;
      c.rest = false;
      c.m.position.set(c.hx, c.hy, CN_TZ);
      c.m.rotation.set(0, 0, 0);
    }
    E.balls = E.max;
    E.phase = 'play';
    cans.label(E);
  },
  label(E) {
    setTag(E.left, `${L('bolas', 'balls')}: ${E.balls}`, E.balls <= 1 ? 0xff9a3d : 0xffffff);
  },
  hit(E, tx) {
    let n = 0;
    CN_X.forEach((sx, si) => {
      const dx = tx - sx;
      if (Math.abs(dx) > 0.5) return;
      const all = Math.abs(dx) < 0.24;
      for (const c of E.cans) {
        if (c.s !== si || c.down || !(all || c.ox * Math.sign(dx) >= -0.01)) continue;
        c.down = true;
        c.x = c.hx;
        c.y = c.hy;
        c.z = CN_TZ;
        c.vx = (c.hx - tx) * 3 + (Math.random() - 0.5);
        c.vz = -(1.0 + Math.random() * 0.8);
        c.vy = 1.5 + Math.random();
        c.spin = (Math.random() - 0.5) * 12;
        n++;
      }
    });
    const w = toW(E, tx, CN_TZ);
    if (!n) {
      say(E, L('PASSOU LONGE', 'MISSED'), 'up', tx, CN_TZ);
      sfx.click();
    } else {
      burst(w.x, 0.8, w.z, 0xffffff, 10 + n * 2, 3, 0.05, 0.4, { up: 0.8 });
      sfx.punchHeavy();
      say(E, `+${n}`, 'crit', tx, CN_TZ);
    }
    if (E.cans.every((c) => c.down)) {
      E.ok++;
      cans.dim(E);
      complete(E, 1.15 + E.balls * 0.05 - E.miss * 0.1, L('DERRUBOU TUDO!', 'ALL DOWN!'), L(`sobraram ${E.balls} bolas`, `${E.balls} balls left`), E.x, E.z, { extra: E.miss === 0 && E.balls >= 2 });
      return;
    }
    if (E.balls > 0) return;
    E.miss++;
    sfx.deny();
    say(E, L(`ACABARAM AS BOLAS (${E.miss}/${CN_ROUNDS})`, `OUT OF BALLS (${E.miss}/${CN_ROUNDS})`), 'hurt', 0, 0);
    if (E.miss >= CN_ROUNDS) {
      cans.dim(E);
      failed(E, L('Sobraram latas em pé.', 'Some cans were left standing.'));
      return;
    }
    E.phase = 'reset';
    E.t = 1.8;
  },
  update(E, dt) {
    // latas caindo da mesa
    for (const c of E.cans) {
      if (!c.down || c.rest) continue;
      c.vy -= 9 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.m.rotation.x += c.spin * dt;
      if (c.y <= 0.12 && c.z < CN_TZ - 0.32) {
        c.y = 0.12;
        c.rest = true;
        c.m.rotation.set(Math.PI / 2, rr(0, 3), 0);
      }
      c.m.position.set(c.x, c.y, c.z);
    }
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('DERRUBA LATAS!', 'KNOCK THE CANS!'), L('Pise na placa quando a mira passar', 'Step on the pad as the aim goes by'));
      cans.reset(E);
      return;
    }
    E.ph += dt * E.w;
    E.ax = CN_AMP * Math.sin(E.ph);
    E.ret.position.x = E.ax;
    const z0 = CN_PZ - 0.5;
    const z1 = CN_TZ + 0.35;
    const dx = E.ax;
    const dz = z1 - z0;
    E.aim.position.set(dx / 2, 0.06, (z0 + z1) / 2);
    E.aim.scale.z = Math.hypot(dx, dz);
    E.aim.rotation.y = Math.atan2(dx, dz);
    if (E.fly) {
      const F = E.fly;
      F.t += dt / 0.5;
      const u = Math.min(1, F.t);
      E.ball.position.set(F.tx * u, 0.6 + Math.sin(Math.PI * u) * 0.7 + u * 0.15, CN_PZ - 0.3 + (CN_TZ - CN_PZ + 0.3) * u);
      if (F.t >= 1) {
        E.fly = null;
        E.ball.visible = false;
        cans.hit(E, F.tx);
      }
      dwellHold(E, [E.pad]);
      return;
    }
    if (E.phase === 'reset') {
      dwellHold(E, [E.pad]);
      E.t -= dt;
      if (E.t <= 0) cans.reset(E);
      return;
    }
    const k = dwell(E, [E.pad], dt, 0.3);
    if (k < 0 || E.balls <= 0) return;
    E.balls--;
    cans.label(E);
    E.fly = { t: 0, tx: E.ax };
    E.ball.visible = true;
    sfx.dash();
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na placa', 'reach the pad') : `${E.cans.filter((c) => c.down).length}/${E.cans.length} 🥫 · ${E.balls} ⚾ · ${E.miss}/${CN_ROUNDS} ✖`),
  dim(E) {
    E.ret.visible = false;
    E.aim.visible = false;
    E.ball.visible = false;
    E.left.visible = false;
  },
  intro: () => L(`a mira (anel branco) passeia pela mesa. Pise na placa e fique um instante: a bola sai na direção da mira daquele momento. No meio da pirâmide derruba tudo; no canto, só um lado. Derrube as 3 pirâmides antes de acabar as bolas; ${CN_ROUNDS} rodadas sem bolas e acabou.`, `the aim (white ring) slides along the table. Step on the pad and hold for a moment: the ball flies where the aim is at that instant. The middle of a pyramid knocks it all down; the side only knocks one side. Knock down all 3 pyramids before the balls run out; ${CN_ROUNDS} rounds out of balls and it is over.`),
});

// ==================================================================
// 177. Corredor dos Pêndulos: atravesse o corredor ida, volta e ida sem ser atingido pelas lâminas
// ==================================================================
const PD_COL = 0xff3355;
const PD_X = [-1.65, -0.55, 0.55, 1.65];
const PD_A = 1.0; // amplitude da lâmina (z)
const PD_HW = 0.6; // meia largura do corredor
const PD_END = 2.75;
const PD_LEN = 2.3;
const PD_TOP = 2.6;
const PD_LEGS = 3;
const pendulum = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(PD_END * 2 + 0.7, 0.03, PD_HW * 2), flatMat(0x2a0a14, 0.6), 0, 0.02, 0);
    const fence = lightMat(PD_COL, 0.9);
    for (const z of [-PD_HW, PD_HW]) put(g, box((PD_END - 0.35) * 2, 0.05, 0.05), fence, 0, 0.08, z);
    const pads = [plate(g, -PD_END, 0, 0.7, 1.1, 0x39ff88, 0.9), plate(g, PD_END, 0, 0.7, 1.1, 0x39ff88, 0.9)];
    const blade = lightMat(PD_COL, 1.6);
    const pend = PD_X.map((x) => {
      put(g, box(0.08, PD_TOP, 0.08), mats().metal, x, PD_TOP / 2, -1.25);
      put(g, box(0.08, PD_TOP, 0.08), mats().metal, x, PD_TOP / 2, 1.25);
      put(g, box(0.08, 0.08, 2.58), mats().metal, x, PD_TOP, 0);
      const pg = new THREE.Group();
      pg.position.set(x, PD_TOP, 0);
      put(pg, box(0.04, PD_LEN - 0.2, 0.04), mats().metal, 0, -(PD_LEN - 0.2) / 2, 0);
      put(pg, box(0.12, 0.3, 0.5), blade, 0, -PD_LEN, 0);
      g.add(pg);
      return { x, g: pg, w: rr(1.7, 2.3), ph: rr(0, 6), z: 0 };
    });
    const sign = tag(g, '', 0xffffff, 0, 1.0, 0, 0.6, 4);
    return { kind: 'pendulum', x: s.x, z: s.z, rot: true, g, pads, pend, sign, from: 0, leg: 0, k: 1, cool: 0, inside: true, out: false, lastPk: -1, st: 'idle', miss: 0, ok: 0 };
  },
  update(E, dt) {
    for (const q of E.pend) {
      q.ph += q.w * E.k * dt;
      q.z = PD_A * Math.sin(q.ph);
      q.g.rotation.x = Math.asin(-q.z / PD_LEN);
    }
    const pk = plateAt(E, E.pads, 0.05);
    if (E.st === 'idle') {
      if (pk < 0) return;
      E.st = 'run';
      E.from = pk;
      E.k = G.floor >= 12 ? 1.2 : 1;
      banner(L('CORREDOR DOS PÊNDULOS!', 'PENDULUM HALL!'), L('Atravesse sem ser atingido', 'Cross without getting hit'));
      setTag(E.sign, '→ 🏁', 0x39ff88);
      pendulum.signAt(E);
      return;
    }
    const p = G.player;
    let [lx, lz] = loc(E);
    // paredes do corredor (sólidas dos dois lados) entre as placas
    if (Math.abs(lx) < PD_END - 0.35 && p.alive) {
      const lim = E.inside ? PD_HW : PD_HW + 0.35;
      if (E.inside && Math.abs(lz) > lim) lz = Math.sign(lz) * lim;
      else if (!E.inside && Math.abs(lz) < lim) {
        lz = Math.sign(lz || 1) * lim;
        E.out = true;
      }
      const w = toW(E, lx, lz);
      p.x = w.x;
      p.z = w.z;
    } else E.inside = Math.abs(lz) < PD_HW + 0.2;
    E.cool -= dt;
    if (E.cool <= 0 && E.inside && p.alive) {
      for (const q of E.pend) {
        if (Math.abs(lx - q.x) < 0.34 && Math.abs(lz - q.z) < 0.25 + p.r) {
          E.cool = 1.2;
          const w = toW(E, lx, lz);
          burst(w.x, 0.8, w.z, PD_COL, 16, 4, 0.06, 0.5, { up: 1 });
          eventHurt(0.05, w.x, w.z, 0);
          wrongAns(E, L('ATINGIDO!', 'HIT!'));
          if (E.miss >= TRIES) {
            pendulum.dim(E);
            failed(E, L('As lâminas venceram.', 'The blades won.'));
            return;
          }
          sendTo(E, E.from ? PD_END : -PD_END, 0);
          return;
        }
      }
    }
    if (pk === E.from) E.out = false;
    if (pk === 1 - E.from && pk !== E.lastPk) {
      if (E.out) say(E, L('PELO CORREDOR!', 'THROUGH THE HALL!'), 'up', pk ? PD_END : -PD_END, 0);
      else {
        E.leg++;
        E.from = pk;
        E.k = (1 + E.leg * 0.15) * (G.floor >= 12 ? 1.2 : 1);
        sfx.coin();
        if (E.leg >= PD_LEGS) {
          pendulum.dim(E);
          complete(E, 1.3 - E.miss * 0.05, L('PASSOU INTEIRO!', 'MADE IT THROUGH!'), L(`atingido ${E.miss} vezes`, `hit ${E.miss} times`), E.x, E.z, { extra: E.miss === 0 });
          return;
        }
        say(E, `${E.leg}/${PD_LEGS} ${L('VOLTE!', 'BACK!')}`, 'crit', pk ? PD_END : -PD_END, 0);
        pendulum.signAt(E);
      }
    }
    E.lastPk = pk;
  },
  // seta em cima da placa de destino
  signAt(E) {
    const gx = E.from ? -PD_END : PD_END;
    E.sign.position.set(gx, 1.0, 0);
    setTag(E.sign, '🏁', 0x39ff88);
    E.pads.forEach((q, i) => setLight(q.ring, i === E.from ? 0x334455 : 0x39ff88, i === E.from ? 0.5 : 1.3));
  },
  hud: (E) => (E.st === 'idle' ? L('pise numa ponta do corredor', 'step on one end of the hall') : `${E.leg}/${PD_LEGS} ${L('travessias', 'crossings')} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.sign.visible = false;
  },
  intro: () => L(`pise numa das placas verdes das pontas. Atravesse o corredor até a outra ponta (a bandeira mostra qual) sem encostar nas lâminas que balançam; atingido, volta para o começo da travessia. Ida, volta e ida, cada vez mais rápido. ${TRIES} batidas e acabou.`, `step on one of the green pads at the ends. Cross the hall to the other end (the flag shows which) without touching the swinging blades; if hit, you go back to the start of that crossing. There, back and there again, faster each time. ${TRIES} hits and it is over.`),
});

// ==================================================================
// 178. Choca o Ovo: mantenha o ovo quente no círculo do ninho e espante os ladrões que vêm roubar o calor
// ==================================================================
const HT_COL = 0xffb347;
const HT_R = 2.9;
const HT_NEED = 35;
const HT_WARM = 1.0;
const HT_NEST = 0.78; // raio sólido do ninho (para o jogador)
const hatch = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.1);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().disc, flatMat(0x2a1a0a, 0.45), 0, 0.02, 0, HT_R, 1, HT_R);
    put(g, mats().ring, lightMat(HT_COL, 0.5), 0, 0.03, 0, HT_R, 1, HT_R);
    const warmMat = flatMat(0xff7a1a, 0.16);
    put(g, mats().disc, warmMat, 0, 0.04, 0, HT_WARM, 1, HT_WARM);
    put(g, mats().ring, lightMat(0xff7a1a, 0.9), 0, 0.05, 0, HT_WARM, 1, HT_WARM);
    const nest = new THREE.MeshLambertMaterial({ color: 0x8a5a2a });
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      put(g, box(0.34, 0.1, 0.08), nest, Math.cos(a) * 0.42, 0.1, Math.sin(a) * 0.42).rotation.y = -a + Math.PI / 2 + rr(-0.4, 0.4);
    }
    const eggMat = new THREE.MeshLambertMaterial({ color: 0xfff0d8, emissive: 0x000000 });
    const egg = put(g, sphere(), eggMat, 0, 0.45, 0, 0.32, 0.42, 0.32);
    put(g, box(0.16, 1.2, 0.16), mats().dark, 0.8, 0.6, -0.6);
    const barMat = lightMat(0x39ff88, 1.4);
    const bar = put(g, box(0.1, 1, 0.1), barMat, 0.8, 0.5, -0.5);
    const prog = tag(g, '', 0xffffff, 0, 1.5, 0, 0.55, 3);
    prog.visible = false;
    const chick = new THREE.Group();
    put(chick, sphere(), lightMat(0xffd23d, 1.2), 0, 0.3, 0, 0.24, 0.24, 0.24);
    put(chick, mats().cone, lightMat(0xff9a3d, 1.4), 0, 0.32, 0.25, 1, 1, 1);
    put(chick, sphere(), mats().dark, -0.08, 0.38, 0.19, 0.03, 0.03, 0.03);
    put(chick, sphere(), mats().dark, 0.08, 0.38, 0.19, 0.03, 0.03, 0.03);
    chick.visible = false;
    g.add(chick);
    const fur = new THREE.MeshLambertMaterial({ color: 0x6a6a78 });
    const eye = lightMat(0xffd23d, 2);
    const th = [];
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Group();
      put(m, sphere(), fur, 0, 0.22, 0, 0.24, 0.2, 0.3);
      put(m, box(0.3, 0.07, 0.05), mats().dark, 0, 0.3, 0.24);
      put(m, box(0.06, 0.04, 0.02), eye, -0.07, 0.3, 0.27);
      put(m, box(0.06, 0.04, 0.02), eye, 0.07, 0.3, 0.27);
      put(m, box(0.08, 0.08, 0.34), mats().dark, 0, 0.25, -0.38);
      m.visible = false;
      g.add(m);
      const px = k ? HT_R : -HT_R;
      const e = hitTarget(s.x + px, s.z, 0.32, 0.5, L('Ladrão de Ovo', 'Egg Thief'));
      th.push({ m, e, hits: 0, on: false, x: px, z: 0, px });
    }
    return { kind: 'hatch', x: s.x, z: s.z, g, egg, eggMat, bar, barMat, prog, chick, th, temp: 0.6, prog0: 0, sp: 3, cold: 0, st: 'idle', miss: 0, ok: 0 };
  },
  park(E, t) {
    t.on = false;
    t.m.visible = false;
    t.e.x = E.x + t.px;
    t.e.z = E.z;
    hitsNow(t);
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, HT_R + 0.2)) return;
      E.st = 'run';
      banner(L('CHOCA O OVO!', 'HATCH THE EGG!'), L('Fique perto do ovo e espante os ladrões', 'Stay by the egg and shoo the thieves'));
      E.prog.visible = true;
      for (const t of E.th) hitsNow(t);
      return;
    }
    const p = G.player;
    // o ninho é sólido: dá para ficar em volta do ovo, não em cima (senão espanta tudo sem andar)
    let pd = Math.hypot(p.x - E.x, p.z - E.z);
    if (pd < HT_NEST && p.alive) {
      const ux = pd > 1e-3 ? (p.x - E.x) / pd : 1;
      const uz = pd > 1e-3 ? (p.z - E.z) / pd : 0;
      p.x = E.x + ux * HT_NEST;
      p.z = E.z + uz * HT_NEST;
      pd = HT_NEST;
    }
    const warm = p.alive && pd < HT_WARM;
    E.temp = Math.min(1, E.temp + ((warm ? 0.13 : 0) - (G.floor >= 12 ? 0.06 : 0.045)) * dt);
    if (E.temp <= 0) {
      E.temp = 0.45;
      wrongAns(E, L('O OVO ESFRIOU!', 'THE EGG GOT COLD!'));
      if (E.miss >= TRIES) {
        hatch.dim(E);
        failed(E, L('O ovo esfriou demais.', 'The egg got too cold.'));
        return;
      }
    }
    if (E.temp >= 0.3) E.prog0 += dt;
    const cold = E.temp < 0.3;
    E.eggMat.emissive.setHex(cold ? 0x103050 : E.temp > 0.75 ? 0x502008 : 0x2a1a08);
    E.bar.scale.y = Math.max(0.02, E.temp * 1.1);
    E.bar.position.y = 0.05 + E.bar.scale.y / 2;
    setLight(E.barMat, cold ? 0x3d9aff : 0x39ff88, 1.4);
    E.egg.rotation.z = Math.sin(G.t * 9) * 0.04 * (E.prog0 / HT_NEED);
    setTag(E.prog, `🥚 ${Math.floor((E.prog0 / HT_NEED) * 100)}%`, cold ? 0x7ad7ff : 0xffffff);
    if (E.prog0 >= HT_NEED) {
      burst(E.x, 0.6, E.z, 0xffd23d, 30, 5, 0.08, 0.7, { up: 1.5 });
      sfx.levelup();
      complete(E, 1.3 - E.miss * 0.05, L('NASCEU!', 'IT HATCHED!'), L(`${E.miss} sustos`, `${E.miss} scares`), E.x, E.z, { extra: E.miss === 0 });
      hatch.dim(E);
      return;
    }
    // ladrões
    E.sp -= dt;
    if (E.sp <= 0) {
      const t = E.th.find((o) => !o.on);
      E.sp = G.floor >= 12 ? rr(3, 5) : rr(4, 6);
      if (t) {
        const a = Math.random() * Math.PI * 2;
        t.on = true;
        t.x = Math.cos(a) * (HT_R - 0.2);
        t.z = Math.sin(a) * (HT_R - 0.2);
        t.m.visible = true;
        hitsNow(t);
        sfx.click();
      }
    }
    const v = G.floor >= 12 ? 0.65 : 0.5;
    for (const t of E.th) {
      if (!t.on) {
        hitsNow(t);
        continue;
      }
      if (hitsNow(t) > 0) {
        burst(E.x + t.x, 0.4, E.z + t.z, 0xffffff, 14, 4, 0.05, 0.4, { up: 1 });
        sfx.punch();
        E.ok++;
        say(E, L('XÔ!', 'SHOO!'), 'crit', t.x, t.z);
        hatch.park(E, t);
        continue;
      }
      const l = Math.hypot(t.x, t.z);
      if (l < 0.55) {
        E.temp = Math.max(0.02, E.temp - 0.3);
        wrongAns(E, L('ROUBOU O CALOR!', 'STOLE THE WARMTH!'));
        hatch.park(E, t);
        if (E.miss >= TRIES) {
          hatch.dim(E);
          failed(E, L('Os ladrões levaram todo o calor.', 'The thieves took all the warmth.'));
          return;
        }
        continue;
      }
      t.x -= (t.x / l) * v * dt;
      t.z -= (t.z / l) * v * dt;
      t.m.position.set(t.x, Math.abs(Math.sin(G.t * 10)) * 0.05, t.z);
      t.m.rotation.y = Math.atan2(-t.x, -t.z);
      t.e.x = E.x + t.x;
      t.e.z = E.z + t.z;
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no ninho', 'reach the nest') : `🥚 ${Math.floor((E.prog0 / HT_NEED) * 100)}% · ${E.temp < 0.3 ? '❄️' : '🔥'} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const t of E.th) {
      t.on = false;
      t.m.visible = false;
      dropTarget(t);
    }
    E.prog.visible = false;
    if (E.st === 'done') {
      E.egg.visible = false;
      E.chick.visible = true;
    }
  },
  intro: () => L(`o ovo esfria aos poucos (a barra ao lado mostra o calor). Fique dentro do círculo laranja do ninho para esquentar: com calor ele vai chocando (a % sobe). Ladrões mascarados vêm das bordas roubar o calor: bata ou encoste neles antes que cheguem ao ovo. Ovo gelado ou roubado conta um susto; ${TRIES} sustos e acabou.`, `the egg slowly cools down (the bar next to it shows its warmth). Stand inside the orange nest circle to warm it: while warm it keeps hatching (the % goes up). Masked thieves come from the edges to steal its warmth: hit or touch them before they reach the egg. A cold or robbed egg counts as a scare; ${TRIES} scares and it is over.`),
});

// ==================================================================
// 179. Pinball Gigante: os flippers sobem enquanto você está na placa deles; acenda os 3 alvos do topo
// ==================================================================
const PB_COL = 0xff4df0;
const PB_W = 1.5; // meia largura da mesa
const PB_TOP = -2.1;
const PB_BOT = 1.85; // ralo
const PB_BR = 0.14; // raio da bola
const PB_FL = 0.64; // comprimento do flipper
const PB_PIV = [[-0.9, 1.3], [0.9, 1.3]];
const PB_DOWN = 0.45; // ângulo do flipper abaixado (ponta para baixo)
const PB_UP = -0.45;
const PB_BUMP = [[-0.65, -0.8], [0.65, -0.8], [0, -0.1]];
const PB_BR2 = 0.25;
const PB_TGT = [-0.9, 0, 0.9];
const PB_TZ = -1.9;
const PB_GUIDE = [[-PB_W, 0.75, -0.9, 1.3], [PB_W, 0.75, 0.9, 1.3]];
// ponta do flipper (lado 0 = esquerdo, 1 = direito)
const pbTip = (s, a) => [PB_PIV[s][0] + (s ? -1 : 1) * Math.cos(a) * PB_FL, PB_PIV[s][1] + Math.sin(a) * PB_FL];
// bola contra um segmento (com a velocidade da superfície, para o flipper); devolve 1 + posição no segmento, ou 0
function pbSeg(B, ax, az, bx, bz, e, svx = 0, svz = 0) {
  const vx = bx - ax;
  const vz = bz - az;
  const t = Math.max(0, Math.min(1, ((B.x - ax) * vx + (B.z - az) * vz) / (vx * vx + vz * vz)));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  let nx = B.x - cx;
  let nz = B.z - cz;
  const d = Math.hypot(nx, nz);
  if (d >= PB_BR || d < 1e-6) return 0;
  nx /= d;
  nz /= d;
  B.x = cx + nx * PB_BR;
  B.z = cz + nz * PB_BR;
  const vn = (B.vx - svx) * nx + (B.vz - svz) * nz;
  if (vn < 0) {
    B.vx -= (1 + e) * vn * nx;
    B.vz -= (1 + e) * vn * nz;
  }
  return 1 + t;
}
const pinball = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = scrGroup(s);
    const zc = (PB_TOP + PB_BOT) / 2;
    const zl = PB_BOT - PB_TOP;
    put(g, box(PB_W * 2, 0.03, zl), flatMat(0x1a0830, 0.75), 0, 0.02, zc);
    const wall = lightMat(PB_COL, 1.0);
    put(g, box(0.08, 0.2, zl), wall, -PB_W - 0.04, 0.1, zc);
    put(g, box(0.08, 0.2, zl), wall, PB_W + 0.04, 0.1, zc);
    put(g, box(PB_W * 2 + 0.16, 0.2, 0.08), wall, 0, 0.1, PB_TOP - 0.04);
    put(g, box(PB_W * 2, 0.02, 0.06), flatMat(0xff3355, 0.6), 0, 0.04, PB_BOT);
    for (const [ax, az, bx, bz] of PB_GUIDE) {
      const m = put(g, box(Math.hypot(bx - ax, bz - az), 0.16, 0.07), wall, (ax + bx) / 2, 0.08, (az + bz) / 2);
      m.rotation.y = -Math.atan2(bz - az, bx - ax);
    }
    const flips = [0, 1].map((side) => {
      const fg = new THREE.Group();
      fg.position.set(PB_PIV[side][0], 0.1, PB_PIV[side][1]);
      put(fg, box(PB_FL, 0.14, 0.12), lightMat(0x3dc7ff, 1.4), (side ? -1 : 1) * (PB_FL / 2), 0, 0);
      put(fg, cyl(), mats().metal, 0, 0.02, 0, 0.09, 0.2, 0.09);
      g.add(fg);
      return { g: fg, a: PB_DOWN, w: 0 };
    });
    const bumps = PB_BUMP.map(([x, z]) => {
      put(g, cyl(), mats().metal, x, 0.12, z, PB_BR2, 0.24, PB_BR2);
      const mat = lightMat(0xffd23d, 1.0);
      put(g, mats().ring, mat, x, 0.25, z, PB_BR2, 1, PB_BR2);
      return { x, z, mat, fl: 0 };
    });
    const tgts = PB_TGT.map((x) => {
      const mat = lightMat(0x555566, 0.6);
      put(g, box(0.5, 0.2, 0.12), mat, x, 0.1, PB_TZ);
      return { x, mat, lit: false };
    });
    const ball = put(g, sphere(), lightMat(0xffffff, 1.4), 0, PB_BR, 0, PB_BR, PB_BR, PB_BR);
    ball.visible = false;
    const pads = [plate(g, -0.75, 2.35, 0.8, 0.7, PB_COL, 0.9), plate(g, 0.75, 2.35, 0.8, 0.7, PB_COL, 0.9)];
    const info = tag(g, '', 0xffffff, 0, 1.2, PB_TOP - 0.3, 0.55, 4);
    const need = floor >= 12 ? 3 : 2;
    return { kind: 'pinball', x: s.x, z: s.z, rot: true, g, flips, bumps, tgts, ball, pads, info, B: null, t: 0, still: 0, need, st: 'idle', miss: 0, ok: 0 };
  },
  serve(E) {
    E.B = { x: (Math.random() - 0.5) * 0.8, z: -1.4, vx: (Math.random() - 0.5) * 1.4, vz: 0 };
    E.ball.visible = true;
    E.still = 0;
  },
  label(E) {
    setTag(E.info, `${L('bancos', 'banks')} ${E.ok}/${E.need} · ${L('bolas', 'balls')} ${TRIES - E.miss}`, 0xffffff);
  },
  step(E, h) {
    const B = E.B;
    const gz = G.floor >= 12 ? 3.2 : 2.6;
    B.vz += gz * h;
    B.x += B.vx * h;
    B.z += B.vz * h;
    // paredes
    if (B.x < -PB_W + PB_BR) {
      B.x = -PB_W + PB_BR;
      B.vx = Math.abs(B.vx) * 0.75;
    }
    if (B.x > PB_W - PB_BR) {
      B.x = PB_W - PB_BR;
      B.vx = -Math.abs(B.vx) * 0.75;
    }
    if (B.z < PB_TOP + PB_BR) {
      B.z = PB_TOP + PB_BR;
      B.vz = Math.abs(B.vz) * 0.75;
    }
    for (const [ax, az, bx, bz] of PB_GUIDE) pbSeg(B, ax, az, bx, bz, 0.4);
    // flippers (com a velocidade da ponta enquanto sobem)
    E.flips.forEach((f, s) => {
      const [tx, tz] = pbTip(s, f.a);
      const [px, pz] = PB_PIV[s];
      const sgn = s ? -1 : 1;
      // velocidade da superfície no ponto: r·ω perpendicular ao flipper
      const r0 = Math.hypot(B.x - px, B.z - pz);
      const svx = s ? r0 * f.w * Math.sin(f.a) : -r0 * f.w * Math.sin(f.a);
      const svz = r0 * f.w * Math.cos(f.a);
      pbSeg(B, px, pz, tx, tz, 0.35, sgn > 0 ? svx : svx, svz);
    });
    for (const q of E.bumps) {
      const dx = B.x - q.x;
      const dz = B.z - q.z;
      const d = Math.hypot(dx, dz);
      if (d >= PB_BR + PB_BR2 || d < 1e-6) continue;
      const nx = dx / d;
      const nz = dz / d;
      B.x = q.x + nx * (PB_BR + PB_BR2);
      B.z = q.z + nz * (PB_BR + PB_BR2);
      const sp = Math.max(4.2, Math.hypot(B.vx, B.vz));
      B.vx = nx * sp;
      B.vz = nz * sp;
      if (q.fl <= 0) sfx.seq(4);
      q.fl = 0.2;
    }
    for (const q of E.tgts) {
      if (!pbSeg(B, q.x - 0.25, PB_TZ + 0.06, q.x + 0.25, PB_TZ + 0.06, 0.6)) continue;
      if (q.lit) continue;
      q.lit = true;
      setLight(q.mat, 0x39ff88, 1.8);
      sfx.coin();
      const w = toW(E, q.x, PB_TZ);
      burst(w.x, 0.4, w.z, 0x39ff88, 10, 3, 0.05, 0.4, { up: 0.8 });
    }
    const sp = Math.hypot(B.vx, B.vz);
    if (sp > 9) {
      B.vx *= 9 / sp;
      B.vz *= 9 / sp;
    }
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('PINBALL GIGANTE!', 'GIANT PINBALL!'), L('Fique na placa para subir o flipper', 'Stand on a pad to raise its flipper'));
      pinball.label(E);
      E.t = 1.0;
      return;
    }
    // flippers: placa esquerda = flipper esquerdo, direita = direito
    const k = plateAt(E, E.pads, 0.05);
    E.flips.forEach((f, s) => {
      const tgt = k === s ? PB_UP : PB_DOWN;
      const a0 = f.a;
      const sp = tgt < f.a ? 12 : 8;
      f.a = tgt < f.a ? Math.max(tgt, f.a - sp * dt) : Math.min(tgt, f.a + sp * dt);
      f.w = (f.a - a0) / Math.max(dt, 1e-3);
      f.g.rotation.y = s ? f.a : -f.a;
      setLight(E.pads[s].ring, k === s ? 0xffffff : PB_COL, k === s ? 1.6 : 0.9);
    });
    for (const q of E.bumps) {
      q.fl -= dt;
      setLight(q.mat, q.fl > 0 ? 0xffffff : 0xffd23d, q.fl > 0 ? 2.2 : 1.0);
    }
    if (!E.B) {
      E.t -= dt;
      if (E.t <= 0) pinball.serve(E);
      return;
    }
    const n = 8;
    for (let i = 0; i < n; i++) pinball.step(E, dt / n);
    const B = E.B;
    E.ball.position.set(B.x, PB_BR + 0.03, B.z);
    // bola parada muito tempo (presa): sacode a mesa
    E.still = Math.hypot(B.vx, B.vz) < 0.15 ? E.still + dt : 0;
    if (E.still > 4 && k < 0) {
      B.vz -= 2.5;
      B.vx += (Math.random() - 0.5) * 1.5;
      E.still = 0;
    }
    if (E.tgts.every((q) => q.lit)) {
      E.ok++;
      sfx.upgrade();
      say(E, `${L('BANCO!', 'BANK!')} ${E.ok}/${E.need}`, 'crit', 0, PB_TZ);
      for (const q of E.tgts) {
        q.lit = false;
        setLight(q.mat, 0x555566, 0.6);
      }
      pinball.label(E);
      if (E.ok >= E.need) {
        pinball.dim(E);
        complete(E, 1.3 - E.miss * 0.05, L('PINBALL!', 'PINBALL!'), L(`${E.miss} bolas perdidas`, `${E.miss} balls lost`), E.x, E.z, { extra: E.miss === 0 });
        return;
      }
    }
    if (B.z > PB_BOT) {
      E.B = null;
      E.ball.visible = false;
      E.t = 1.2;
      const w = toW(E, B.x, PB_BOT);
      burst(w.x, 0.3, w.z, 0xff3355, 12, 3, 0.05, 0.4, { up: 0.6 });
      wrongAns(E, L('BOLA PERDIDA', 'BALL LOST'));
      pinball.label(E);
      if (E.miss >= TRIES) {
        pinball.dim(E);
        failed(E, L('Acabaram as bolas.', 'Out of balls.'));
      }
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nas placas', 'reach the pads') : `${E.ok}/${E.need} ${L('bancos', 'banks')} · ${E.tgts.filter((q) => q.lit).length}/3 🎯 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.ball.visible = false;
    E.info.visible = false;
    E.B = null;
  },
  intro: () => L(`a bola rola pela mesa no chão e cai para o seu lado. Fique na placa da esquerda para subir o flipper esquerdo, na da direita para o direito (subir na hora em que a bola chega joga ela para cima). Acenda os 3 alvos do topo para fazer um banco; faça os bancos pedidos. ${TRIES} bolas perdidas e acabou.`, `the ball rolls across the table on the floor and falls toward you. Stand on the left pad to raise the left flipper, on the right one for the right flipper (raising it as the ball arrives throws it up). Light the 3 targets at the top for a bank; make the banks asked. ${TRIES} balls lost and it is over.`),
});

// ==================================================================
// 180. Labirinto Giratório: anéis de luz com passagens que giram; pegue os 2 cristais e o núcleo do centro, fugindo das faíscas
// ==================================================================
const SM_COL = 0x5affd2;
const SM_R = [1.0, 1.85, 2.7];
const SM_GAPS = [1, 2, 2];
const SM_V = [0.38, -0.22, 0.15]; // rad/s
const SM_HW = 0.6; // meia largura das passagens (m)
const SM_BAND = [1.42, 2.27]; // faixas entre os anéis (faíscas e cristais)
const spinmaze = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.0);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().disc, flatMat(0x0a2a26, 0.45), 0, 0.02, 0, 2.95, 1, 2.95);
    const wallMat = new THREE.MeshBasicMaterial({ color: SM_COL, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    const edge = lightMat(SM_COL, 1.3);
    edge.side = THREE.DoubleSide;
    const fast = floor >= 12 ? 1.3 : 1;
    const rings = SM_R.map((R, k) => {
      const rg = new THREE.Group();
      g.add(rg);
      const n = SM_GAPS[k];
      const hw = SM_HW / R;
      const g0 = rr(0, Math.PI * 2);
      const gaps = [];
      for (let i = 0; i < n; i++) gaps.push(g0 + (i / n) * Math.PI * 2 + (n > 1 ? rr(-0.3, 0.3) : 0));
      for (let i = 0; i < n; i++) {
        const a0 = gaps[i] + hw;
        const a1 = (i + 1 < n ? gaps[i + 1] : gaps[0] + Math.PI * 2) - hw;
        const len = a1 - a0;
        const segs = Math.max(6, Math.round(len * R * 4));
        put(rg, new THREE.CylinderGeometry(R, R, 0.7, segs, 1, true, a0, len), wallMat, 0, 0.35, 0);
        put(rg, new THREE.CylinderGeometry(R, R, 0.05, segs, 1, true, a0, len), edge, 0, 0.72, 0);
      }
      return { R, g: rg, gaps, a: 0, v: SM_V[k] * fast, side: 0 };
    });
    const gemMat = lightMat(0x7ad7ff, 1.8);
    const gems = SM_BAND.map((r) => {
      const a = rr(0, Math.PI * 2);
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      return { x, z, m: put(g, mats().oct, gemMat, x, 0.5, z, 0.16, 0.24, 0.16), got: false };
    });
    gems.push({ x: 0, z: 0, m: put(g, mats().oct, lightMat(0xffd23d, 2), 0, 0.6, 0, 0.26, 0.36, 0.26), got: false });
    const sparkMat = lightMat(0xfff0a0, 2.4);
    const sparks = SM_BAND.map((r, k) => ({ r, a: rr(0, Math.PI * 2), v: (k ? -0.38 : 0.55) * fast, m: put(g, sphere(), sparkMat, 0, 0.4, 0, 0.16, 0.16, 0.16) }));
    return { kind: 'spinmaze', x: s.x, z: s.z, g, rings, gems, sparks, cool: 0, st: 'idle', miss: 0, ok: 0 };
  },
  update(E, dt) {
    for (const q of E.rings) {
      q.a += q.v * dt;
      q.g.rotation.y = q.a;
    }
    for (const q of E.sparks) {
      q.a += q.v * dt;
      q.m.position.set(Math.sin(q.a) * q.r, 0.4 + Math.sin(G.t * 8 + q.r) * 0.08, Math.cos(q.a) * q.r);
    }
    for (const q of E.gems) if (!q.got) q.m.rotation.y += dt * 2;
    const p = G.player;
    if (E.st === 'idle') {
      if (!near(E, 3.3)) return;
      E.st = 'run';
      banner(L('LABIRINTO GIRATÓRIO!', 'SPINNING MAZE!'), L('Passe pelas aberturas até o centro', 'Slip through the gaps to the center'));
      const r0 = Math.hypot(p.x - E.x, p.z - E.z);
      for (const q of E.rings) q.side = r0 < q.R ? -1 : 1;
      return;
    }
    if (!p.alive) return;
    let lx = p.x - E.x;
    let lz = p.z - E.z;
    let r = Math.hypot(lx, lz);
    const th = Math.atan2(lx, lz);
    // paredes sólidas: dentro da faixa do anel, fora de uma abertura, volta para o lado de onde veio
    for (const q of E.rings) {
      const band = Math.abs(r - q.R) < p.r + 0.05;
      if (!band) {
        q.side = r < q.R ? -1 : 1;
        continue;
      }
      if (q.gaps.some((ga) => Math.abs(wrapA(th - (ga + q.a))) * q.R < SM_HW - p.r * 0.7)) continue;
      if (!q.side) q.side = r < q.R ? -1 : 1;
      r = q.side < 0 ? q.R - p.r - 0.06 : q.R + p.r + 0.06;
      p.x = E.x + Math.sin(th) * r;
      p.z = E.z + Math.cos(th) * r;
    }
    lx = p.x - E.x;
    lz = p.z - E.z;
    E.cool -= dt;
    for (const q of E.sparks) {
      if (E.cool > 0) break;
      const sx = Math.sin(q.a) * q.r;
      const sz = Math.cos(q.a) * q.r;
      if (Math.hypot(sx - lx, sz - lz) > p.r + 0.2) continue;
      E.cool = 1.2;
      burst(E.x + sx, 0.4, E.z + sz, 0xfff0a0, 14, 4, 0.05, 0.4, { up: 1 });
      eventHurt(0.04, E.x + sx, E.z + sz, 3);
      wrongAns(E, L('FAÍSCA!', 'SPARK!'));
      if (E.miss >= TRIES) {
        spinmaze.dim(E);
        failed(E, L('As faíscas te pegaram demais.', 'The sparks got you too many times.'));
        return;
      }
    }
    for (const q of E.gems) {
      if (q.got || Math.hypot(q.x - lx, q.z - lz) > p.r + 0.25) continue;
      q.got = true;
      q.m.visible = false;
      E.ok++;
      sfx.gem();
      burst(E.x + q.x, 0.6, E.z + q.z, 0x7ad7ff, 18, 4, 0.06, 0.5, { up: 1.2 });
      say(E, `${E.ok}/${E.gems.length}`, 'crit', q.x, q.z);
      if (E.ok >= E.gems.length) {
        spinmaze.dim(E);
        complete(E, 1.3 - E.miss * 0.05, L('NÚCLEO CAPTURADO!', 'CORE CAPTURED!'), L(`${E.miss} faíscas`, `${E.miss} sparks`), E.x, E.z, { extra: E.miss === 0 });
        return;
      }
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no labirinto', 'reach the maze') : `${E.ok}/${E.gems.length} 💎 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const q of E.sparks) q.m.visible = false;
    for (const q of E.gems) q.m.visible = false;
  },
  intro: () => L(`três anéis de luz giram em volta do núcleo dourado, cada um com aberturas. As paredes não deixam passar: espere a abertura chegar e entre. Pegue os 2 cristais azuis das faixas e o núcleo do centro. Uma faísca corre em cada faixa; encostar nela dá choque. ${TRIES} choques e acabou.`, `three rings of light spin around the golden core, each with gaps. The walls do not let you through: wait for a gap to come around and slip in. Grab the 2 blue crystals in the lanes and the core in the middle. A spark runs around each lane; touching it shocks you. ${TRIES} shocks and it is over.`),
});

// ------------------------------------------------------------------
// Registro (events.js junta com os outros)
// ------------------------------------------------------------------
export const NEW8_KIND = { treasure, safari, mancala, lasertag, hangman, cans, pendulum, hatch, pinball, spinmaze };
export const NEW8_IDS = Object.keys(NEW8_KIND);
export const NEW8_INFO = {
  treasure: { icon: '🗺️', css: '#ffc23d', name: L('Mapa do Tesouro', 'Treasure Map'), short: L('Tesouro', 'Treasure') },
  safari: { icon: '📷', css: '#7aff5a', name: L('Foto Safári', 'Photo Safari'), short: L('Safári', 'Safari') },
  mancala: { icon: '🌰', css: '#ffb347', name: L('Mancala', 'Mancala'), short: L('Mancala', 'Mancala') },
  lasertag: { icon: '🔫', css: '#3dc7ff', name: L('Laser Tag', 'Laser Tag'), short: L('Laser Tag', 'Laser Tag') },
  hangman: { icon: '🔡', css: '#b06bff', name: L('Forca', 'Hangman'), short: L('Forca', 'Hangman') },
  cans: { icon: '🥫', css: '#ff4d75', name: L('Derruba Latas', 'Knock the Cans'), short: L('Latas', 'Cans') },
  pendulum: { icon: '⏳', css: '#ff3355', name: L('Corredor dos Pêndulos', 'Pendulum Hall'), short: L('Pêndulos', 'Pendulums') },
  hatch: { icon: '🐣', css: '#ffb347', name: L('Choca o Ovo', 'Hatch the Egg'), short: L('Ovo', 'Egg') },
  pinball: { icon: '🕹️', css: '#ff4df0', name: L('Pinball Gigante', 'Giant Pinball'), short: L('Pinball', 'Pinball') },
  spinmaze: { icon: '🔄', css: '#5affd2', name: L('Labirinto Giratório', 'Spinning Maze'), short: L('Giratório', 'Spin Maze') },
};
