// Eventos de andar, quinta leva: mais 30 jogos (intruso, que horas são, frutas, ligue os pontos, vinte-e-um,
// apague as luzes, ovos, hóquei, bandeira, queimada, cor da palavra, minissudoku, pega-congela, amarelinha, sinuca,
// quebra-blocos, esteira, lenhador, disco no gelo, plinko, múltiplos, diferenças, lig 4, inunde, rainhas,
// engrenagens, bigorna, sombra, ciclone e basquete).
// Mesmo contrato dos outros (setup/update/hud/save/load/intro), registrados em events.js (MAIN_EVENTS, EVENT_INFO, KIND).
// Só usam andar, ficar parado numa placa, encostar e atacar (teclado, controle e toque).
// Atenção: importa events.js, events3.js e events4.js (circular): nada daqui roda no topo do módulo, só dentro das funções.
import * as THREE from 'three';
import { G } from './state.js';
import { L } from './i18n.js';
import { rr, ri, pick, shuffle } from './utils.js';
import { glowMat, box } from './models.js';
import { burst, ringFx, lineTelegraph } from './fx.js';
import { sfx } from './audio.js';
import { banner } from './ui.js';
import { mats, put, groupAt, lightMat, setLight, flatMat, near, findSpot, complete, failed, eventHurt, hitTarget, dropTarget } from './events.js';
import { tag, setTag, bot, face, hitsOn, sphere } from './events3.js';
import { scrGroup, loc, toW, say, plate, plateAt, dwell, dwellHold, inBox, sendTo, choicePlates, lit, note, setNote, cyl, rint, rpick, mshuffle } from './events4.js';

// ------------------------------------------------------------------
// Peças compartilhadas
// ------------------------------------------------------------------
const TAU = Math.PI * 2;
const TRIES = 5;
// contrato padrão: eventos prontos/falhos ficam parados; ao carregar um andar salvo só o fim é restaurado
function mk(def) {
  return {
    ...def,
    update(E, dt) {
      if (E.st === 'done' || E.st === 'failed') return;
      def.update(E, dt);
    },
    save: def.save || (() => ({})),
    load(E, s) {
      if (s.st === 'done' || s.st === 'failed') {
        E.st = s.st;
        if (def.dim) def.dim(E);
      } else if (def.reload) def.reload(E, s);
    },
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// alvo de golpe que volta a valer depois de recarregar o andar
function resetHit(o) {
  if (!o || !o.e) return;
  o.e.hp = o.e.maxHp;
  o.hits = 0;
}
// acerto/erro padrão com placar e fim do evento
function rightAns(E, text) {
  E.ok++;
  sfx.coin();
  say(E, text || L('CERTO!', 'RIGHT!'), 'crit');
}
function wrongAns(E, text) {
  E.miss++;
  sfx.deny();
  say(E, `${text || L('ERROU', 'WRONG')} (${E.miss}/${TRIES})`, 'hurt');
}
// placas de 4 cores em fila (vermelho, verde, azul, amarelo)
const C4 = [0xff3355, 0x39ff88, 0x3d8bff, 0xffd23d];
const ROW4 = [-2.1, -0.7, 0.7, 2.1];

// ==================================================================
// 121. Intruso: 4 formas flutuam em cima das placas; uma é diferente (cor, forma, tamanho ou giro). Fique na placa dela
// ==================================================================
const OD_COL = 0x9ad7ff;
const OD_NEED = 5;
const OD_HUE = [0xff3355, 0x39ff88, 0x3d8bff, 0xffd23d, 0xff4df0, 0x3dc7ff, 0xff9a3d];
let odGeo = null;
const odGeos = () => odGeo || (odGeo = [new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.SphereGeometry(0.32, 14, 10), new THREE.OctahedronGeometry(0.4, 0), new THREE.ConeGeometry(0.32, 0.6, 12), new THREE.TorusGeometry(0.26, 0.1, 8, 18), new THREE.CylinderGeometry(0.27, 0.27, 0.5, 12)]);
const odd = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3);
    if (!s) return null;
    const g = scrGroup(s);
    const plates = ROW4.map((x) => plate(g, x, 0.9, 1.2, 1.2, OD_COL));
    const shapes = ROW4.map((x) => {
      const mat = lightMat(0xffffff, 1.4);
      return { m: put(g, odGeos()[0], mat, x, 1.5, 0.9), mat, spin: 1 };
    });
    note(g, L('Qual é diferente?', 'Which one is different?'), 0xffffff, 0, 2.6, -0.4, 4, 1);
    return { kind: 'odd', x: s.x, z: s.z, rot: true, g, plates, shapes, st: 'idle', ok: 0, miss: 0, phase: 'q', t: 0, ans: 0 };
  },
  ask(E) {
    const kind = rpick(G.floor >= 6 ? ['color', 'shape', 'size', 'spin'] : ['color', 'shape', 'size']);
    const geos = odGeos();
    const gi = rint(0, geos.length - 1);
    let gj = rint(0, geos.length - 2);
    if (gj >= gi) gj++;
    const ci = rint(0, OD_HUE.length - 1);
    const col = OD_HUE[ci];
    // cor parecida (mais sutil nos andares fundos)
    const mix = new THREE.Color(col).lerp(new THREE.Color(OD_HUE[(ci + 1 + rint(0, OD_HUE.length - 2)) % OD_HUE.length]), G.floor >= 15 ? 0.45 : 0.7).getHex();
    E.ans = rint(0, 3);
    E.shapes.forEach((o, i) => {
      const isOdd = i === E.ans;
      o.m.geometry = kind === 'spin' ? geos[0] : kind === 'shape' && isOdd ? geos[gj] : geos[gi];
      setLight(o.mat, kind === 'color' && isOdd ? mix : col, 1.4);
      o.m.scale.setScalar(kind === 'size' && isOdd ? (G.floor >= 15 ? 1.22 : 1.35) : 1);
      o.spin = kind === 'spin' && isOdd ? -1 : 1;
      o.m.rotation.set(kind === 'spin' ? 0.6 : 0.25, 0, 0);
    });
    lit(E.plates, OD_COL);
    E.phase = 'q';
  },
  update(E, dt) {
    for (const o of E.shapes) o.m.rotation.y += o.spin * dt * 1.8;
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('INTRUSO!', 'ODD ONE OUT!'), L('Fique parado na placa da forma diferente', 'Stand still on the plate of the odd shape'));
      odd.ask(E);
      return;
    }
    if (E.phase === 'res') {
      E.t -= dt;
      dwellHold(E, E.plates);
      if (E.t <= 0) odd.ask(E);
      return;
    }
    const k = dwell(E, E.plates, dt, 0.5);
    if (k < 0) return;
    E.phase = 'res';
    E.t = 1.4;
    setLight(E.plates[E.ans].ring, 0xffffff, 2.6);
    if (k === E.ans) rightAns(E, L('ACHOU!', 'FOUND IT!'));
    else wrongAns(E, L('NÃO ERA ESSE', 'NOT THAT ONE'));
    if (E.ok >= OD_NEED) complete(E, 1.2, L('OLHO DE ÁGUIA!', 'EAGLE EYE!'), L(`${E.ok} acertos`, `${E.ok} right`), E.x, E.z);
    else if (E.miss >= TRIES) failed(E, L('O intruso passou despercebido.', 'The odd one slipped by.'));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nas formas', 'reach the shapes') : `${E.ok}/${OD_NEED} ✔ · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const o of E.shapes) o.m.visible = false;
  },
  intro: () => L(`4 formas flutuam em cima das placas e uma delas é diferente: na cor, na forma, no tamanho ou no sentido em que gira. Fique parado na placa embaixo dela. ${OD_NEED} acertos; ${TRIES} erros e acabou.`, `4 shapes float over the plates and one of them is different: in color, shape, size or the way it spins. Stand still on the plate under it. ${OD_NEED} right; ${TRIES} wrong and it is over.`),
});

// ==================================================================
// 122. Que Horas São?: um relógio de ponteiros mostra a hora; fique na placa com a hora certa. 5 acertos
// ==================================================================
const CK_COL = 0xffb347;
const CK_NEED = 5;
let ckGeo = null;
const ckDisc = () => ckGeo || (ckGeo = new THREE.CircleGeometry(1, 36));
const ckTime = (h, m) => `${h}:${String(m).padStart(2, '0')}`;
const clock = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.9);
    if (!s) return null;
    const g = scrGroup(s);
    // mostrador em pé, um pouco deitado para a câmera
    const fc = new THREE.Group();
    fc.position.set(0, 1.9, -1.3);
    fc.rotation.x = -0.55;
    g.add(fc);
    put(fc, ckDisc(), lightMat(CK_COL, 1.3), 0, 0, -0.02, 1.12, 1.12, 1);
    put(fc, ckDisc(), mats().dark, 0, 0, 0, 1.03, 1.03, 1);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const t = put(fc, box(0.06, i % 3 ? 0.1 : 0.2, 0.02), glowMat(0xffffff, 1.3), Math.sin(a) * 0.86, Math.cos(a) * 0.86, 0.02);
      t.rotation.z = -a;
    }
    const hand = (len, w, col) => {
      const p = new THREE.Group();
      p.position.z = 0.03 + w * 0.1;
      fc.add(p);
      put(p, box(w, len, 0.03), glowMat(col, 1.8), 0, len / 2 - 0.08, 0);
      return p;
    };
    const hh = hand(0.5, 0.09, 0xffffff);
    const mh = hand(0.8, 0.05, CK_COL);
    put(fc, sphere(), glowMat(0xffffff, 2), 0, 0, 0.06, 0.07, 0.07, 0.07);
    const { plates, labels } = choicePlates(g, 3, CK_COL, 1.7, 1.0);
    return { kind: 'clock', x: s.x, z: s.z, rot: true, g, hh, mh, plates, labels, st: 'idle', ok: 0, miss: 0, phase: 'q', t: 0, ans: 0 };
  },
  ask(E) {
    const step = G.floor >= 8 ? 5 : 15;
    const h = rint(1, 12);
    const m = rint(0, 60 / step - 1) * step;
    const right = ckTime(h, m);
    const opts = new Set([right]);
    // erros típicos: hora vizinha, ponteiros trocados, minuto espelhado
    const wrongs = [ckTime((h % 12) + 1, m), ckTime(h === 1 ? 12 : h - 1, m), ckTime(h, (60 - m) % 60), ckTime(m / 5 || 12, (h % 12) * 5), ckTime(h, (m + 30) % 60)];
    for (const w of mshuffle(wrongs)) if (opts.size < 3) opts.add(w);
    while (opts.size < 3) opts.add(ckTime(rint(1, 12), rint(0, 11) * 5));
    const list = mshuffle([...opts]);
    E.ans = list.indexOf(right);
    list.forEach((t, i) => setTag(E.labels[i], t, 0xffffff));
    E.mh.rotation.z = -(m / 60) * TAU;
    E.hh.rotation.z = -(((h % 12) + m / 60) / 12) * TAU;
    lit(E.plates, CK_COL);
    E.phase = 'q';
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('QUE HORAS SÃO?', 'WHAT TIME IS IT?'), L('Leia o relógio e fique na placa da hora certa', 'Read the clock and stand on the right time'));
      clock.ask(E);
      return;
    }
    if (E.phase === 'res') {
      E.t -= dt;
      dwellHold(E, E.plates);
      if (E.t <= 0) clock.ask(E);
      return;
    }
    const k = dwell(E, E.plates, dt, 0.5);
    if (k < 0) return;
    E.phase = 'res';
    E.t = 1.4;
    setLight(E.plates[E.ans].ring, 0xffffff, 2.6);
    if (k === E.ans) rightAns(E, L('NA HORA!', 'ON TIME!'));
    else wrongAns(E, L('HORA ERRADA', 'WRONG TIME'));
    if (E.ok >= CK_NEED) complete(E, 1.2, L('PONTUAL!', 'PUNCTUAL!'), L(`${E.ok} acertos`, `${E.ok} right`), E.x, E.z);
    else if (E.miss >= TRIES) failed(E, L('O relógio venceu.', 'The clock won.'));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no relógio', 'reach the clock') : `${E.ok}/${CK_NEED} ✔ · ${E.miss}/${TRIES} ✖`),
  intro: () => L(`leia o relógio de ponteiros (o curto e branco marca as horas, o longo e laranja os minutos) e fique parado na placa com a hora certa. ${CK_NEED} acertos; ${TRIES} erros e acabou.`, `read the analog clock (the short white hand shows the hour, the long orange one the minutes) and stand still on the plate with the right time. ${CK_NEED} right; ${TRIES} wrong and it is over.`),
});

// ==================================================================
// 123. Fatie as Frutas: frutas cruzam a arena pelo ar; golpeie (ou encoste) antes que caiam. Bombas não!
// ==================================================================
const FR_COL = 0xff6a3d;
const FR_NEED = 15;
const FR_R = 3;
const FR_SKIN = [0xff3355, 0xff9a1a, 0x8aff3d, 0xb04dff, 0xffe14d];
const fruit = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, FR_R + 0.5);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(FR_COL, 0.9), 0, 0.03, 0, FR_R, 1, FR_R);
    put(g, mats().disc, flatMat(FR_COL, 0.06), 0, 0.02, 0, FR_R, 1, FR_R);
    const list = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Group();
      const skin = lightMat(0xff3355, 1.3);
      put(m, sphere(), skin, 0, 0, 0, 0.3, 0.3, 0.3);
      const leaf = put(m, box(0.18, 0.05, 0.09), glowMat(0x39ff88, 1.2), 0.06, 0.3, 0);
      const fuse = put(m, sphere(), glowMat(0xff2244, 2.6), 0, 0.34, 0, 0.07, 0.07, 0.07);
      const sh = put(g, mats().disc, flatMat(0x000000, 0.35), 0, 0.03, 0, 0.3, 1, 0.3);
      m.visible = false;
      sh.visible = false;
      g.add(m);
      list.push({ m, skin, leaf, fuse, sh, on: false, bomb: false, x0: 0, z0: 0, x1: 0, z1: 0, t: 0, dur: 1, col: 0, e: hitTarget(s.x, s.z, 0.4, 1.6, L('Fruta', 'Fruit')), hits: 0 });
    }
    return { kind: 'fruit', x: s.x, z: s.z, g, list, st: 'idle', ok: 0, miss: 0, t: 0 };
  },
  hide(f) {
    f.on = false;
    f.m.visible = false;
    f.sh.visible = false;
  },
  update(E, dt) {
    let live = 0;
    for (const f of E.list) {
      const n = hitsOn(f);
      if (!f.on) {
        f.e.x = E.x;
        f.e.z = E.z;
        continue;
      }
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      const x = f.x0 + (f.x1 - f.x0) * k;
      const z = f.z0 + (f.z1 - f.z0) * k;
      f.m.position.set(x, 0.35 + 1.5 * Math.sin(Math.PI * k), z);
      f.m.rotation.y += dt * 3;
      f.sh.position.set(x, 0.03, z);
      f.e.x = E.x + x;
      f.e.z = E.z + z;
      if (n > 0) {
        fruit.hide(f);
        if (f.bomb) {
          E.miss++;
          sfx.explode();
          eventHurt(0.05, E.x + x, E.z + z, 6);
          burst(E.x + x, 0.8, E.z + z, 0xff3355, 26, 6, 0.08, 0.5, { up: 2 });
          say(E, L(`BOMBA! (${E.miss}/${TRIES})`, `BOMB! (${E.miss}/${TRIES})`), 'hurt', x, z);
        } else {
          E.ok++;
          sfx.punch();
          burst(E.x + x, 0.9, E.z + z, f.col, 22, 5, 0.07, 0.5, { up: 1.5 });
          say(E, `${E.ok}/${FR_NEED}`, 'crit', x, z);
        }
        continue;
      }
      if (k >= 1) {
        fruit.hide(f);
        if (!f.bomb) {
          E.miss++;
          sfx.deny();
          burst(E.x + x, 0.2, E.z + z, f.col, 10, 3, 0.06, 0.4);
          say(E, L(`CAIU! (${E.miss}/${TRIES})`, `DROPPED! (${E.miss}/${TRIES})`), 'hurt', x, z);
        }
        continue;
      }
      live++;
    }
    if (E.st === 'idle') {
      if (!near(E, FR_R + 0.4)) return;
      E.st = 'run';
      E.t = 1;
      banner(L('FATIE AS FRUTAS!', 'FRUIT SLICE!'), L('Golpeie as frutas antes que caiam', 'Hit the fruit before it falls'));
      return;
    }
    if (E.ok >= FR_NEED) {
      fruit.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('SALADA DE FRUTAS!', 'FRUIT SALAD!'), L(`${E.ok} frutas`, `${E.ok} fruits`), E.x, E.z);
      return;
    }
    if (E.miss >= TRIES) {
      fruit.dim(E);
      failed(E, L('Frutas demais no chão.', 'Too much fruit on the floor.'));
      return;
    }
    // só lança com o jogador na arena
    if (!near(E, FR_R + 1)) return;
    E.t -= dt;
    if (E.t > 0 || live >= (G.floor >= 10 ? 2 : 1) + (E.ok >= 8 ? 1 : 0)) return;
    const f = E.list.find((q) => !q.on);
    if (!f) return;
    const a = Math.random() * TAU;
    const b = a + Math.PI + rr(-0.9, 0.9);
    const R = FR_R - 0.2;
    Object.assign(f, { on: true, t: 0, dur: Math.max(2.2, 3.4 - G.floor * 0.015), x0: Math.cos(a) * R, z0: Math.sin(a) * R, x1: Math.cos(b) * R, z1: Math.sin(b) * R });
    f.bomb = G.floor >= 6 && Math.random() < 0.2;
    f.col = f.bomb ? 0x222233 : rpick(FR_SKIN);
    setLight(f.skin, f.col, f.bomb ? 1 : 1.3);
    f.leaf.visible = !f.bomb;
    f.fuse.visible = f.bomb;
    f.m.visible = true;
    f.sh.visible = true;
    E.t = 0.7 + Math.random() * 0.8;
  },
  hud: (E) => (E.st === 'idle' ? L('entre na arena', 'enter the arena') : `${E.ok}/${FR_NEED} 🍉 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const f of E.list) {
      fruit.hide(f);
      dropTarget(f);
    }
  },
  reload(E) {
    E.list.forEach(resetHit);
  },
  intro: () => L(`frutas cruzam a arena pelo ar (a sombra mostra onde estão): golpeie ou encoste nelas antes que caiam do outro lado. ${FR_NEED} frutas; as pretas com pavio vermelho são bombas (deixe passar!). ${TRIES} erros e acabou.`, `fruit flies across the arena (the shadow shows where it is): hit or touch it before it lands on the other side. ${FR_NEED} fruits; the black ones with a red fuse are bombs (let them go!). ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 124. Ligue os Pontos: pise nos pontos numerados em ordem (cada um tem um tempo); o desenho aparece. 2 desenhos
// ==================================================================
const DT_COL = 0x5affd2;
const DT_S = 3;
const DT_PTS = (() => {
  const star = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.45 : 1;
    star.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const heart = [];
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * TAU;
    heart.push([Math.pow(Math.sin(t), 3), -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16 - 0.15]);
  }
  const house = [[-1, 1], [0, 1], [1, 1], [1, 0], [0.5, -0.5], [0, -1], [-0.5, -0.5], [-1, 0]].map(([x, z]) => [x * 0.9, z * 0.9]);
  const arrow = [[1, 0], [0.2, -0.8], [0.2, -0.35], [-1, -0.35], [-1, 0.35], [0.2, 0.35], [0.2, 0.8]];
  const bolt = [[0.2, -1], [-0.6, 0.1], [0, 0.1], [-0.3, 1], [0.6, -0.2], [0, -0.2]];
  return [star, heart, house, arrow, bolt];
})();
const DT_NAMES = () => [L('ESTRELA', 'STAR'), L('CORAÇÃO', 'HEART'), L('CASA', 'HOUSE'), L('FLECHA', 'ARROW'), L('RAIO', 'BOLT')];
const dots = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.6);
    if (!s) return null;
    const g = scrGroup(s);
    const pads = [];
    const segs = [];
    for (let i = 0; i < 10; i++) {
      const ring = lightMat(DT_COL, 0.6);
      const m = put(g, mats().ring, ring, 0, 0.04, 0, 0.42, 1, 0.42);
      const fill = put(g, mats().disc, flatMat(DT_COL, 0.15), 0, 0.03, 0, 0.36, 1, 0.36);
      const lab = tag(g, '', 0xffffff, 0, 0.55, 0, 0.6);
      pads.push({ m, ring, fill, lab, x: 0, z: 0 });
      const sm = put(g, box(1, 0.04, 0.07), lightMat(DT_COL, 1.6), 0, 0.06, 0);
      sm.visible = false;
      segs.push(sm);
    }
    const title = tag(g, '', DT_COL, 0, 2.4, 0, 0.9, 6);
    title.visible = false;
    return { kind: 'dots', x: s.x, z: s.z, rot: true, g, pads, segs, title, st: 'idle', ok: 0, miss: 0, idx: 0, n: 0, tm: 0, per: 3, shape: -1, wait: 0 };
  },
  shape(E) {
    let k = rint(0, DT_PTS.length - 1);
    if (k === E.shape) k = (k + 1) % DT_PTS.length;
    E.shape = k;
    const src = DT_PTS[k];
    const n = src.length;
    const start = rint(0, n - 1);
    const dir = Math.random() < 0.5 ? 1 : -1;
    E.n = n;
    E.idx = 0;
    E.tm = 0;
    E.per = Math.max(2.2, 3.4 - G.floor * 0.02);
    E.pads.forEach((p, i) => {
      const vis = i < n;
      p.m.visible = p.fill.visible = p.lab.visible = vis;
      E.segs[i].visible = false;
      if (!vis) return;
      const [x, z] = src[(((start + dir * i) % n) + n) % n];
      p.x = x * DT_S;
      p.z = z * DT_S;
      p.m.position.set(p.x, 0.04, p.z);
      p.fill.position.set(p.x, 0.03, p.z);
      p.lab.position.set(p.x, 0.55, p.z);
      setTag(p.lab, String(i + 1), i === 0 ? 0xffd23d : 0xffffff);
      setLight(p.ring, i === 0 ? 0xffd23d : DT_COL, i === 0 ? 1.6 : 0.6);
    });
    E.title.visible = false;
  },
  link(E, a, b) {
    const pa = E.pads[a];
    const pb = E.pads[b];
    const m = E.segs[a];
    const dx = pb.x - pa.x;
    const dz = pb.z - pa.z;
    m.position.set((pa.x + pb.x) / 2, 0.06, (pa.z + pb.z) / 2);
    m.scale.set(Math.hypot(dx, dz), 1, 1);
    m.rotation.y = Math.atan2(-dz, dx);
    m.visible = true;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.8)) return;
      E.st = 'run';
      banner(L('LIGUE OS PONTOS!', 'CONNECT THE DOTS!'), L('Pise nos pontos na ordem dos números', 'Step on the dots in number order'));
      dots.shape(E);
      return;
    }
    if (E.wait > 0) {
      E.wait -= dt;
      if (E.wait <= 0) dots.shape(E);
      return;
    }
    const p = E.pads[E.idx];
    const [lx, lz] = loc(E);
    if (Math.hypot(lx - p.x, lz - p.z) < 0.45) {
      setLight(p.ring, 0xffffff, 2);
      setTag(p.lab, String(E.idx + 1), 0x39ff88);
      if (E.idx > 0) dots.link(E, E.idx - 1, E.idx);
      sfx.seq(E.idx % 8);
      E.idx++;
      E.tm = E.per;
      if (E.idx >= E.n) {
        dots.link(E, E.n - 1, 0);
        E.ok++;
        sfx.coin();
        setTag(E.title, DT_NAMES()[E.shape], DT_COL);
        E.title.visible = true;
        burst(E.x, 1, E.z, DT_COL, 30, 6, 0.08, 0.7, { up: 1.5 });
        if (E.ok >= 2) {
          complete(E, 1.3 - E.miss * 0.05, L('ARTISTA DOS PONTOS!', 'DOT ARTIST!'), L(`${E.ok} desenhos`, `${E.ok} drawings`), E.x, E.z);
          return;
        }
        E.wait = 1.8;
        return;
      }
      const q = E.pads[E.idx];
      setLight(q.ring, 0xffd23d, 1.6);
      setTag(q.lab, String(E.idx + 1), 0xffd23d);
      return;
    }
    if (E.idx === 0) return;
    E.tm -= dt;
    if (E.tm > 0) return;
    E.tm = E.per;
    wrongAns(E, L('TEMPO!', 'TIME!'));
    if (E.miss >= TRIES) {
      dots.dim(E);
      failed(E, L('Os pontos ficaram soltos.', 'The dots stayed apart.'));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nos pontos', 'reach the dots') : `${E.ok}/2 ✏️ · ${E.idx}/${E.n} · ${E.idx ? Math.ceil(E.tm) + 's · ' : ''}${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.title.visible = false;
  },
  intro: () => L(`pise nos pontos na ordem dos números (o próximo fica amarelo); a cada ponto o relógio recomeça, e se ele zerar conta um erro. Feche 2 desenhos; ${TRIES} erros e acabou.`, `step on the dots in number order (the next one is yellow); the clock restarts at each dot, and if it runs out that is a mistake. Finish 2 drawings; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 125. Vinte-e-Um: peça carta ou pare; chegue mais perto de 21 que o robô sem passar. 3 vitórias
// ==================================================================
const BJ_COL = 0x39ff88;
const BJ_NEED = 3;
const BJ_FACE = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
function bjVal(hand) {
  let v = 0;
  let a = 0;
  for (const c of hand) {
    if (c === 0) {
      a++;
      v += 11;
    } else v += Math.min(10, c + 1);
  }
  while (v > 21 && a > 0) {
    v -= 10;
    a--;
  }
  return v;
}
const bjStr = (hand) => hand.map((c) => BJ_FACE[c]).join(' ');
const blackjack = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(3.4, 0.5, 0.9), new THREE.MeshLambertMaterial({ color: 0x0f4a2a }), 0, 0.25, -0.9);
    put(g, box(3.5, 0.05, 1.0), lightMat(BJ_COL, 1), 0, 0.51, -0.9);
    const dealer = bot(g, 0xff4df0, 0, -1.8, 0.95);
    const board = note(g, '', 0xffffff, 0, 2.8, -1.4, 4.4, 3);
    const plates = [plate(g, -1.3, 1.1, 1.5, 1.4, BJ_COL), plate(g, 1.3, 1.1, 1.5, 1.4, 0xff3355)];
    tag(g, L('PEDIR', 'HIT'), BJ_COL, -1.3, 0.8, 1.1, 0.7, 3);
    tag(g, L('PARAR', 'STAND'), 0xff3355, 1.3, 0.8, 1.1, 0.7, 3);
    return { kind: 'blackjack', x: s.x, z: s.z, rot: true, g, dealer, board, plates, st: 'idle', ok: 0, miss: 0, phase: 'play', t: 0, you: [], bot: [], msg: '' };
  },
  show(E, open) {
    const bv = open ? ` = ${bjVal(E.bot)}` : '';
    const bh = open ? bjStr(E.bot) : `${BJ_FACE[E.bot[0]]} ?`;
    setNote(E.board, `${L('ROBÔ', 'ROBOT')}: ${bh}${bv}\n${L('VOCÊ', 'YOU')}: ${bjStr(E.you)} = ${bjVal(E.you)}\n${E.msg}`, 0xffffff);
  },
  deal(E) {
    E.you = [rint(0, 12), rint(0, 12)];
    E.bot = [rint(0, 12), rint(0, 12)];
    E.msg = L('pedir ou parar?', 'hit or stand?');
    E.phase = 'play';
    lit(E.plates, BJ_COL);
    setLight(E.plates[1].ring, 0xff3355, 0.6);
    blackjack.show(E, false);
    if (bjVal(E.you) === 21) {
      E.phase = 'dealer';
      E.t = 0.9;
      E.msg = L('VINTE-E-UM!', 'BLACKJACK!');
      blackjack.show(E, true);
    }
  },
  end(E, res) {
    E.phase = 'res';
    E.t = 2.4;
    if (res > 0) {
      E.msg = L('VOCÊ GANHOU A MÃO!', 'YOU WIN THE HAND!');
      rightAns(E, L('GANHOU!', 'WIN!'));
    } else if (res < 0) {
      E.msg = L('O ROBÔ GANHOU A MÃO', 'THE ROBOT WINS THE HAND');
      wrongAns(E, L('PERDEU', 'LOST'));
    } else {
      E.msg = L('EMPATE', 'PUSH');
      sfx.click();
    }
    blackjack.show(E, true);
    if (E.ok >= BJ_NEED) complete(E, 1.3, L('CASA QUEBRADA!', 'BROKE THE HOUSE!'), L(`${E.ok} mãos`, `${E.ok} hands`), E.x, E.z);
    else if (E.miss >= TRIES) failed(E, L('A casa sempre ganha.', 'The house always wins.'));
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('VINTE-E-UM!', 'TWENTY-ONE!'), L('Chegue mais perto de 21 que o robô sem passar', 'Get closer to 21 than the robot without going over'));
      blackjack.deal(E);
      return;
    }
    if (E.phase === 'res') {
      dwellHold(E, E.plates);
      E.t -= dt;
      if (E.t <= 0) blackjack.deal(E);
      return;
    }
    if (E.phase === 'dealer') {
      dwellHold(E, E.plates);
      E.t -= dt;
      if (E.t > 0) return;
      const yv = bjVal(E.you);
      const bv = bjVal(E.bot);
      if (bv < 17) {
        E.bot.push(rint(0, 12));
        sfx.click();
        E.t = 0.8;
        blackjack.show(E, true);
        return;
      }
      blackjack.end(E, bv > 21 || yv >= bv ? 1 : -1);
      return;
    }
    const k = dwell(E, E.plates, dt, 0.45);
    if (k === 0) {
      E.you.push(rint(0, 12));
      sfx.click();
      const v = bjVal(E.you);
      if (v > 21) {
        E.msg = L('ESTOUROU!', 'BUST!');
        blackjack.end(E, -1);
        return;
      }
      if (v === 21) {
        E.phase = 'dealer';
        E.t = 0.9;
        E.msg = L('21! vez do robô', '21! robot plays');
        blackjack.show(E, true);
        return;
      }
      blackjack.show(E, false);
    } else if (k === 1) {
      E.phase = 'dealer';
      E.t = 0.9;
      E.msg = L('vez do robô...', 'robot plays...');
      blackjack.show(E, true);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na mesa', 'reach the table') : `${E.ok}/${BJ_NEED} 🃏 · ${E.miss}/${TRIES} ✖`),
  intro: () => L(`você e o robô recebem 2 cartas. Fique parado em PEDIR para mais uma carta ou em PARAR para passar a vez; ganha quem chegar mais perto de 21 sem passar (figuras valem 10, o Ás vale 11 ou 1). O robô pede até ter 17 e empate é seu. ${BJ_NEED} vitórias; ${TRIES} derrotas e acabou.`, `you and the robot get 2 cards. Stand still on HIT for another card or on STAND to end your turn; closest to 21 without going over wins (face cards are 10, the Ace is 11 or 1). The robot draws until 17 and ties go to you. ${BJ_NEED} wins; ${TRIES} losses and it is over.`),
});

// ==================================================================
// 126. Apague as Luzes: cada ladrilho troca a si e aos vizinhos; apague todos dentro do limite de passos. 2 painéis
// ==================================================================
const LO_COL = 0xffd23d;
const LO_N = 4;
const LO_S = 1.15;
const lightsout = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.3);
    if (!s) return null;
    const g = scrGroup(s);
    const tiles = [];
    const lamps = [];
    for (let j = 0; j < LO_N; j++)
      for (let i = 0; i < LO_N; i++) {
        const x = (i - (LO_N - 1) / 2) * LO_S;
        const z = (j - (LO_N - 1) / 2) * LO_S;
        tiles.push(plate(g, x, z, 1.05, 1.05, 0x3a4a6a, 0.5));
        const lm = lightMat(0x1a2232, 1);
        put(g, box(0.62, 0.06, 0.62), lm, x, 0.07, z);
        lamps.push(lm);
      }
    const info = tag(g, '', 0xffffff, 0, 1.4, -2.9, 0.7, 5);
    return { kind: 'lightsout', x: s.x, z: s.z, rot: true, g, tiles, lamps, info, st: 'idle', ok: 0, miss: 0, on: [], start: [], moves: 0, cap: 0, wait: 0 };
  },
  flip(E, k) {
    const i = k % LO_N;
    const j = (k / LO_N) | 0;
    for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di;
      const b = j + dj;
      if (a >= 0 && b >= 0 && a < LO_N && b < LO_N) E.on[b * LO_N + a] = !E.on[b * LO_N + a];
    }
  },
  paint(E) {
    E.on.forEach((v, k) => setLight(E.lamps[k], v ? LO_COL : 0x1a2232, v ? 2.2 : 1));
    setTag(E.info, `${L('passos', 'moves')} ${E.moves}/${E.cap}`, E.moves >= E.cap - 2 ? 0xff3355 : 0xffffff);
  },
  puzzle(E) {
    const k = (G.floor >= 15 ? 4 : 3) + E.ok * 2;
    E.on = new Array(LO_N * LO_N).fill(false);
    for (const c of mshuffle([...Array(LO_N * LO_N).keys()]).slice(0, k)) lightsout.flip(E, c);
    if (E.on.every((v) => !v)) lightsout.flip(E, 0);
    E.start = E.on.slice();
    E.moves = 0;
    E.cap = k * 2 + 4;
    lightsout.paint(E);
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('APAGUE AS LUZES!', 'LIGHTS OUT!'), L('Cada ladrilho troca ele e os vizinhos', 'Each tile flips itself and its neighbors'));
      lightsout.puzzle(E);
      return;
    }
    if (E.wait > 0) {
      dwellHold(E, E.tiles);
      E.wait -= dt;
      if (E.wait <= 0) lightsout.puzzle(E);
      return;
    }
    const k = dwell(E, E.tiles, dt, 0.35);
    if (k < 0) return;
    lightsout.flip(E, k);
    E.moves++;
    sfx.click();
    lightsout.paint(E);
    if (E.on.every((v) => !v)) {
      E.ok++;
      sfx.coin();
      say(E, L('TUDO APAGADO!', 'ALL DARK!'), 'crit');
      if (E.ok >= 2) {
        complete(E, 1.3 - E.miss * 0.05, L('ESCURIDÃO TOTAL!', 'TOTAL DARKNESS!'), L(`${E.ok} painéis`, `${E.ok} panels`), E.x, E.z);
        return;
      }
      E.wait = 1.2;
      return;
    }
    if (E.moves >= E.cap) {
      wrongAns(E, L('SEM PASSOS', 'OUT OF MOVES'));
      if (E.miss >= TRIES) {
        failed(E, L('As luzes continuam acesas.', 'The lights stay on.'));
        return;
      }
      E.on = E.start.slice();
      E.moves = 0;
      lightsout.paint(E);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no painel', 'reach the panel') : `${E.ok}/2 💡 · ${E.moves}/${E.cap} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.lamps.forEach((m) => setLight(m, 0x1a2232, 1));
  },
  intro: () => L(`fique parado num ladrilho para trocar ele e os 4 vizinhos (aceso ↔ apagado). Apague todas as luzes antes de acabar o limite de passos (acabou, o painel volta ao começo e conta um erro). 2 painéis; ${TRIES} erros e acabou.`, `stand still on a tile to flip it and its 4 neighbors (on ↔ off). Turn every light off before the move limit runs out (if it does, the panel resets and that is a mistake). 2 panels; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 127. Pegue os Ovos: a galinha-drone solta ovos; fique embaixo da sombra para pegar. Dourado vale 2, podre não!
// ==================================================================
const EG_COL = 0xfff0b3;
const EG_NEED = 12;
const EG_R = 3;
const eggs = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, EG_R + 0.4);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(EG_COL, 0.9), 0, 0.03, 0, EG_R, 1, EG_R);
    put(g, mats().disc, flatMat(EG_COL, 0.05), 0, 0.02, 0, EG_R, 1, EG_R);
    // galinha-drone
    const hen = new THREE.Group();
    const white = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
    put(hen, sphere(), white, 0, 0, 0, 0.38, 0.32, 0.42);
    put(hen, sphere(), white, 0, 0.3, 0.3, 0.2, 0.2, 0.2);
    put(hen, box(0.06, 0.14, 0.18), glowMat(0xff3355, 1.8), 0, 0.52, 0.3);
    put(hen, box(0.1, 0.06, 0.12), glowMat(0xffa21a, 1.8), 0, 0.28, 0.52);
    put(hen, box(0.05, 0.05, 0.03), glowMat(0x000000, 1), 0.09, 0.36, 0.46);
    put(hen, box(0.05, 0.05, 0.03), glowMat(0x000000, 1), -0.09, 0.36, 0.46);
    put(hen, mats().ring, lightMat(0x3dc7ff, 1.6), 0, 0.42, 0, 0.5, 1, 0.5);
    hen.position.set(0, 3, 0);
    g.add(hen);
    const list = [];
    for (let i = 0; i < 4; i++) {
      const mat = lightMat(0xffffff, 1.2);
      const m = put(g, sphere(), mat, 0, 0, 0, 0.14, 0.19, 0.14);
      const shm = flatMat(0x000000, 0.3);
      const sh = put(g, mats().disc, shm, 0, 0.03, 0, 0.3, 1, 0.3);
      m.visible = sh.visible = false;
      list.push({ m, mat, sh, shm, on: false, x: 0, z: 0, t: 0, ft: 1, type: 0 });
    }
    return { kind: 'eggs', x: s.x, z: s.z, g, hen, list, st: 'idle', ok: 0, miss: 0, hx: 0, hz: 0, tx: 0, tz: 0, t: 0 };
  },
  update(E, dt) {
    const p = G.player;
    // galinha passeia
    const sp = Math.min(2.4, 1.3 + G.floor * 0.02);
    const dx = E.tx - E.hx;
    const dz = E.tz - E.hz;
    const dl = Math.hypot(dx, dz);
    if (dl < 0.1) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * (EG_R - 0.5);
      E.tx = Math.cos(a) * r;
      E.tz = Math.sin(a) * r;
    } else {
      const st = Math.min(dl, sp * dt);
      E.hx += (dx / dl) * st;
      E.hz += (dz / dl) * st;
      E.hen.rotation.y = Math.atan2(dx, dz);
    }
    E.hen.position.set(E.hx, 3 + Math.sin(G.t * 4) * 0.08, E.hz);
    for (const o of E.list) {
      if (!o.on) continue;
      o.t += dt;
      const k = Math.min(1, o.t / o.ft);
      o.m.position.set(o.x, 2.7 * (1 - k * k) + 0.15, o.z);
      o.sh.scale.set(0.15 + 0.3 * k, 1, 0.15 + 0.3 * k);
      o.shm.opacity = 0.15 + 0.4 * k;
      if (k < 1) continue;
      o.on = false;
      o.m.visible = o.sh.visible = false;
      const got = p && p.alive && Math.hypot(p.x - E.x - o.x, p.z - E.z - o.z) < 0.7;
      if (got) {
        if (o.type === 2) {
          E.miss++;
          sfx.deny();
          eventHurt(0.03, E.x + o.x, E.z + o.z, 3);
          burst(E.x + o.x, 0.6, E.z + o.z, 0x7aff3d, 18, 4, 0.08, 0.5);
          say(E, L(`ECA, PODRE! (${E.miss}/${TRIES})`, `YUCK, ROTTEN! (${E.miss}/${TRIES})`), 'hurt', o.x, o.z);
        } else {
          E.ok += o.type === 1 ? 2 : 1;
          sfx.coin();
          burst(E.x + o.x, 1, E.z + o.z, o.type === 1 ? 0xffd23d : 0xffffff, 12, 3, 0.06, 0.4, { up: 1 });
          say(E, o.type === 1 ? `+2 · ${E.ok}/${EG_NEED}` : `${E.ok}/${EG_NEED}`, 'crit', o.x, o.z);
        }
      } else if (o.type !== 2) {
        E.miss++;
        sfx.deny();
        burst(E.x + o.x, 0.1, E.z + o.z, 0xffe14d, 14, 3, 0.07, 0.4);
        say(E, L(`SPLASH! (${E.miss}/${TRIES})`, `SPLAT! (${E.miss}/${TRIES})`), 'hurt', o.x, o.z);
      }
    }
    if (E.st === 'idle') {
      if (!near(E, EG_R + 0.6)) return;
      E.st = 'run';
      E.t = 1.2;
      banner(L('PEGUE OS OVOS!', 'EGG CATCH!'), L('Fique embaixo da sombra para pegar o ovo', 'Stand under the shadow to catch the egg'));
      return;
    }
    if (E.ok >= EG_NEED) {
      eggs.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('CESTA CHEIA!', 'FULL BASKET!'), L(`${E.ok} ovos`, `${E.ok} eggs`), E.x, E.z);
      return;
    }
    if (E.miss >= TRIES) {
      eggs.dim(E);
      failed(E, L('Omelete no chão.', 'Omelette on the floor.'));
      return;
    }
    if (!near(E, EG_R + 1)) return;
    E.t -= dt;
    let live = 0;
    for (const o of E.list) if (o.on) live++;
    if (E.t > 0 || live >= (G.floor >= 12 ? 3 : 2)) return;
    const o = E.list.find((q) => !q.on);
    if (!o) return;
    const r = Math.random();
    o.type = r < 0.12 ? 1 : G.floor >= 5 && r < 0.3 ? 2 : 0;
    setLight(o.mat, o.type === 1 ? 0xffd23d : o.type === 2 ? 0x6a8a2a : 0xffffff, o.type === 1 ? 2 : 1.1);
    Object.assign(o, { on: true, x: E.hx, z: E.hz, t: 0, ft: Math.max(1.05, 1.7 - G.floor * 0.01) });
    o.m.visible = o.sh.visible = true;
    sfx.click();
    E.t = Math.max(0.6, 1.5 - G.floor * 0.012) + Math.random() * 0.5;
  },
  hud: (E) => (E.st === 'idle' ? L('entre no galinheiro', 'enter the coop') : `${E.ok}/${EG_NEED} 🥚 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const o of E.list) {
      o.on = false;
      o.m.visible = o.sh.visible = false;
    }
    E.hen.visible = false;
  },
  intro: () => L(`a galinha-drone solta ovos pela arena: fique embaixo da sombra (ela cresce quando o ovo vai chegar) para pegar. ${EG_NEED} ovos; o dourado vale 2 e o verde está podre (deixe cair!). Ovo bom no chão conta um erro; ${TRIES} erros e acabou.`, `the hen drone drops eggs around the arena: stand under the shadow (it grows as the egg gets close) to catch it. ${EG_NEED} eggs; the golden one counts 2 and the green one is rotten (let it fall!). A good egg on the floor is a mistake; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 128. Hóquei de Mesa: golpeie o disco para o gol do robô (em cima); não deixe entrar no seu. 3 gols
// ==================================================================
const HK_COL = 0x3dc7ff;
const HK_HX = 1.8;
const HK_HZ = 2.8;
const HK_GW = 0.75;
const HK_NEED = 3;
const hockey = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.4);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(HK_HX * 2, 0.02, HK_HZ * 2), flatMat(0x1a3a6a, 0.45), 0, 0.025, 0);
    const rail = lightMat(HK_COL, 1.1);
    put(g, box(0.1, 0.22, HK_HZ * 2), rail, -HK_HX, 0.11, 0);
    put(g, box(0.1, 0.22, HK_HZ * 2), rail, HK_HX, 0.11, 0);
    const side = HK_HX - HK_GW;
    for (const sz of [-1, 1])
      for (const sx of [-1, 1]) put(g, box(side, 0.22, 0.1), rail, sx * (HK_GW + side / 2), 0.11, sz * HK_HZ);
    put(g, box(HK_GW * 2, 0.04, 0.3), lightMat(0xff4df0, 2), 0, 0.04, -HK_HZ - 0.15);
    put(g, box(HK_GW * 2, 0.04, 0.3), lightMat(0x39ff88, 2), 0, 0.04, HK_HZ + 0.15);
    put(g, box(HK_HX * 2, 0.03, 0.05), lightMat(0xffffff, 0.6), 0, 0.03, 0);
    const robot = bot(g, 0xff4df0, 0, -HK_HZ + 0.5, 0.75);
    const puck = put(g, cyl(), lightMat(0xffd23d, 2), 0, 0.08, 0, 0.22, 0.08, 0.22);
    const e = hitTarget(s.x, s.z, 0.3, 0.4, L('Disco', 'Puck'));
    return { kind: 'hockey', x: s.x, z: s.z, rot: true, g, robot, puck, e, hits: 0, st: 'idle', ok: 0, miss: 0, px: 0, pz: 0.8, vx: 0, vz: 0, rx: 0, rz: -HK_HZ + 0.5, rcd: 0, pause: 0 };
  },
  serve(E) {
    E.px = 0;
    E.pz = 0.9;
    E.vx = 0;
    E.vz = 0;
    E.pause = 0.8;
  },
  update(E, dt) {
    const n = hitsOn(E);
    const w = toW(E, E.px, E.pz);
    E.e.x = w.x;
    E.e.z = w.z;
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('HÓQUEI DE MESA!', 'AIR HOCKEY!'), L('Golpeie o disco para o gol rosa', 'Hit the puck into the pink goal'));
      hockey.serve(E);
      return;
    }
    if (E.pause > 0) {
      E.pause -= dt;
      E.puck.position.set(E.px, 0.08, E.pz);
      return;
    }
    if (n > 0) {
      const [lx, lz] = loc(E);
      const dx = E.px - lx;
      const dz = E.pz - lz;
      const l = Math.hypot(dx, dz) || 1;
      E.vx = (dx / l) * 7.5;
      E.vz = (dz / l) * 7.5;
      sfx.punch();
    }
    // robô: segue o disco no seu lado e rebate
    const rs = Math.min(3.4, 2.2 + G.floor * 0.02);
    const home = -HK_HZ + 0.5;
    // no seu lado da mesa o robô volta para o meio; só persegue o disco quando ele cruza a linha
    const tx = E.pz < 0.4 ? clamp(E.px, -HK_HX + 0.4, HK_HX - 0.4) : 0;
    const tz = E.pz < -0.3 && Math.hypot(E.vx, E.vz) < 1.2 ? clamp(E.pz - 0.35, home, -0.3) : home;
    const mx = tx - E.rx;
    const mz = tz - E.rz;
    const ml = Math.hypot(mx, mz);
    if (ml > 0.01) {
      const st = Math.min(ml, rs * dt);
      E.rx += (mx / ml) * st;
      E.rz += (mz / ml) * st;
    }
    E.robot.m.position.set(E.rx, 0, E.rz);
    E.rcd -= dt;
    if (E.rcd <= 0 && Math.hypot(E.px - E.rx, E.pz - E.rz) < 0.45) {
      // às vezes o robô erra a rebatida (menos nos andares altos)
      if (Math.random() < Math.max(0.2, 0.4 - G.floor * 0.004)) {
        E.rcd = 0.6;
      } else {
        const ax = rr(-0.6, 0.6) - E.px;
        const az = HK_HZ - E.pz;
        const al = Math.hypot(ax, az) || 1;
        const v = Math.min(8, 5.2 + G.floor * 0.04);
        E.vx = (ax / al) * v;
        E.vz = (az / al) * v;
        E.rcd = 0.5;
        sfx.click();
      }
    }
    // move em passos pequenos (bordas e gols)
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      E.px += (E.vx * dt) / steps;
      E.pz += (E.vz * dt) / steps;
      if (Math.abs(E.px) > HK_HX - 0.22) {
        E.px = Math.sign(E.px) * (HK_HX - 0.22);
        E.vx = -E.vx * 0.9;
        sfx.click();
      }
      if (Math.abs(E.pz) > HK_HZ - 0.22) {
        if (Math.abs(E.px) < HK_GW) {
          if (E.pz < 0) {
            E.ok++;
            sfx.coin();
            burst(w.x, 0.5, w.z, 0x39ff88, 30, 6, 0.08, 0.6, { up: 2 });
            say(E, L(`GOL! ${E.ok}/${HK_NEED}`, `GOAL! ${E.ok}/${HK_NEED}`), 'crit', 0, -HK_HZ);
          } else {
            wrongAns(E, L('GOL DO ROBÔ', 'ROBOT SCORES'));
          }
          if (E.ok >= HK_NEED) {
            hockey.dim(E);
            complete(E, 1.3 - E.miss * 0.05, L('CAMPEÃO DO HÓQUEI!', 'HOCKEY CHAMP!'), `${E.ok} × ${E.miss}`, E.x, E.z);
            return;
          }
          if (E.miss >= TRIES) {
            hockey.dim(E);
            failed(E, L('O robô venceu a partida.', 'The robot won the match.'));
            return;
          }
          hockey.serve(E);
          break;
        }
        E.pz = Math.sign(E.pz) * (HK_HZ - 0.22);
        E.vz = -E.vz * 0.9;
        sfx.click();
      }
    }
    const sp = Math.hypot(E.vx, E.vz);
    if (sp > 0) {
      const k = Math.max(0, sp - 0.5 * dt) / sp;
      E.vx *= k;
      E.vz *= k;
    }
    E.puck.position.set(E.px, 0.08, E.pz);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na mesa', 'reach the table') : `${E.ok}/${HK_NEED} 🏒 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    dropTarget(E);
    E.puck.visible = false;
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`golpeie (ou encoste em) o disco amarelo: ele vai na direção contrária a você. Faça ${HK_NEED} gols no gol rosa (em cima), defendido pelo robô, e proteja o seu gol verde (embaixo). ${TRIES} gols do robô e acabou.`, `hit (or touch) the yellow puck: it flies away from you. Score ${HK_NEED} goals in the pink goal (at the top), guarded by the robot, and protect your green goal (at the bottom). ${TRIES} robot goals and it is over.`),
});

// ==================================================================
// 129. Bandeira: pegue a bandeira do robô e traga para a sua base (com a sua em casa). Golpeie o robô para ele soltar a sua
// ==================================================================
const FL_COL = 0x39ff88;
const FL_BOT = 0xff4df0;
const FL_HX = 3.6;
const FL_HZ = 1.9;
const FL_BX = 2.9;
const FL_NEED = 3;
function flFlag(g, col) {
  const f = new THREE.Group();
  put(f, box(0.05, 1.3, 0.05), mats().metal, 0, 0.65, 0);
  put(f, box(0.45, 0.3, 0.03), lightMat(col, 1.8), 0.23, 1.12, 0);
  g.add(f);
  return f;
}
const flag = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 4);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(FL_HX * 2, 0.02, FL_HZ * 2), flatMat(0x1a2a3a, 0.35), 0, 0.02, 0);
    put(g, box(0.06, 0.04, FL_HZ * 2), lightMat(0xffffff, 0.5), 0, 0.04, 0);
    const edge = lightMat(0x9ad7ff, 0.9);
    put(g, box(FL_HX * 2, 0.04, 0.06), edge, 0, 0.04, -FL_HZ);
    put(g, box(FL_HX * 2, 0.04, 0.06), edge, 0, 0.04, FL_HZ);
    put(g, box(0.06, 0.04, FL_HZ * 2), edge, -FL_HX, 0.04, 0);
    put(g, box(0.06, 0.04, FL_HZ * 2), edge, FL_HX, 0.04, 0);
    const myBase = lightMat(FL_COL, 1.2);
    put(g, mats().ring, myBase, -FL_BX, 0.04, 0, 0.75, 1, 0.75);
    put(g, mats().ring, lightMat(FL_BOT, 1.2), FL_BX, 0.04, 0, 0.75, 1, 0.75);
    const mine = flFlag(g, FL_COL);
    const theirs = flFlag(g, FL_BOT);
    const robot = bot(g, FL_BOT, FL_BX, 0.9, 0.85);
    const e = hitTarget(s.x, s.z, 0.45, 1.4, L('Robô', 'Robot'));
    return { kind: 'flag', x: s.x, z: s.z, rot: true, g, myBase, mine, theirs, robot, e, hits: 0, st: 'idle', ok: 0, miss: 0, my: 'home', their: 'home', rs: 'rest', rt: 2, rx: FL_BX, rz: 0.9 };
  },
  place(E) {
    const p = loc(E);
    if (E.my === 'home') E.mine.position.set(-FL_BX, 0, 0);
    else E.mine.position.set(E.rx, 0.6, E.rz);
    if (E.their === 'home') E.theirs.position.set(FL_BX, 0, 0);
    else E.theirs.position.set(p[0], 0.9, p[1]);
  },
  update(E, dt) {
    const n = hitsOn(E);
    const w = toW(E, E.rx, E.rz);
    E.e.x = w.x;
    E.e.z = w.z;
    if (E.st === 'idle') {
      if (!near(E, 4.2)) return;
      E.st = 'run';
      banner(L('PEGUE A BANDEIRA!', 'CAPTURE THE FLAG!'), L('Traga a bandeira rosa para a sua base verde', 'Bring the pink flag to your green base'));
      flag.place(E);
      return;
    }
    const [lx, lz] = loc(E);
    // encostar só atordoa o robô quando ele vai roubar ou leva a sua bandeira; guardando o campo dele, só golpe de verdade
    E.e.noTouch = E.rs !== 'go' && E.rs !== 'back';
    const inside = Math.abs(lx) < FL_HX + 1 && Math.abs(lz) < FL_HZ + 1;
    // golpe no robô: atordoa e devolve a sua bandeira
    if (n > 0 && E.rs !== 'stun') {
      E.rs = 'stun';
      E.rt = 1.3;
      sfx.punchHeavy();
      burst(w.x, 1, w.z, FL_BOT, 18, 4, 0.07, 0.5, { up: 1.5 });
      if (E.my === 'robot') {
        E.my = 'home';
        say(E, L('BANDEIRA DE VOLTA!', 'FLAG BACK!'), 'crit', -FL_BX, 0);
      }
    }
    // pegar a bandeira rosa / marcar ponto
    const rd = Math.hypot(lx - E.rx, lz - E.rz);
    if (E.their === 'home' && Math.hypot(lx - FL_BX, lz) < 0.7) {
      E.their = 'player';
      sfx.pickup();
      say(E, L('PEGOU! LEVE PARA A BASE', 'GOT IT! TAKE IT HOME'), 'up', FL_BX, 0);
    }
    if (E.their === 'player') {
      if (!inside) {
        E.their = 'home';
        say(E, L('SAIU DO CAMPO', 'LEFT THE FIELD'), 'hurt', FL_BX, 0);
      } else if (Math.hypot(lx + FL_BX, lz) < 0.75) {
        if (E.my === 'home') {
          E.their = 'home';
          E.ok++;
          sfx.coin();
          burst(toW(E, -FL_BX, 0).x, 1, toW(E, -FL_BX, 0).z, FL_COL, 30, 6, 0.08, 0.6, { up: 2 });
          say(E, L(`PONTO! ${E.ok}/${FL_NEED}`, `SCORE! ${E.ok}/${FL_NEED}`), 'crit', -FL_BX, 0);
          if (E.ok >= FL_NEED) {
            flag.dim(E);
            complete(E, 1.3 - E.miss * 0.05, L('CAPTURA PERFEITA!', 'PERFECT CAPTURE!'), `${E.ok} × ${E.miss}`, E.x, E.z);
            return;
          }
        } else if (!E.warn) {
          E.warn = true;
          say(E, L('RECUPERE SUA BANDEIRA!', 'GET YOUR FLAG BACK!'), 'hurt', -FL_BX, 0);
        }
      } else E.warn = false;
    }
    // robô: guarda o campo dele (pega você do lado rosa e manda de volta para a base), e com você do seu lado sai para roubar
    const sp = Math.min(3.8, 2.8 + G.floor * 0.03);
    let tx = E.rx;
    let tz = E.rz;
    let spd = sp;
    const mine = lx > -0.3; // você está no campo do robô
    if (E.rs === 'stun') {
      E.rt -= dt;
      E.robot.m.rotation.y += dt * 8;
      if (E.rt <= 0) E.rs = 'rest';
      E.rt = E.rs === 'rest' ? 0.5 : E.rt;
    } else if (!inside) {
      // jogador fora: robô espera
    } else if (E.rs === 'back') {
      tx = FL_BX;
      tz = 0;
      spd = sp * 0.85;
      if (Math.hypot(E.rx - FL_BX, E.rz) < 0.4) {
        E.my = 'home';
        E.rs = 'rest';
        E.rt = 1.2;
        wrongAns(E, L('O ROBÔ MARCOU', 'ROBOT SCORES'));
        if (E.miss >= TRIES) {
          flag.dim(E);
          failed(E, L('O robô levou a melhor.', 'The robot got the best of you.'));
          return;
        }
      }
    } else if (E.rs === 'go') {
      tx = -FL_BX;
      tz = 0;
      if (E.my !== 'home') E.rs = 'rest';
      else if (Math.hypot(E.rx + FL_BX, E.rz) < 0.4) {
        E.my = 'robot';
        E.rs = 'back';
        sfx.alarm();
        say(E, L('ROUBARAM SUA BANDEIRA!', 'YOUR FLAG WAS STOLEN!'), 'hurt', -FL_BX, 0);
      }
    } else if (mine) {
      // marcação: vai em cima de você sem sair do campo dele
      E.rs = 'guard';
      tx = Math.max(0.2, lx);
      tz = lz;
      spd = sp * 1.15;
      if (rd < 0.85 && lx > 0) {
        if (E.their === 'player') E.their = 'home';
        E.rs = 'go'; // contra-ataque: com você de volta na base, ele parte para roubar a sua
        sfx.alarm();
        burst(toW(E, lx, lz).x, 1, toW(E, lx, lz).z, FL_BOT, 16, 4, 0.06, 0.5, { up: 1 });
        say(E, L('PEGO! VOLTE PARA A BASE', 'TAGGED! BACK TO BASE'), 'hurt', lx, lz);
        sendTo(E, -FL_BX, 0);
      }
    } else {
      if (E.rs === 'guard') {
        E.rs = 'rest';
        E.rt = 0.6;
      }
      E.rt -= dt;
      tx = FL_BX - 0.8;
      tz = 0;
      if (E.rt <= 0) E.rs = 'go';
    }
    if (E.rs !== 'stun') {
      const dx = tx - E.rx;
      const dz = tz - E.rz;
      const l = Math.hypot(dx, dz);
      if (l > 0.02) {
        const st = Math.min(l, spd * dt);
        E.rx += (dx / l) * st;
        E.rz += (dz / l) * st;
        E.robot.m.rotation.y = Math.atan2(dx, dz);
      }
    }
    E.robot.m.position.set(E.rx, 0, E.rz);
    E.robot.x = E.rx;
    E.robot.z = E.rz;
    setLight(E.myBase, E.my === 'home' ? FL_COL : 0xff3355, E.my === 'home' ? 1.2 : 2);
    flag.place(E);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no campo', 'reach the field') : `${E.ok}/${FL_NEED} 🚩 · ${E.miss}/${TRIES} ✖${E.my !== 'home' ? ' · ⚠️' : ''}`),
  dim(E) {
    dropTarget(E);
    E.robot.m.visible = false;
    E.theirs.position.set(FL_BX, 0, 0);
    E.mine.position.set(-FL_BX, 0, 0);
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`ande até a bandeira rosa (base do robô, à direita) para pegá-la e leve até a sua base verde (à esquerda). Só vale ponto com a sua bandeira em casa: o robô tenta roubá-la; golpeie (ou encoste n)ele para atordoar e recuperar a bandeira. No campo dele (lado rosa) o robô marca você: se encostar, você volta para a base e solta a bandeira; lá só golpe de verdade atordoa. ${FL_NEED} pontos; ${TRIES} pontos do robô e acabou.`, `walk to the pink flag (the robot's base, on the right) to grab it and bring it to your green base (on the left). It only scores with your own flag at home: the robot tries to steal it; hit (or touch) it to stun it and get your flag back. On its side (pink half) the robot marks you: if it touches you, you go back to base and drop the flag; there only a real hit stuns it. ${FL_NEED} points; ${TRIES} robot points and it is over.`),
});

// ==================================================================
// 130. Queimada: 3 robôs em volta da arena miram em você e arremessam bolas (a linha avisa antes). Aguente 20 arremessos
// ==================================================================
const DG_COL = 0xff7a3d;
const DG_R = 3;
const DG_NEED = 20;
const dodge = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, DG_R + 0.9);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(DG_COL, 0.9), 0, 0.03, 0, DG_R, 1, DG_R);
    put(g, mats().disc, flatMat(DG_COL, 0.05), 0, 0.02, 0, DG_R, 1, DG_R);
    const bots = [0, 1, 2].map((i) => bot(g, DG_COL, 0, 0, 0.8));
    const balls = [0, 1, 2].map(() => {
      const m = put(g, sphere(), glowMat(0xff3355, 2), 0, 0.7, 0, 0.22, 0.22, 0.22);
      m.visible = false;
      return { m, on: false, tele: 0, x: 0, z: 0, dx: 0, dz: 0, go: 0, b: 0 };
    });
    return { kind: 'dodge', x: s.x, z: s.z, g, bots, balls, st: 'idle', ok: 0, miss: 0, t: 0, a: 0 };
  },
  update(E, dt) {
    const p = G.player;
    E.a += dt * 0.25;
    E.bots.forEach((b, i) => {
      const a = E.a + (i * TAU) / 3;
      b.x = Math.cos(a) * (DG_R + 0.45);
      b.z = Math.sin(a) * (DG_R + 0.45);
      b.m.position.set(b.x, 0, b.z);
      if (p) face(b, p.x - E.x, p.z - E.z);
    });
    if (E.st === 'idle') {
      if (!near(E, DG_R + 0.3)) return;
      E.st = 'run';
      E.t = 1.2;
      banner(L('QUEIMADA!', 'DODGEBALL!'), L('Desvie das bolas: a linha mostra onde vão passar', 'Dodge the balls: the line shows where they go'));
      return;
    }
    const inside = near(E, DG_R + 0.6);
    const spd = Math.min(13, 9 + G.floor * 0.05);
    for (const o of E.balls) {
      if (!o.on) continue;
      if (o.tele > 0) {
        o.tele -= dt;
        const b = E.bots[o.b];
        o.x = b.x;
        o.z = b.z;
        o.m.position.set(o.x, 0.7 + Math.sin(G.t * 20) * 0.05, o.z);
        continue;
      }
      o.x += o.dx * spd * dt;
      o.z += o.dz * spd * dt;
      o.go += spd * dt;
      o.m.position.set(o.x, 0.7, o.z);
      if (p && p.alive && Math.hypot(p.x - E.x - o.x, p.z - E.z - o.z) < 0.25 + p.r) {
        o.on = false;
        o.m.visible = false;
        E.miss++;
        eventHurt(0.04, E.x + o.x - o.dx, E.z + o.z - o.dz, 5);
        burst(E.x + o.x, 0.7, E.z + o.z, 0xff3355, 18, 5, 0.07, 0.45);
        say(E, L(`QUEIMADO! (${E.miss}/${TRIES})`, `HIT! (${E.miss}/${TRIES})`), 'hurt', o.x, o.z);
        continue;
      }
      if (o.go > DG_R * 2 + 1.4) {
        o.on = false;
        o.m.visible = false;
        E.ok++;
        if (E.ok % 5 === 0) say(E, `${E.ok}/${DG_NEED}`, 'crit');
      }
    }
    if (E.ok >= DG_NEED) {
      dodge.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('INTOCÁVEL!', 'UNTOUCHABLE!'), L(`${E.ok} desvios`, `${E.ok} dodges`), E.x, E.z);
      return;
    }
    if (E.miss >= TRIES) {
      dodge.dim(E);
      failed(E, L('Queimado demais.', 'Hit too many times.'));
      return;
    }
    if (!inside) return;
    E.t -= dt;
    let live = 0;
    for (const o of E.balls) if (o.on) live++;
    if (E.t > 0 || live >= (G.floor >= 10 ? 2 : 1) + (E.ok >= 12 ? 1 : 0)) return;
    const o = E.balls.find((q) => !q.on);
    if (!o) return;
    o.b = rint(0, 2);
    const b = E.bots[o.b];
    const tx = p.x - E.x;
    const tz = p.z - E.z;
    const l = Math.hypot(tx - b.x, tz - b.z) || 1;
    o.dx = (tx - b.x) / l;
    o.dz = (tz - b.z) / l;
    o.tele = Math.max(0.5, 0.75 - G.floor * 0.004);
    o.go = 0;
    o.on = true;
    o.m.visible = true;
    lineTelegraph(E.x + b.x, E.z + b.z, Math.atan2(o.dz, o.dx), DG_R * 2 + 1.4, 0.55, o.tele, 0xff3355);
    sfx.telegraph();
    E.t = Math.max(0.45, 1.1 - G.floor * 0.008) + Math.random() * 0.5;
  },
  hud: (E) => (E.st === 'idle' ? L('entre na arena', 'enter the arena') : `${E.ok}/${DG_NEED} 🏐 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const o of E.balls) {
      o.on = false;
      o.m.visible = false;
    }
  },
  intro: () => L(`3 robôs giram em volta da arena e arremessam bolas em você: uma linha vermelha mostra o caminho um instante antes. Desvie de ${DG_NEED} arremessos (fora da arena eles esperam); ${TRIES} boladas e acabou.`, `3 robots circle the arena and throw balls at you: a red line shows the path a moment before. Dodge ${DG_NEED} throws (outside the arena they wait); ${TRIES} hits and it is over.`),
});

// ==================================================================
// 131. Cor da Palavra: a palavra é escrita numa cor; fique na placa da COR DA TINTA (às vezes vale o que está escrito)
// ==================================================================
const SR_NEED = 8;
const SR_STAY = 0.9; // segundos a mais na placa em que já estava quando a palavra apareceu
const SR_NAMES = () => [L('VERMELHO', 'RED'), L('VERDE', 'GREEN'), L('AZUL', 'BLUE'), L('AMARELO', 'YELLOW')];
const stroop = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3);
    if (!s) return null;
    const g = scrGroup(s);
    const plates = ROW4.map((x, i) => plate(g, x, 0.9, 1.2, 1.2, C4[i], 1));
    const word = tag(g, '', 0xffffff, 0, 2.1, -0.6, 1.2, 5);
    const rule = tag(g, '', 0xffffff, 0, 1.2, -0.6, 0.55, 8);
    word.visible = rule.visible = false;
    return { kind: 'stroop', x: s.x, z: s.z, rot: true, g, plates, word, rule, st: 'idle', ok: 0, miss: 0, phase: 'q', t: 0, ans: 0 };
  },
  ask(E) {
    const w = rint(0, 3);
    let ink = rint(0, 2);
    if (ink >= w) ink++;
    const byWord = G.floor >= 8 && Math.random() < 0.35;
    E.ans = byWord ? w : ink;
    setTag(E.word, SR_NAMES()[w], C4[ink]);
    setTag(E.rule, byWord ? L('vale o que está ESCRITO', 'pick what is WRITTEN') : L('vale a COR DA TINTA', 'pick the INK COLOR'), byWord ? 0xff9a3d : 0xffffff);
    E.word.visible = E.rule.visible = true;
    E.plates.forEach((q, i) => setLight(q.ring, C4[i], 1));
    E.phase = 'q';
    E.t = Math.max(2.6, 4 - G.floor * 0.02);
    // quem já está numa placa quando a palavra aparece também vale (a resposta pode repetir): conta depois
    // de ficar mais um pouco nela (dá tempo de ler a palavra antes de responder sem querer)
    E.stay = E.dk >= 0 ? E.dk : -1;
    E.stayT = SR_STAY;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('COR DA PALAVRA!', 'INK COLOR!'), L('Fique na placa da cor da tinta, não da palavra', 'Stand on the ink color, not the word'));
      stroop.ask(E);
      return;
    }
    if (E.phase === 'res') {
      E.t -= dt;
      dwellHold(E, E.plates);
      if (E.t <= 0) stroop.ask(E);
      return;
    }
    E.t -= dt;
    let k = -1;
    const cur = E.stay >= 0 && E.stayT > 0 ? plateAt(E, E.plates) : -1;
    if (cur >= 0 && cur === E.stay) {
      // parado na mesma placa de antes: enche devagar e depois libera a escolha normal
      E.stayT -= dt;
      E.plates[cur].fill.opacity = 0.12 + (1 - E.stayT / SR_STAY) * 0.3;
      if (E.stayT <= 0) {
        E.fired = false;
        E.dw = 0;
      }
    } else {
      E.stayT = 0;
      k = dwell(E, E.plates, dt, 0.35);
    }
    if (k < 0 && E.t > 0) return;
    E.phase = 'res';
    if (E.dk >= 0 && E.plates[E.dk]) E.plates[E.dk].fill.opacity = 0.12;
    setLight(E.plates[E.ans].ring, 0xffffff, 2.6);
    if (k === E.ans) rightAns(E);
    else wrongAns(E, k < 0 ? L('TEMPO!', 'TIME!') : L('ERROU', 'WRONG'));
    E.t = 1.2;
    if (E.ok >= SR_NEED) {
      stroop.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('CÉREBRO AFIADO!', 'SHARP MIND!'), L(`${E.ok} acertos`, `${E.ok} right`), E.x, E.z);
    } else if (E.miss >= TRIES) {
      stroop.dim(E);
      failed(E, L('As cores enganaram você.', 'The colors fooled you.'));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nas placas', 'reach the plates') : `${E.ok}/${SR_NEED} ✔ · ${E.miss}/${TRIES} ✖${E.phase === 'q' ? ' · ' + Math.ceil(E.t) + 's' : ''}`),
  dim(E) {
    E.word.visible = E.rule.visible = false;
  },
  intro: () => L(`uma palavra de cor aparece escrita em OUTRA cor. Fique parado na placa da cor da TINTA (não do que está escrito), antes do tempo acabar. Nos andares mais fundos às vezes a regra vira (o aviso embaixo da palavra diz). ${SR_NEED} acertos; ${TRIES} erros e acabou.`, `a color word shows up written in ANOTHER color. Stand still on the plate of the INK color (not what the word says) before time runs out. On deeper floors the rule sometimes flips (the note under the word says so). ${SR_NEED} right; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 132. Minissudoku: 4×4, cada linha, coluna e quadrado 2×2 com 1 a 4. Fique na casa para trocar o número; ✔ confere
// ==================================================================
const SD_COL = 0x9a7aff;
const SD_C = 0.95;
const SD_OX = -0.6;
const sudoku = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.5);
    if (!s) return null;
    const g = scrGroup(s);
    // solução: padrão base embaralhado (dígitos, linhas dentro da faixa, faixas, colunas, pilhas)
    let sol = [[1, 2, 3, 4], [3, 4, 1, 2], [2, 1, 4, 3], [4, 3, 2, 1]];
    const dig = shuffle([1, 2, 3, 4]);
    sol = sol.map((r) => r.map((v) => dig[v - 1]));
    const rows = [...(ri(0, 1) ? [0, 1] : [1, 0]), ...(ri(0, 1) ? [2, 3] : [3, 2])];
    const bands = ri(0, 1) ? [0, 1, 2, 3] : [2, 3, 0, 1];
    sol = bands.map((b) => sol[rows[b]]);
    const cols = [...(ri(0, 1) ? [0, 1] : [1, 0]), ...(ri(0, 1) ? [2, 3] : [3, 2])];
    const stacks = ri(0, 1) ? [0, 1, 2, 3] : [2, 3, 0, 1];
    sol = sol.map((r) => stacks.map((c) => r[cols[c]]));
    const nGiven = floor >= 14 ? 6 : floor >= 8 ? 7 : 8;
    const given = new Set(shuffle([...Array(16).keys()]).slice(0, nGiven));
    const cells = [];
    const labels = [];
    for (let k = 0; k < 16; k++) {
      const i = k % 4;
      const j = (k / 4) | 0;
      const x = SD_OX + (i - 1.5) * SD_C;
      const z = (j - 1.5) * SD_C;
      cells.push(plate(g, x, z, SD_C - 0.06, SD_C - 0.06, given.has(k) ? 0xffd23d : SD_COL, given.has(k) ? 0.9 : 0.5));
      labels.push(tag(g, given.has(k) ? String(sol[j][i]) : '', given.has(k) ? 0xffd23d : 0xffffff, x, 0.45, z, 0.6));
    }
    // linhas grossas dos quadrados 2×2
    const thick = lightMat(0xffffff, 1.2);
    put(g, box(0.06, 0.06, SD_C * 4), thick, SD_OX, 0.07, 0);
    put(g, box(SD_C * 4, 0.06, 0.06), thick, SD_OX, 0.07, 0);
    const check = plate(g, 2.45, 0, 1.0, 1.2, 0x39ff88, 1);
    tag(g, '✔', 0x39ff88, 2.45, 0.6, 0, 0.8);
    const vals = [];
    for (let k = 0; k < 16; k++) vals.push(given.has(k) ? sol[(k / 4) | 0][k % 4] : 0);
    return { kind: 'sudoku', x: s.x, z: s.z, rot: true, g, cells, labels, check, list: cells.concat([check]), given: [...given], vals, start: vals.slice(), st: 'idle', ok: 0, miss: 0, flash: 0 };
  },
  bad(E) {
    const v = E.vals;
    const bad = new Set();
    const groups = [];
    for (let a = 0; a < 4; a++) {
      groups.push([0, 1, 2, 3].map((b) => a * 4 + b));
      groups.push([0, 1, 2, 3].map((b) => b * 4 + a));
      const bi = (a % 2) * 2;
      const bj = ((a / 2) | 0) * 2;
      groups.push([0, 1, 2, 3].map((b) => (bj + ((b / 2) | 0)) * 4 + bi + (b % 2)));
    }
    for (const gr of groups)
      for (let x = 0; x < 4; x++)
        for (let y = x + 1; y < 4; y++) if (v[gr[x]] && v[gr[x]] === v[gr[y]]) bad.add(gr[x]).add(gr[y]);
    return bad;
  },
  paint(E, bad) {
    E.cells.forEach((c, k) => {
      if (E.given.includes(k)) setLight(c.ring, bad && bad.has(k) ? 0xff3355 : 0xffd23d, bad && bad.has(k) ? 2 : 0.9);
      else {
        setLight(c.ring, bad && bad.has(k) ? 0xff3355 : SD_COL, bad && bad.has(k) ? 2 : 0.5);
        setTag(E.labels[k], E.vals[k] ? String(E.vals[k]) : '', 0xffffff);
      }
    });
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.7)) return;
      E.st = 'run';
      banner(L('MINISSUDOKU!', 'MINI SUDOKU!'), L('1 a 4 em cada linha, coluna e quadrado', '1 to 4 in every row, column and box'));
      return;
    }
    if (E.flash > 0) {
      E.flash -= dt;
      if (E.flash <= 0) sudoku.paint(E);
    }
    const k = dwell(E, E.list, dt, 0.4);
    if (k < 0) return;
    if (k < 16) {
      if (E.given.includes(k)) {
        sfx.deny();
        return;
      }
      E.vals[k] = (E.vals[k] + 1) % 5;
      sfx.seq(E.vals[k]);
      // libera trocar de novo sem sair da casa
      E.fired = false;
      E.dw = -0.45;
      sudoku.paint(E);
      return;
    }
    if (E.vals.some((v) => !v)) {
      sfx.deny();
      say(E, L('PREENCHA TODAS AS CASAS', 'FILL EVERY CELL'), 'up', 2.45, 0);
      return;
    }
    const bad = sudoku.bad(E);
    if (!bad.size) {
      E.ok = 1;
      sudoku.paint(E);
      E.cells.forEach((c) => setLight(c.ring, 0x39ff88, 1.6));
      complete(E, 1.3 - E.miss * 0.05, L('SUDOKU RESOLVIDO!', 'SUDOKU SOLVED!'), L(`${E.miss} erros`, `${E.miss} mistakes`), E.x, E.z);
      return;
    }
    wrongAns(E, L('NÚMEROS REPETIDOS', 'REPEATED NUMBERS'));
    sudoku.paint(E, bad);
    E.flash = 1.6;
    if (E.miss >= TRIES) failed(E, L('O sudoku ficou sem solução.', 'The sudoku stayed unsolved.'));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no tabuleiro', 'reach the board') : `${E.vals.filter((v) => v).length}/16 · ${E.miss}/${TRIES} ✖`),
  reload(E) {
    E.vals = E.start.slice();
    sudoku.paint(E);
  },
  intro: () => L(`complete a grade 4×4 com 1 a 4 sem repetir em nenhuma linha, coluna ou quadrado 2×2. Fique parado numa casa para trocar o número (1, 2, 3, 4, vazio; continue parado para seguir trocando); as douradas são fixas. Pise no ✔ para conferir: errado mostra as repetidas em vermelho e conta um erro. ${TRIES} erros e acabou.`, `fill the 4×4 grid with 1 to 4 without repeats in any row, column or 2×2 box. Stand still on a cell to change its number (1, 2, 3, 4, blank; keep standing to keep changing); the gold ones are fixed. Step on ✔ to check: wrong shows the repeats in red and counts a mistake. ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 133. Pega-Congela: golpeie os 4 robôs fujões para congelar; o robô rosa descongela quem puder. Todos congelados de uma vez!
// ==================================================================
const FZ_COL = 0x7ae8ff;
const FZ_R = 3.1;
const freeze = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, FZ_R + 0.5);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(FZ_COL, 0.9), 0, 0.03, 0, FZ_R + 0.2, 1, FZ_R + 0.2);
    put(g, mats().disc, flatMat(FZ_COL, 0.05), 0, 0.02, 0, FZ_R + 0.2, 1, FZ_R + 0.2);
    const runners = [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * TAU + 0.4;
      const b = bot(g, 0x39ff88, Math.cos(a) * 2, Math.sin(a) * 2, 0.7);
      const ice = put(b.m, box(0.95, 1.9, 0.75), flatMat(FZ_COL, 0.35), 0, 0.85, 0);
      ice.visible = false;
      return { b, ice, e: hitTarget(s.x, s.z, 0.4, 1.3, L('Robô Fujão', 'Runaway Robot')), hits: 0, fz: false, tx: 0, tz: 0, t: 0 };
    });
    const rescuer = bot(g, 0xff4df0, 0, 0, 0.95);
    const re = { b: rescuer, e: hitTarget(s.x, s.z, 0.45, 1.5, L('Robô Rosa', 'Pink Robot')), hits: 0, stun: 0, cd: 3 };
    return { kind: 'freeze', x: s.x, z: s.z, g, runners, re, st: 'idle', ok: 0, miss: 0 };
  },
  move(b, tx, tz, sp, dt) {
    const dx = tx - b.x;
    const dz = tz - b.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.02) return l;
    const st = Math.min(l, sp * dt);
    b.x += (dx / l) * st;
    b.z += (dz / l) * st;
    const r = Math.hypot(b.x, b.z);
    if (r > FZ_R - 0.3) {
      b.x *= (FZ_R - 0.3) / r;
      b.z *= (FZ_R - 0.3) / r;
    }
    b.m.rotation.y = Math.atan2(dx, dz);
    b.m.position.set(b.x, 0, b.z);
    return l;
  },
  update(E, dt) {
    const [lx, lz] = loc(E);
    for (const o of E.runners) {
      const n = hitsOn(o);
      o.e.x = E.x + o.b.x;
      o.e.z = E.z + o.b.z;
      if (E.st !== 'run' || o.fz || n === 0) continue;
      o.fz = true;
      o.ice.visible = true;
      setLight(o.b.eye, FZ_COL, 2.2);
      sfx.cryo();
      burst(o.e.x, 1, o.e.z, FZ_COL, 18, 4, 0.07, 0.5, { up: 1 });
    }
    const re = E.re;
    const rn = hitsOn(re);
    re.e.x = E.x + re.b.x;
    re.e.z = E.z + re.b.z;
    if (E.st === 'idle') {
      if (!near(E, FZ_R + 0.3)) return;
      E.st = 'run';
      banner(L('PEGA-CONGELA!', 'FREEZE TAG!'), L('Congele os 4 robôs verdes ao mesmo tempo', 'Freeze all 4 green robots at once'));
      return;
    }
    const frozen = E.runners.filter((o) => o.fz).length;
    if (frozen === 4) {
      freeze.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('TUDO CONGELADO!', 'ALL FROZEN!'), L(`${E.miss} descongelados`, `${E.miss} unfrozen`), E.x, E.z);
      return;
    }
    if (!near(E, FZ_R + 1)) return;
    // fujões: correm do jogador quando ele chega perto
    const sp = Math.min(3.3, 2.3 + G.floor * 0.02);
    for (const o of E.runners) {
      if (o.fz) continue;
      const dx = o.b.x - lx;
      const dz = o.b.z - lz;
      const dl = Math.hypot(dx, dz) || 1;
      if (dl < 2.2) {
        // foge, desviando da borda (puxa um pouco para o centro)
        const cx = -o.b.x * 0.25;
        const cz = -o.b.z * 0.25;
        freeze.move(o.b, o.b.x + dx / dl + cx, o.b.z + dz / dl + cz, sp, dt);
      } else {
        o.t -= dt;
        if (o.t <= 0 || freeze.move(o.b, o.tx, o.tz, sp * 0.4, dt) < 0.1) {
          const a = Math.random() * TAU;
          const r = Math.random() * (FZ_R - 0.6);
          o.tx = Math.cos(a) * r;
          o.tz = Math.sin(a) * r;
          o.t = 2;
        }
      }
    }
    // robô rosa: vai até o congelado mais perto e descongela
    if (rn > 0 && re.stun <= 0) {
      re.stun = 2.6;
      sfx.punchHeavy();
      say(E, L('ATORDOADO!', 'STUNNED!'), 'crit', re.b.x, re.b.z);
    }
    if (re.stun > 0) {
      re.stun -= dt;
      re.b.m.rotation.y += dt * 8;
      return;
    }
    let best = null;
    let bd = 1e9;
    for (const o of E.runners) {
      if (!o.fz) continue;
      const dd = Math.hypot(o.b.x - re.b.x, o.b.z - re.b.z);
      if (dd < bd) {
        bd = dd;
        best = o;
      }
    }
    if (!best) {
      freeze.move(re.b, 0, 0, 1, dt);
      return;
    }
    freeze.move(re.b, best.b.x, best.b.z, Math.min(2, 1.1 + G.floor * 0.015), dt);
    if (bd < 0.6) {
      best.fz = false;
      best.ice.visible = false;
      setLight(best.b.eye, 0x39ff88, 2.2);
      wrongAns(E, L('DESCONGELOU!', 'UNFROZEN!'));
      if (E.miss >= TRIES) {
        freeze.dim(E);
        failed(E, L('Os robôs não param de fugir.', 'The robots keep running.'));
      }
    }
  },
  hud: (E) => (E.st === 'idle' ? L('entre na arena', 'enter the arena') : `${E.runners.filter((o) => o.fz).length}/4 🧊 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const o of E.runners) dropTarget(o);
    dropTarget(E.re);
    E.re.b.m.visible = false;
  },
  reload(E) {
    E.runners.forEach(resetHit);
    resetHit(E.re);
  },
  intro: () => L(`golpeie (ou encoste n)os 4 robôs verdes para congelar; eles fogem quando você chega perto. O robô rosa anda até um congelado e descongela (conta um erro): golpeie ele para atordoar. Deixe os 4 congelados ao mesmo tempo; ${TRIES} descongelados e acabou.`, `hit (or touch) the 4 green robots to freeze them; they run when you get close. The pink robot walks to a frozen one and unfreezes it (that is a mistake): hit it to stun it. Have all 4 frozen at once; ${TRIES} unfreezes and it is over.`),
});

// ==================================================================
// 134. Amarelinha: pule as casas na ordem até o CÉU sem pisar na casa da pedra nem sair da faixa. 3 rodadas
// ==================================================================
const HS_COL = 0xff9ad7;
const HS_SQ = [[0, 2.7], [0, 1.8], [0, 0.9], [-0.52, 0], [0.52, 0], [0, -0.9], [-0.52, -1.8], [0.52, -1.8]];
const HS_LANE = 1.35;
const HS_TIME = 12;
const hopscotch = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.4, 3.9);
    if (!s) return null;
    const g = scrGroup(s);
    const sq = HS_SQ.map(([x, z], i) => {
      const q = plate(g, x, z, 0.98, 0.85, HS_COL, 0.8);
      q.lab = tag(g, String(i + 1), 0xffffff, x, 0.4, z, 0.5);
      return q;
    });
    const sky = plate(g, 0, -2.85, 2.0, 0.9, 0x7ae8ff, 1);
    tag(g, L('CÉU', 'SKY'), 0x7ae8ff, 0, 0.5, -2.85, 0.6, 3);
    sq.push(sky);
    const start = plate(g, 0, 3.7, 1.4, 0.8, 0x39ff88, 1);
    tag(g, L('INÍCIO', 'START'), 0x39ff88, 0, 0.5, 3.7, 0.55, 3);
    const lane = lightMat(0xffffff, 0.6);
    put(g, box(0.05, 0.04, 6.6), lane, -HS_LANE, 0.04, 0.2);
    put(g, box(0.05, 0.04, 6.6), lane, HS_LANE, 0.04, 0.2);
    const stone = put(g, sphere(), glowMat(0xff7a1a, 1.8), 0, 0.15, 0, 0.2, 0.12, 0.2);
    stone.visible = false;
    return { kind: 'hopscotch', x: s.x, z: s.z, rot: true, g, sq, start, stone, st: 'idle', ok: 0, miss: 0, ph: 'wait', next: 0, stoneAt: -1, last: -1, t: 0 };
  },
  round(E) {
    E.stoneAt = rint(0, 7);
    const [x, z] = HS_SQ[E.stoneAt];
    E.stone.position.set(x, 0.15, z);
    E.stone.visible = true;
    E.sq.forEach((q, i) => setLight(q.ring, i === 8 ? 0x7ae8ff : i === E.stoneAt ? 0xff3355 : HS_COL, i === E.stoneAt ? 1.8 : 0.8));
    E.next = E.stoneAt === 0 ? 1 : 0;
    E.last = -1;
    E.ph = 'wait';
    E.t = HS_TIME;
  },
  fail(E, msg) {
    wrongAns(E, msg);
    if (E.miss >= TRIES) {
      E.stone.visible = false;
      failed(E, L('A pedra ganhou.', 'The stone won.'));
      return;
    }
    sendTo(E, 0, 3.7);
    hopscotch.round(E);
  },
  update(E, dt) {
    const [lx, lz] = loc(E);
    if (E.st === 'idle') {
      if (!near(E, 4)) return;
      E.st = 'run';
      banner(L('AMARELINHA!', 'HOPSCOTCH!'), L('Pise nas casas em ordem, pulando a da pedra', 'Step on the squares in order, skipping the stone'));
      hopscotch.round(E);
      return;
    }
    if (E.ph === 'wait') {
      // começa ao sair do INÍCIO
      if (plateAt(E, [E.start]) === 0) E.armed = true;
      else if (E.armed && lz < 3.3 && Math.abs(lx) < HS_LANE) {
        E.armed = false;
        E.ph = 'go';
        E.t = HS_TIME;
      }
      return;
    }
    E.t -= dt;
    if (E.t <= 0) return hopscotch.fail(E, L('TEMPO!', 'TIME!'));
    if (Math.abs(lx) > HS_LANE || lz > 4.2 || lz < -3.5) return hopscotch.fail(E, L('SAIU DA FAIXA', 'LEFT THE LANE'));
    const k = plateAt(E, E.sq);
    if (k < 0 || k === E.last) return;
    E.last = k;
    if (k === E.stoneAt) return hopscotch.fail(E, L('PISOU NA PEDRA', 'STEPPED ON THE STONE'));
    if (k === E.next) {
      setLight(E.sq[k].ring, 0x39ff88, 1.6);
      if (k === 8) {
        E.ok++;
        sfx.coin();
        say(E, L(`CÉU! ${E.ok}/3`, `SKY! ${E.ok}/3`), 'crit', 0, -2.85);
        if (E.ok >= 3) {
          E.stone.visible = false;
          complete(E, 1.3 - E.miss * 0.05, L('PÉS LEVES!', 'LIGHT FEET!'), L(`${E.ok} rodadas`, `${E.ok} rounds`), E.x, E.z);
          return;
        }
        sendTo(E, 0, 3.7);
        hopscotch.round(E);
        return;
      }
      sfx.seq(k % 8);
      E.next = k + 1 === E.stoneAt ? k + 2 : k + 1;
      return;
    }
    if (k > E.next) hopscotch.fail(E, L('PULOU UMA CASA', 'SKIPPED A SQUARE'));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na amarelinha', 'reach the hopscotch') : `${E.ok}/3 🪨 · ${E.ph === 'go' ? Math.ceil(E.t) + 's · ' : ''}${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.stone.visible = false;
  },
  intro: () => L(`saia do INÍCIO e pise nas casas na ordem (1, 2, 3...) até o CÉU, pulando a casa da pedra laranja (dê a volta nela). Pular uma casa, pisar na pedra, sair da faixa branca ou passar de ${HS_TIME}s conta um erro e volta para o começo. 3 rodadas; ${TRIES} erros e acabou.`, `leave START and step on the squares in order (1, 2, 3...) up to the SKY, skipping the square with the orange stone (walk around it). Skipping a square, stepping on the stone, leaving the white lane or taking over ${HS_TIME}s is a mistake and sends you back. 3 rounds; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 135. Sinuca: golpeie a bola branca (força da barra) para encaçapar as 3 coloridas. Branca na caçapa gasta uma tacada
// ==================================================================
const PL_COL = 0x39ff88;
const PL_HX = 2.0;
const PL_HZ = 1.25;
const PL_BR = 0.14;
const PL_POCK = [[-PL_HX, -PL_HZ], [0, -PL_HZ], [PL_HX, -PL_HZ], [-PL_HX, PL_HZ], [0, PL_HZ], [PL_HX, PL_HZ]];
const PL_BALLS = [0xff3355, 0xffd23d, 0x3d8bff];
const pool = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.9);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(PL_HX * 2, 0.02, PL_HZ * 2), flatMat(0x0f6a3a, 0.6), 0, 0.025, 0);
    const rail = lightMat(0x8a5a2a, 1);
    put(g, box(PL_HX * 2 + 0.3, 0.2, 0.15), rail, 0, 0.1, -PL_HZ - 0.08);
    put(g, box(PL_HX * 2 + 0.3, 0.2, 0.15), rail, 0, 0.1, PL_HZ + 0.08);
    put(g, box(0.15, 0.2, PL_HZ * 2), rail, -PL_HX - 0.08, 0.1, 0);
    put(g, box(0.15, 0.2, PL_HZ * 2), rail, PL_HX + 0.08, 0.1, 0);
    for (const [x, z] of PL_POCK) put(g, mats().disc, mats().dark, x, 0.21, z, 0.24, 1, 0.24);
    const balls = [{ x: -1, z: 0, col: 0xffffff }, { x: 0.8, z: 0, col: PL_BALLS[0] }, { x: 1.06, z: -0.16, col: PL_BALLS[1] }, { x: 1.06, z: 0.16, col: PL_BALLS[2] }].map((b) => ({ ...b, vx: 0, vz: 0, in: false, m: put(g, sphere(), glowMat(b.col, 1.6), b.x, PL_BR, b.z, PL_BR, PL_BR, PL_BR) }));
    const pow = tag(g, '', 0x39ff88, 0, 1.1, 0, 0.6, 3);
    const e = hitTarget(s.x, s.z, 0.28, 0.5, L('Bola Branca', 'Cue Ball'));
    return { kind: 'pool', x: s.x, z: s.z, rot: true, g, balls, pow, e, hits: 0, st: 'idle', shots: 0, max: G.floor >= 10 ? 9 : 10, t: 0, scr: false };
  },
  // mira assistida: se a tacada passa perto (≈7°) da linha que encaçapa uma bola, puxa para ela
  assist(E, dx, dz) {
    const cue = E.balls[0];
    let best = 0.12;
    let rx = dx;
    let rz = dz;
    for (const b of E.balls) {
      if (b === cue || b.in) continue;
      for (const [px, pz] of PL_POCK) {
        const ux = px - b.x;
        const uz = pz - b.z;
        const ul = Math.hypot(ux, uz) || 1;
        const gx = b.x - (ux / ul) * PL_BR * 2 - cue.x;
        const gz = b.z - (uz / ul) * PL_BR * 2 - cue.z;
        const gl = Math.hypot(gx, gz) || 1;
        // corte fino demais não vale
        if ((gx * ux + gz * uz) / (gl * ul) < 0.35) continue;
        const ang = Math.acos(clamp((gx * dx + gz * dz) / gl, -1, 1));
        if (ang < best) {
          best = ang;
          rx = gx / gl;
          rz = gz / gl;
        }
      }
    }
    return [rx, rz];
  },
  update(E, dt) {
    const n = hitsOn(E);
    const cue = E.balls[0];
    const w = toW(E, cue.x, cue.z);
    E.e.x = w.x;
    E.e.z = w.z;
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('SINUCA!', 'POOL!'), L('Golpeie a branca para encaçapar as coloridas', 'Hit the white ball to pot the colored ones'));
    }
    const moving = E.balls.some((b) => !b.in && Math.hypot(b.vx, b.vz) > 0.05);
    if (!moving) {
      for (const b of E.balls) b.vx = b.vz = 0;
      if (cue.in) {
        // branca volta para a marca
        cue.in = false;
        cue.x = -1;
        cue.z = 0;
        if (E.balls.some((b) => b !== cue && !b.in && Math.hypot(b.x + 1, b.z) < 0.35)) cue.z = 0.6;
        cue.m.visible = true;
        cue.m.position.set(cue.x, PL_BR, cue.z);
      }
      const left = E.balls.filter((b) => b !== cue && !b.in).length;
      if (!left) {
        pool.dim(E);
        complete(E, E.shots <= 4 ? 1.6 : 1.2, L('MESA LIMPA!', 'TABLE CLEARED!'), L(`${E.shots} tacadas`, `${E.shots} shots`), E.x, E.z, { extra: E.shots <= 3 });
        return;
      }
      if (E.shots >= E.max) {
        pool.dim(E);
        failed(E, L(`Sobraram bolas depois de ${E.max} tacadas.`, `Balls left after ${E.max} shots.`));
        return;
      }
      E.t += dt;
      const pw = 0.5 - 0.5 * Math.cos(E.t * 2.6);
      const k = Math.round(pw * 8);
      setTag(E.pow, '▮'.repeat(k) + '▯'.repeat(8 - k), pw > 0.75 ? 0xff3355 : pw > 0.4 ? 0xffd23d : 0x39ff88);
      E.pow.position.set(cue.x, 1.1, cue.z);
      E.pow.visible = true;
      if (!n) return;
      const [lx, lz] = loc(E);
      const dx = cue.x - lx;
      const dz = cue.z - lz;
      const l = Math.hypot(dx, dz) || 1;
      const [ax, az] = pool.assist(E, dx / l, dz / l);
      const v = 1.6 + pw * 5.4;
      cue.vx = ax * v;
      cue.vz = az * v;
      E.shots++;
      E.pow.visible = false;
      sfx.punch();
      return;
    }
    // física: passos pequenos, atrito, tabelas, choques e caçapas
    const steps = 4;
    const h = dt / steps;
    for (let it = 0; it < steps; it++) {
      for (const b of E.balls) {
        if (b.in) continue;
        b.x += b.vx * h;
        b.z += b.vz * h;
        if (Math.abs(b.x) > PL_HX - PL_BR) {
          b.x = Math.sign(b.x) * (PL_HX - PL_BR);
          b.vx = -b.vx * 0.85;
        }
        if (Math.abs(b.z) > PL_HZ - PL_BR) {
          b.z = Math.sign(b.z) * (PL_HZ - PL_BR);
          b.vz = -b.vz * 0.85;
        }
        for (const [px, pz] of PL_POCK) {
          if (Math.hypot(b.x - px, b.z - pz) > 0.31) continue;
          b.in = true;
          b.m.visible = false;
          b.vx = b.vz = 0;
          const pw = toW(E, px, pz);
          if (b === cue) {
            E.shots++;
            sfx.deny();
            say(E, L('BRANCA NA CAÇAPA! −1 tacada', 'SCRATCH! −1 shot'), 'hurt', px, pz);
          } else {
            sfx.coin();
            burst(pw.x, 0.4, pw.z, b.col, 18, 4, 0.07, 0.5, { up: 1.5 });
            say(E, L('NA CAÇAPA!', 'POTTED!'), 'crit', px, pz);
          }
          break;
        }
      }
      for (let i = 0; i < 4; i++)
        for (let j = i + 1; j < 4; j++) {
          const a = E.balls[i];
          const b = E.balls[j];
          if (a.in || b.in) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dd = Math.hypot(dx, dz);
          if (dd >= PL_BR * 2 || dd < 1e-4) continue;
          const nx = dx / dd;
          const nz = dz / dd;
          const ov = (PL_BR * 2 - dd) / 2;
          a.x -= nx * ov;
          a.z -= nz * ov;
          b.x += nx * ov;
          b.z += nz * ov;
          const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (rel <= 0) continue;
          a.vx -= rel * nx * 0.96;
          a.vz -= rel * nz * 0.96;
          b.vx += rel * nx * 0.96;
          b.vz += rel * nz * 0.96;
          if (rel > 1) sfx.click();
        }
    }
    for (const b of E.balls) {
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 0) {
        const k = Math.max(0, sp - 1.3 * dt) / sp;
        b.vx *= k;
        b.vz *= k;
      }
      b.m.position.set(b.x, PL_BR, b.z);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na mesa', 'reach the table') : `${E.balls.filter((b, i) => i && !b.in).length} 🎱 · ${E.shots}/${E.max} ${L('tacadas', 'shots')}`),
  dim(E) {
    dropTarget(E);
    E.pow.visible = false;
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`golpeie (ou encoste em) a bola branca quando a bola estiver parada: ela vai na direção contrária a você, com a força da barra em cima dela. Encaçape as 3 bolas coloridas em até 10 tacadas (9 nos andares fundos); a mira dá uma ajudinha quando a tacada passa perto de encaçapar. A branca na caçapa gasta uma tacada extra.`, `hit (or touch) the white ball while everything is still: it goes away from you, with the strength of the bar above it. Pot the 3 colored balls in up to 10 shots (9 on deeper floors); the aim helps a little when a shot is close to potting. Potting the white costs an extra shot.`),
});

// ==================================================================
// 136. Quebra-Blocos: você é a raquete. Rebata a bola com o corpo para quebrar os blocos de cima; não deixe cair embaixo
// ==================================================================
const BK_COL = 0x3dc7ff;
const BK_HX = 2.2;
const BK_HZ = 3.0;
const BK_BR = 0.13;
const BK_PAD = 0.55;
const BK_ROWS = [0xff3355, 0xffd23d, 0x39ff88];
const breakout = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.7);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(BK_HX * 2, 0.02, BK_HZ * 2), flatMat(0x10203a, 0.45), 0, 0.02, 0);
    const wall = lightMat(BK_COL, 1.1);
    put(g, box(0.1, 0.3, BK_HZ * 2), wall, -BK_HX, 0.15, 0);
    put(g, box(0.1, 0.3, BK_HZ * 2), wall, BK_HX, 0.15, 0);
    put(g, box(BK_HX * 2, 0.3, 0.1), wall, 0, 0.15, -BK_HZ);
    put(g, box(BK_HX * 2, 0.04, 0.06), lightMat(0xff3355, 1.4), 0, 0.04, BK_HZ);
    const rows = floor >= 8 ? 3 : 2;
    const bricks = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < 5; i++) {
        const x = -1.76 + i * 0.88;
        const z = -2.6 + j * 0.42;
        bricks.push({ x, z, on: true, m: put(g, box(0.8, 0.3, 0.32), lightMat(BK_ROWS[j], 1.4), x, 0.18, z) });
      }
    const pad = put(g, mats().ring, lightMat(0xffffff, 1.6), 0, 0.05, 0, BK_PAD, 1, BK_PAD);
    const ball = put(g, sphere(), glowMat(0xffffff, 2.2), 0, 0.3, 0, BK_BR, BK_BR, BK_BR);
    ball.visible = false;
    return { kind: 'breakout', x: s.x, z: s.z, rot: true, g, bricks, pad, ball, st: 'idle', ok: 0, miss: 0, bx: 0, bz: 0, vx: 0, vz: 0, wait: 0 };
  },
  serve(E) {
    const [lx, lz] = loc(E);
    E.bx = clamp(lx, -BK_HX + 0.4, BK_HX - 0.4);
    E.bz = clamp(lz - 1, -1.4, 1.6);
    const sp = Math.min(6, 4.2 + G.floor * 0.03);
    const a = rr(-0.5, 0.5);
    E.vx = Math.sin(a) * sp;
    E.vz = -Math.cos(a) * sp;
    E.wait = 0.9;
    E.ball.visible = true;
    E.ball.position.set(E.bx, 0.3, E.bz);
  },
  update(E, dt) {
    const [lx, lz] = loc(E);
    E.pad.position.set(clamp(lx, -BK_HX, BK_HX), 0.05, clamp(lz, -BK_HZ, BK_HZ));
    if (E.st === 'idle') {
      if (!inBox(E, BK_HX, BK_HZ, -0.2)) return;
      E.st = 'run';
      banner(L('QUEBRA-BLOCOS!', 'BREAKOUT!'), L('Rebata a bola com o corpo', 'Bounce the ball with your body'));
      breakout.serve(E);
      return;
    }
    if (!inBox(E, BK_HX, BK_HZ, 0.4)) return;
    if (E.wait > 0) {
      E.wait -= dt;
      return;
    }
    const sp = Math.hypot(E.vx, E.vz);
    const steps = 3;
    for (let it = 0; it < steps; it++) {
      E.bx += (E.vx * dt) / steps;
      E.bz += (E.vz * dt) / steps;
      if (Math.abs(E.bx) > BK_HX - BK_BR) {
        E.bx = Math.sign(E.bx) * (BK_HX - BK_BR);
        E.vx = -E.vx;
        sfx.click();
      }
      if (E.bz < -BK_HZ + BK_BR) {
        E.bz = -BK_HZ + BK_BR;
        E.vz = Math.abs(E.vz);
        sfx.click();
      }
      // raquete = jogador: rebate para cima, o ângulo depende de onde bateu
      const dx = E.bx - lx;
      const dz = E.bz - lz;
      if (E.vz > 0 && Math.hypot(dx, dz) < BK_PAD + BK_BR) {
        const a = clamp(dx / BK_PAD, -1, 1) * 1.0;
        E.vx = Math.sin(a) * sp;
        E.vz = -Math.cos(a) * sp;
        sfx.punch();
      }
      for (const b of E.bricks) {
        if (!b.on || Math.abs(E.bx - b.x) > 0.4 + BK_BR || Math.abs(E.bz - b.z) > 0.16 + BK_BR) continue;
        b.on = false;
        b.m.visible = false;
        E.ok++;
        const w = toW(E, b.x, b.z);
        burst(w.x, 0.3, w.z, b.m.material.color.getHex(), 14, 4, 0.07, 0.4);
        sfx.shatter();
        // de lado ou de frente
        if (Math.abs(E.bx - b.x) - 0.4 > Math.abs(E.bz - b.z) - 0.16) E.vx = -E.vx;
        else E.vz = -E.vz;
        break;
      }
    }
    E.ball.position.set(E.bx, 0.3, E.bz);
    if (E.bricks.every((b) => !b.on)) {
      breakout.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('PAREDE DERRUBADA!', 'WALL SMASHED!'), L(`${E.ok} blocos`, `${E.ok} bricks`), E.x, E.z);
      return;
    }
    if (E.bz > BK_HZ + 0.2) {
      wrongAns(E, L('A BOLA CAIU', 'BALL LOST'));
      if (E.miss >= TRIES) {
        breakout.dim(E);
        failed(E, L('A bola caiu vezes demais.', 'The ball fell too many times.'));
        return;
      }
      breakout.serve(E);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('entre no campo', 'enter the field') : `${E.bricks.filter((b) => !b.on).length}/${E.bricks.length} 🧱 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.ball.visible = false;
    E.pad.visible = false;
  },
  intro: () => L(`entre no campo: você é a raquete (o anel branco no seu pé). Fique na frente da bola para rebater para cima e quebrar todos os blocos; o ângulo depende de onde ela bate em você. A bola caindo pela linha vermelha de baixo conta um erro; ${TRIES} erros e acabou.`, `step into the field: you are the paddle (the white ring at your feet). Get in front of the ball to bounce it up and break every brick; the angle depends on where it hits you. The ball falling past the red bottom line is a mistake; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 137. Esteira: peças descem a esteira; fique na placa do cesto certo (● ▲ ■) antes de a peça chegar no fim
// ==================================================================
const CV_COL = 0xffa21a;
const CV_NEED = 14;
const CV_KIND = [0xff3355, 0x39ff88, 0x3d8bff];
const CV_SYM = ['●', '▲', '■'];
const CV_BX = [-1.6, 0, 1.6];
const CV_END = 0.9;
let cvGeo = null;
const cvGeos = () => cvGeo || (cvGeo = [new THREE.SphereGeometry(0.2, 12, 8), new THREE.ConeGeometry(0.22, 0.38, 3), new THREE.BoxGeometry(0.34, 0.34, 0.34)]);
const conveyor = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.9, 3.5);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(0.9, 0.3, 3.9), mats().dark, 0, 0.15, -1.05);
    const stripes = [];
    for (let i = 0; i < 8; i++) stripes.push(put(g, box(0.86, 0.02, 0.06), lightMat(CV_COL, 0.9), 0, 0.31, -3 + i * 0.5));
    const bins = CV_BX.map((x, i) => {
      const q = plate(g, x, 2.5, 1.3, 1.1, CV_KIND[i], 0.8);
      tag(g, CV_SYM[i], CV_KIND[i], x, 0.6, 2.5, 0.7);
      put(g, box(0.9, 0.35, 0.06), lightMat(CV_KIND[i], 1), x, 0.18, 3.1);
      return q;
    });
    const arrow = put(g, box(1, 0.05, 0.12), lightMat(0xffffff, 1.8), 0, 0.33, 1.6);
    const items = [];
    for (let i = 0; i < 6; i++) {
      const mat = lightMat(0xffffff, 1.5);
      const m = put(g, cvGeos()[0], mat, 0, 0.5, -3);
      m.visible = false;
      items.push({ m, mat, on: false, z: -3, k: 0, slide: -1, to: 0, sx: 0 });
    }
    return { kind: 'conveyor', x: s.x, z: s.z, rot: true, g, stripes, bins, arrow, items, st: 'idle', ok: 0, miss: 0, route: 1, t: 0, off: 0 };
  },
  aim(E) {
    const bx = CV_BX[E.route];
    const dx = bx;
    const dz = 2.3 - CV_END;
    E.arrow.position.set(bx / 2, 0.33, (CV_END + 2.3) / 2);
    E.arrow.scale.set(Math.hypot(dx, dz), 1, 1);
    E.arrow.rotation.y = Math.atan2(-dz, dx);
    E.bins.forEach((q, i) => setLight(q.ring, CV_KIND[i], i === E.route ? 2 : 0.6));
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      E.t = 0.5;
      banner(L('ESTEIRA!', 'CONVEYOR BELT!'), L('Fique no cesto certo antes de a peça cair', 'Stand on the right bin before the piece drops'));
      conveyor.aim(E);
      return;
    }
    const k = plateAt(E, E.bins);
    if (k >= 0 && k !== E.route) {
      E.route = k;
      sfx.click();
      conveyor.aim(E);
    }
    if (!inBox(E, 2.4, 3.4, 0.8)) return;
    const sp = Math.min(1.5, 0.9 + G.floor * 0.01);
    E.off = (E.off + sp * dt) % 0.5;
    E.stripes.forEach((m, i) => (m.position.z = -3 + i * 0.5 + E.off));
    for (const o of E.items) {
      if (!o.on) continue;
      if (o.slide >= 0) {
        o.slide += dt * 2.2;
        const t = Math.min(1, o.slide);
        o.m.position.set(o.sx + (CV_BX[o.to] - o.sx) * t, 0.5 - 0.3 * t, CV_END + (2.6 - CV_END) * t);
        if (t < 1) continue;
        o.on = false;
        o.m.visible = false;
        if (o.to === o.k) {
          E.ok++;
          sfx.coin();
          say(E, `${E.ok}/${CV_NEED}`, 'crit', CV_BX[o.to], 2.5);
        } else {
          E.miss++;
          sfx.deny();
          say(E, L(`CESTO ERRADO (${E.miss}/${TRIES})`, `WRONG BIN (${E.miss}/${TRIES})`), 'hurt', CV_BX[o.to], 2.5);
        }
        continue;
      }
      o.z += sp * dt;
      o.m.position.set(0, 0.5, o.z);
      o.m.rotation.y += dt;
      if (o.z >= CV_END) {
        o.slide = 0;
        o.to = E.route;
        o.sx = 0;
      }
    }
    if (E.ok >= CV_NEED) {
      conveyor.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('LINHA DE MONTAGEM!', 'ASSEMBLY LINE!'), L(`${E.ok} peças`, `${E.ok} pieces`), E.x, E.z);
      return;
    }
    if (E.miss >= TRIES) {
      conveyor.dim(E);
      failed(E, L('A fábrica parou.', 'The factory stopped.'));
      return;
    }
    E.t -= dt;
    if (E.t > 0) return;
    const o = E.items.find((q) => !q.on);
    if (!o) return;
    o.k = rint(0, 2);
    o.m.geometry = cvGeos()[o.k];
    setLight(o.mat, CV_KIND[o.k], 1.5);
    Object.assign(o, { on: true, z: -3, slide: -1 });
    o.m.position.set(0, 0.5, -3);
    o.m.visible = true;
    E.t = Math.max(1.1, 2.3 - G.floor * 0.015) + Math.random() * 0.6;
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na esteira', 'reach the belt') : `${E.ok}/${CV_NEED} 📦 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const o of E.items) {
      o.on = false;
      o.m.visible = false;
    }
  },
  intro: () => L(`peças descem a esteira: bola vermelha (●), pirâmide verde (▲) e cubo azul (■). Pise na placa do cesto da mesma forma antes de a peça chegar no fim da esteira (a seta mostra para onde ela vai). ${CV_NEED} peças certas; ${TRIES} no cesto errado e acabou.`, `pieces come down the belt: red ball (●), green pyramid (▲) and blue cube (■). Step on the plate of the matching bin before the piece reaches the end of the belt (the arrow shows where it will go). ${CV_NEED} right; ${TRIES} in the wrong bin and it is over.`),
});

// ==================================================================
// 138. Lenhador: golpeie o tronco para cortar; fique do lado sem galho (esquerda ou direita). O tempo escoa!
// ==================================================================
const LJ_COL = 0x8aff3d;
const LJ_N = 7;
const LJ_H = 0.5;
const LJ_NEED = 20;
const lumber = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.6);
    if (!s) return null;
    const g = scrGroup(s);
    const bark = new THREE.MeshLambertMaterial({ color: 0x7a4a26 });
    const leaf = lightMat(LJ_COL, 1.2);
    const segs = [];
    const stack = new THREE.Group();
    g.add(stack);
    for (let i = 0; i < LJ_N; i++) {
      const sg = new THREE.Group();
      put(sg, cyl(), bark, 0, 0, 0, 0.32, LJ_H - 0.03, 0.32);
      const bl = put(sg, box(0.9, 0.12, 0.14), bark, -0.75, 0.05, 0);
      put(bl, sphere(), leaf, -0.45, 0.1, 0, 0.3, 1.6, 1.6);
      const br = put(sg, box(0.9, 0.12, 0.14), bark, 0.75, 0.05, 0);
      put(br, sphere(), leaf, 0.45, 0.1, 0, 0.3, 1.6, 1.6);
      sg.position.y = LJ_H / 2 + i * LJ_H;
      stack.add(sg);
      segs.push({ g: sg, bl, br });
    }
    const pl = [plate(g, -0.95, 0, 0.9, 1.4, LJ_COL, 0.6), plate(g, 0.95, 0, 0.9, 1.4, LJ_COL, 0.6)];
    put(g, box(1.6, 0.12, 0.06), mats().dark, 0, LJ_N * LJ_H + 0.5, 0);
    const bar = put(g, box(1.56, 0.1, 0.07), lightMat(0x39ff88, 1.8), 0, LJ_N * LJ_H + 0.5, 0.01);
    const e = hitTarget(s.x, s.z, 0.35, 1.2, L('Tronco', 'Trunk'));
    return { kind: 'lumber', x: s.x, z: s.z, rot: true, g, stack, segs, pl, bar, e, hits: 0, st: 'idle', ok: 0, miss: 0, br: [], time: 1, drop: 0, run: false };
  },
  nextBranch(E) {
    const last = E.br[E.br.length - 1];
    if (last) return 0;
    return Math.random() < 0.55 ? (Math.random() < 0.5 ? -1 : 1) : 0;
  },
  paint(E) {
    E.segs.forEach((s, i) => {
      s.bl.visible = E.br[i] === -1;
      s.br.visible = E.br[i] === 1;
    });
  },
  update(E, dt) {
    const n = hitsOn(E);
    E.e.x = E.x;
    E.e.z = E.z;
    if (E.drop > 0) {
      E.drop = Math.max(0, E.drop - dt * 4);
      E.stack.position.y = E.drop;
    }
    if (E.st === 'idle') {
      if (!near(E, 3)) return;
      E.st = 'run';
      E.br = [0, 0];
      while (E.br.length < LJ_N) E.br.push(lumber.nextBranch(E));
      lumber.paint(E);
      banner(L('LENHADOR!', 'LUMBERJACK!'), L('Corte o tronco do lado sem galho', 'Chop the trunk on the side with no branch'));
      return;
    }
    const [lx] = loc(E);
    const side = lx < 0 ? -1 : 1;
    E.pl.forEach((q, i) => setLight(q.ring, E.br[1] === (i ? 1 : -1) ? 0xff3355 : LJ_COL, (i ? 1 : -1) === side ? 1.6 : 0.6));
    if (n > 0) {
      E.run = true;
      E.ok++;
      E.time = Math.min(1, E.time + 0.13);
      sfx.punch();
      burst(E.x, 0.4, E.z, 0x7a4a26, 10, 4, 0.08, 0.4, { up: 2 });
      E.br.shift();
      E.br.push(lumber.nextBranch(E));
      lumber.paint(E);
      E.drop = LJ_H;
      E.stack.position.y = E.drop;
      // galho que desceu do seu lado
      if (E.br[0] === side) {
        E.miss++;
        eventHurt(0.03, E.x, E.z, 3);
        say(E, L(`GALHADA! (${E.miss}/${TRIES})`, `BONK! (${E.miss}/${TRIES})`), 'hurt');
      } else if (E.ok % 5 === 0) say(E, `${E.ok}/${LJ_NEED}`, 'crit');
    }
    if (E.run && near(E, 3)) {
      E.time -= dt * Math.min(0.32, 0.17 + G.floor * 0.003);
      if (E.time <= 0) {
        E.time = 0.7;
        wrongAns(E, L('TEMPO!', 'TIME!'));
      }
    }
    E.bar.scale.x = Math.max(0.01, E.time);
    E.bar.position.x = -0.78 * (1 - E.time);
    setLight(E.bar.material, E.time < 0.3 ? 0xff3355 : E.time < 0.6 ? 0xffd23d : 0x39ff88, 1.8);
    if (E.ok >= LJ_NEED) {
      lumber.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('MADEIRA!', 'TIMBER!'), L(`${E.ok} cortes`, `${E.ok} chops`), E.x, E.z);
    } else if (E.miss >= TRIES) {
      lumber.dim(E);
      failed(E, L('O tronco venceu.', 'The trunk won.'));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na árvore', 'reach the tree') : `${E.ok}/${LJ_NEED} 🪓 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    dropTarget(E);
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`golpeie (ou encoste n)o tronco para cortar o pedaço de baixo; a árvore desce. Fique do lado (esquerda ou direita) sem galho embaixo: se um galho descer do seu lado, você leva uma galhada. A barra em cima escoa, cada corte enche um pouco; vazia conta um erro. ${LJ_NEED} cortes; ${TRIES} erros e acabou.`, `hit (or touch) the trunk to chop the bottom piece; the tree slides down. Stay on the side (left or right) with no branch at the bottom: if a branch comes down on your side, it bonks you. The bar on top drains and each chop refills it a bit; empty is a mistake. ${LJ_NEED} chops; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 139. Disco no Gelo: o disco desliza até bater numa pedra ou na borda. Pise nas setas para levá-lo a parar no alvo
// ==================================================================
const PK_COL = 0x7ae8ff;
const PK_N = 5;
const PK_C = 0.9;
const PK_DIR = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const pkPos = (i) => (i - (PK_N - 1) / 2) * PK_C;
// para onde o disco desliza a partir de (i, j) na direção d
function pkSlide(rocks, i, j, d) {
  const [di, dj] = PK_DIR[d];
  for (;;) {
    const a = i + di;
    const b = j + dj;
    if (a < 0 || b < 0 || a >= PK_N || b >= PK_N || rocks.has(b * PK_N + a)) return [i, j];
    i = a;
    j = b;
  }
}
const puck = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.5);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(PK_N * PK_C, 0.02, PK_N * PK_C), flatMat(0xbfefff, 0.25), 0, 0.02, 0);
    const line = lightMat(PK_COL, 0.5);
    for (let k = 0; k <= PK_N; k++) {
      const v = (k - PK_N / 2) * PK_C;
      put(g, box(0.03, 0.03, PK_N * PK_C), line, v, 0.035, 0);
      put(g, box(PK_N * PK_C, 0.03, 0.03), line, 0, 0.035, v);
    }
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x5a6478 });
    const rocks = [];
    for (let k = 0; k < 7; k++) {
      const m = put(g, mats().oct, rockMat, 0, 0.25, 0, 0.36, 0.3, 0.36);
      m.visible = false;
      rocks.push(m);
    }
    const goal = put(g, mats().ring, lightMat(0x39ff88, 2), 0, 0.05, 0, 0.38, 1, 0.38);
    const disc = put(g, cyl(), lightMat(0xffd23d, 2), 0, 0.1, 0, 0.3, 0.1, 0.3);
    const P = 3.05;
    const arrows = [[0, -P], [0, P], [-P, 0], [P, 0]].map(([x, z]) => plate(g, x, z, 1.0, 1.0, PK_COL, 0.9));
    ['▲', '▼', '◀', '▶'].forEach((t, k) => tag(g, t, PK_COL, arrows[k].x, 0.55, arrows[k].z, 0.6));
    const info = tag(g, '', 0xffffff, 0, 1.5, -P - 0.9, 0.6, 5);
    return { kind: 'puck', x: s.x, z: s.z, rot: true, g, rockM: rocks, goal, disc, arrows, info, st: 'idle', ok: 0, miss: 0, rocks: new Set(), si: 0, sj: 0, gi: 0, gj: 0, ci: 0, cj: 0, moves: 0, cap: 0, min: 0, anim: null, wait: 0 };
  },
  make(E) {
    const need = G.floor >= 10 ? 4 : 3;
    for (let tries = 0; tries < 300; tries++) {
      const rocks = new Set(mshuffle([...Array(PK_N * PK_N).keys()]).slice(0, rint(4, 7)));
      const free = [...Array(PK_N * PK_N).keys()].filter((k) => !rocks.has(k));
      const st = rpick(free);
      // BFS pelas posições de parada
      const dist = new Map([[st, 0]]);
      const q = [st];
      while (q.length) {
        const k = q.shift();
        for (let dd = 0; dd < 4; dd++) {
          const [a, b] = pkSlide(rocks, k % PK_N, (k / PK_N) | 0, dd);
          const nk = b * PK_N + a;
          if (!dist.has(nk)) {
            dist.set(nk, dist.get(k) + 1);
            q.push(nk);
          }
        }
      }
      const goals = [...dist].filter(([, v]) => v >= (tries > 200 ? 2 : need));
      if (!goals.length) continue;
      const [gk, gv] = rpick(goals);
      E.rocks = rocks;
      E.si = st % PK_N;
      E.sj = (st / PK_N) | 0;
      E.gi = gk % PK_N;
      E.gj = (gk / PK_N) | 0;
      E.min = gv;
      E.cap = gv + 3;
      break;
    }
    let r = 0;
    for (const k of E.rocks) {
      const m = E.rockM[r++];
      if (!m) break;
      m.position.set(pkPos(k % PK_N), 0.25, pkPos((k / PK_N) | 0));
      m.visible = true;
    }
    while (r < E.rockM.length) E.rockM[r++].visible = false;
    E.goal.position.set(pkPos(E.gi), 0.05, pkPos(E.gj));
    puck.reset(E);
  },
  reset(E) {
    E.ci = E.si;
    E.cj = E.sj;
    E.moves = 0;
    E.anim = null;
    E.disc.position.set(pkPos(E.ci), 0.1, pkPos(E.cj));
    setTag(E.info, `${L('jogadas', 'moves')} 0/${E.cap}`, 0xffffff);
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.8)) return;
      E.st = 'run';
      banner(L('DISCO NO GELO!', 'ICE PUCK!'), L('Pise nas setas: o disco só para em pedra ou borda', 'Step on the arrows: the puck only stops at rocks or edges'));
      puck.make(E);
      return;
    }
    if (E.wait > 0) {
      dwellHold(E, E.arrows);
      E.wait -= dt;
      if (E.wait <= 0) puck.make(E);
      return;
    }
    if (E.anim) {
      dwellHold(E, E.arrows);
      const a = E.anim;
      a.t += dt * 7;
      const k = Math.min(1, a.t / a.len);
      E.disc.position.set(pkPos(a.i0 + (a.i1 - a.i0) * k), 0.1, pkPos(a.j0 + (a.j1 - a.j0) * k));
      if (k < 1) return;
      E.anim = null;
      if (a.len) sfx.click();
      if (E.ci === E.gi && E.cj === E.gj) {
        E.ok++;
        sfx.coin();
        say(E, L('NO ALVO!', 'ON TARGET!'), 'crit');
        if (E.ok >= 2) {
          complete(E, 1.3 - E.miss * 0.05, L('MESTRE DO GELO!', 'ICE MASTER!'), L(`${E.ok} desafios`, `${E.ok} puzzles`), E.x, E.z);
          return;
        }
        E.wait = 1.2;
        return;
      }
      if (E.moves >= E.cap) {
        wrongAns(E, L('SEM JOGADAS', 'OUT OF MOVES'));
        if (E.miss >= TRIES) {
          failed(E, L('O disco não parou no alvo.', 'The puck never stopped on target.'));
          return;
        }
        puck.reset(E);
      }
      return;
    }
    const d = dwell(E, E.arrows, dt, 0.35);
    if (d < 0) return;
    const [i1, j1] = pkSlide(E.rocks, E.ci, E.cj, d);
    E.anim = { i0: E.ci, j0: E.cj, i1, j1, t: 0, len: Math.abs(i1 - E.ci) + Math.abs(j1 - E.cj) };
    E.ci = i1;
    E.cj = j1;
    E.moves++;
    sfx.spin();
    setTag(E.info, `${L('jogadas', 'moves')} ${E.moves}/${E.cap}`, E.moves >= E.cap - 1 ? 0xff3355 : 0xffffff);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no gelo', 'reach the ice') : `${E.ok}/2 🥌 · ${E.moves}/${E.cap} · ${E.miss}/${TRIES} ✖`),
  intro: () => L(`fique parado numa seta para empurrar o disco amarelo para aquele lado: no gelo ele só para ao bater numa pedra ou na borda. Faça ele PARAR no anel verde dentro do limite de jogadas (acabou, ele volta e conta um erro). 2 desafios; ${TRIES} erros e acabou.`, `stand still on an arrow to push the yellow puck that way: on ice it only stops when it hits a rock or the edge. Make it STOP on the green ring within the move limit (if it runs out, it resets and that is a mistake). 2 puzzles; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 140. Plinko: o lançador vai e volta em cima; fique na placa para soltar a bola. Some 12 pontos em 6 bolas
// ==================================================================
const PN_COL = 0xff4df0;
const PN_HX = 1.75;
const PN_TOP = -2.4;
const PN_BOT = 2.3;
const PN_VAL = [0, 1, 3, 5, 3, 1, 0];
const PN_NEED = 12;
const PN_BALLS = 6;
const PN_BR = 0.11;
const PN_PEGS = (() => {
  const a = [];
  for (let r = 0; r < 7; r++) {
    const n = r % 2 ? 6 : 7;
    for (let i = 0; i < n; i++) a.push([(r % 2 ? -1.25 : -1.5) + i * 0.5, -1.6 + r * 0.52]);
  }
  return a;
})();
const plinko = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.4);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(PN_HX * 2, 0.02, PN_BOT - PN_TOP), flatMat(0x2a1040, 0.5), 0, 0.02, (PN_BOT + PN_TOP) / 2);
    const wall = lightMat(PN_COL, 1.1);
    put(g, box(0.08, 0.25, PN_BOT - PN_TOP), wall, -PN_HX, 0.12, (PN_BOT + PN_TOP) / 2);
    put(g, box(0.08, 0.25, PN_BOT - PN_TOP), wall, PN_HX, 0.12, (PN_BOT + PN_TOP) / 2);
    const peg = glowMat(0xffffff, 1.4);
    for (const [x, z] of PN_PEGS) put(g, cyl(), peg, x, 0.12, z, 0.06, 0.24, 0.06);
    for (let k = 1; k < 7; k++) put(g, box(0.05, 0.22, 0.42), wall, -PN_HX + k * 0.5, 0.11, PN_BOT - 0.21);
    PN_VAL.forEach((v, k) => tag(g, String(v), v >= 5 ? 0xffd23d : v ? 0xffffff : 0x667788, -PN_HX + 0.25 + k * 0.5, 0.45, PN_BOT + 0.25, 0.5));
    const dropper = put(g, box(0.4, 0.2, 0.3), lightMat(0xffd23d, 1.8), 0, 0.2, PN_TOP - 0.15);
    const ball = put(g, sphere(), glowMat(0xffd23d, 2), 0, 0.2, 0, PN_BR, PN_BR, PN_BR);
    ball.visible = false;
    const rel = plate(g, 2.65, -2.0, 1.0, 1.2, 0xffd23d, 1);
    tag(g, L('SOLTAR', 'DROP'), 0xffd23d, 2.65, 0.6, -2.0, 0.55, 3);
    return { kind: 'plinko', x: s.x, z: s.z, rot: true, g, dropper, ball, rel: [rel], st: 'idle', pts: 0, used: 0, dx: 0, t: 0, b: null, slot: -1 };
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.8)) return;
      E.st = 'run';
      banner(L('PLINKO!', 'PLINKO!'), L('Fique na placa amarela para soltar a bola', 'Stand on the yellow plate to drop the ball'));
      return;
    }
    E.t += dt;
    E.dx = Math.sin(E.t * Math.min(2.2, 1.2 + G.floor * 0.01)) * (PN_HX - 0.25);
    E.dropper.position.x = E.dx;
    const b = E.b;
    if (!b) {
      if (E.used >= PN_BALLS) {
        failed(E, L(`Só ${E.pts} pontos em ${PN_BALLS} bolas.`, `Only ${E.pts} points in ${PN_BALLS} balls.`));
        return;
      }
      if (dwell(E, E.rel, dt, 0.3) < 0) return;
      E.b = { x: E.dx, z: PN_TOP + 0.1, vx: rr(-0.1, 0.1), vz: 0.5 };
      E.used++;
      E.slot = -1;
      E.ball.visible = true;
      sfx.click();
      return;
    }
    const steps = 4;
    const h = dt / steps;
    for (let it = 0; it < steps; it++) {
      b.vz += 7.5 * h;
      b.x += b.vx * h;
      b.z += b.vz * h;
      if (Math.abs(b.x) > PN_HX - PN_BR - 0.04) {
        b.x = Math.sign(b.x) * (PN_HX - PN_BR - 0.04);
        b.vx = -b.vx * 0.5;
      }
      if (E.slot < 0 && b.z > PN_BOT - 0.42) E.slot = clamp(Math.floor((b.x + PN_HX) / 0.5), 0, 6);
      if (E.slot >= 0) {
        // dentro da canaleta: fica entre as divisórias
        const lo = -PN_HX + E.slot * 0.5 + PN_BR + 0.03;
        const hi = lo + 0.5 - 2 * PN_BR - 0.06;
        if (b.x < lo || b.x > hi) {
          b.x = clamp(b.x, lo, hi);
          b.vx = -b.vx * 0.4;
        }
        continue;
      }
      for (const [px, pz] of PN_PEGS) {
        const dx = b.x - px;
        const dz = b.z - pz;
        const dd = Math.hypot(dx, dz);
        if (dd >= PN_BR + 0.06 || dd < 1e-4) continue;
        const nx = dx / dd;
        const nz = dz / dd;
        b.x = px + nx * (PN_BR + 0.06);
        b.z = pz + nz * (PN_BR + 0.06);
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          b.vx -= 1.3 * vn * nx;
          b.vz -= 1.3 * vn * nz;
          b.vx += rr(-0.35, 0.35);
          sfx.seq(rint(0, 7));
        }
      }
    }
    E.ball.position.set(b.x, 0.2, b.z);
    if (b.z < PN_BOT - 0.1) return;
    const v = PN_VAL[Math.max(0, E.slot)];
    E.pts += v;
    E.b = null;
    E.ball.visible = false;
    const sx = -PN_HX + 0.25 + Math.max(0, E.slot) * 0.5;
    if (v) {
      sfx.coin();
      say(E, `+${v} · ${E.pts}/${PN_NEED}`, 'crit', sx, PN_BOT);
    } else {
      sfx.deny();
      say(E, `+0 · ${E.pts}/${PN_NEED}`, 'hurt', sx, PN_BOT);
    }
    E.fired = false;
    E.dw = 0;
    if (E.pts >= PN_NEED) complete(E, E.used <= 4 ? 1.6 : 1.25, L('BOLA DE OURO!', 'GOLDEN BALL!'), L(`${E.pts} pontos em ${E.used} bolas`, `${E.pts} points in ${E.used} balls`), E.x, E.z, { extra: E.used <= 3 });
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no painel', 'reach the board') : `${E.pts}/${PN_NEED} ${L('pts', 'pts')} · ${PN_BALLS - E.used} ⚪`),
  dim(E) {
    E.ball.visible = false;
  },
  intro: () => L(`o lançador amarelo vai e volta em cima do painel. Fique parado na placa SOLTAR para largar a bola; ela quica nos pinos até cair numa canaleta (0, 1, 3, 5, 3, 1, 0 pontos). Some ${PN_NEED} pontos com ${PN_BALLS} bolas.`, `the yellow dropper slides back and forth at the top of the board. Stand still on the DROP plate to release the ball; it bounces off the pegs into a slot (0, 1, 3, 5, 3, 1, 0 points). Score ${PN_NEED} points with ${PN_BALLS} balls.`),
});

// ==================================================================
// 141. Caminho dos Múltiplos: atravesse a grade pisando só em múltiplos do número. Errou, volta para o INÍCIO
// ==================================================================
const MU_COL = 0x5affd2;
const MU_N = 5;
const MU_C = 0.9;
const MU_HALF = (MU_N * MU_C) / 2;
const multiples = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.7);
    if (!s) return null;
    const g = scrGroup(s);
    const tiles = [];
    const labels = [];
    for (let j = 0; j < MU_N; j++)
      for (let i = 0; i < MU_N; i++) {
        const x = (i - (MU_N - 1) / 2) * MU_C;
        const z = (j - (MU_N - 1) / 2) * MU_C;
        tiles.push(plate(g, x, z, MU_C - 0.04, MU_C - 0.04, MU_COL, 0.5));
        labels.push(tag(g, '', 0xffffff, x, 0.4, z, 0.55, 2));
      }
    const start = plate(g, 0, MU_HALF + 0.55, 1.4, 0.8, 0x39ff88, 1);
    tag(g, L('INÍCIO', 'START'), 0x39ff88, 0, 0.5, MU_HALF + 0.55, 0.5, 3);
    const goal = plate(g, 0, -MU_HALF - 0.55, 1.4, 0.8, 0xffd23d, 1);
    tag(g, L('FIM', 'END'), 0xffd23d, 0, 0.5, -MU_HALF - 0.55, 0.5, 3);
    const title = tag(g, '', MU_COL, 0, 1.6, -MU_HALF - 1.2, 0.8, 7);
    return { kind: 'multiples', x: s.x, z: s.z, rot: true, g, tiles, labels, start, goal, title, st: 'idle', ok: 0, miss: 0, n: 2, good: [], armed: false, last: -1 };
  },
  round(E) {
    E.n = rpick(G.floor >= 8 ? [3, 4, 6, 7, 8, 9] : [2, 3, 5, 10]);
    // caminho aleatório de baixo (j = 4) até em cima (j = 0), sem voltar
    let path = null;
    for (let t = 0; t < 50 && !path; t++) {
      let i = rint(0, MU_N - 1);
      let j = MU_N - 1;
      const seen = new Set([j * MU_N + i]);
      const p = [j * MU_N + i];
      while (j > 0) {
        const opts = [[0, -1], [0, -1], [-1, 0], [1, 0]].filter(([a, b]) => {
          const ni = i + a;
          const nj = j + b;
          return ni >= 0 && ni < MU_N && !seen.has(nj * MU_N + ni);
        });
        if (!opts.length) break;
        const [a, b] = rpick(opts);
        i += a;
        j += b;
        seen.add(j * MU_N + i);
        p.push(j * MU_N + i);
      }
      if (j === 0 && p.length >= MU_N + 1) path = p;
    }
    if (!path) path = [...Array(MU_N).keys()].map((j) => j * MU_N + 2);
    const good = new Set(path);
    E.good = [];
    for (let k = 0; k < MU_N * MU_N; k++) {
      const ok = good.has(k);
      // alguns múltiplos de enfeite fora do caminho também valem
      const deco = !ok && Math.random() < 0.15;
      let v;
      if (ok || deco) v = E.n * rint(1, 12);
      else
        do v = rint(2, E.n * 12);
        while (v % E.n === 0);
      E.good.push(v % E.n === 0);
      setTag(E.labels[k], String(v), 0xffffff);
      setLight(E.tiles[k].ring, MU_COL, 0.5);
    }
    setTag(E.title, L(`MÚLTIPLOS DE ${E.n}`, `MULTIPLES OF ${E.n}`), MU_COL);
    E.armed = false;
    E.last = -1;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 4)) return;
      E.st = 'run';
      banner(L('CAMINHO DOS MÚLTIPLOS!', 'MULTIPLES PATH!'), L('Do INÍCIO ao FIM só pisando em múltiplos', 'From START to END stepping only on multiples'));
      multiples.round(E);
      return;
    }
    const [lx, lz] = loc(E);
    if (plateAt(E, [E.start]) === 0) {
      E.armed = true;
      E.last = -1;
      return;
    }
    if (!E.armed) {
      if (plateAt(E, [E.goal]) === 0 && !E.hint) {
        E.hint = true;
        say(E, L('COMECE NO INÍCIO', 'START AT START'), 'up', 0, -MU_HALF);
      } else if (plateAt(E, [E.goal]) < 0) E.hint = false;
      return;
    }
    if (plateAt(E, [E.goal]) === 0) {
      E.ok++;
      sfx.coin();
      say(E, L(`CHEGOU! ${E.ok}/2`, `MADE IT! ${E.ok}/2`), 'crit', 0, -MU_HALF);
      if (E.ok >= 2) {
        complete(E, 1.3 - E.miss * 0.05, L('CONTA CERTA!', 'NUMBERS RIGHT!'), L(`${E.ok} travessias`, `${E.ok} crossings`), E.x, E.z);
        return;
      }
      multiples.round(E);
      sendTo(E, 0, MU_HALF + 0.55);
      return;
    }
    const out = Math.abs(lx) > MU_HALF + 0.35 && Math.abs(lz) < MU_HALF;
    const k = plateAt(E, E.tiles);
    if (out || (k >= 0 && k !== E.last && !E.good[k])) {
      if (k >= 0) setLight(E.tiles[k].ring, 0xff3355, 2);
      wrongAns(E, out ? L('SAIU DA GRADE', 'LEFT THE GRID') : L(`NÃO É MÚLTIPLO DE ${E.n}`, `NOT A MULTIPLE OF ${E.n}`));
      if (E.miss >= TRIES) {
        failed(E, L('A conta não fechou.', 'The math did not add up.'));
        return;
      }
      E.armed = false;
      sendTo(E, 0, MU_HALF + 0.55);
      return;
    }
    if (k >= 0 && k !== E.last) {
      E.last = k;
      setLight(E.tiles[k].ring, 0x39ff88, 1.4);
      sfx.seq(k % 8);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na grade', 'reach the grid') : `${E.ok}/2 · ×${E.n} · ${E.miss}/${TRIES} ✖`),
  intro: () => L(`saia do INÍCIO e atravesse a grade até o FIM pisando só em casas com múltiplos do número escrito em cima (pode andar para os lados). Pisar num número que não é múltiplo ou sair pela lateral conta um erro e volta para o começo. 2 travessias; ${TRIES} erros e acabou.`, `leave START and cross the grid to END stepping only on squares with multiples of the number shown above (you can move sideways). Stepping on a number that is not a multiple or leaving by the side is a mistake and sends you back. 2 crossings; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 142. Jogo dos 7 Erros: compare o quadro de pé com o piso e fique parado nas casas que estão diferentes
// ==================================================================
const DF_COL = 0xffb347;
const DF_N = 4;
const DF_C = 0.85;
const DF_PAL = [0xff3355, 0x39ff88, 0x3d8bff, 0xffd23d, 0xff4df0];
const diff = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.6);
    if (!s) return null;
    const g = scrGroup(s);
    // quadro de referência, em pé à esquerda
    const ref = new THREE.Group();
    ref.position.set(-2.35, 1.5, -0.4);
    ref.rotation.x = -0.35;
    g.add(ref);
    put(ref, box(1.9, 1.9, 0.06), mats().dark, 0, 0, -0.04);
    put(ref, box(2.0, 2.0, 0.03), lightMat(DF_COL, 1.2), 0, 0, -0.08);
    put(g, box(0.08, 1.1, 0.08), mats().metal, -2.35, 0.55, -0.6);
    const refM = [];
    const cells = [];
    const floorM = [];
    for (let k = 0; k < DF_N * DF_N; k++) {
      const i = k % DF_N;
      const j = (k / DF_N) | 0;
      const rm = lightMat(0xffffff, 1.3);
      put(ref, box(0.4, 0.4, 0.04), rm, (i - 1.5) * 0.44, (1.5 - j) * 0.44, 0);
      refM.push(rm);
      const x = 1.0 + (i - 1.5) * DF_C;
      const z = (j - 1.5) * DF_C;
      cells.push(plate(g, x, z, DF_C - 0.05, DF_C - 0.05, 0x3a4a6a, 0.5));
      const fm = lightMat(0xffffff, 1.3);
      put(g, box(0.5, 0.06, 0.5), fm, x, 0.07, z);
      floorM.push(fm);
    }
    return { kind: 'diff', x: s.x, z: s.z, rot: true, g, refM, floorM, cells, st: 'idle', ok: 0, miss: 0, odd: new Set(), found: new Set(), wait: 0 };
  },
  round(E) {
    const n = G.floor >= 10 ? 4 : 3;
    const base = [];
    for (let k = 0; k < DF_N * DF_N; k++) base.push(rint(0, DF_PAL.length - 1));
    E.odd = new Set(mshuffle([...Array(DF_N * DF_N).keys()]).slice(0, n));
    E.found = new Set();
    base.forEach((c, k) => {
      setLight(E.refM[k], DF_PAL[c], 1.3);
      const fc = E.odd.has(k) ? (c + rint(1, DF_PAL.length - 1)) % DF_PAL.length : c;
      setLight(E.floorM[k], DF_PAL[fc], 1.3);
      setLight(E.cells[k].ring, 0x3a4a6a, 0.5);
    });
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.8)) return;
      E.st = 'run';
      banner(L('JOGO DOS ERROS!', 'SPOT THE DIFFERENCE!'), L('Fique nas casas do piso diferentes do quadro', 'Stand on the floor cells that differ from the board'));
      diff.round(E);
      return;
    }
    if (E.wait > 0) {
      dwellHold(E, E.cells);
      E.wait -= dt;
      if (E.wait <= 0) diff.round(E);
      return;
    }
    const k = dwell(E, E.cells, dt, 0.35);
    if (k < 0 || E.found.has(k)) return;
    if (E.odd.has(k)) {
      E.found.add(k);
      setLight(E.cells[k].ring, 0x39ff88, 2);
      sfx.coin();
      say(E, `${E.found.size}/${E.odd.size}`, 'crit', E.cells[k].x, E.cells[k].z);
      if (E.found.size >= E.odd.size) {
        E.ok++;
        if (E.ok >= 2) {
          complete(E, 1.3 - E.miss * 0.05, L('OLHAR ATENTO!', 'SHARP EYES!'), L(`${E.miss} erros`, `${E.miss} mistakes`), E.x, E.z);
          return;
        }
        E.wait = 1.4;
      }
      return;
    }
    setLight(E.cells[k].ring, 0xff3355, 2);
    wrongAns(E, L('ESSA ESTÁ IGUAL', 'THAT ONE MATCHES'));
    if (E.miss >= TRIES) failed(E, L('As diferenças passaram batido.', 'The differences slipped by.'));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nos quadros', 'reach the boards') : `${E.ok}/2 · ${E.found.size}/${E.odd.size} 🔍 · ${E.miss}/${TRIES} ✖`),
  intro: () => L(`o quadro de pé (à esquerda) e o piso (à direita) têm o mesmo desenho, menos 3 casas (4 nos andares fundos). Fique parado em cada casa do piso que está diferente. 2 quadros; casa igual conta um erro; ${TRIES} erros e acabou.`, `the standing board (left) and the floor (right) have the same picture, except for 3 cells (4 on deeper floors). Stand still on each floor cell that is different. 2 boards; a matching cell is a mistake; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 143. Lig 4: fique na placa da coluna para soltar sua peça verde; faça 4 em linha antes do robô
// ==================================================================
const C4_COL = 0x39ff88;
const C4_BOT = 0xff4df0;
const C4_W = 6;
const C4_H = 5;
const C4_C = 0.8;
const C4_TRIES = 3;
const c4x = (c) => (c - (C4_W - 1) / 2) * C4_C;
const c4z = (r) => -1.9 + r * C4_C;
function c4Drop(b, c) {
  for (let r = C4_H - 1; r >= 0; r--) if (!b[r * C4_W + c]) return r;
  return -1;
}
function c4Win(b, who) {
  for (let r = 0; r < C4_H; r++)
    for (let c = 0; c < C4_W; c++) {
      if (b[r * C4_W + c] !== who) continue;
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        let n = 1;
        while (n < 4) {
          const rr2 = r + dr * n;
          const cc = c + dc * n;
          if (rr2 < 0 || cc < 0 || rr2 >= C4_H || cc >= C4_W || b[rr2 * C4_W + cc] !== who) break;
          n++;
        }
        if (n >= 4) return true;
      }
    }
  return false;
}
function c4Ai(b, smart) {
  const cols = [...Array(C4_W).keys()].filter((c) => c4Drop(b, c) >= 0);
  const test = (c, who) => {
    const r = c4Drop(b, c);
    b[r * C4_W + c] = who;
    const w = c4Win(b, who);
    b[r * C4_W + c] = 0;
    return w;
  };
  for (const c of cols) if (test(c, 2)) return c;
  for (const c of cols) if (test(c, 1)) return c;
  let pool = cols;
  if (smart) {
    // evita jogar embaixo de uma vitória do jogador
    const safe = cols.filter((c) => {
      const r = c4Drop(b, c);
      if (r <= 0) return true;
      b[r * C4_W + c] = 2;
      b[(r - 1) * C4_W + c] = 1;
      const bad = c4Win(b, 1);
      b[(r - 1) * C4_W + c] = 0;
      b[r * C4_W + c] = 0;
      return !bad;
    });
    if (safe.length) pool = safe;
  }
  // preferência pelo meio, com um pouco de sorte
  let best = pool[0];
  let bs = -1e9;
  for (const c of pool) {
    const sc = -Math.abs(c - (C4_W - 1) / 2) + Math.random() * (smart ? 1.2 : 2.5);
    if (sc > bs) {
      bs = sc;
      best = c;
    }
  }
  return best;
}
const connect4 = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.2);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(C4_W * C4_C + 0.2, 0.03, C4_H * C4_C + 0.2), flatMat(0x10204a, 0.6), 0, 0.02, c4z(2));
    const line = lightMat(0x3d8bff, 0.9);
    for (let c = 0; c <= C4_W; c++) put(g, box(0.05, 0.08, C4_H * C4_C), line, (c - C4_W / 2) * C4_C, 0.05, c4z(2));
    for (let r = 0; r < C4_H; r++) for (let c = 0; c < C4_W; c++) put(g, mats().ring, line, c4x(c), 0.04, c4z(r), 0.3, 1, 0.3);
    const mine = lightMat(C4_COL, 1.8);
    const theirs = lightMat(C4_BOT, 1.8);
    const pieces = [];
    for (let k = 0; k < C4_W * C4_H; k++) {
      const m = put(g, cyl(), mine, 0, 0.1, 0, 0.3, 0.12, 0.3);
      m.visible = false;
      pieces.push(m);
    }
    const plates = [];
    for (let c = 0; c < C4_W; c++) plates.push(plate(g, c4x(c), 2.25, C4_C - 0.08, 1.0, C4_COL, 0.7));
    const robot = bot(g, C4_BOT, 0, -3.1, 0.85);
    return { kind: 'connect4', x: s.x, z: s.z, rot: true, g, mine, theirs, pieces, plates, robot, st: 'idle', ok: 0, miss: 0, b: [], turn: 1, t: 0, n: 0, anim: null, res: 0 };
  },
  reset(E) {
    E.b = new Array(C4_W * C4_H).fill(0);
    E.n = 0;
    E.turn = 1;
    E.res = 0;
    E.anim = null;
    for (const m of E.pieces) m.visible = false;
    lit(E.plates, C4_COL, 0.7);
  },
  put(E, c, who) {
    const r = c4Drop(E.b, c);
    E.b[r * C4_W + c] = who;
    const m = E.pieces[E.n++];
    m.material = who === 1 ? E.mine : E.theirs;
    m.visible = true;
    E.anim = { m, x: c4x(c), z0: c4z(0) - 0.8, z1: c4z(r), t: 0 };
    m.position.set(E.anim.x, 0.1, E.anim.z0);
    sfx.click();
    return r;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('LIG 4!', 'FOUR IN A ROW!'), L('Fique na placa da coluna para soltar a peça', 'Stand on a column plate to drop your piece'));
      connect4.reset(E);
      return;
    }
    if (E.anim) {
      const a = E.anim;
      a.t = Math.min(1, a.t + dt * 4);
      a.m.position.z = a.z0 + (a.z1 - a.z0) * a.t * a.t;
      if (a.t >= 1) E.anim = null;
      dwellHold(E, E.plates);
      return;
    }
    if (E.res) {
      dwellHold(E, E.plates);
      E.t -= dt;
      if (E.t <= 0) connect4.reset(E);
      return;
    }
    const end = (who) => {
      E.t = 2;
      E.res = who || 3;
      if (who === 1) {
        E.ok++;
        sfx.coin();
        say(E, L('4 EM LINHA!', 'FOUR IN A ROW!'), 'crit');
        complete(E, 1.4 - E.miss * 0.1, L('ESTRATEGISTA!', 'STRATEGIST!'), L(`${E.miss} derrotas`, `${E.miss} losses`), E.x, E.z);
      } else if (who === 2) {
        E.miss++;
        sfx.deny();
        say(E, L(`O ROBÔ FEZ 4 (${E.miss}/${C4_TRIES})`, `ROBOT GOT FOUR (${E.miss}/${C4_TRIES})`), 'hurt');
        if (E.miss >= C4_TRIES) failed(E, L('O robô venceu no Lig 4.', 'The robot won at Four in a Row.'));
      } else {
        sfx.click();
        say(E, L('EMPATE: DE NOVO', 'DRAW: AGAIN'), 'up');
      }
    };
    if (E.turn === 2) {
      dwellHold(E, E.plates);
      E.t -= dt;
      if (E.t > 0) return;
      const c = c4Ai(E.b, G.floor >= 8);
      connect4.put(E, c, 2);
      E.robot.m.position.x = c4x(c);
      E.robot.x = c4x(c);
      if (c4Win(E.b, 2)) end(2);
      else if (E.n >= C4_W * C4_H) end(0);
      E.turn = 1;
      E.plates.forEach((q, i) => setLight(q.ring, C4_COL, c4Drop(E.b, i) >= 0 ? 0.7 : 0.15));
      return;
    }
    const c = dwell(E, E.plates, dt, 0.5);
    if (c < 0) return;
    if (c4Drop(E.b, c) < 0) {
      sfx.deny();
      return;
    }
    connect4.put(E, c, 1);
    if (c4Win(E.b, 1)) return end(1);
    if (E.n >= C4_W * C4_H) return end(0);
    E.turn = 2;
    E.t = 0.8;
    lit(E.plates, C4_BOT, 0.4);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no tabuleiro', 'reach the board') : `${E.turn === 1 ? L('sua vez', 'your turn') : L('vez do robô', "robot's turn")} · ${E.miss}/${C4_TRIES} ✖`),
  intro: () => L(`fique parado na placa embaixo de uma coluna para soltar sua peça verde; ela desce até o fundo (embaixo). Faça 4 em linha (reta, de pé ou na diagonal) antes do robô rosa. ${C4_TRIES} derrotas e acabou; empate recomeça.`, `stand still on the plate under a column to drop your green piece; it slides to the bottom (nearest you). Get 4 in a row (across, up or diagonal) before the pink robot. ${C4_TRIES} losses and it is over; a draw restarts.`),
});

// ==================================================================
// 144. Inunde: escolha cores para a mancha do canto crescer até cobrir a grade inteira, dentro do limite de jogadas
// ==================================================================
const FD_N = 6;
const FD_C = 0.58;
const FD_Z = -0.6;
function fdRegion(b, col) {
  const seen = new Set([0]);
  const q = [0];
  while (q.length) {
    const k = q.pop();
    const i = k % FD_N;
    const j = (k / FD_N) | 0;
    for (const [a, c] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || c < 0 || a >= FD_N || c >= FD_N) continue;
      const nk = c * FD_N + a;
      if (!seen.has(nk) && b[nk] === col) {
        seen.add(nk);
        q.push(nk);
      }
    }
  }
  return seen;
}
function fdPlay(b, col) {
  for (const k of fdRegion(b, b[0])) b[k] = col;
}
const flood = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.6);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(FD_N * FD_C + 0.2, 0.03, FD_N * FD_C + 0.2), mats().dark, 0, 0.02, FD_Z);
    const cellM = [];
    for (let k = 0; k < FD_N * FD_N; k++) {
      const m = lightMat(0xffffff, 1.2);
      put(g, box(FD_C - 0.05, 0.06, FD_C - 0.05), m, (k % FD_N - (FD_N - 1) / 2) * FD_C, 0.06, FD_Z + (((k / FD_N) | 0) - (FD_N - 1) / 2) * FD_C);
      cellM.push(m);
    }
    const corner = (FD_N / 2) * FD_C;
    put(g, mats().ring, lightMat(0xffffff, 2), -corner + FD_C / 2, 0.1, FD_Z - corner + FD_C / 2, 0.25, 1, 0.25);
    const plates = ROW4.map((x, i) => plate(g, x, 2.25, 1.2, 1.1, C4[i], 1));
    const info = tag(g, '', 0xffffff, 0, 1.4, FD_Z - corner - 0.6, 0.6, 5);
    return { kind: 'flood', x: s.x, z: s.z, rot: true, g, cellM, plates, info, st: 'idle', ok: 0, miss: 0, b: [], start: [], moves: 0, cap: 0, need: floor >= 12 ? 2 : 1, wait: 0 };
  },
  paint(E) {
    E.b.forEach((c, k) => setLight(E.cellM[k], C4[c], 1.2));
    setTag(E.info, `${L('jogadas', 'moves')} ${E.moves}/${E.cap}`, E.moves >= E.cap - 1 ? 0xff3355 : 0xffffff);
  },
  board(E) {
    E.b = [];
    for (let k = 0; k < FD_N * FD_N; k++) E.b.push(rint(0, 3));
    // limite = guloso (a cor que mais cresce a mancha) + 1
    const t = E.b.slice();
    let n = 0;
    while (fdRegion(t, t[0]).size < FD_N * FD_N && n < 40) {
      let best = -1;
      let bs = -1;
      for (let c = 0; c < 4; c++) {
        if (c === t[0]) continue;
        const u = t.slice();
        fdPlay(u, c);
        const sz = fdRegion(u, u[0]).size;
        if (sz > bs) {
          bs = sz;
          best = c;
        }
      }
      fdPlay(t, best);
      n++;
    }
    E.cap = n + 1;
    E.start = E.b.slice();
    E.moves = 0;
    flood.paint(E);
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.8)) return;
      E.st = 'run';
      banner(L('INUNDE!', 'FLOOD IT!'), L('Escolha cores até a grade ficar de uma cor só', 'Pick colors until the grid is a single color'));
      flood.board(E);
      return;
    }
    if (E.wait > 0) {
      dwellHold(E, E.plates);
      E.wait -= dt;
      if (E.wait <= 0) flood.board(E);
      return;
    }
    const c = dwell(E, E.plates, dt, 0.45);
    if (c < 0 || c === E.b[0]) return;
    fdPlay(E.b, c);
    E.moves++;
    sfx.seq(c * 2);
    flood.paint(E);
    if (fdRegion(E.b, E.b[0]).size >= FD_N * FD_N) {
      E.ok++;
      sfx.coin();
      say(E, L('TUDO INUNDADO!', 'ALL FLOODED!'), 'crit');
      if (E.ok >= E.need) {
        complete(E, 1.3 - E.miss * 0.05, L('MARÉ ALTA!', 'HIGH TIDE!'), L(`${E.moves} jogadas`, `${E.moves} moves`), E.x, E.z);
        return;
      }
      E.wait = 1.2;
      return;
    }
    if (E.moves >= E.cap) {
      wrongAns(E, L('SEM JOGADAS', 'OUT OF MOVES'));
      if (E.miss >= TRIES) {
        failed(E, L('A maré não subiu.', 'The tide never rose.'));
        return;
      }
      E.b = E.start.slice();
      E.moves = 0;
      flood.paint(E);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na grade', 'reach the grid') : `${E.ok}/${E.need} 🌊 · ${E.moves}/${E.cap} · ${E.miss}/${TRIES} ✖`),
  intro: () => L(`a mancha começa no canto marcado (em cima, à esquerda). Fique parado numa placa de cor: a mancha inteira vira essa cor e engole as casas vizinhas iguais. Deixe a grade toda de uma cor só dentro do limite de jogadas (acabou, ela volta e conta um erro). ${TRIES} erros e acabou.`, `the blob starts at the marked corner (top left). Stand still on a color plate: the whole blob turns that color and swallows matching neighbors. Make the whole grid one color within the move limit (if it runs out, it resets and that is a mistake). ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 145. Rainhas: ponha uma rainha em cada linha e coluna sem duas na mesma diagonal. Uma já vem no lugar
// ==================================================================
const QN_COL = 0xc77bff;
function qnSolutions(n) {
  const out = [];
  const col = [];
  const go = (r) => {
    if (r === n) return out.push(col.slice());
    for (let c = 0; c < n; c++) {
      if (col.some((cc, rr2) => cc === c || Math.abs(cc - c) === r - rr2)) continue;
      col[r] = c;
      go(r + 1);
    }
    col.length = r;
  };
  go(0);
  return out;
}
let qnGeo = null;
// dica: a cada erro (e a cada QN_HINT s sem resolver) uma rainha certa aparece no anel dourado
const QN_HINT = 25;
const queens = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.4);
    if (!s) return null;
    const g = scrGroup(s);
    const n = floor >= 10 ? 6 : 5;
    const cs = n === 6 ? 0.72 : 0.85;
    const cells = [];
    for (let k = 0; k < n * n; k++) {
      const i = k % n;
      const j = (k / n) | 0;
      cells.push(plate(g, (i - (n - 1) / 2) * cs, (j - (n - 1) / 2) * cs, cs - 0.04, cs - 0.04, (i + j) % 2 ? 0x6a4aaa : 0xd0c0ff, (i + j) % 2 ? 0.5 : 0.3));
    }
    qnGeo = qnGeo || new THREE.ConeGeometry(0.2, 0.55, 5);
    const qm = [];
    for (let k = 0; k < n; k++) {
      const q = new THREE.Group();
      put(q, qnGeo, glowMat(QN_COL, 1.6), 0, 0.3, 0);
      put(q, sphere(), glowMat(0xffd23d, 2), 0, 0.62, 0, 0.08, 0.08, 0.08);
      q.visible = false;
      g.add(q);
      qm.push(q);
    }
    const sol = pick(qnSolutions(n));
    const fr = ri(0, n - 1);
    const fixed = fr * n + sol[fr];
    // um anel dourado por linha (na casa da solução); só aparecem os das rainhas já reveladas
    const rings = sol.map((c, r) => {
      const k = r * n + c;
      const m = put(g, mats().ring, lightMat(0xffd23d, 2), cells[k].x, 0.06, cells[k].z, cs * 0.45, 1, cs * 0.45);
      m.visible = k === fixed;
      return m;
    });
    return { kind: 'queens', x: s.x, z: s.z, rot: true, g, n, cells, qm, sol, rings, fixed, lock: new Set([fixed]), on: new Set([fixed]), st: 'idle', ok: 0, miss: 0, flash: 0, ht: 0 };
  },
  // casas que se atacam (mesma linha, coluna ou diagonal)
  hits(n, a, b) {
    const ia = a % n;
    const ja = (a / n) | 0;
    const ib = b % n;
    const jb = (b / n) | 0;
    return ia === ib || ja === jb || Math.abs(ia - ib) === Math.abs(ja - jb);
  },
  paint(E) {
    const list = [...E.on];
    E.qm.forEach((q, i) => {
      const k = list[i];
      q.visible = k != null;
      if (k != null) q.position.set(E.cells[k].x, 0, E.cells[k].z);
    });
    // ajuda ao vivo: rainhas que se atacam ficam vermelhas, casas atacadas ficam apagadas
    const bad = queens.conflicts(E);
    E.cells.forEach((c, k) => {
      const i = k % E.n;
      const j = (k / E.n) | 0;
      const dark = (i + j) % 2;
      const off = !E.on.has(k) && list.some((q) => queens.hits(E.n, q, k));
      c.fill.color.setHex(off ? 0x000000 : c.color);
      if (bad.has(k)) setLight(c.ring, 0xff3355, 2);
      else if (off) setLight(c.ring, 0x140e22, 0.25);
      else setLight(c.ring, dark ? 0x6a4aaa : 0xd0c0ff, dark ? 0.5 : 0.3);
    });
  },
  conflicts(E) {
    const bad = new Set();
    const list = [...E.on];
    for (let a = 0; a < list.length; a++)
      for (let b = a + 1; b < list.length; b++) if (queens.hits(E.n, list[a], list[b])) bad.add(list[a]).add(list[b]);
    return bad;
  },
  // revela mais uma rainha certa (trancada no anel dourado) e tira as que brigam com as trancadas
  hint(E) {
    const rows = [];
    for (let r = 0; r < E.n; r++) if (!E.lock.has(r * E.n + E.sol[r])) rows.push(r);
    if (rows.length <= 1) return false;
    const r = pick(rows);
    const k = r * E.n + E.sol[r];
    E.lock.add(k);
    E.rings[r].visible = true;
    for (const q of [...E.on]) if (!E.lock.has(q) && [...E.lock].some((l) => queens.hits(E.n, q, l))) E.on.delete(q);
    for (const q of queens.conflicts(E)) if (!E.lock.has(q)) E.on.delete(q);
    E.on.add(k);
    const c = E.cells[k];
    const w = toW(E, c.x, c.z);
    ringFx(w.x, w.z, 0.8, 0xffd23d, 0.6);
    say(E, L('DICA: +1 RAINHA', 'HINT: +1 QUEEN'), 'up', c.x, c.z);
    sfx.coin();
    queens.paint(E);
    return true;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('RAINHAS!', 'QUEENS!'), L(`${E.n} rainhas sem se atacar`, `${E.n} queens that do not attack each other`));
      queens.paint(E);
      return;
    }
    E.ht += dt;
    if (E.ht >= QN_HINT) {
      E.ht = 0;
      queens.hint(E);
    }
    if (E.flash > 0) {
      E.flash -= dt;
      if (E.flash <= 0) queens.hint(E) || queens.paint(E);
    }
    const k = dwell(E, E.cells, dt, 0.4);
    if (k < 0) return;
    if (E.lock.has(k)) {
      sfx.deny();
      return;
    }
    if (E.on.has(k)) E.on.delete(k);
    else if (E.on.size < E.n) E.on.add(k);
    else {
      sfx.deny();
      return;
    }
    sfx.click();
    queens.paint(E);
    if (E.on.size < E.n) return;
    const bad = queens.conflicts(E);
    if (!bad.size) {
      E.ok = 1;
      complete(E, 1.4 - E.miss * 0.05, L('XEQUE-MATE!', 'CHECKMATE!'), L(`${E.n} rainhas`, `${E.n} queens`), E.x, E.z);
      return;
    }
    wrongAns(E, L('RAINHAS SE ATACANDO', 'QUEENS ATTACKING'));
    // depois do aviso vermelho vem uma dica (e o relógio da dica recomeça)
    E.flash = 1.2;
    E.ht = 0;
    if (E.miss >= TRIES) failed(E, L('As rainhas brigaram.', 'The queens fought.'));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no tabuleiro', 'reach the board') : `${E.on.size}/${E.n} ♛ · ${E.miss}/${TRIES} ✖`),
  reload(E) {
    E.lock = new Set([E.fixed]);
    E.rings.forEach((m, r) => (m.visible = r * E.n + E.sol[r] === E.fixed));
    E.on = new Set([E.fixed]);
    queens.paint(E);
  },
  intro: () => L(`fique parado numa casa para pôr ou tirar uma rainha. Coloque uma em cada linha e cada coluna, sem duas na mesma diagonal (as de anel dourado estão certas e não saem). As casas atacadas pelas rainhas ficam apagadas e as que se atacam ficam vermelhas. Com todas no tabuleiro brigando conta um erro; a cada erro, e a cada ${QN_HINT}s, aparece mais uma rainha certa de dica. ${TRIES} erros e acabou.`, `stand still on a cell to place or remove a queen. Put one in every row and column, with no two on the same diagonal (the ones on gold rings are right and stay). Cells attacked by your queens go dark and queens attacking each other turn red. A full board with a fight is a mistake; after each mistake, and every ${QN_HINT}s, another correct queen shows up as a hint. ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 146. Engrenagens: a primeira gira; para que lado gira a dourada? Engrenagens encostadas invertem; correia cruzada também
// ==================================================================
const GR_COL = 0xffb347;
const GR_NEED = 5;
let grGeo = null;
function grGeom() {
  if (grGeo) return grGeo;
  const geo = new THREE.CylinderGeometry(1, 1, 0.16, 32);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.5) continue;
    const a = Math.atan2(z, x);
    const k = Math.round(a / (TAU / 32));
    const s = ((k % 2) + 2) % 2 ? 0.82 : 1;
    p.setX(i, x * s);
    p.setZ(i, z * s);
  }
  geo.computeVertexNormals();
  return (grGeo = geo);
}
const gears = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.3);
    if (!s) return null;
    const g = scrGroup(s);
    const gm = [];
    for (let k = 0; k < 7; k++) {
      const mat = lightMat(0x9aa4b8, 1);
      const m = new THREE.Group();
      put(m, grGeom(), mat, 0, 0, 0);
      put(m, box(0.12, 0.05, 0.9), mats().dark, 0, 0.1, 0);
      m.visible = false;
      g.add(m);
      gm.push({ m, mat, x: 0, z: 0, r: 0.5, dir: 1 });
    }
    const belts = [];
    for (let k = 0; k < 12; k++) {
      const m = put(g, box(1, 0.04, 0.05), lightMat(0x222831, 1), 0, 0.2, 0);
      m.visible = false;
      belts.push(m);
    }
    const spin = tag(g, '↻', 0x39ff88, 0, 1, 0, 0.8);
    const ask = tag(g, '?', 0xffd23d, 0, 1, 0, 0.8);
    const plates = [plate(g, -1.3, 2.1, 1.5, 1.2, GR_COL, 0.8), plate(g, 1.3, 2.1, 1.5, 1.2, GR_COL, 0.8)];
    tag(g, '↻', 0xffffff, -1.3, 0.7, 2.1, 0.8);
    tag(g, '↺', 0xffffff, 1.3, 0.7, 2.1, 0.8);
    return { kind: 'gears', x: s.x, z: s.z, rot: true, g, gm, belts, spin, ask, plates, st: 'idle', ok: 0, miss: 0, n: 0, phase: 'q', t: 0, ang: 0, ans: 0 };
  },
  belt(E, bi, ax, az, bx, bz) {
    const m = E.belts[bi];
    const dx = bx - ax;
    const dz = bz - az;
    m.position.set((ax + bx) / 2, 0.2, (az + bz) / 2);
    m.scale.set(Math.hypot(dx, dz), 1, 1);
    m.rotation.y = Math.atan2(-dz, dx);
    m.visible = true;
  },
  build(E) {
    const n = Math.min(7, rint(3, 4) + Math.floor(G.floor / 8));
    const useBelt = G.floor >= 10;
    for (let tries = 0; tries < 80; tries++) {
      const list = [{ x: -2.3, z: rr(-1.6, 0), r: rr(0.38, 0.55), link: 0 }];
      let ok = true;
      for (let i = 1; i < n && ok; i++) {
        const prev = list[i - 1];
        let placed = false;
        for (let t = 0; t < 30 && !placed; t++) {
          const r = rr(0.32, 0.6);
          const belt = useBelt && Math.random() < 0.35 ? (Math.random() < 0.5 ? 1 : 2) : 0;
          const dist = prev.r + r + (belt ? rr(0.5, 0.9) : 0.02);
          const a = rr(-1.1, 1.1);
          const x = prev.x + Math.cos(a) * dist;
          const z = prev.z + Math.sin(a) * dist;
          if (x + r > 2.7 || z - r < -2.5 || z + r > 1.1) continue;
          if (list.some((o, k) => k < i - 1 && Math.hypot(o.x - x, o.z - z) < o.r + r + 0.2)) continue;
          list.push({ x, z, r, link: belt });
          placed = true;
        }
        if (!placed) ok = false;
      }
      if (!ok) continue;
      // sentidos: engrenagem encostada inverte, correia reta mantém, cruzada inverte
      list[0].dir = Math.random() < 0.5 ? 1 : -1;
      for (let i = 1; i < n; i++) list[i].dir = list[i].link === 1 ? list[i - 1].dir : -list[i - 1].dir;
      E.n = n;
      let bi = 0;
      E.belts.forEach((m) => (m.visible = false));
      E.gm.forEach((o, i) => {
        const q = list[i];
        o.m.visible = !!q;
        if (!q) return;
        Object.assign(o, q);
        o.m.position.set(q.x, 0.25, q.z);
        o.m.scale.set(q.r, 1, q.r);
        setLight(o.mat, i === n - 1 ? 0xffd23d : i === 0 ? 0x39ff88 : 0x9aa4b8, i === n - 1 || i === 0 ? 1.6 : 1);
        if (i && q.link) {
          const p = list[i - 1];
          const dx = q.x - p.x;
          const dz = q.z - p.z;
          const l = Math.hypot(dx, dz);
          const nx = -dz / l;
          const nz = dx / l;
          const sg = q.link === 2 ? -1 : 1;
          gears.belt(E, bi++, p.x + nx * p.r, p.z + nz * p.r, q.x + nx * q.r * sg, q.z + nz * q.r * sg);
          gears.belt(E, bi++, p.x - nx * p.r, p.z - nz * p.r, q.x - nx * q.r * sg, q.z - nz * q.r * sg);
        }
      });
      const f = list[0];
      const lst = list[n - 1];
      E.spin.position.set(f.x, 1, f.z);
      setTag(E.spin, f.dir > 0 ? '↻' : '↺', 0x39ff88);
      E.ask.position.set(lst.x, 1, lst.z);
      setTag(E.ask, '?', 0xffd23d);
      E.ans = lst.dir > 0 ? 0 : 1;
      E.phase = 'q';
      lit(E.plates, GR_COL, 0.8);
      return;
    }
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('ENGRENAGENS!', 'GEARS!'), L('Para que lado gira a engrenagem dourada?', 'Which way does the gold gear turn?'));
      gears.build(E);
      return;
    }
    // a verde gira sempre; as outras só depois da resposta
    E.ang += dt * 1.6;
    const f = E.gm[0];
    E.gm.forEach((o, i) => {
      if (i >= E.n) return;
      if (i === 0 || E.phase === 'res') o.m.rotation.y = -o.dir * E.ang * (f.r / o.r);
    });
    if (E.phase === 'res') {
      dwellHold(E, E.plates);
      E.t -= dt;
      if (E.t <= 0) gears.build(E);
      return;
    }
    const k = dwell(E, E.plates, dt, 0.5);
    if (k < 0) return;
    E.phase = 'res';
    E.t = 2;
    setLight(E.plates[E.ans].ring, 0xffffff, 2.6);
    setTag(E.ask, E.ans ? '↺' : '↻', 0xffd23d);
    if (k === E.ans) rightAns(E);
    else wrongAns(E);
    if (E.ok >= GR_NEED) complete(E, 1.3 - E.miss * 0.05, L('MECÂNICO NATO!', 'BORN MECHANIC!'), L(`${E.ok} acertos`, `${E.ok} right`), E.x, E.z);
    else if (E.miss >= TRIES) failed(E, L('As engrenagens travaram.', 'The gears jammed.'));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nas engrenagens', 'reach the gears') : `${E.ok}/${GR_NEED} ⚙️ · ${E.miss}/${TRIES} ✖`),
  intro: () => L(`a engrenagem verde gira para o lado da seta. Engrenagens encostadas giram ao contrário uma da outra; nos andares fundos aparecem correias: a reta mantém o sentido e a cruzada inverte. Fique parado na placa do sentido em que a DOURADA gira (↻ horário, ↺ anti-horário). ${GR_NEED} acertos; ${TRIES} erros e acabou.`, `the green gear turns the way its arrow shows. Touching gears turn opposite to each other; on deeper floors belts show up: a straight belt keeps the direction and a crossed one flips it. Stand still on the plate for the way the GOLD gear turns (↻ clockwise, ↺ counter-clockwise). ${GR_NEED} right; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 147. Bigorna: o anel encolhe; golpeie a bigorna quando ele passar pelo anel dourado. 10 marteladas boas
// ==================================================================
const AV_COL = 0xff7a1a;
const AV_NEED = 10;
const AV_T = 0.75;
const anvil = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.6);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    const iron = new THREE.MeshLambertMaterial({ color: 0x3a3f4a });
    put(g, box(0.5, 0.35, 0.4), iron, 0, 0.18, 0);
    put(g, box(0.9, 0.22, 0.45), iron, 0, 0.46, 0);
    put(g, cyl(), iron, 0.55, 0.46, 0, 0.12, 0.2, 0.12).rotation.z = Math.PI / 2;
    const hot = put(g, box(0.5, 0.08, 0.16), lightMat(AV_COL, 2), 0, 0.6, 0);
    put(g, mats().ring, lightMat(0xffd23d, 2), 0, 0.05, 0, AV_T, 1, AV_T);
    const ringMat = lightMat(0xffffff, 1.8);
    const ring = put(g, mats().ring, ringMat, 0, 0.06, 0, 2, 1, 2);
    ring.visible = false;
    const e = hitTarget(s.x, s.z, 0.45, 0.9, L('Bigorna', 'Anvil'));
    return { kind: 'anvil', x: s.x, z: s.z, g, hot, ring, ringMat, e, hits: 0, st: 'idle', ok: 0, miss: 0, r: 2.2, wait: 0 };
  },
  update(E, dt) {
    const n = hitsOn(E);
    if (E.st === 'idle') {
      if (!near(E, 3)) return;
      E.st = 'run';
      E.wait = 0.8;
      banner(L('BIGORNA!', 'ANVIL!'), L('Golpeie quando o anel passar no dourado', 'Hit when the ring crosses the gold one'));
      return;
    }
    if (E.wait > 0) {
      E.wait -= dt;
      if (E.wait <= 0) {
        E.r = 2.2;
        E.ring.visible = true;
      }
      return;
    }
    if (!near(E, 3.5)) return;
    E.r -= dt * Math.min(2.3, 1.3 + G.floor * 0.012);
    E.ring.scale.set(E.r, 1, E.r);
    const dd = Math.abs(E.r - AV_T);
    setLight(E.ringMat, dd < 0.17 ? 0x39ff88 : 0xffffff, 1.8);
    if (n > 0) {
      E.ring.visible = false;
      E.wait = 0.45;
      if (dd < 0.17) {
        E.ok++;
        sfx.punchHeavy();
        burst(E.x, 0.7, E.z, AV_COL, 26, 6, 0.06, 0.5, { up: 2 });
        ringFx(E.x, E.z, 1.2, AV_COL, 0.3);
        say(E, dd < 0.07 ? L(`PERFEITO! ${E.ok}/${AV_NEED}`, `PERFECT! ${E.ok}/${AV_NEED}`) : `${E.ok}/${AV_NEED}`, 'crit');
      } else wrongAns(E, E.r > AV_T ? L('CEDO DEMAIS', 'TOO EARLY') : L('TARDE DEMAIS', 'TOO LATE'));
    } else if (E.r < 0.25) {
      E.ring.visible = false;
      E.wait = 0.45;
      wrongAns(E, L('PASSOU', 'MISSED'));
    }
    setLight(E.hot.material, E.ok >= AV_NEED * 0.7 ? 0xffd23d : AV_COL, 1 + E.ok * 0.15);
    if (E.ok >= AV_NEED) {
      anvil.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('LÂMINA FORJADA!', 'BLADE FORGED!'), L(`${E.ok} marteladas`, `${E.ok} strikes`), E.x, E.z);
    } else if (E.miss >= TRIES) {
      anvil.dim(E);
      failed(E, L('O metal esfriou.', 'The metal cooled down.'));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na bigorna', 'reach the anvil') : `${E.ok}/${AV_NEED} 🔨 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    dropTarget(E);
    E.ring.visible = false;
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`um anel branco encolhe em volta da bigorna. Golpeie (ou encoste n)ela quando ele passar pelo anel dourado (ele fica verde nessa hora). ${AV_NEED} marteladas boas; cedo, tarde ou deixar passar conta um erro; ${TRIES} erros e acabou.`, `a white ring shrinks around the anvil. Hit (or touch) it when the ring crosses the gold one (it turns green right then). ${AV_NEED} good strikes; early, late or letting it pass is a mistake; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 148. Sua Sombra: um clone segue o seu caminho alguns segundos atrás. Pegue 10 orbes sem ele encostar em você
// ==================================================================
const SH_COL = 0xb04dff;
const SH_R = 3.4;
const SH_NEED = 10;
const SH_HZ = 30;
const SH_BUF = 128;
const shadowtrail = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, SH_R + 0.4);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(SH_COL, 0.9), 0, 0.03, 0, SH_R, 1, SH_R);
    put(g, mats().disc, flatMat(SH_COL, 0.06), 0, 0.02, 0, SH_R, 1, SH_R);
    const clone = new THREE.Group();
    const dark = flatMat(0x1a0a2a, 0.75);
    put(clone, cyl(), dark, 0, 0.6, 0, 0.3, 1.2, 0.3);
    put(clone, sphere(), dark, 0, 1.4, 0, 0.25, 0.25, 0.25);
    put(clone, box(0.3, 0.06, 0.05), lightMat(0xff3355, 2.4), 0, 1.45, 0.22);
    put(clone, mats().ring, lightMat(SH_COL, 1.6), 0, 0.04, 0, 0.45, 1, 0.45);
    clone.visible = false;
    g.add(clone);
    const orb = put(g, sphere(), glowMat(0x39ff88, 2.2), 0, 0.6, 0, 0.22, 0.22, 0.22);
    orb.visible = false;
    return { kind: 'shadowtrail', x: s.x, z: s.z, g, clone, orb, st: 'idle', ok: 0, miss: 0, bx: new Float32Array(SH_BUF), bz: new Float32Array(SH_BUF), w: 0, n: 0, acc: 0, ox: 0, oz: 0 };
  },
  orb(E) {
    const p = G.player;
    for (let t = 0; t < 20; t++) {
      const a = Math.random() * TAU;
      const r = Math.sqrt(Math.random()) * (SH_R - 0.6);
      E.ox = Math.cos(a) * r;
      E.oz = Math.sin(a) * r;
      if (Math.hypot(E.ox - (p.x - E.x), E.oz - (p.z - E.z)) > 1.6) break;
    }
    E.orb.position.set(E.ox, 0.6, E.oz);
    E.orb.visible = true;
  },
  restart(E) {
    E.w = 0;
    E.n = 0;
    E.acc = 0;
    E.clone.visible = false;
  },
  update(E, dt) {
    const p = G.player;
    if (E.st === 'idle') {
      if (!near(E, SH_R)) return;
      E.st = 'run';
      banner(L('SUA SOMBRA!', 'YOUR SHADOW!'), L('Um clone segue seus passos: pegue os orbes sem ser pego', 'A clone follows your steps: grab the orbs without being caught'));
      shadowtrail.restart(E);
      shadowtrail.orb(E);
      return;
    }
    if (!near(E, SH_R + 0.5)) return;
    const lx = p.x - E.x;
    const lz = p.z - E.z;
    E.acc += dt;
    while (E.acc >= 1 / SH_HZ) {
      E.acc -= 1 / SH_HZ;
      E.bx[E.w % SH_BUF] = lx;
      E.bz[E.w % SH_BUF] = lz;
      E.w++;
      E.n = Math.min(SH_BUF, E.n + 1);
    }
    const delay = Math.round(Math.max(1.4, 2.6 - E.ok * 0.12 - G.floor * 0.01) * SH_HZ);
    if (E.n > delay) {
      const k = (E.w - 1 - delay + SH_BUF * 4) % SH_BUF;
      const cx = E.bx[k];
      const cz = E.bz[k];
      E.clone.visible = true;
      E.clone.position.set(cx, 0, cz);
      if (Math.hypot(cx - lx, cz - lz) < 0.5) {
        E.miss++;
        eventHurt(0.03, E.x + cx, E.z + cz, 4);
        sfx.hurt();
        say(E, L(`A SOMBRA PEGOU! (${E.miss}/${TRIES})`, `SHADOW GOT YOU! (${E.miss}/${TRIES})`), 'hurt', cx, cz);
        shadowtrail.restart(E);
        if (E.miss >= TRIES) {
          shadowtrail.dim(E);
          failed(E, L('A sua sombra venceu.', 'Your shadow won.'));
          return;
        }
      }
    }
    E.orb.position.y = 0.6 + Math.sin(G.t * 4) * 0.1;
    if (Math.hypot(E.ox - lx, E.oz - lz) < 0.6) {
      E.ok++;
      sfx.orb ? sfx.orb() : sfx.coin();
      burst(E.x + E.ox, 0.6, E.z + E.oz, 0x39ff88, 16, 4, 0.06, 0.4, { up: 1 });
      say(E, `${E.ok}/${SH_NEED}`, 'crit', E.ox, E.oz);
      if (E.ok >= SH_NEED) {
        shadowtrail.dim(E);
        complete(E, 1.3 - E.miss * 0.05, L('MAIS RÁPIDO QUE A SOMBRA!', 'FASTER THAN YOUR SHADOW!'), L(`${E.ok} orbes`, `${E.ok} orbs`), E.x, E.z);
        return;
      }
      shadowtrail.orb(E);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('entre no círculo', 'enter the circle') : `${E.ok}/${SH_NEED} 🟢 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.clone.visible = false;
    E.orb.visible = false;
  },
  intro: () => L(`uma sombra repete o seu caminho alguns segundos atrás (e fica mais perto a cada orbe). Pegue ${SH_NEED} orbes verdes sem deixar ela encostar em você: não fique parado nem volte por onde passou. ${TRIES} toques e acabou.`, `a shadow walks your path a few seconds behind you (and gets closer with each orb). Grab ${SH_NEED} green orbs without letting it touch you: do not stand still or walk back over your own path. ${TRIES} touches and it is over.`),
});

// ==================================================================
// 149. Ciclone: a luz corre pelo anel de lâmpadas; golpeie o botão para parar na lâmpada dourada. 3 prêmios
// ==================================================================
const CY_COL = 0xff4df0;
const CY_N = 12;
const CY_R = 2;
const CY_NEED = 3;
const cyclone = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(CY_COL, 0.7), 0, 0.03, 0, CY_R + 0.45, 1, CY_R + 0.45);
    const lamps = [];
    for (let i = 0; i < CY_N; i++) {
      const a = (i / CY_N) * TAU - Math.PI / 2;
      const m = lightMat(0x2a2a3a, 1);
      put(g, sphere(), m, Math.cos(a) * CY_R, 0.35, Math.sin(a) * CY_R, 0.2, 0.2, 0.2);
      lamps.push(m);
    }
    put(g, cyl(), mats().metal, 0, 0.25, 0, 0.42, 0.5, 0.42);
    const btn = put(g, cyl(), lightMat(0xff3355, 2), 0, 0.55, 0, 0.32, 0.14, 0.32);
    const e = hitTarget(s.x, s.z, 0.45, 0.8, L('Botão', 'Button'));
    return { kind: 'cyclone', x: s.x, z: s.z, g, lamps, btn, e, hits: 0, st: 'idle', ok: 0, miss: 0, pos: 0, jk: 0, wait: 0, stop: -1 };
  },
  pickJack(E) {
    E.jk = (Math.floor(E.pos) + rint(4, CY_N - 2)) % CY_N;
  },
  paint(E, cur) {
    E.lamps.forEach((m, i) => setLight(m, i === cur ? 0xffffff : i === E.jk ? 0xffd23d : 0x2a2a3a, i === cur ? 2.6 : i === E.jk ? 1.8 : 1));
  },
  update(E, dt) {
    const n = hitsOn(E);
    if (E.st === 'idle') {
      if (!near(E, 3)) return;
      E.st = 'run';
      banner(L('CICLONE!', 'CYCLONE!'), L('Golpeie o botão quando a luz chegar no dourado', 'Hit the button when the light reaches the gold lamp'));
      cyclone.pickJack(E);
      return;
    }
    if (E.wait > 0) {
      E.wait -= dt;
      const blink = Math.floor(E.wait * 8) % 2 === 0;
      cyclone.paint(E, blink ? E.stop : -1);
      if (E.wait <= 0) cyclone.pickJack(E);
      return;
    }
    if (!near(E, 3.6)) return;
    E.pos = (E.pos + dt * Math.min(11, 6 + G.floor * 0.06)) % CY_N;
    const cur = Math.floor(E.pos);
    cyclone.paint(E, cur);
    if (!n) return;
    // distância da luz até o meio da lâmpada dourada (dá uma folguinha pelo tempo de reação)
    let dd = Math.abs(E.pos - (E.jk + 0.5));
    dd = Math.min(dd, CY_N - dd);
    E.stop = cur;
    E.wait = 1.3;
    E.btn.position.y = 0.45;
    setTimeout(() => (E.btn.position.y = 0.55), 150);
    if (dd < 0.75) {
      E.ok++;
      sfx.mythic ? sfx.mythic() : sfx.coin();
      burst(E.x, 1, E.z, 0xffd23d, 36, 7, 0.08, 0.7, { up: 2 });
      say(E, L(`PRÊMIO! ${E.ok}/${CY_NEED}`, `JACKPOT! ${E.ok}/${CY_NEED}`), 'crit');
      if (E.ok >= CY_NEED) {
        cyclone.dim(E);
        complete(E, 1.4 - E.miss * 0.05, L('SORTE GRANDE!', 'BIG WIN!'), L(`${E.ok} prêmios`, `${E.ok} jackpots`), E.x, E.z, { extra: E.miss === 0 });
      }
    } else if (dd < 1.7) {
      sfx.click();
      say(E, L('QUASE! (sem erro)', 'SO CLOSE! (no penalty)'), 'up');
    } else {
      wrongAns(E, L('LONGE', 'FAR OFF'));
      if (E.miss >= TRIES) {
        cyclone.dim(E);
        failed(E, L('O ciclone não parou no prêmio.', 'The cyclone never stopped on the prize.'));
      }
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no ciclone', 'reach the cyclone') : `${E.ok}/${CY_NEED} 🌀 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    dropTarget(E);
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`uma luz corre pelo anel de lâmpadas. Golpeie (ou encoste n)o botão do meio para pará-la na lâmpada dourada. Parar do lado não conta erro; mais longe conta. ${CY_NEED} prêmios; ${TRIES} erros e acabou.`, `a light races around the ring of lamps. Hit (or touch) the button in the middle to stop it on the gold lamp. Stopping right next to it is no penalty; further away is a mistake. ${CY_NEED} jackpots; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 150. Basquete: a cesta vai e volta lá em cima; fique numa placa para arremessar reto. Acerte o tempo! 5 cestas
// ==================================================================
const BS_COL = 0xff7a1a;
const BS_NEED = 5;
const BS_HZ = -2.7;
const BS_PZ = 2.0;
const BS_FLY = 0.9;
const BS_X = [-1.4, 0, 1.4];
const basket = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.2);
    if (!s) return null;
    const g = scrGroup(s);
    const hoop = new THREE.Group();
    put(hoop, box(1.1, 0.75, 0.06), lightMat(0xffffff, 0.8), 0, 2.1, -0.32);
    put(hoop, box(0.4, 0.3, 0.07), lightMat(BS_COL, 1.4), 0, 1.95, -0.3);
    const rim = put(hoop, new THREE.TorusGeometry(0.28, 0.03, 6, 20), lightMat(BS_COL, 2), 0, 1.7, 0);
    rim.rotation.x = Math.PI / 2;
    put(hoop, box(0.06, 1.7, 0.06), mats().metal, 0, 0.85, -0.38);
    hoop.position.set(0, 0, BS_HZ);
    g.add(hoop);
    put(g, box(3.8, 0.03, 0.06), lightMat(0xffffff, 0.5), 0, 0.03, BS_HZ);
    const plates = BS_X.map((x) => plate(g, x, BS_PZ, 1.1, 1.1, BS_COL, 0.8));
    const ball = put(g, sphere(), lightMat(BS_COL, 1.6), 0, 0.8, BS_PZ, 0.2, 0.2, 0.2);
    ball.visible = false;
    return { kind: 'basket', x: s.x, z: s.z, rot: true, g, hoop, plates, ball, st: 'idle', ok: 0, miss: 0, t: 0, hx: 0, shot: null };
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('BASQUETE!', 'BASKETBALL!'), L('Fique numa placa para arremessar reto para cima', 'Stand on a plate to shoot straight up'));
      return;
    }
    E.t += dt;
    const w = Math.min(1.9, 1.0 + G.floor * 0.012);
    E.hx = Math.sin(E.t * w) * 1.7;
    E.hoop.position.x = E.hx;
    const b = E.shot;
    if (b) {
      dwellHold(E, E.plates);
      b.t += dt;
      const k = Math.min(1, b.t / BS_FLY);
      if (!b.done) {
        E.ball.position.set(b.x, 0.8 + (1.7 - 0.8) * k + 2.2 * Math.sin(Math.PI * k), BS_PZ + (BS_HZ - BS_PZ) * k);
        if (k < 1) return;
        b.done = true;
        b.t = 0;
        b.in = Math.abs(E.hx - b.x) < 0.3;
        b.vx = b.in ? 0 : Math.sign(b.x - E.hx || 1) * 1.2;
        if (b.in) {
          E.ok++;
          sfx.coin();
          const wp = toW(E, E.hx, BS_HZ);
          burst(wp.x, 1.7, wp.z, BS_COL, 26, 5, 0.07, 0.6, { up: 1 });
          say(E, L(`CESTA! ${E.ok}/${BS_NEED}`, `SWISH! ${E.ok}/${BS_NEED}`), 'crit', E.hx, BS_HZ);
        } else wrongAns(E, L('NO ARO', 'RIM OUT'));
        return;
      }
      // depois do aro: cai (dentro da cesta ou quicando para fora)
      if (b.in) E.ball.position.set(E.hx, 1.7 - b.t * 3, BS_HZ);
      else E.ball.position.set(b.x + b.vx * b.t, Math.max(0.2, 1.7 + 2 * b.t - 6 * b.t * b.t), BS_HZ + b.t * 1.5);
      if (b.t < 0.55) return;
      E.ball.visible = false;
      E.shot = null;
      E.fired = false;
      E.dw = 0;
      if (E.ok >= BS_NEED) complete(E, 1.3 - E.miss * 0.05, L('CESTINHA!', 'TOP SCORER!'), L(`${E.ok} cestas`, `${E.ok} baskets`), E.x, E.z);
      else if (E.miss >= TRIES) failed(E, L('A bola não quis entrar.', 'The ball would not go in.'));
      return;
    }
    const k = dwell(E, E.plates, dt, 0.4);
    if (k < 0) return;
    E.shot = { x: BS_X[k], t: 0, done: false };
    E.ball.visible = true;
    sfx.spin();
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na quadra', 'reach the court') : `${E.ok}/${BS_NEED} 🏀 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.ball.visible = false;
  },
  intro: () => L(`a cesta vai e volta lá em cima. Fique parado numa das 3 placas para arremessar reto para cima: a bola leva quase 1 segundo para chegar, então arremesse um pouco antes de a cesta passar na frente. ${BS_NEED} cestas; ${TRIES} erros e acabou.`, `the hoop slides back and forth at the top. Stand still on one of the 3 plates to shoot straight up: the ball takes almost a second to get there, so shoot a little before the hoop passes in front. ${BS_NEED} baskets; ${TRIES} misses and it is over.`),
});

// ------------------------------------------------------------------
// Registro
// ------------------------------------------------------------------
export const NEW5_KIND = { odd, clock, fruit, dots, blackjack, lightsout, eggs, hockey, flag, dodge, stroop, sudoku, freeze, hopscotch, pool, breakout, conveyor, lumber, puck, plinko, multiples, diff, connect4, flood, queens, gears, anvil, shadowtrail, cyclone, basket };
export const NEW5_IDS = Object.keys(NEW5_KIND);
export const NEW5_INFO = {
  odd: { icon: '🔎', css: '#9ad7ff', name: L('Intruso', 'Odd One Out'), short: L('Intruso', 'Odd One') },
  clock: { icon: '🕰️', css: '#ffb347', name: L('Que Horas São?', 'What Time Is It?'), short: L('Relógio', 'Clock') },
  fruit: { icon: '🍉', css: '#ff6a3d', name: L('Fatie as Frutas', 'Fruit Slice'), short: L('Frutas', 'Fruit') },
  dots: { icon: '✏️', css: '#5affd2', name: L('Ligue os Pontos', 'Connect the Dots'), short: L('Pontos', 'Dots') },
  blackjack: { icon: '🃏', css: '#39ff88', name: L('Vinte-e-Um', 'Twenty-One'), short: L('21', '21') },
  lightsout: { icon: '💡', css: '#ffd23d', name: L('Apague as Luzes', 'Lights Out'), short: L('Luzes', 'Lights') },
  eggs: { icon: '🥚', css: '#fff0b3', name: L('Pegue os Ovos', 'Egg Catch'), short: L('Ovos', 'Eggs') },
  hockey: { icon: '🏒', css: '#3dc7ff', name: L('Hóquei de Mesa', 'Air Hockey'), short: L('Hóquei', 'Hockey') },
  flag: { icon: '🚩', css: '#39ff88', name: L('Pegue a Bandeira', 'Capture the Flag'), short: L('Bandeira', 'Flag') },
  dodge: { icon: '🏐', css: '#ff7a3d', name: L('Queimada', 'Dodgeball'), short: L('Queimada', 'Dodgeball') },
  stroop: { icon: '🎨', css: '#ff4df0', name: L('Cor da Palavra', 'Ink Color'), short: L('Cor', 'Ink') },
  sudoku: { icon: '🔢', css: '#9a7aff', name: L('Minissudoku', 'Mini Sudoku'), short: L('Sudoku', 'Sudoku') },
  freeze: { icon: '🧊', css: '#7ae8ff', name: L('Pega-Congela', 'Freeze Tag'), short: L('Congela', 'Freeze') },
  hopscotch: { icon: '🪨', css: '#ff9ad7', name: L('Amarelinha', 'Hopscotch'), short: L('Amarelinha', 'Hopscotch') },
  pool: { icon: '🎱', css: '#39ff88', name: L('Sinuca', 'Pool'), short: L('Sinuca', 'Pool') },
  breakout: { icon: '🧱', css: '#3dc7ff', name: L('Quebra-Blocos', 'Breakout'), short: L('Blocos', 'Bricks') },
  conveyor: { icon: '📦', css: '#ffa21a', name: L('Esteira', 'Conveyor Belt'), short: L('Esteira', 'Conveyor') },
  lumber: { icon: '🪓', css: '#8aff3d', name: L('Lenhador', 'Lumberjack'), short: L('Lenhador', 'Lumber') },
  puck: { icon: '🥌', css: '#7ae8ff', name: L('Disco no Gelo', 'Ice Puck'), short: L('Gelo', 'Ice') },
  plinko: { icon: '⚪', css: '#ff4df0', name: L('Plinko', 'Plinko'), short: L('Plinko', 'Plinko') },
  multiples: { icon: '✖️', css: '#5affd2', name: L('Caminho dos Múltiplos', 'Multiples Path'), short: L('Múltiplos', 'Multiples') },
  diff: { icon: '🔍', css: '#ffb347', name: L('Jogo dos Erros', 'Spot the Difference'), short: L('Diferenças', 'Differences') },
  connect4: { icon: '🔴', css: '#ff4df0', name: L('Lig 4', 'Four in a Row'), short: L('Lig 4', 'Four') },
  flood: { icon: '🌊', css: '#3d8bff', name: L('Inunde', 'Flood It'), short: L('Inunde', 'Flood') },
  queens: { icon: '♛', css: '#c77bff', name: L('Rainhas', 'Queens'), short: L('Rainhas', 'Queens') },
  gears: { icon: '⚙️', css: '#ffb347', name: L('Engrenagens', 'Gears'), short: L('Engrenagens', 'Gears') },
  anvil: { icon: '🔨', css: '#ff7a1a', name: L('Bigorna', 'Anvil'), short: L('Bigorna', 'Anvil') },
  shadowtrail: { icon: '👥', css: '#b04dff', name: L('Sua Sombra', 'Your Shadow'), short: L('Sombra', 'Shadow') },
  cyclone: { icon: '🌀', css: '#ff4df0', name: L('Ciclone', 'Cyclone'), short: L('Ciclone', 'Cyclone') },
  basket: { icon: '🏀', css: '#ff7a1a', name: L('Basquete', 'Basketball'), short: L('Basquete', 'Basket') },
};
