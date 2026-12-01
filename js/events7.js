// Eventos de andar, sétima leva (Plano 3, Fase E): Código Morse, Pratos Giratórios, Corrida de Caracóis,
// Alimente o Monstro, Empurra-Moedas, Cofre de Combinação, Pontos e Caixas, Reversi, Resta Um e Vagão de Carga.
// Mesmo contrato dos outros (setup/update/hud/save/load/intro), registrados em events.js (MAIN_EVENTS, EVENT_INFO, KIND).
// Só usam andar, ficar parado numa placa, encostar e atacar (teclado, controle e toque).
// Atenção: importa events.js, events3.js, events4.js e events6.js (circular): nada daqui roda no topo do módulo, só dentro das funções.
import * as THREE from 'three';
import { G, TILE } from './state.js';
import { L } from './i18n.js';
import { rr, ri } from './utils.js';
import { box } from './models.js';
import { burst, ringFx } from './fx.js';
import { sfx } from './audio.js';
import { banner } from './ui.js';
import { tileAt } from './dungeon.js';
import { mats, put, groupAt, lightMat, setLight, flatMat, near, findSpot, complete, failed, eventHurt, hitTarget, dropTarget } from './events.js';
import { tag, setTag, frame, bot, sphere } from './events3.js';
import { scrGroup, loc, toW, say, plate, plateAt, dwell, dwellHold, note, cyl, rint, rpick } from './events4.js';
import { mk, hitsNow, rightAns, wrongAns, follow, dwellRep, TRIES } from './events6.js';

// matriz de apoio para os InstancedMesh (moedas, discos): só THREE, pode ficar no topo
const DUMMY = new THREE.Object3D();
// placa "invisível" (só a área de pisar): o realce é uma peça só que acompanha a casa escolhida
const ghost = (x, z, w, h) => ({ x, z, w, h, fill: { opacity: 0 } });
// realce da casa em que o jogador está parado (progresso do dwell)
function hiCell(E, need) {
  const q = E.dk >= 0 ? E.plates[E.dk] : null;
  E.hi.visible = !!q;
  if (!q) return;
  E.hi.position.set(q.x, 0.07, q.z);
  E.hiMat.opacity = E.fired ? 0.1 : 0.12 + Math.min(1, E.dw / need) * 0.45;
}

// ==================================================================
// 161. Código Morse: a lâmpada mostra a palavra e o código da letra; transmita pisando na tecla (curto = ponto, longo = traço)
// ==================================================================
const MO_COL = 0xffd23d;
const MO_DASH = 0.45; // parado na tecla por mais que isso = traço
const MO_GAP = 1.1; // fora da tecla por isso = letra enviada
const MO_ROUNDS = 3;
const MORSE = { A: '.-', D: '-..', E: '.', G: '--.', I: '..', K: '-.-', M: '--', N: '-.', O: '---', R: '.-.', S: '...', T: '-', U: '..-', W: '.--' };
const moSym = (s) => s.replace(/\./g, '•').replace(/-/g, '—').split('').join(' ');
const MO_WORDS = () => L(['SOS', 'MAR', 'RIO', 'SOM', 'DIA', 'NADA', 'MATO', 'MODA'], ['SOS', 'RUN', 'SUN', 'MAN', 'DOG', 'WIND', 'MOON', 'GOOD']);
const morse = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.9);
    if (!s) return null;
    const g = scrGroup(s);
    frame(g, 1.8, 2.3, lightMat(MO_COL, 0.6));
    put(g, cyl(), mats().metal, 0, 0.6, -1.5, 0.1, 1.2, 0.1);
    const lamp = lightMat(0x333344, 0.5);
    put(g, sphere(), lamp, 0, 1.35, -1.5, 0.34, 0.34, 0.34);
    const word = tag(g, '', 0xffffff, 0, 2.75, -1.5, 0.9, 4);
    const code = tag(g, '', MO_COL, 0, 2.1, -1.5, 0.62, 5);
    const key = plate(g, 0, 1.0, 1.2, 1.2, MO_COL, 0.9);
    put(g, box(0.5, 0.12, 0.3), mats().dark, 0, 0.08, 1.0);
    const inpT = tag(g, '', 0x7ad7ff, 0, 0.85, 1.0, 0.6, 4);
    note(g, L('curto = •   longo = —', 'short = •   long = —'), 0xffffff, 0, 0.5, 2.05, 2.6, 1);
    return { kind: 'morse', x: s.x, z: s.z, rot: true, g, lamp, word, code, key, inpT, st: 'idle', miss: 0, ok: 0, round: 0, W: '', li: 0, buf: '', hold: 0, off: 0, on: false };
  },
  next(E) {
    const list = MO_WORDS().filter((w) => (E.round < MO_ROUNDS - 1 ? w.length === 3 : w.length === 4));
    let w = rpick(list);
    if (w === E.W) w = rpick(list);
    E.W = w;
    E.li = 0;
    E.buf = '';
    morse.show(E);
  },
  show(E) {
    const W = E.W;
    const li = E.li;
    const parts = [];
    if (li > 0) parts.push([W.slice(0, li), 0x39ff88]);
    if (W[li]) parts.push([W[li], MO_COL]);
    if (li + 1 < W.length) parts.push([W.slice(li + 1), 0xffffff]);
    setTag(E.word, parts.length ? parts : '', 0xffffff);
    setTag(E.code, W[li] ? `${W[li]} = ${moSym(MORSE[W[li]])}` : '', MO_COL);
    setTag(E.inpT, E.buf ? moSym(E.buf) : '…', 0x7ad7ff);
  },
  bad(E) {
    E.buf = '';
    E.off = 0;
    wrongAns(E, L('LETRA ERRADA', 'WRONG LETTER'));
    if (E.miss >= TRIES) {
      morse.dim(E);
      failed(E, L('A mensagem saiu embaralhada demais.', 'The message got too garbled.'));
      return;
    }
    morse.show(E);
  },
  letter(E) {
    if (E.buf !== MORSE[E.W[E.li]]) {
      morse.bad(E);
      return;
    }
    E.buf = '';
    E.off = 0;
    E.li++;
    sfx.coin();
    if (E.li < E.W.length) {
      morse.show(E);
      return;
    }
    E.round++;
    say(E, L('PALAVRA ENVIADA!', 'WORD SENT!'), 'crit', 0, -1.5);
    const w = toW(E, 0, -1.5);
    burst(w.x, 1.4, w.z, MO_COL, 22, 4, 0.07, 0.6, { up: 1.2 });
    if (E.round >= MO_ROUNDS) {
      morse.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('MENSAGEM ENVIADA!', 'MESSAGE SENT!'), L(`${E.miss} letras erradas`, `${E.miss} wrong letters`), E.x, E.z, { extra: E.miss === 0 });
      return;
    }
    morse.next(E);
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 2.8)) return;
      E.st = 'run';
      banner(L('CÓDIGO MORSE!', 'MORSE CODE!'), L('Curto e longo na tecla', 'Short and long on the key'));
      morse.next(E);
      return;
    }
    const on = plateAt(E, [E.key], 0.05) >= 0;
    if (on) {
      if (!E.on) sfx.seq(5);
      E.hold += dt;
      E.off = 0;
      setLight(E.lamp, E.hold >= MO_DASH ? 0xff9a3d : MO_COL, 2.8);
      setLight(E.key.ring, E.hold >= MO_DASH ? 0xff9a3d : MO_COL, 1.6);
    } else {
      if (E.on) {
        // soltou a tecla: ponto ou traço
        E.buf += E.hold >= MO_DASH ? '-' : '.';
        E.hold = 0;
        sfx.click();
        morse.show(E);
        if (E.buf.length > MORSE[E.W[E.li]].length) morse.bad(E);
      }
      setLight(E.lamp, 0x333344, 0.5);
      setLight(E.key.ring, MO_COL, 0.9);
      if (E.buf && E.st === 'run') {
        E.off += dt;
        if (E.off >= MO_GAP) morse.letter(E);
      }
    }
    E.on = on;
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na tecla', 'reach the key') : `${E.round}/${MO_ROUNDS} ${L('palavras', 'words')} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.word.visible = false;
    E.code.visible = false;
    E.inpT.visible = false;
    setLight(E.lamp, 0x333344, 0.5);
  },
  intro: () => L(`em cima da lâmpada aparece a palavra e o código da letra da vez (• curto, — longo). Pise na tecla e saia: ficar menos de meio segundo é um ponto, mais que isso é um traço (a lâmpada fica laranja). Terminou a letra? Fique fora da tecla 1 segundo para enviar. ${MO_ROUNDS} palavras; ${TRIES} letras erradas e acabou.`, `above the lamp you see the word and the code of the current letter (• short, — long). Step on the key and off: under half a second is a dot, longer is a dash (the lamp turns orange). Letter done? Stay off the key for 1 second to send it. ${MO_ROUNDS} words; ${TRIES} wrong letters and it is over.`),
});

// ==================================================================
// 162. Pratos Giratórios: pratos girando em varetas perdem velocidade; encoste ou bata na vareta antes de cair
// ==================================================================
const SP_COL = 0xff4df0;
const SP_TIME = 40;
const spinplates = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.0);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(SP_COL, 0.7), 0, 0.03, 0, 3.0, 1, 3.0);
    const n = floor >= 12 ? 6 : 5;
    const poles = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + 0.4;
      const x = Math.cos(a) * 2.1;
      const z = Math.sin(a) * 2.1;
      put(g, cyl(), mats().metal, x, 0.8, z, 0.05, 1.6, 0.05);
      put(g, mats().ring, lightMat(0x7ad7ff, 0.8), x, 0.04, z, 0.42, 1, 0.42);
      const pg = new THREE.Group();
      pg.position.set(x, 1.65, z);
      g.add(pg);
      const mat = lightMat(0x39ff88, 1.6);
      put(pg, cyl(), mat, 0, 0, 0, 0.5, 0.05, 0.5);
      put(pg, box(0.16, 0.07, 0.16), mats().dark, 0.3, 0.02, 0);
      const e = hitTarget(s.x + x, s.z + z, 0.35, 1.8, L('Vareta', 'Pole'));
      poles.push({ x, z, pg, mat, e, hits: 0, s: 1, T: 8, rot: 0, fall: 0 });
    }
    const clock = tag(g, '', 0xffffff, 0, 2.6, 0, 0.8, 3);
    return { kind: 'plates', x: s.x, z: s.z, rot: false, g, poles, clock, st: 'idle', miss: 0, ok: 0, t: 0 };
  },
  respin(q) {
    q.s = 1;
    q.T = (G.floor >= 15 ? 5.5 : 7) + Math.random() * 2.5;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.2)) return;
      E.st = 'run';
      banner(L('PRATOS GIRATÓRIOS!', 'SPINNING PLATES!'), L('Encoste ou bata na vareta antes do prato cair', 'Touch or hit a pole before its plate falls'));
      E.poles.forEach((q, k) => {
        spinplates.respin(q);
        q.s = 1 - k * 0.11;
        hitsNow(q);
      });
      return;
    }
    E.t += dt;
    setTag(E.clock, `${Math.max(0, Math.ceil(SP_TIME - E.t))}s`, E.t > SP_TIME - 5 ? 0x39ff88 : 0xffffff);
    for (const q of E.poles) {
      const hit = hitsNow(q);
      if (q.fall > 0) {
        // caindo: desce e o robô de reserva põe outro prato
        q.fall += dt;
        q.pg.position.y = Math.max(0.12, 1.65 - q.fall * q.fall * 9);
        if (q.fall > 1.6) {
          q.fall = 0;
          spinplates.respin(q);
          q.pg.position.y = 1.65;
          q.pg.rotation.set(0, 0, 0);
        }
        continue;
      }
      if (hit > 0) {
        if (q.s < 0.6) sfx.spin();
        else sfx.click();
        spinplates.respin(q);
        burst(E.x + q.x, 1.7, E.z + q.z, 0x39ff88, 8, 3, 0.05, 0.4, { up: 0.6 });
      }
      q.s -= dt / q.T;
      q.rot += (0.25 + q.s) * 14 * dt;
      const wob = (1 - q.s) * (1 - q.s) * 0.55;
      q.pg.rotation.set(Math.sin(E.t * 5 + q.x) * wob, q.rot, Math.cos(E.t * 5 + q.x) * wob);
      const col = q.s > 0.5 ? 0x39ff88 : q.s > 0.25 ? 0xffd23d : Math.floor(E.t * 8) % 2 ? 0xff3355 : 0x661122;
      setLight(q.mat, col, 1.6);
      if (q.s <= 0) {
        q.fall = 0.001;
        burst(E.x + q.x, 0.6, E.z + q.z, 0xff3355, 18, 4, 0.07, 0.5, { up: 1 });
        sfx.shatter();
        wrongAns(E, L('CAIU!', 'DROPPED!'));
        if (E.miss >= TRIES) {
          spinplates.dim(E);
          failed(E, L('Pratos quebrados demais.', 'Too many broken plates.'));
          return;
        }
      }
    }
    if (E.t >= SP_TIME) {
      spinplates.dim(E);
      complete(E, 1.3 - E.miss * 0.05, E.miss ? L('FIM DO SHOW!', 'SHOW IS OVER!') : L('SHOW PERFEITO!', 'PERFECT SHOW!'), L(`${E.miss} pratos caíram`, `${E.miss} plates dropped`), E.x, E.z, { extra: E.miss === 0 });
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nas varetas', 'reach the poles') : `${Math.max(0, Math.ceil(SP_TIME - E.t))}s · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.clock.visible = false;
    for (const q of E.poles) {
      setLight(q.mat, 0x556677, 0.8);
      q.pg.rotation.set(0, q.rot, 0);
      dropTarget(q);
    }
  },
  intro: () => L(`cada vareta tem um prato girando que vai perdendo velocidade: começa a balançar e passa de verde para amarelo e vermelho. Encoste ou bata na vareta para girar de novo. Aguente ${SP_TIME} segundos; ${TRIES} pratos no chão e acabou.`, `each pole holds a spinning plate that keeps slowing down: it starts to wobble and goes from green to yellow to red. Touch or hit the pole to spin it again. Last ${SP_TIME} seconds; ${TRIES} plates on the floor and it is over.`),
});

// ==================================================================
// 163. Corrida de Caracóis: aposte num caracol e tire as barreiras da pista dele (as dos outros somem sozinhas, devagar)
// ==================================================================
const SN_COL = 0x7aff5a;
const SN_HUE = [0xff3355, 0x3dc7ff, 0xffd23d, 0xff4df0];
const SN_LEN = 2.6; // meia pista (x local)
const SN_LANE = [-1.2, -0.4, 0.4, 1.2];
const SN_V = 0.42;
const SN_WAIT = 2.0; // quanto tempo os outros caracóis ficam presos na barreira
const SN_WIN = 2;
const snails = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.7);
    if (!s) return null;
    const g = scrGroup(s);
    frame(g, SN_LEN + 0.4, 1.6, lightMat(SN_COL, 0.6));
    put(g, box(0.14, 0.05, 3.2), lightMat(0xffffff, 1.3), SN_LEN, 0.05, 0);
    for (const z of [-0.8, 0, 0.8]) put(g, box(SN_LEN * 2 + 0.7, 0.03, 0.04), lightMat(SN_COL, 0.3), 0, 0.03, z);
    const slime = new THREE.MeshLambertMaterial({ color: 0xc8e6a0 });
    const list = SN_LANE.map((z, k) => {
      const m = new THREE.Group();
      put(m, sphere(), lightMat(SN_HUE[k], 1.3), -0.05, 0.3, 0, 0.26, 0.26, 0.2);
      put(m, box(0.56, 0.12, 0.2), slime, 0.05, 0.07, 0);
      put(m, box(0.04, 0.22, 0.04), mats().dark, 0.28, 0.22, 0.05);
      put(m, box(0.04, 0.22, 0.04), mats().dark, 0.28, 0.22, -0.05);
      m.position.set(-SN_LEN, 0, z);
      g.add(m);
      tag(g, String(k + 1), SN_HUE[k], -SN_LEN - 0.5, 0.45, z, 0.5);
      return { m, z, x: -SN_LEN, v: SN_V, vt: 0, ob: null };
    });
    const obs = SN_LANE.map((z) => {
      const o = new THREE.Group();
      put(o, mats().oct, lightMat(0xff9a3d, 1.2), 0, 0.28, 0, 0.24, 0.28, 0.24);
      put(o, box(0.5, 0.06, 0.08), lightMat(0xffffff, 1), 0, 0.1, 0);
      o.position.set(0, 0, z);
      o.visible = false;
      g.add(o);
      return o;
    });
    const bets = SN_LANE.map((z, k) => {
      const x = (k - 1.5) * 1.3;
      const q = plate(g, x, 2.2, 1.1, 0.8, SN_HUE[k], 0.8);
      tag(g, `🐌${k + 1}`, SN_HUE[k], x, 0.6, 2.2, 0.55, 1.6);
      return q;
    });
    const sign = tag(g, '', 0xffffff, 0, 1.5, -2.1, 0.8, 4);
    const park = toW({ x: s.x, z: s.z, rot: true }, 0, -1.9);
    const e = hitTarget(park.x, park.z, 0.34, 0.7, L('Barreira', 'Barrier'));
    return { kind: 'snails', x: s.x, z: s.z, rot: true, g, snails: list, obs, bets, sign, e, hits: 0, st: 'idle', phase: 'bet', mine: -1, race: 0, wins: 0, losses: 0, t: 0, ot: 0, miss: 0 };
  },
  reset(E) {
    E.snails.forEach((q, k) => {
      q.x = -SN_LEN;
      q.m.position.x = q.x;
      q.ob = null;
      q.vt = 0;
      E.obs[k].visible = false;
    });
    follow(E, 0, -1.9);
  },
  drop(E) {
    // 40% na pista do seu caracol, senão num rival (sem barreira e longe da chegada): os rivais perdem tempo esperando,
    // e o seu só não perde se você correr para tirar a barreira
    const rivals = [0, 1, 2, 3].filter((k) => k !== E.mine).sort(() => Math.random() - 0.5);
    const order = Math.random() < 0.4 ? [E.mine, ...rivals] : rivals;
    for (const k of order) {
      const q = E.snails[k];
      if (q.ob || q.x > SN_LEN - 1.4) continue;
      const x = Math.min(SN_LEN - 0.4, q.x + 0.9 + Math.random() * 0.6);
      q.ob = { x, t: SN_WAIT };
      E.obs[k].position.x = x;
      E.obs[k].visible = true;
      if (k === E.mine) {
        follow(E, x, q.z);
        hitsNow(E);
        sfx.telegraph();
      }
      return;
    }
  },
  clear(E, k, byPlayer) {
    const q = E.snails[k];
    if (!q.ob) return;
    const w = toW(E, q.ob.x, q.z);
    burst(w.x, 0.4, w.z, byPlayer ? 0x39ff88 : 0xff9a3d, byPlayer ? 14 : 6, 3, 0.06, 0.4, { up: 0.8 });
    if (byPlayer) sfx.punch();
    q.ob = null;
    E.obs[k].visible = false;
    if (k === E.mine) follow(E, 0, -1.9);
  },
  finish(E, k) {
    E.race++;
    for (let i = 0; i < 4; i++) snails.clear(E, i, false);
    const w = toW(E, SN_LEN, E.snails[k].z);
    burst(w.x, 0.8, w.z, SN_HUE[k], 24, 4, 0.07, 0.6, { up: 1.2 });
    if (k === E.mine) {
      E.wins++;
      sfx.coin();
      say(E, L('SEU CARACOL GANHOU!', 'YOUR SNAIL WON!'), 'crit');
    } else {
      E.losses++;
      E.miss = E.losses;
      sfx.deny();
      say(E, L(`GANHOU O ${k + 1}`, `SNAIL ${k + 1} WON`), 'hurt');
    }
    if (E.wins >= SN_WIN) {
      snails.dim(E);
      complete(E, 1.2 + (E.losses ? 0 : 0.2), L('CAMPEÃO DAS LESMAS!', 'SNAIL CHAMPION!'), L(`${E.wins} vitórias em ${E.race} corridas`, `${E.wins} wins in ${E.race} races`), E.x, E.z, { extra: E.losses === 0 });
      return;
    }
    if (E.losses >= SN_WIN) {
      snails.dim(E);
      failed(E, L('Seu caracol perdeu duas corridas.', 'Your snail lost two races.'));
      return;
    }
    E.phase = 'end';
    E.t = 2.4;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.8)) return;
      E.st = 'run';
      banner(L('CORRIDA DE CARACÓIS!', 'SNAIL RACE!'), L('Aposte e tire as barreiras da pista dele', 'Bet and clear the barriers in its lane'));
      setTag(E.sign, L('APOSTE: PISE NUM NÚMERO', 'BET: STAND ON A NUMBER'), 0xffffff);
      return;
    }
    const hit = hitsNow(E);
    if (E.phase === 'bet') {
      const k = dwell(E, E.bets, dt, 0.5);
      if (k < 0) return;
      E.mine = k;
      sfx.coin();
      E.bets.forEach((q, i) => setLight(q.ring, SN_HUE[i], i === k ? 2 : 0.3));
      snails.reset(E);
      E.phase = 'count';
      E.t = 2.4;
      return;
    }
    dwellHold(E, E.bets);
    if (E.phase === 'end') {
      E.t -= dt;
      if (E.t <= 0) {
        snails.reset(E);
        E.bets.forEach((q, i) => setLight(q.ring, SN_HUE[i], 0.8));
        setTag(E.sign, L('APOSTE: PISE NUM NÚMERO', 'BET: STAND ON A NUMBER'), 0xffffff);
        E.phase = 'bet';
      }
      return;
    }
    if (E.phase === 'count') {
      E.t -= dt;
      const n = Math.ceil(E.t - 0.4);
      setTag(E.sign, n > 0 ? `🐌${E.mine + 1} · ${n}` : L('JÁ!', 'GO!'), n > 0 ? 0xffd23d : 0x39ff88);
      if (E.t <= 0) {
        E.phase = 'race';
        E.ot = 1.0;
        sfx.alarm();
      }
      return;
    }
    // corrida
    E.ot -= dt;
    if (E.ot <= 0) {
      E.ot = 1.2 + Math.random() * 0.6;
      snails.drop(E);
    }
    const me = E.snails[E.mine];
    if (hit > 0 && me.ob) snails.clear(E, E.mine, true);
    for (let k = 0; k < 4; k++) {
      const q = E.snails[k];
      q.vt -= dt;
      if (q.vt <= 0) {
        q.vt = 1.2;
        q.v = SN_V * (0.85 + Math.random() * 0.3);
      }
      if (q.ob && q.x >= q.ob.x - 0.38) {
        // parado na barreira: os outros caracóis esperam ela sumir
        q.m.position.y = Math.abs(Math.sin(E.t * 12 + k)) * 0.04;
        if (k !== E.mine) {
          q.ob.t -= dt;
          if (q.ob.t <= 0) snails.clear(E, k, false);
        }
        continue;
      }
      q.x += q.v * dt;
      q.m.position.x = q.x;
      q.m.position.y = 0;
      if (q.x >= SN_LEN) {
        snails.finish(E, k);
        return;
      }
    }
    E.t += dt;
    setTag(E.sign, me.ob ? L(`TIRE A BARREIRA DO ${E.mine + 1}!`, `CLEAR LANE ${E.mine + 1}!`) : `🐌${E.mine + 1}`, me.ob ? 0xff9a3d : SN_HUE[E.mine]);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na pista', 'reach the track') : `🏁 ${E.wins}/${SN_WIN} · ${E.losses}/${SN_WIN} ✖${E.mine >= 0 && E.phase !== 'bet' ? ` · 🐌${E.mine + 1}` : ''}`),
  dim(E) {
    E.sign.visible = false;
    E.obs.forEach((o) => (o.visible = false));
    dropTarget(E);
  },
  intro: () => L(`pise no número de um caracol para apostar nele. Na corrida aparecem barreiras laranja nas pistas: as dos outros somem sozinhas depois de um tempo, mas a do seu caracol só sai se você bater nela (ou encostar). Ganhe ${SN_WIN} corridas; perdeu ${SN_WIN}, acabou.`, `stand on a snail's number to bet on it. During the race orange barriers show up in the lanes: the other snails' ones vanish after a while, but your snail's only go away if you hit (or touch) them. Win ${SN_WIN} races; lose ${SN_WIN} and it is over.`),
});

// ==================================================================
// 164. Alimente o Monstro: ele pede uma fruta (balão); pegue a certa no chão e leve até a boca antes da fome acabar
// ==================================================================
const FE_COL = 0xb06bff;
const FE_NEED = 8;
const FE_FRUIT = [
  ['🍎', 0xff3355],
  ['🍌', 0xffd23d],
  ['🍇', 0xb06bff],
  ['🍉', 0x39ff88],
  ['🍊', 0xff9a3d],
];
const FE_SPOTS = [
  [-2.1, 0.3],
  [0, 0.7],
  [2.1, 0.3],
  [-1.8, 2.2],
  [0, 2.5],
  [1.8, 2.2],
];
const feed = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.5);
    if (!s) return null;
    const g = scrGroup(s);
    frame(g, 2.5, 2.9, lightMat(FE_COL, 0.5));
    const mon = new THREE.Group();
    mon.position.set(0, 0, -2.3);
    g.add(mon);
    put(mon, box(1.7, 1.3, 1.0), lightMat(FE_COL, 0.9), 0, 0.75, 0);
    const mouth = put(mon, box(1.1, 0.34, 0.08), mats().dark, 0, 0.52, 0.52);
    for (const x of [-0.4, 0.4]) {
      put(mon, sphere(), lightMat(0xffffff, 1.6), x, 1.12, 0.5, 0.18, 0.18, 0.08);
      put(mon, sphere(), mats().dark, x, 1.1, 0.57, 0.08, 0.08, 0.04);
      put(mon, mats().cone, lightMat(0xffd23d, 1.2), x * 1.5, 1.55, 0, 1.2, 1.2, 1.2).rotation.x = -Math.PI / 2;
    }
    const wish = tag(g, '', 0xffffff, 0, 2.75, -2.3, 1.1);
    const bar = tag(g, '', 0xffffff, 0, 2.15, -2.3, 0.5, 4);
    const mouthP = plate(g, 0, -1.2, 1.8, 0.9, 0xffd23d, 0.9);
    const spots = FE_SPOTS.map(([x, z]) => {
      const mat = lightMat(0xffffff, 1.2);
      const m = put(g, sphere(), mat, x, 0.28, z, 0.25, 0.25, 0.25);
      const t = tag(g, '', 0xffffff, x, 0.95, z, 0.7);
      put(g, mats().ring, lightMat(FE_COL, 0.5), x, 0.03, z, 0.45, 1, 0.45);
      return { x, z, m, mat, t, f: -1, rt: 0 };
    });
    const carry = tag(g, '', 0xffffff, 0, 2.2, 0, 0.75);
    carry.visible = false;
    return { kind: 'feed', x: s.x, z: s.z, rot: true, g, mouth, wish, bar, mouthP, spots, carry, st: 'idle', miss: 0, ok: 0, want: 0, hold: -1, hT: 0, last: null, chew: 0 };
  },
  nk: () => (G.floor >= 12 ? 5 : 4),
  paint(q) {
    q.m.visible = q.f >= 0;
    setTag(q.t, q.f >= 0 ? FE_FRUIT[q.f][0] : '', 0xffffff);
    if (q.f >= 0) setLight(q.mat, FE_FRUIT[q.f][1], 1.2);
  },
  wishNew(E) {
    const have = new Set(E.spots.filter((q) => q.f >= 0).map((q) => q.f));
    if (E.hold >= 0) have.add(E.hold);
    let list = [...have].filter((f) => f !== E.want);
    if (!list.length) list = [...have];
    if (!list.length) list = [0];
    E.want = rpick(list);
    E.hT = G.floor >= 15 ? 12 : 15;
    E.T = E.hT;
    setTag(E.wish, FE_FRUIT[E.want][0], 0xffffff);
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('ALIMENTE O MONSTRO!', 'FEED THE MONSTER!'), L('Leve a fruta que ele pede até a boca', 'Bring the fruit it wants to its mouth'));
      const nk = feed.nk();
      const kinds = [];
      for (let k = 0; k < E.spots.length; k++) kinds.push(k < nk ? k : rint(0, nk - 1));
      for (let i = kinds.length - 1; i > 0; i--) {
        const j = rint(0, i);
        [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
      }
      E.spots.forEach((q, k) => {
        q.f = kinds[k];
        feed.paint(q);
      });
      feed.wishNew(E);
      return;
    }
    const [lx, lz] = loc(E);
    // pegar ou trocar a fruta do chão (precisa sair de perto para trocar de novo na mesma)
    for (const q of E.spots) {
      const d = Math.hypot(lx - q.x, lz - q.z);
      if (d > 0.8) {
        if (E.last === q) E.last = null;
        continue;
      }
      if (d < 0.5 && q.f >= 0 && E.last !== q) {
        const had = E.hold;
        E.hold = q.f;
        q.f = had;
        if (q.f < 0) q.rt = 2.5;
        E.last = q;
        sfx.pickup();
        feed.paint(q);
      }
    }
    for (const q of E.spots) {
      if (q.f >= 0) continue;
      q.rt -= dt;
      if (q.rt <= 0) {
        q.f = rint(0, feed.nk() - 1);
        feed.paint(q);
      }
    }
    E.carry.visible = E.hold >= 0;
    if (E.hold >= 0) {
      E.carry.position.set(lx, 2.2, lz);
      setTag(E.carry, FE_FRUIT[E.hold][0], 0xffffff);
    }
    // mastigando
    if (E.chew > 0) {
      E.chew -= dt;
      E.mouth.scale.y = 1 + Math.abs(Math.sin(E.chew * 18)) * 1.6;
    } else E.mouth.scale.y = 1;
    // entrega na boca
    if (E.hold >= 0 && plateAt(E, [E.mouthP], 0.1) >= 0) {
      const w = toW(E, 0, -1.6);
      if (E.hold === E.want) {
        rightAns(E, L('NHAM!', 'YUM!'));
        E.chew = 0.8;
        burst(w.x, 1.2, w.z, FE_FRUIT[E.hold][1], 18, 4, 0.07, 0.5, { up: 1 });
        E.hold = -1;
        if (E.ok >= FE_NEED) {
          feed.dim(E);
          complete(E, 1.3 - E.miss * 0.05, L('MONSTRO SATISFEITO!', 'MONSTER IS FULL!'), L(`${E.miss} erros`, `${E.miss} mistakes`), E.x, E.z, { extra: E.miss === 0 });
          return;
        }
        feed.wishNew(E);
      } else {
        E.hold = -1;
        burst(w.x, 1, w.z, 0x8a5a2a, 14, 4, 0.06, 0.5, { up: 1 });
        wrongAns(E, L('ECA!', 'YUCK!'));
        if (E.miss >= TRIES) {
          feed.dim(E);
          failed(E, L('O monstro cansou de comida errada.', 'The monster got fed up with the wrong food.'));
          return;
        }
      }
    }
    // fome
    E.hT -= dt;
    const n = Math.max(0, Math.ceil((E.hT / E.T) * 6));
    setTag(E.bar, '▮'.repeat(n) + '▯'.repeat(6 - n), n > 3 ? 0x39ff88 : n > 1 ? 0xffd23d : 0xff3355);
    if (E.hT <= 0) {
      wrongAns(E, L('COM FOME!', 'HUNGRY!'));
      if (E.miss >= TRIES) {
        feed.dim(E);
        failed(E, L('O monstro ficou com fome demais.', 'The monster got too hungry.'));
        return;
      }
      feed.wishNew(E);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no monstro', 'reach the monster') : `${E.ok}/${FE_NEED} 🍽️ · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.wish.visible = false;
    E.bar.visible = false;
    E.carry.visible = false;
    for (const q of E.spots) {
      q.t.visible = false;
      q.m.visible = false;
    }
  },
  intro: () => L(`o balão em cima do monstro mostra a fruta que ele quer. Passe por cima de uma fruta para pegá-la (passar em outra troca) e pise na placa amarela da boca para dar a ele. Fruta errada ou fome acabando (a barra) contam erro. ${FE_NEED} frutas certas; ${TRIES} erros e acabou.`, `the bubble above the monster shows the fruit it wants. Walk over a fruit to pick it up (walking over another one swaps) and step on the yellow mouth plate to feed it. The wrong fruit or letting the hunger bar run out counts as a mistake. ${FE_NEED} right fruits; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 165. Empurra-Moedas: solte moedas na mesa do fliperama; o empurrador derruba as da frente (dourada vale 3)
// ==================================================================
const PU_COL = 0xffd23d;
const PU_HX = 1.6; // meia largura da mesa
const PU_FRONT = 1.5; // borda de onde as moedas caem (z local, embaixo na tela)
const PU_BACK = -2.6;
const PU_R = 0.2;
const PU_COINS = 18;
const PU_NEED = 12;
const PU_MAX = 80;
const puFront = (t) => -2.05 + 0.9 * (0.5 - 0.5 * Math.cos(t * 1.7)); // frente do empurrador
const pusher = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.7);
    if (!s) return null;
    const g = scrGroup(s);
    const len = PU_FRONT - PU_BACK;
    const mid = (PU_FRONT + PU_BACK) / 2;
    put(g, box(PU_HX * 2, 0.06, len), mats().plateOff, 0, 0.02, mid);
    for (const x of [-1, 1]) put(g, box(0.1, 0.32, len), lightMat(PU_COL, 0.8), x * (PU_HX + 0.05), 0.16, mid);
    put(g, box(PU_HX * 2, 0.04, 0.08), lightMat(0x39ff88, 1.4), 0, 0.06, PU_FRONT);
    const pg = new THREE.Group();
    put(pg, box(PU_HX * 2 - 0.04, 0.34, 0.7), mats().metal, 0, 0.2, -0.35);
    put(pg, box(PU_HX * 2 - 0.04, 0.05, 0.05), lightMat(PU_COL, 1.4), 0, 0.39, -0.02);
    g.add(pg);
    const im = new THREE.InstancedMesh(cyl(), new THREE.MeshBasicMaterial({ color: 0xffffff }), PU_MAX);
    im.setColorAt(0, new THREE.Color(0xffffff)); // já nasce com cor por instância (o shader certo desde o começo)
    im.count = 0;
    im.frustumCulled = false;
    g.add(im);
    const plates = [-1.05, 0, 1.05].map((x) => {
      const q = plate(g, x, -3.25, 0.95, 0.85, PU_COL, 0.8);
      tag(g, '⬇', PU_COL, x, 0.55, -3.25, 0.55);
      return q;
    });
    const left = tag(g, '', 0xffffff, 0, 1.25, -2.3, 0.6, 3);
    const silver = new THREE.Color(0x8a9ab0);
    const gold = new THREE.Color(0xffd23d).multiplyScalar(1.4);
    return { kind: 'pusher', x: s.x, z: s.z, rot: true, g, pg, im, plates, left, silver, gold, coins: [], fall: [], st: 'idle', miss: 0, ok: 0, score: 0, n: PU_COINS, t: 0, endT: 0 };
  },
  fill(E) {
    // mesa quase cheia: 8 fileiras de 7 com poucos buracos, umas douradas na frente (ajustado numa simulação: 16 a 25 pontos com 18 moedas)
    E.coins.length = 0;
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 7; i++) {
        if (Math.random() < 0.05) continue;
        E.coins.push({ x: (i - 3) * 0.41 + (Math.random() - 0.5) * 0.06, z: -1.4 + j * 0.4 + (Math.random() - 0.5) * 0.05, gold: false });
      }
    const front = E.coins.filter((c) => c.z > 0);
    for (let k = 0; k < 6 && front.length; k++) front.splice(rint(0, front.length - 1), 1)[0].gold = true;
  },
  step(E, dt) {
    E.t += dt;
    const f = puFront(E.t);
    E.pg.position.z = f;
    const C = E.coins;
    const D = PU_R * 2 * 0.97;
    for (let it = 0; it < 4; it++) {
      for (let a = 0; a < C.length; a++) {
        const p = C[a];
        if (p.z < f + PU_R) p.z = f + PU_R;
        if (p.x < -PU_HX + PU_R) p.x = -PU_HX + PU_R;
        else if (p.x > PU_HX - PU_R) p.x = PU_HX - PU_R;
        for (let b = a + 1; b < C.length; b++) {
          const q = C[b];
          const dx = q.x - p.x;
          const dz = q.z - p.z;
          const d2 = dx * dx + dz * dz;
          if (d2 >= D * D) continue;
          if (d2 < 1e-6) {
            q.x += 0.01;
            continue;
          }
          const d = Math.sqrt(d2);
          const push = (D - d) / 2;
          p.x -= (dx / d) * push;
          p.z -= (dz / d) * push;
          q.x += (dx / d) * push;
          q.z += (dz / d) * push;
        }
      }
    }
    // caíram pela frente
    for (let a = C.length - 1; a >= 0; a--) {
      const c = C[a];
      if (c.z <= PU_FRONT) continue;
      C.splice(a, 1);
      const v = c.gold ? 3 : 1;
      E.score += v;
      E.fall.push({ x: c.x, z: c.z, y: 0.06, vy: 0, gold: c.gold, t: 0.6 });
      sfx.coin();
      if (c.gold) say(E, '+3', 'crit', c.x, PU_FRONT);
    }
    for (let a = E.fall.length - 1; a >= 0; a--) {
      const c = E.fall[a];
      c.t -= dt;
      c.vy -= 9 * dt;
      c.y += c.vy * dt;
      c.z += 0.8 * dt;
      if (c.t <= 0) E.fall.splice(a, 1);
    }
    pusher.draw(E);
  },
  draw(E) {
    const im = E.im;
    let n = 0;
    const put1 = (c, y) => {
      if (n >= PU_MAX) return;
      DUMMY.position.set(c.x, y, c.z);
      DUMMY.scale.set(PU_R * 0.95, 0.05, PU_R * 0.95);
      DUMMY.updateMatrix();
      im.setMatrixAt(n, DUMMY.matrix);
      im.setColorAt(n, c.gold ? E.gold : E.silver);
      n++;
    };
    for (const c of E.coins) put1(c, 0.08);
    for (const c of E.fall) put1(c, c.y);
    im.count = n;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('EMPURRA-MOEDAS!', 'COIN PUSHER!'), L('Pise nas setas para soltar moedas', 'Stand on the arrows to drop coins'));
      pusher.fill(E);
      return;
    }
    pusher.step(E, dt);
    setTag(E.left, `🪙 ${E.n}`, E.n > 3 ? 0xffffff : 0xff9a3d);
    if (E.n > 0) {
      const k = dwellRep(E, E.plates, dt, 0.35, 0.7);
      if (k >= 0) {
        E.n--;
        sfx.click();
        E.coins.push({ x: E.plates[k].x + (Math.random() - 0.5) * 0.2, z: puFront(E.t) + PU_R + 0.02, gold: false });
      }
    } else dwellHold(E, E.plates);
    if (E.score >= PU_NEED) {
      pusher.dim(E);
      complete(E, 1.25 + (E.n >= 3 ? 0.15 : 0), L('JACKPOT!', 'JACKPOT!'), L(`${E.score} pontos, ${E.n} moedas sobrando`, `${E.score} points, ${E.n} coins left`), E.x, E.z, { extra: E.n >= 3 });
      return;
    }
    if (E.n === 0) {
      E.endT += dt;
      if (E.endT > 4) {
        pusher.dim(E);
        failed(E, L(`As moedas acabaram (${E.score}/${PU_NEED} pontos).`, `Out of coins (${E.score}/${PU_NEED} points).`));
      }
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na máquina', 'reach the machine') : `${E.score}/${PU_NEED} ${L('pts', 'pts')} · 🪙 ${E.n}`),
  dim(E) {
    E.left.visible = false;
  },
  intro: () => L(`fique parado numa placa de seta para soltar uma moeda naquela fileira (parado, solta outra). O empurrador vai e volta e as moedas novas empurram as da frente: cada uma que cai pela borda verde vale 1 ponto, a dourada vale 3. ${PU_NEED} pontos com ${PU_COINS} moedas.`, `stand still on an arrow plate to drop a coin in that row (stay to drop another). The pusher slides back and forth and new coins shove the ones in front: each one that falls off the green edge is worth 1 point, a gold one 3. ${PU_NEED} points with ${PU_COINS} coins.`),
});

// ==================================================================
// 166. Cofre de Combinação: os dígitos estão escondidos pela sala (só aparecem de perto); gire os discos e abra
// ==================================================================
const SF_COL = 0x7ad7ff;
const SF_HUE = [0xff3355, 0x39ff88, 0x3d8bff, 0xffd23d];
// ladrilho livre para um dígito escondido
function sfFree(d, x, z) {
  for (let j = Math.floor(z) - 1; j <= Math.floor(z) + 1; j++)
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) if (tileAt(d, i, j) !== TILE.FLOOR || d.feat[j * d.W + i]) return false;
  return true;
}
const safe = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.0);
    if (!s) return null;
    const g = scrGroup(s);
    const n = floor >= 12 ? 4 : 3;
    const code = [];
    for (let i = 0; i < n; i++) code.push(ri(0, 9));
    frame(g, 2.1, 2.1, lightMat(SF_COL, 0.5));
    const sg = new THREE.Group();
    sg.position.set(0, 0, -1.6);
    g.add(sg);
    put(sg, box(1.6, 1.5, 0.9), mats().metal, 0, 0.75, 0);
    put(sg, box(1.3, 1.2, 0.05), mats().dark, 0, 0.75, 0.47);
    const lock = lightMat(SF_COL, 1.4);
    put(sg, cyl(), lock, 0.35, 0.8, 0.5, 0.22, 0.06, 0.22).rotation.x = Math.PI / 2;
    const dials = [];
    const plates = [];
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 1.05;
      dials.push(tag(g, '0', SF_HUE[i], x, 1.0, -0.35, 0.85));
      plates.push(plate(g, x, 0.6, 0.9, 0.9, SF_HUE[i], 0.8));
      tag(g, '▲', SF_HUE[i], x, 0.45, 0.6, 0.45);
    }
    plates.push(plate(g, 0, 1.75, 1.8, 0.8, 0xffd23d, 1));
    tag(g, L('ABRIR', 'OPEN'), 0xffd23d, 0, 0.55, 1.75, 0.55, 3);
    // dígitos escondidos: pela sala, longe do cofre e um do outro
    const r = s.r;
    const spots = [];
    for (let t = 0; t < 120 && spots.length < n; t++) {
      const x = Math.floor(rr(r.x + 1, r.x + r.w - 1)) + 0.5;
      const z = Math.floor(rr(r.y + 1, r.y + r.h - 1)) + 0.5;
      if (Math.hypot(x - s.x, z - s.z) < 3.6 || spots.some((q) => Math.hypot(q.x - x, q.z - z) < 2.4) || !sfFree(d, x, z)) continue;
      spots.push({ x, z });
    }
    for (let t = 0; t < 60 && spots.length < n; t++) {
      const a = rr(0, Math.PI * 2);
      const R = rr(3.4, 5.5);
      const x = Math.floor(s.x + Math.cos(a) * R) + 0.5;
      const z = Math.floor(s.z + Math.sin(a) * R) + 0.5;
      if (spots.some((q) => Math.hypot(q.x - x, q.z - z) < 2) || !sfFree(d, x, z)) continue;
      spots.push({ x, z });
    }
    // sem lugar na sala: cantos do próprio evento
    const corners = [[-1.7, 1.7], [1.7, 1.7], [-1.8, -0.4], [1.8, -0.4]];
    while (spots.length < n) spots.push(toW({ x: s.x, z: s.z, rot: true }, ...corners[spots.length]));
    const digs = spots.map((q, i) => {
      const dg = groupAt(q.x, q.z);
      put(dg, mats().ring, lightMat(SF_HUE[i], 0.9), 0, 0.04, 0, 0.5, 1, 0.5);
      const t = tag(dg, `${i + 1}º: ${code[i]}`, SF_HUE[i], 0, 1.3, 0, 0.9, 2.4);
      t.material.opacity = 0;
      return { x: q.x, z: q.z, g: dg, t, seen: false };
    });
    return { kind: 'safe', x: s.x, z: s.z, rot: true, g, n, code, dials, plates, lock, digs, val: new Array(n).fill(0), st: 'idle', miss: 0, ok: 0, seen: 0 };
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 2.8)) return;
      E.st = 'run';
      banner(L('ABRA O COFRE!', 'CRACK THE SAFE!'), L('Os dígitos estão escondidos pela sala', 'The digits are hidden around the room'));
      return;
    }
    const p = G.player;
    for (const q of E.digs) {
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      const op = q.t.material.opacity;
      q.t.material.opacity = op + ((d < 2.4 ? 1 : 0) - op) * Math.min(1, dt * 6);
      if (d < 1.6 && !q.seen) {
        q.seen = true;
        E.seen++;
        sfx.coin();
      }
    }
    const k = dwellRep(E, E.plates, dt, 0.35, 0.6);
    if (k < 0) return;
    if (k < E.n) {
      E.val[k] = (E.val[k] + 1) % 10;
      setTag(E.dials[k], String(E.val[k]), SF_HUE[k]);
      sfx.seq(E.val[k] % 8);
      return;
    }
    // ABRIR: não repete enquanto o jogador continua na placa
    E.rf = -1e9;
    const right = E.val.filter((v, i) => v === E.code[i]).length;
    if (right === E.n) {
      setLight(E.lock, 0x39ff88, 2.4);
      safe.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('COFRE ABERTO!', 'SAFE CRACKED!'), L(`${E.miss} tentativas erradas`, `${E.miss} wrong tries`), E.x, E.z, { extra: E.miss === 0 });
      return;
    }
    wrongAns(E, L(`${right} NO LUGAR`, `${right} IN PLACE`));
    if (E.miss >= TRIES) {
      safe.dim(E);
      failed(E, L('O cofre travou de vez.', 'The safe locked for good.'));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no cofre', 'reach the safe') : `${E.seen}/${E.n} 🔎 · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const q of E.digs) q.g.visible = false;
  },
  intro: () => L(`cada dígito da senha está escrito em algum lugar da sala, num anel da cor do disco (1º vermelho, 2º verde, 3º azul, 4º amarelo); o número só aparece quando você chega perto. Fique parado na placa ▲ de um disco para somar 1 (parado, continua girando) e pise em ABRIR. Errou? O cofre diz quantos estão no lugar. ${TRIES} erros e acabou.`, `each digit of the code is written somewhere in the room, on a ring with its dial's color (1st red, 2nd green, 3rd blue, 4th yellow); the number only shows when you get close. Stand on a dial's ▲ plate to add 1 (stay to keep turning) and step on OPEN. Wrong? The safe tells how many are in place. ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 167. Pontos e Caixas: risque linhas entre os pontos contra o robô; quem fecha a caixa ganha ela e joga de novo
// ==================================================================
const BX_YOU = 0x3dc7ff;
const BX_BOT = 0xff3355;
const BX_N = 3;
const BX_CS = 1.3;
const BX_GAMES = 3; // derrotas até acabar
// lados de cada caixa (índices das linhas): 12 horizontais (j*3+i) e 12 verticais (12 + j*4+i)
const BX_SIDES = [];
for (let j = 0; j < BX_N; j++) for (let i = 0; i < BX_N; i++) BX_SIDES.push([j * BX_N + i, (j + 1) * BX_N + i, 12 + j * (BX_N + 1) + i, 12 + j * (BX_N + 1) + i + 1]);
const BX_ADJ = Array.from({ length: 24 }, (_, k) => BX_SIDES.map((sd, b) => (sd.includes(k) ? b : -1)).filter((b) => b >= 0));
const bxCount = (own, b) => BX_SIDES[b].reduce((a, k) => a + (own[k] ? 1 : 0), 0);
const boxes = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.8);
    if (!s) return null;
    const g = scrGroup(s);
    const cs = BX_CS;
    const dot = lightMat(0xffffff, 1.2);
    for (let j = 0; j <= BX_N; j++) for (let i = 0; i <= BX_N; i++) put(g, box(0.16, 0.2, 0.16), dot, (i - 1.5) * cs, 0.1, (j - 1.5) * cs);
    const plates = [];
    const bars = [];
    for (let j = 0; j <= BX_N; j++)
      for (let i = 0; i < BX_N; i++) {
        const x = (i - 1) * cs;
        const z = (j - 1.5) * cs;
        plates.push(plate(g, x, z, cs * 0.62, 0.56, 0x8899aa, 0.25));
        const m = lightMat(0x2a3344, 1);
        put(g, box(cs * 0.84, 0.07, 0.1), m, x, 0.09, z);
        bars.push(m);
      }
    for (let j = 0; j < BX_N; j++)
      for (let i = 0; i <= BX_N; i++) {
        const x = (i - 1.5) * cs;
        const z = (j - 1) * cs;
        plates.push(plate(g, x, z, 0.56, cs * 0.62, 0x8899aa, 0.25));
        const m = lightMat(0x2a3344, 1);
        put(g, box(0.1, 0.07, cs * 0.84), m, x, 0.09, z);
        bars.push(m);
      }
    const fills = [];
    for (let b = 0; b < BX_N * BX_N; b++) {
      const m = flatMat(0xffffff, 0);
      put(g, box(cs * 0.74, 0.02, cs * 0.74), m, ((b % BX_N) - 1) * cs, 0.04, (((b / BX_N) | 0) - 1) * cs);
      fills.push(m);
    }
    bot(g, BX_BOT, 2.55, -1.2, 0.8);
    const score = tag(g, '', 0xffffff, 0, 1.5, -2.3, 0.7, 4);
    return { kind: 'boxes', x: s.x, z: s.z, rot: true, g, plates, bars, fills, score, own: new Array(24).fill(0), bx: new Array(9).fill(0), turn: 'you', phase: 'play', t: 0, st: 'idle', miss: 0, ok: 0 };
  },
  reset(E) {
    E.own.fill(0);
    E.bx.fill(0);
    E.bars.forEach((m) => setLight(m, 0x2a3344, 1));
    E.fills.forEach((m) => (m.opacity = 0));
    E.turn = 'you';
    E.phase = 'play';
    boxes.show(E);
  },
  tally(E) {
    let you = 0;
    let rob = 0;
    for (const v of E.bx) {
      if (v === 1) you++;
      else if (v === 2) rob++;
    }
    return [you, rob];
  },
  show(E) {
    const [you, rob] = boxes.tally(E);
    setTag(E.score, [[`🙂 ${you}`, BX_YOU], [' × ', 0xffffff], [`${rob} 🤖`, BX_BOT]]);
  },
  // risca a linha k; devolve quantas caixas fechou
  play(E, k, who) {
    E.own[k] = who;
    setLight(E.bars[k], who === 1 ? BX_YOU : BX_BOT, 1.8);
    let n = 0;
    for (const b of BX_ADJ[k]) {
      if (E.bx[b] || bxCount(E.own, b) < 4) continue;
      E.bx[b] = who;
      E.fills[b].color.setHex(who === 1 ? BX_YOU : BX_BOT);
      E.fills[b].opacity = 0.4;
      n++;
      const w = toW(E, ((b % BX_N) - 1) * BX_CS, (((b / BX_N) | 0) - 1) * BX_CS);
      burst(w.x, 0.5, w.z, who === 1 ? BX_YOU : BX_BOT, 12, 3, 0.06, 0.4, { up: 0.8 });
    }
    if (n) (who === 1 ? sfx.coin : sfx.deny)();
    boxes.show(E);
    return n;
  },
  // quantas caixas o outro lado fecha em sequência depois de riscar a linha k
  giveaway(E, k) {
    const own = E.own.slice();
    own[k] = 3;
    let n = 0;
    for (let go = true; go; ) {
      go = false;
      for (let b = 0; b < 9; b++) {
        if (bxCount(own, b) !== 3) continue;
        for (const e of BX_SIDES[b]) own[e] = own[e] || 3;
        n++;
        go = true;
      }
    }
    return n;
  },
  choose(E) {
    const free = [];
    for (let k = 0; k < 24; k++) if (!E.own[k]) free.push(k);
    const weak = G.floor < 12 ? 0.55 : 0.4; // robô de propósito descuidado: às vezes risca qualquer linha
    const take = free.filter((k) => BX_ADJ[k].some((b) => bxCount(E.own, b) === 3));
    if (take.length && Math.random() > weak * 0.5) return rpick(take);
    const safeL = free.filter((k) => BX_ADJ[k].every((b) => bxCount(E.own, b) < 2));
    if (Math.random() < weak) return rpick(free);
    if (safeL.length) return rpick(safeL);
    let best = free[0];
    let bv = 99;
    for (const k of free) {
      const v = boxes.giveaway(E, k);
      if (v < bv) {
        bv = v;
        best = k;
      }
    }
    return best;
  },
  // todas as caixas fechadas: vitória, derrota ou empate
  over(E) {
    if (E.bx.some((v) => !v)) return false;
    const [you, rob] = boxes.tally(E);
    if (you > rob) {
      boxes.dim(E);
      complete(E, 1.3 - E.miss * 0.1, L('MAIS CAIXAS!', 'MORE BOXES!'), `${you} × ${rob}`, E.x, E.z, { extra: E.miss === 0 && you >= 6 });
      return true;
    }
    E.miss++;
    sfx.deny();
    say(E, L(`O ROBÔ GANHOU (${E.miss}/${BX_GAMES})`, `THE ROBOT WON (${E.miss}/${BX_GAMES})`), 'hurt');
    if (E.miss >= BX_GAMES) {
      boxes.dim(E);
      failed(E, L(`O robô ganhou ${BX_GAMES} partidas.`, `The robot won ${BX_GAMES} games.`));
      return true;
    }
    E.phase = 'end';
    E.t = 2.5;
    return true;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('PONTOS E CAIXAS!', 'DOTS AND BOXES!'), L('Feche mais caixas que o robô', 'Close more boxes than the robot'));
      boxes.reset(E);
      return;
    }
    if (E.phase === 'end') {
      dwellHold(E, E.plates);
      E.t -= dt;
      if (E.t <= 0) boxes.reset(E);
      return;
    }
    if (E.turn === 'you') {
      const k = dwell(E, E.plates, dt, 0.4);
      if (k < 0) return;
      if (E.own[k]) {
        sfx.deny();
        return;
      }
      sfx.click();
      const c = boxes.play(E, k, 1);
      if (boxes.over(E)) return;
      if (!c) {
        E.turn = 'bot';
        E.t = 0.8;
      }
      return;
    }
    dwellHold(E, E.plates);
    E.t -= dt;
    if (E.t > 0) return;
    const k = boxes.choose(E);
    sfx.seq(2);
    const c = boxes.play(E, k, 2);
    if (boxes.over(E)) return;
    if (c) E.t = 0.6;
    else E.turn = 'you';
  },
  hud: (E) => {
    if (E.st === 'idle') return L('chegue no tabuleiro', 'reach the board');
    const [you, rob] = boxes.tally(E);
    return `🙂 ${you} × ${rob} 🤖 · ${E.turn === 'you' ? L('sua vez', 'your turn') : L('robô', 'robot')} · ${E.miss}/${BX_GAMES} ✖`;
  },
  dim(E) {
    E.score.visible = false;
  },
  intro: () => L(`você e o robô riscam uma linha por vez entre dois pontos vizinhos (fique parado na linha apagada). Quem risca o 4º lado de uma caixa ganha a caixa e joga de novo. Feche mais caixas que ele (5 de 9). Cuidado com o 3º lado: ele entrega a caixa. ${BX_GAMES} derrotas e acabou.`, `you and the robot draw one line at a time between two neighboring dots (stand still on an unlit line). Whoever draws a box's 4th side takes it and plays again. Close more boxes than it (5 of 9). Careful with the 3rd side: it hands the box over. ${BX_GAMES} losses and it is over.`),
});

// ==================================================================
// 168. Reversi: 6 × 6 contra o robô; cerque as peças dele para virá-las. Termine com mais peças
// ==================================================================
const RV_N = 6;
const RV_CS = 0.72;
const RV_YOU = 0x3dc7ff;
const RV_BOT = 0xff3355;
const RV_GAMES = 3;
const RV_DIR = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b])).filter(([a, b]) => a || b);
// peso das casas (cantos valem muito, vizinhas do canto são perigosas)
const rvW = (k) => {
  const i = k % RV_N;
  const j = (k / RV_N) | 0;
  const ei = i === 0 || i === RV_N - 1;
  const ej = j === 0 || j === RV_N - 1;
  if (ei && ej) return 8;
  const ni = i <= 1 || i >= RV_N - 2;
  const nj = j <= 1 || j >= RV_N - 2;
  if (ni && nj) return -4;
  return ei || ej ? 2 : 0;
};
// peças viradas jogando em k (vazio se não pode)
function rvFlips(b, k, who) {
  if (b[k]) return [];
  const out = [];
  const i0 = k % RV_N;
  const j0 = (k / RV_N) | 0;
  for (const [di, dj] of RV_DIR) {
    const line = [];
    let i = i0 + di;
    let j = j0 + dj;
    while (i >= 0 && j >= 0 && i < RV_N && j < RV_N && b[j * RV_N + i] === 3 - who) {
      line.push(j * RV_N + i);
      i += di;
      j += dj;
    }
    if (line.length && i >= 0 && j >= 0 && i < RV_N && j < RV_N && b[j * RV_N + i] === who) out.push(...line);
  }
  return out;
}
const rvMoves = (b, who) => {
  const list = [];
  for (let k = 0; k < b.length; k++) if (!b[k] && rvFlips(b, k, who).length) list.push(k);
  return list;
};
const reversi = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.1);
    if (!s) return null;
    const g = scrGroup(s);
    const H = (RV_N * RV_CS) / 2;
    put(g, box(H * 2, 0.04, H * 2), flatMat(0x0e3a26, 0.85), 0, 0.02, 0);
    const line = lightMat(0x39ff88, 0.7);
    for (let t = 0; t <= RV_N; t++) {
      put(g, box(H * 2, 0.03, 0.04), line, 0, 0.05, -H + t * RV_CS);
      put(g, box(0.04, 0.03, H * 2), line, -H + t * RV_CS, 0.05, 0);
    }
    const plates = [];
    for (let k = 0; k < RV_N * RV_N; k++) plates.push(ghost((k % RV_N) * RV_CS - H + RV_CS / 2, ((k / RV_N) | 0) * RV_CS - H + RV_CS / 2, RV_CS, RV_CS));
    const discs = new THREE.InstancedMesh(cyl(), new THREE.MeshBasicMaterial({ color: 0xffffff }), RV_N * RV_N);
    discs.setColorAt(0, new THREE.Color(0xffffff));
    discs.count = 0;
    discs.frustumCulled = false;
    g.add(discs);
    const hints = new THREE.InstancedMesh(box(1, 1, 1), lightMat(0xffffff, 0.8), RV_N * RV_N);
    hints.count = 0;
    hints.frustumCulled = false;
    g.add(hints);
    const hiMat = flatMat(0xffffff, 0);
    const hi = put(g, box(RV_CS - 0.08, 0.03, RV_CS - 0.08), hiMat, 0, 0.07, 0);
    hi.visible = false;
    bot(g, RV_BOT, H + 0.7, 0, 0.8);
    const score = tag(g, '', 0xffffff, 0, 1.5, -H - 0.6, 0.7, 4);
    const cYou = new THREE.Color(RV_YOU).multiplyScalar(1.3);
    const cBot = new THREE.Color(RV_BOT).multiplyScalar(1.3);
    return { kind: 'reversi', x: s.x, z: s.z, rot: true, g, plates, discs, hints, hi, hiMat, score, cYou, cBot, b: new Array(RV_N * RV_N).fill(0), turn: 'you', phase: 'play', t: 0, st: 'idle', miss: 0, ok: 0 };
  },
  reset(E) {
    E.b.fill(0);
    const c = RV_N / 2;
    E.b[(c - 1) * RV_N + c - 1] = 2;
    E.b[c * RV_N + c] = 2;
    E.b[(c - 1) * RV_N + c] = 1;
    E.b[c * RV_N + c - 1] = 1;
    E.turn = 'you';
    E.phase = 'play';
    reversi.paint(E);
  },
  count(E) {
    let you = 0;
    let rob = 0;
    for (const v of E.b) {
      if (v === 1) you++;
      else if (v === 2) rob++;
    }
    return [you, rob];
  },
  paint(E) {
    let n = 0;
    E.b.forEach((v, k) => {
      if (!v) return;
      const q = E.plates[k];
      DUMMY.position.set(q.x, 0.1, q.z);
      DUMMY.scale.set(RV_CS * 0.38, 0.08, RV_CS * 0.38);
      DUMMY.updateMatrix();
      E.discs.setMatrixAt(n, DUMMY.matrix);
      E.discs.setColorAt(n, v === 1 ? E.cYou : E.cBot);
      n++;
    });
    E.discs.count = n;
    E.discs.instanceMatrix.needsUpdate = true;
    if (E.discs.instanceColor) E.discs.instanceColor.needsUpdate = true;
    let h = 0;
    if (E.turn === 'you' && E.phase === 'play')
      for (const k of rvMoves(E.b, 1)) {
        const q = E.plates[k];
        DUMMY.position.set(q.x, 0.08, q.z);
        DUMMY.scale.set(0.12, 0.04, 0.12);
        DUMMY.updateMatrix();
        E.hints.setMatrixAt(h++, DUMMY.matrix);
      }
    E.hints.count = h;
    E.hints.instanceMatrix.needsUpdate = true;
    const [you, rob] = reversi.count(E);
    setTag(E.score, [[`🙂 ${you}`, RV_YOU], [' × ', 0xffffff], [`${rob} 🤖`, RV_BOT]]);
  },
  move(E, k, who) {
    const f = rvFlips(E.b, k, who);
    E.b[k] = who;
    for (const i of f) E.b[i] = who;
    const q = E.plates[k];
    const w = toW(E, q.x, q.z);
    burst(w.x, 0.4, w.z, who === 1 ? RV_YOU : RV_BOT, 8 + f.length * 2, 3, 0.05, 0.4, { up: 0.7 });
  },
  choose(E) {
    const list = rvMoves(E.b, 2);
    if (Math.random() < (G.floor < 12 ? 0.5 : 0.3)) return rpick(list); // às vezes joga qualquer casa
    let best = list[0];
    let bv = -1e9;
    for (const k of list) {
      const v = rvFlips(E.b, k, 2).length + rvW(k) * 0.6 + Math.random() * 0.5;
      if (v > bv) {
        bv = v;
        best = k;
      }
    }
    return best;
  },
  // passa a vez (ou termina se ninguém pode jogar)
  next(E, who) {
    const other = 3 - who;
    if (rvMoves(E.b, other).length) {
      E.turn = other === 1 ? 'you' : 'bot';
    } else if (rvMoves(E.b, who).length) {
      E.turn = who === 1 ? 'you' : 'bot';
      say(E, other === 1 ? L('VOCÊ PASSOU A VEZ', 'YOU PASS') : L('O ROBÔ PASSOU', 'THE ROBOT PASSES'), 'up');
    } else {
      reversi.end(E);
      return;
    }
    E.t = 0.8;
    reversi.paint(E);
  },
  end(E) {
    const [you, rob] = reversi.count(E);
    E.phase = 'end';
    reversi.paint(E);
    if (you > rob) {
      reversi.dim(E);
      complete(E, 1.3 - E.miss * 0.1, L('VIROU O JOGO!', 'YOU WIN!'), `${you} × ${rob}`, E.x, E.z, { extra: E.miss === 0 && you >= 24 });
      return;
    }
    if (you === rob) {
      say(E, L('EMPATE: DE NOVO', 'DRAW: AGAIN'), 'up');
      E.t = 2.5;
      return;
    }
    E.miss++;
    sfx.deny();
    say(E, L(`O ROBÔ GANHOU (${E.miss}/${RV_GAMES})`, `THE ROBOT WON (${E.miss}/${RV_GAMES})`), 'hurt');
    if (E.miss >= RV_GAMES) {
      reversi.dim(E);
      failed(E, L(`O robô ganhou ${RV_GAMES} partidas.`, `The robot won ${RV_GAMES} games.`));
      return;
    }
    E.t = 2.5;
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('REVERSI!', 'REVERSI!'), L('Cerque as peças vermelhas para virá-las', 'Trap the red pieces to flip them'));
      reversi.reset(E);
      return;
    }
    if (E.phase === 'end') {
      dwellHold(E, E.plates);
      E.hi.visible = false;
      E.t -= dt;
      if (E.t <= 0) reversi.reset(E);
      return;
    }
    if (E.turn === 'you') {
      const k = dwell(E, E.plates, dt, 0.45);
      hiCell(E, 0.45);
      if (k < 0) return;
      if (!rvFlips(E.b, k, 1).length) {
        sfx.deny();
        return;
      }
      sfx.click();
      reversi.move(E, k, 1);
      reversi.next(E, 1);
      return;
    }
    dwellHold(E, E.plates);
    E.hi.visible = false;
    E.t -= dt;
    if (E.t > 0) return;
    const k = reversi.choose(E);
    sfx.seq(3);
    reversi.move(E, k, 2);
    reversi.next(E, 2);
  },
  hud: (E) => {
    if (E.st === 'idle') return L('chegue no tabuleiro', 'reach the board');
    const [you, rob] = reversi.count(E);
    return `🙂 ${you} × ${rob} 🤖 · ${E.turn === 'you' ? L('sua vez', 'your turn') : L('robô', 'robot')} · ${E.miss}/${RV_GAMES} ✖`;
  },
  dim(E) {
    E.score.visible = false;
    E.hints.count = 0;
    E.hi.visible = false;
  },
  intro: () => L(`você é azul, o robô é vermelho. Fique parado numa casa marcada com um pontinho: a peça nova precisa cercar peças vermelhas numa linha (reta ou diagonal) com outra azul na ponta, e todas as do meio viram azuis. Sem jogada, passa a vez. Termine com mais peças que ele. ${RV_GAMES} derrotas e acabou.`, `you are blue, the robot is red. Stand still on a cell marked with a dot: the new piece must trap red pieces in a line (straight or diagonal) with another blue one at the end, and every piece in between turns blue. No move means you pass. Finish with more pieces than it. ${RV_GAMES} losses and it is over.`),
});

// ==================================================================
// 169. Resta Um (triângulo de 15): pule um pino por cima do outro até uma casa vazia; termine com 2 pinos ou menos
// ==================================================================
const PG_COL = 0xff9a3d;
const PG_CS = 1.05;
const PG_GOAL = 2;
const PG_TRIES = 3;
const PG_IJ = [];
for (let j = 0; j < 5; j++) for (let i = 0; i <= j; i++) PG_IJ.push([i, j]);
const pgIdx = (i, j) => (i < 0 || j < 0 || j > 4 || i > j ? -1 : (j * (j + 1)) / 2 + i);
// pulos possíveis: [de, por cima, para]
const PG_MOVES = [];
for (const [i, j] of PG_IJ)
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
    const o = pgIdx(i + di, j + dj);
    const t = pgIdx(i + 2 * di, j + 2 * dj);
    if (o >= 0 && t >= 0) PG_MOVES.push([pgIdx(i, j), o, t]);
  }
const pgPos = (k) => [(PG_IJ[k][0] - PG_IJ[k][1] / 2) * PG_CS, (PG_IJ[k][1] - 2) * PG_CS * 0.9 - 0.2];
const pgFree = (b) => PG_MOVES.filter(([f, o, t]) => b[f] && b[o] && !b[t]);
const pegs = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.2);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, mats().ring, lightMat(PG_COL, 0.5), 0, 0.03, -0.1, 3.0, 1, 3.0);
    const plates = [];
    const pins = [];
    for (let k = 0; k < 15; k++) {
      const [x, z] = pgPos(k);
      plates.push(plate(g, x, z, 0.78, 0.78, 0x8899aa, 0.35));
      const mat = lightMat(PG_COL, 1.2);
      const m = new THREE.Group();
      put(m, cyl(), mats().metal, 0, 0.25, 0, 0.1, 0.5, 0.1);
      put(m, sphere(), mat, 0, 0.55, 0, 0.18, 0.18, 0.18);
      m.position.set(x, 0, z);
      g.add(m);
      pins.push({ m, mat });
    }
    const reset = plate(g, 0, 2.55, 1.4, 0.7, 0xff4466, 0.8);
    tag(g, '↺', 0xff4466, 0, 0.55, 2.55, 0.55);
    // casa vazia do começo: uma que ainda deixa terminar com 1 pino
    const start = ri(0, 4) < 3 ? 0 : 4;
    return { kind: 'pegs', x: s.x, z: s.z, rot: true, g, plates, pins, reset, start, b: [], sel: -1, st: 'idle', phase: 'play', t: 0, miss: 0, ok: 0 };
  },
  reset(E) {
    E.b = new Array(15).fill(true);
    E.b[E.start] = false;
    E.sel = -1;
    E.phase = 'play';
    pegs.paint(E);
  },
  left: (E) => E.b.filter(Boolean).length,
  paint(E) {
    const jumps = E.sel >= 0 ? pgFree(E.b).filter((m) => m[0] === E.sel).map((m) => m[2]) : [];
    E.pins.forEach((q, k) => {
      q.m.visible = E.b[k];
      setLight(q.mat, k === E.sel ? 0x39ff88 : PG_COL, k === E.sel ? 2.2 : 1.2);
      q.m.position.y = k === E.sel ? 0.2 : 0;
      setLight(E.plates[k].ring, jumps.includes(k) ? 0x39ff88 : 0x8899aa, jumps.includes(k) ? 1.4 : 0.35);
    });
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.0)) return;
      E.st = 'run';
      banner(L('RESTA UM!', 'PEG SOLITAIRE!'), L(`Pule os pinos até sobrarem ${PG_GOAL} ou menos`, `Jump pegs until ${PG_GOAL} or fewer are left`));
      pegs.reset(E);
      return;
    }
    const list = E.plates.concat([E.reset]);
    if (E.phase === 'stuck') {
      dwellHold(E, list);
      E.t -= dt;
      if (E.t <= 0) pegs.reset(E);
      return;
    }
    const k = dwell(E, list, dt, 0.4);
    if (k < 0) return;
    if (k === 15) {
      sfx.click();
      pegs.reset(E);
      return;
    }
    if (E.b[k]) {
      // escolhe (ou solta) o pino
      E.sel = E.sel === k ? -1 : k;
      sfx.click();
      pegs.paint(E);
      return;
    }
    const mv = E.sel >= 0 ? pgFree(E.b).find((m) => m[0] === E.sel && m[2] === k) : null;
    if (!mv) {
      sfx.deny();
      return;
    }
    E.b[mv[0]] = false;
    E.b[mv[1]] = false;
    E.b[mv[2]] = true;
    E.sel = -1;
    sfx.seq(E.ok++ % 8);
    const [ox, oz] = pgPos(mv[1]);
    const w = toW(E, ox, oz);
    burst(w.x, 0.5, w.z, PG_COL, 10, 3, 0.05, 0.4, { up: 0.8 });
    pegs.paint(E);
    if (pgFree(E.b).length) return;
    const n = pegs.left(E);
    if (n <= PG_GOAL) {
      pegs.dim(E);
      complete(E, 1.35 - E.miss * 0.1 + (n === 1 ? 0.15 : 0), n === 1 ? L('RESTOU UM!', 'ONLY ONE LEFT!') : L('QUASE LIMPO!', 'ALMOST CLEAR!'), L(`${n} pinos no fim`, `${n} pegs left`), E.x, E.z, { extra: n === 1 });
      return;
    }
    E.miss++;
    sfx.deny();
    say(E, L(`SEM PULOS: ${n} PINOS (${E.miss}/${PG_TRIES})`, `NO JUMPS: ${n} PEGS (${E.miss}/${PG_TRIES})`), 'hurt');
    if (E.miss >= PG_TRIES) {
      pegs.dim(E);
      failed(E, L('Pinos demais sobraram.', 'Too many pegs were left.'));
      return;
    }
    E.phase = 'stuck';
    E.t = 1.6;
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no tabuleiro', 'reach the board') : `${pegs.left(E)} ${pegs.left(E) === 1 ? L('pino', 'peg') : L('pinos', 'pegs')} · ${L('meta', 'goal')} ≤${PG_GOAL} · ${E.miss}/${PG_TRIES} ✖`),
  dim(E) {
    E.plates.forEach((q) => setLight(q.ring, 0x8899aa, 0.35));
  },
  intro: () => L(`fique parado num pino para escolhê-lo (ele sobe e as casas para onde pode pular acendem) e depois na casa vazia: ele pula por cima do vizinho, que sai do tabuleiro. Só vale pular em linha reta por cima de um pino até uma casa vazia. Termine sem pulos com ${PG_GOAL} pinos ou menos (1 é perfeito). A placa ↺ recomeça. Travou com mais pinos ${PG_TRIES} vezes e acabou.`, `stand still on a peg to pick it (it rises and the holes it can jump to light up), then on the empty hole: it jumps over its neighbor, which leaves the board. You can only jump in a straight line over one peg into an empty hole. Finish with no jumps left and ${PG_GOAL} pegs or fewer (1 is perfect). The ↺ plate restarts. Stuck with more pegs ${PG_TRIES} times and it is over.`),
});

// ==================================================================
// 170. Vagão de Carga: o vagão só anda com você perto; quebre as pedras que caem nos trilhos antes que ele bata
// ==================================================================
const CA_COL = 0xff9a3d;
const CA_PATH = [
  [-2.8, -2.0],
  [2.6, -2.0],
  [2.6, 0],
  [-2.6, 0],
  [-2.6, 2.0],
  [2.8, 2.0],
];
const CA_SEG = [];
let CA_LEN = 0;
for (let k = 0; k < CA_PATH.length - 1; k++) {
  const [ax, az] = CA_PATH[k];
  const [bx, bz] = CA_PATH[k + 1];
  const l = Math.hypot(bx - ax, bz - az);
  CA_SEG.push({ ax, az, dx: (bx - ax) / l, dz: (bz - az) / l, l, s0: CA_LEN });
  CA_LEN += l;
}
const CA_V = 1.0;
const CA_NEAR = 3.4;
function caAt(s) {
  s = Math.max(0, Math.min(CA_LEN, s));
  let g = CA_SEG[CA_SEG.length - 1];
  for (const q of CA_SEG)
    if (s <= q.s0 + q.l) {
      g = q;
      break;
    }
  const u = s - g.s0;
  return { x: g.ax + g.dx * u, z: g.az + g.dz * u, a: Math.atan2(-g.dz, g.dx) };
}
const cart = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.5);
    if (!s) return null;
    const g = scrGroup(s);
    const rail = lightMat(CA_COL, 0.9);
    for (const q of CA_SEG) {
      const cx = q.ax + (q.dx * q.l) / 2;
      const cz = q.az + (q.dz * q.l) / 2;
      const hor = Math.abs(q.dx) > 0.5;
      const L2 = q.l + 0.5;
      put(g, box(hor ? L2 : 0.62, 0.02, hor ? 0.62 : L2), mats().dark, cx, 0.02, cz);
      for (const o of [-0.22, 0.22]) put(g, hor ? box(L2, 0.05, 0.05) : box(0.05, 0.05, L2), rail, cx + (hor ? 0 : o), 0.06, cz + (hor ? o : 0));
    }
    const [ex, ez] = CA_PATH[CA_PATH.length - 1];
    put(g, mats().ring, lightMat(0x39ff88, 1.4), ex, 0.05, ez, 0.6, 1, 0.6);
    tag(g, '🏁', 0xffffff, ex + 0.2, 1.0, ez, 0.7);
    const cg = new THREE.Group();
    put(cg, box(0.8, 0.42, 0.56), new THREE.MeshLambertMaterial({ color: 0x8a5a2a }), 0, 0.36, 0);
    put(cg, box(0.84, 0.05, 0.6), lightMat(CA_COL, 1.2), 0, 0.58, 0);
    for (const [x, z] of [[-0.18, 0], [0.12, 0.1], [0.12, -0.12]]) put(cg, mats().oct, lightMat(0x7ad7ff, 1.6), x, 0.7, z, 0.13, 0.2, 0.13);
    for (const x of [-0.26, 0.26]) for (const z of [-0.3, 0.3]) put(cg, cyl(), mats().dark, x, 0.12, z, 0.12, 0.06, 0.12).rotation.x = Math.PI / 2;
    g.add(cg);
    const sign = tag(g, '', 0xffffff, 0, 1.4, 0, 0.6, 3);
    const rock = new THREE.Group();
    put(rock, mats().oct, new THREE.MeshLambertMaterial({ color: 0x6a6a78 }), 0, 0.32, 0, 0.36, 0.34, 0.36);
    put(rock, box(0.4, 0.05, 0.05), lightMat(0xff3355, 1.4), 0, 0.42, 0.2);
    rock.visible = false;
    g.add(rock);
    const shMat = flatMat(0xff3355, 0.45);
    const shadow = put(g, mats().disc, shMat, 0, 0.05, 0, 0.4, 1, 0.4);
    shadow.visible = false;
    const st = toW({ x: s.x, z: s.z, rot: true }, CA_PATH[0][0], CA_PATH[0][1]);
    const e = hitTarget(st.x, st.z, 0.36, 0.7, L('Pedra', 'Rock'));
    const E = { kind: 'cart', x: s.x, z: s.z, rot: true, g, cg, sign, rock, shadow, shMat, e, hits: 0, s: 0, R: null, rt: 2, stopT: 0, st: 'idle', miss: 0, ok: 0 };
    cart.place(E);
    return E;
  },
  place(E) {
    const c = caAt(E.s);
    E.cg.position.set(c.x, 0, c.z);
    E.cg.rotation.y = c.a;
    E.sign.position.set(c.x, 1.4, c.z);
  },
  park(E) {
    const c = caAt(Math.max(0, E.s - 1.2));
    follow(E, c.x, c.z);
  },
  update(E, dt) {
    const p = G.player;
    const c0 = caAt(E.s);
    const cw = toW(E, c0.x, c0.z);
    const pd = Math.hypot(p.x - cw.x, p.z - cw.z);
    if (E.st === 'idle') {
      if (pd > 2.4) return;
      E.st = 'run';
      banner(L('VAGÃO DE CARGA!', 'CARGO CART!'), L('Fique perto do vagão e quebre as pedras', 'Stay near the cart and smash the rocks'));
      cart.park(E);
      hitsNow(E);
      return;
    }
    const hit = hitsNow(E);
    E.stopT -= dt;
    const moving = pd < CA_NEAR && E.stopT <= 0 && p.alive;
    if (moving) {
      E.s = Math.min(CA_LEN, E.s + CA_V * dt);
      cart.place(E);
    }
    setTag(E.sign, pd >= CA_NEAR ? L('EMPURRE!', 'PUSH!') : '', 0xffd23d);
    // pedras
    const R = E.R;
    if (!R) {
      E.rt -= dt;
      if (E.rt <= 0 && E.s < CA_LEN - 3) {
        const rs = Math.min(CA_LEN - 0.8, E.s + 2.4 + Math.random() * 1.4);
        const q = caAt(rs);
        E.R = { s: rs, x: q.x, z: q.z, t: 1.0, hp: G.floor >= 15 ? 2 : 1 };
        E.shadow.position.set(q.x, 0.05, q.z);
        E.shadow.visible = true;
        sfx.telegraph();
      }
    } else if (R.t > 0) {
      R.t -= dt;
      const k = 1 - Math.max(0, R.t);
      E.shadow.scale.set(0.2 + k * 0.3, 1, 0.2 + k * 0.3);
      E.rock.visible = true;
      E.rock.position.set(R.x, Math.max(0, R.t) * 6, R.z);
      if (R.t <= 0) {
        E.shadow.visible = false;
        E.rock.position.y = 0;
        follow(E, R.x, R.z);
        hitsNow(E);
        const w = toW(E, R.x, R.z);
        sfx.punchHeavy();
        ringFx(w.x, w.z, 1, 0xff3355, 0.4);
        if (Math.hypot(p.x - w.x, p.z - w.z) < 0.8) eventHurt(0.06, w.x, w.z, 5);
      }
    } else if (hit > 0) {
      R.hp -= hit;
      if (R.hp <= 0) cart.smash(E, true);
      else sfx.punch();
    } else if (E.s >= R.s - 1.0) {
      // bateu na pedra (1 m antes do centro: quem fica parado em cima do vagão não encosta na pedra a tempo)
      cart.smash(E, false);
      E.stopT = 1.2;
      wrongAns(E, L('BATEU NA PEDRA!', 'HIT A ROCK!'));
      if (E.miss >= TRIES) {
        cart.dim(E);
        failed(E, L('O vagão quebrou no caminho.', 'The cart broke down on the way.'));
        return;
      }
    }
    if (E.s >= CA_LEN) {
      cart.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('CARGA ENTREGUE!', 'CARGO DELIVERED!'), L(`${E.miss} batidas`, `${E.miss} crashes`), E.x, E.z, { extra: E.miss === 0 });
    }
  },
  smash(E, byPlayer) {
    const R = E.R;
    const w = toW(E, R.x, R.z);
    burst(w.x, 0.5, w.z, byPlayer ? 0x39ff88 : 0xff3355, 18, 4, 0.07, 0.5, { up: 1 });
    sfx.shatter();
    if (byPlayer) {
      E.ok++;
      say(E, L('QUEBROU!', 'SMASHED!'), 'crit', R.x, R.z);
    }
    E.rock.visible = false;
    E.shadow.visible = false;
    E.R = null;
    E.rt = 1.4 + Math.random() * 1.4;
    cart.park(E);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no vagão', 'reach the cart') : `${Math.round((E.s / CA_LEN) * 100)}% · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.sign.visible = false;
    E.rock.visible = false;
    E.shadow.visible = false;
    dropTarget(E);
  },
  intro: () => L(`o vagão só anda com você a menos de 3 passos dele (longe, ele para e pede "EMPURRE!"). Sombras vermelhas no trilho avisam onde vai cair uma pedra: bata nela (ou encoste) antes que o vagão chegue. Leve a carga até a bandeira; ${TRIES} batidas e acabou.`, `the cart only moves while you are within 3 steps of it (too far and it stops, asking you to "PUSH!"). Red shadows on the track show where a rock will fall: hit (or touch) it before the cart gets there. Bring the cargo to the flag; ${TRIES} crashes and it is over.`),
});

// ------------------------------------------------------------------
// Registro (events.js junta com os outros)
// ------------------------------------------------------------------
export const NEW7_KIND = { morse, plates: spinplates, snails, feed, pusher, safe, boxes, reversi, pegs, cart };
export const NEW7_IDS = Object.keys(NEW7_KIND);
export const NEW7_INFO = {
  morse: { icon: '📟', css: '#ffd23d', name: L('Código Morse', 'Morse Code'), short: L('Morse', 'Morse') },
  plates: { icon: '🍽️', css: '#ff4df0', name: L('Pratos Giratórios', 'Spinning Plates'), short: L('Pratos', 'Plates') },
  snails: { icon: '🐌', css: '#7aff5a', name: L('Corrida de Caracóis', 'Snail Race'), short: L('Caracóis', 'Snails') },
  feed: { icon: '👾', css: '#b06bff', name: L('Alimente o Monstro', 'Feed the Monster'), short: L('Monstro', 'Monster') },
  pusher: { icon: '🪙', css: '#ffd23d', name: L('Empurra-Moedas', 'Coin Pusher'), short: L('Moedas', 'Coins') },
  safe: { icon: '🧰', css: '#7ad7ff', name: L('Cofre de Combinação', 'Combination Safe'), short: L('Cofre', 'Safe') },
  boxes: { icon: '🔲', css: '#3dc7ff', name: L('Pontos e Caixas', 'Dots and Boxes'), short: L('Caixas', 'Boxes') },
  reversi: { icon: '⚫', css: '#39ff88', name: L('Reversi', 'Reversi'), short: L('Reversi', 'Reversi') },
  pegs: { icon: '📍', css: '#ff9a3d', name: L('Resta Um', 'Peg Solitaire'), short: L('Resta Um', 'Pegs') },
  cart: { icon: '🛒', css: '#ff9a3d', name: L('Vagão de Carga', 'Cargo Cart'), short: L('Vagão', 'Cart') },
};
