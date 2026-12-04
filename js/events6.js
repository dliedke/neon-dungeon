// Eventos de andar, sexta leva (Plano 3): Batatinha Frita 1-2-3, Caixas no Gelo, Curling Neon, Corda Bamba,
// Joias em Linha, Funde os Números (2048), Pixel Lógico (nonograma), Revezamento da Tocha, Buraco na Parede
// e Robôs Teimosos.
// Mesmo contrato dos outros (setup/update/hud/save/load/intro), registrados em events.js (MAIN_EVENTS, EVENT_INFO, KIND).
// Só usam andar, ficar parado numa placa, encostar e atacar (teclado, controle e toque).
// Atenção: importa events.js, events3.js e events4.js (circular): nada daqui roda no topo do módulo, só dentro das funções.
import * as THREE from 'three';
import { G } from './state.js';
import { L } from './i18n.js';
import { rr, ri, pick } from './utils.js';
import { glowMat, box } from './models.js';
import { burst, ringFx } from './fx.js';
import { sfx } from './audio.js';
import { banner } from './ui.js';
import { mats, put, groupAt, lightMat, setLight, flatMat, near, findSpot, complete, failed, eventHurt, hitTarget, dropTarget, segDist } from './events.js';
import { tag, setTag, frame, bot, sphere } from './events3.js';
import { scrGroup, loc, toW, say, plate, plateAt, dwell, dwellHold, inBox, sendTo, note, cyl, rint, rpick } from './events4.js';

// ------------------------------------------------------------------
// Peças compartilhadas
// ------------------------------------------------------------------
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
// golpes novos no alvo do evento (E.e / E.hits)
function hitsNow(o) {
  if (!o.e) return 0;
  const n = Math.round(o.e.maxHp - o.e.hp);
  const k = n - (o.hits || 0);
  o.hits = n;
  return Math.max(0, k);
}
function resetHit(o) {
  if (!o || !o.e) return;
  o.e.hp = o.e.maxHp;
  o.hits = 0;
}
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
// alvo de golpe segue uma peça do evento (posição local)
function follow(E, lx, lz) {
  const w = toW(E, lx, lz);
  E.e.x = w.x;
  E.e.z = w.z;
}
// placa que dispara de novo se o jogador continuar parado nela (rep segundos)
function dwellRep(E, list, dt, need, rep) {
  if (E.dk >= 0 && E.fired && plateAt(E, list) === E.dk) {
    E.rf = (E.rf || 0) + dt;
    if (E.rf >= rep) {
      E.rf = 0;
      E.fired = false;
      E.dw = need;
    }
  } else E.rf = 0;
  return dwell(E, list, dt, need);
}
const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
]; // cima, direita, baixo, esquerda (z local para baixo na tela)

// ==================================================================
// 151. Batatinha Frita 1, 2, 3: ande enquanto o robô canta de costas; quando ele vira, fique parado. Chegue na linha dele
// ==================================================================
const RL_COL = 0x39ff88;
const RL_HX = 1.6;
const RL_HZ = 4.4;
const RL_WORDS = () => [L('BATATINHA', 'RED'), L('FRITA', 'LIGHT'), '1', '2', '3!'];
const redlight = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 1.9, 4.8);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    frame(g, RL_HX, RL_HZ, lightMat(RL_COL, 0.7));
    const start = plate(g, 0, RL_HZ - 0.55, RL_HX * 2 - 0.2, 0.9, 0xffffff, 0.6);
    const goal = plate(g, 0, -RL_HZ + 1.25, RL_HX * 2 - 0.2, 0.9, 0xffd23d, 1);
    const b = bot(g, 0xff3355, 0, -RL_HZ + 0.35, 1.3);
    b.m.rotation.y = Math.PI;
    const sign = tag(g, '', 0xffffff, 0, 2.4, -RL_HZ + 0.35, 1, 4);
    note(g, L('Pise na largada', 'Step on the start'), 0xffffff, 0, 1, RL_HZ - 0.55, 2.6, 1);
    return { kind: 'redlight', x: s.x, z: s.z, rot: false, g, start, goal, b, sign, st: 'idle', miss: 0, phase: 'green', t: 0, T: 1, grace: 0, mv: 0, px: 0, pz: 0 };
  },
  green(E) {
    E.phase = 'green';
    const deep = G.floor >= 15;
    E.T = E.t = (deep ? 1.0 : 1.3) + Math.random() * (deep ? 1.8 : 2.2);
    E.b.m.rotation.y = Math.PI;
    setLight(E.b.eye, 0x39ff88, 2.2);
  },
  update(E, dt) {
    const p = G.player;
    if (E.st === 'idle') {
      if (plateAt(E, [E.start]) < 0) return;
      E.st = 'run';
      banner(L('BATATINHA FRITA!', 'RED LIGHT!'), L('Ande quando ele não olha; pare quando olhar', 'Move when it looks away; freeze when it looks'));
      redlight.green(E);
      E.px = p.x;
      E.pz = p.z;
      return;
    }
    const step = Math.hypot(p.x - E.px, p.z - E.pz);
    E.px = p.x;
    E.pz = p.z;
    // a placa do robô anda na pista um pouco à frente do jogador (em cima do robô ficava fora da tela na largada)
    E.sign.position.z = Math.max(-RL_HZ + 0.35, Math.min(RL_HZ, p.z - E.z) - 2.6);
    if (E.phase === 'green') {
      E.t -= dt;
      const w = RL_WORDS();
      const k = Math.min(w.length - 1, Math.floor((1 - E.t / E.T) * w.length));
      setTag(E.sign, w.slice(0, k + 1).join(' '), k >= 3 ? 0xffd23d : 0x39ff88);
      if (E.t <= 0) {
        E.phase = 'red';
        E.t = 1.3 + Math.random() * 1.3;
        E.grace = G.floor >= 15 ? 0.25 : 0.35;
        E.mv = 0;
        E.b.m.rotation.y = 0;
        setLight(E.b.eye, 0xff3355, 3);
        setTag(E.sign, L('🔴 PARADO!', '🔴 FREEZE!'), 0xff3355);
        sfx.alarm();
      }
    } else if (E.phase === 'red') {
      E.t -= dt;
      E.grace -= dt;
      if (E.grace <= 0) E.mv += step;
      if (E.mv > 0.14) {
        wrongAns(E, L('TE VI MEXENDO!', 'I SAW YOU MOVE!'));
        burst(p.x, 1, p.z, 0xff3355, 16, 4, 0.07, 0.5, { up: 1 });
        sendTo(E, 0, RL_HZ - 0.55);
        E.px = G.player.x;
        E.pz = G.player.z;
        if (E.miss >= TRIES) {
          redlight.dim(E);
          failed(E, L('O robô pegou você mexendo vezes demais.', 'The robot caught you moving too many times.'));
          return;
        }
        E.phase = 'pause';
        E.t = 1;
      } else if (E.t <= 0) redlight.green(E);
    } else {
      E.t -= dt;
      if (E.t <= 0) redlight.green(E);
    }
    // chegou na linha do robô
    if (plateAt(E, [E.goal], 0) >= 0) {
      redlight.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('PEGOU O ROBÔ!', 'TAGGED THE ROBOT!'), L(`${E.miss} flagras`, `${E.miss} caught`), E.x, E.z, { extra: E.miss === 0 });
    }
  },
  hud: (E) => (E.st === 'idle' ? L('pise na largada', 'step on the start') : `${E.phase === 'red' ? '🔴' : '🟢'} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.sign.visible = false;
    setLight(E.b.eye, 0x333344, 0.5);
  },
  intro: () => L(`pise na largada. Enquanto o robô canta de costas ("batatinha frita 1, 2, 3!") você pode andar; quando ele vira e grita "parado!", não se mexa (nem ataque andando). Chegue na faixa amarela perto dele. Pego mexendo volta para a largada; ${TRIES} flagras e acabou.`, `step on the start. While the robot sings with its back turned you can move; when it turns and shouts "freeze!", do not move. Reach the yellow line next to it. Caught moving sends you back to the start; caught ${TRIES} times and it is over.`),
});

// ==================================================================
// 152. Caixas no Gelo: golpeie a caixa e ela desliza até bater numa coluna ou na borda. Leve até o alvo
// ==================================================================
const IC_COL = 0x7ad7ff;
const IC_ROUNDS = 3;
const icecrate = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.3);
    if (!s) return null;
    const g = scrGroup(s);
    const n = floor >= 12 ? 6 : 5;
    const cs = n === 6 ? 0.78 : 0.9;
    const half = (n * cs) / 2;
    const ice = flatMat(0xbfe8ff, 0.22);
    for (let k = 0; k < n * n; k++) {
      const i = k % n;
      const j = (k / n) | 0;
      put(g, box(cs - 0.06, 0.03, cs - 0.06), ice, (i - (n - 1) / 2) * cs, 0.03, (j - (n - 1) / 2) * cs);
    }
    frame(g, half + 0.05, half + 0.05, lightMat(IC_COL, 0.9));
    const stone = new THREE.MeshLambertMaterial({ color: 0x5a5f6b });
    const pillars = [];
    for (let k = 0; k < 8; k++) {
      const m = new THREE.Group();
      // coluna de pedra redonda e apagada: não pode parecer caixa de empurrar
      put(m, mats().cyl, stone, 0, 0.06, 0, cs * 0.46, 0.12, cs * 0.46);
      put(m, mats().cyl, stone, 0, 0.5, 0, cs * 0.32, 0.9, cs * 0.32);
      put(m, mats().cyl, stone, 0, 0.98, 0, cs * 0.42, 0.12, cs * 0.42);
      m.visible = false;
      g.add(m);
      pillars.push(m);
    }
    const goalM = put(g, mats().ring, lightMat(0xffd23d, 1.8), 0, 0.06, 0, cs * 0.45, 1, cs * 0.45);
    const crate = new THREE.Group();
    put(crate, box(cs * 0.72, cs * 0.72, cs * 0.72), new THREE.MeshLambertMaterial({ color: 0x8a5a2a }), 0, cs * 0.36, 0);
    put(crate, box(cs * 0.76, 0.06, cs * 0.76), lightMat(IC_COL, 1.4), 0, cs * 0.72, 0);
    // seta dourada em cima: é esta caixa que se mexe
    const arrow = put(crate, new THREE.ConeGeometry(0.17, 0.36, 4), lightMat(0xffd23d, 1.8), 0, cs + 0.5, 0);
    arrow.rotation.x = Math.PI;
    g.add(crate);
    const reset = plate(g, 0, half + 0.85, 1.6, 0.8, 0xff4466, 0.8);
    tag(g, '↺', 0xff4466, 0, 0.6, half + 0.85, 0.6);
    const e = hitTarget(s.x, s.z, 0.42, 0.9, L('Caixa', 'Crate'));
    return { kind: 'icecrate', x: s.x, z: s.z, rot: true, g, n, cs, pillars, goalM, crate, arrow, reset, e, hits: 0, st: 'idle', ok: 0, miss: 0, round: 0, P: null, moves: 0, ci: 0, cj: 0, ti: 0, tj: 0, cx: 0, cz: 0 };
  },
  pos: (E, i, j) => [(i - (E.n - 1) / 2) * E.cs, (j - (E.n - 1) / 2) * E.cs],
  // desliza de (i, j) na direção até bater (devolve a casa final)
  slide(n, wall, i, j, dx, dz) {
    while (true) {
      const a = i + dx;
      const b = j + dz;
      if (a < 0 || b < 0 || a >= n || b >= n || wall.has(b * n + a)) return [i, j];
      i = a;
      j = b;
    }
  },
  // sorteia um quebra-cabeça com solução de 2 a 5 empurrões (busca em largura)
  gen(E) {
    const n = E.n;
    for (let t = 0; t < 400; t++) {
      const wall = new Set();
      const np = 3 + E.round + (n === 6 ? 1 : 0);
      while (wall.size < np) wall.add(rint(0, n * n - 1));
      const free = [];
      for (let k = 0; k < n * n; k++) if (!wall.has(k)) free.push(k);
      const st = rpick(free);
      const dist = new Map([[st, 0]]);
      const q = [st];
      while (q.length) {
        const c = q.shift();
        for (const [dx, dz] of DIRS) {
          const [a, b] = icecrate.slide(n, wall, c % n, (c / n) | 0, dx, dz);
          const k = b * n + a;
          if (!dist.has(k)) {
            dist.set(k, dist.get(c) + 1);
            q.push(k);
          }
        }
      }
      const lo = 2 + Math.min(2, E.round);
      const goals = [...dist].filter(([, v]) => v >= lo && v <= lo + 2);
      if (!goals.length) continue;
      const [goal, opt] = rpick(goals);
      return { wall, st, goal, opt };
    }
    return null;
  },
  setup2(E) {
    E.P = icecrate.gen(E);
    if (!E.P) {
      // sem quebra-cabeça (raríssimo): conta a rodada
      E.round++;
      return;
    }
    const walls = [...E.P.wall];
    E.pillars.forEach((m, k) => {
      m.visible = k < walls.length;
      if (!m.visible) return;
      const [x, z] = icecrate.pos(E, walls[k] % E.n, (walls[k] / E.n) | 0);
      m.position.set(x, 0, z);
    });
    const [gx, gz] = icecrate.pos(E, E.P.goal % E.n, (E.P.goal / E.n) | 0);
    E.goalM.position.set(gx, 0.06, gz);
    icecrate.place(E);
  },
  place(E) {
    E.ci = E.ti = E.P.st % E.n;
    E.cj = E.tj = (E.P.st / E.n) | 0;
    [E.cx, E.cz] = icecrate.pos(E, E.ci, E.cj);
    E.crate.position.set(E.cx, 0, E.cz);
    E.moves = 0;
  },
  update(E, dt) {
    const n = hitsNow(E);
    follow(E, E.cx, E.cz);
    E.arrow.position.y = E.cs + 0.5 + Math.sin(G.t * 4) * 0.1;
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('CAIXAS NO GELO!', 'ICE CRATES!'), L('Golpeie a caixa até o anel dourado', 'Hit the crate onto the gold ring'));
      icecrate.setup2(E);
      return;
    }
    if (!E.P) return;
    // deslizando para a casa de destino
    const [tx, tz] = icecrate.pos(E, E.ti, E.tj);
    const dx = tx - E.cx;
    const dz = tz - E.cz;
    const dd = Math.hypot(dx, dz);
    if (dd > 0.01) {
      const v = Math.min(dd, 7 * dt);
      E.cx += (dx / dd) * v;
      E.cz += (dz / dd) * v;
      E.crate.position.set(E.cx, 0, E.cz);
      if (dd - v <= 0.01) {
        E.cx = tx;
        E.cz = tz;
        sfx.click();
        icecrate.stopped(E);
      }
      return;
    }
    if (plateAt(E, [E.reset]) >= 0 && E.moves > 0) {
      icecrate.place(E);
      say(E, L('DE NOVO', 'RESET'), 'up');
      return;
    }
    if (!n) return;
    const [lx, lz] = loc(E);
    const ax = E.cx - lx;
    const az = E.cz - lz;
    const dir = Math.abs(ax) > Math.abs(az) ? [Math.sign(ax), 0] : [0, Math.sign(az)];
    const [a, b] = icecrate.slide(E.n, E.P.wall, E.ci, E.cj, dir[0], dir[1]);
    if (a === E.ci && b === E.cj) {
      sfx.deny();
      return;
    }
    E.moves++;
    E.ti = a;
    E.tj = b;
    E.ci = a;
    E.cj = b;
    sfx.punch();
  },
  stopped(E) {
    if (E.cj * E.n + E.ci === E.P.goal) {
      E.round++;
      rightAns(E, L('NO ALVO!', 'ON TARGET!'));
      const w = toW(E, E.cx, E.cz);
      ringFx(w.x, w.z, 1, 0xffd23d, 0.5);
      if (E.round >= IC_ROUNDS) {
        icecrate.dim(E);
        complete(E, 1.4 - E.miss * 0.06, L('MESTRE DO GELO!', 'ICE MASTER!'), L(`${IC_ROUNDS} caixas`, `${IC_ROUNDS} crates`), E.x, E.z, { extra: E.miss === 0 });
      } else icecrate.setup2(E);
      return;
    }
    if (E.moves >= E.P.opt + 2) {
      wrongAns(E, L('EMPURRÕES DEMAIS', 'TOO MANY PUSHES'));
      if (E.miss >= TRIES) {
        icecrate.dim(E);
        failed(E, L('As caixas congelaram no lugar errado.', 'The crates froze in the wrong place.'));
        return;
      }
      icecrate.place(E);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no gelo', 'reach the ice') : `${E.round}/${IC_ROUNDS} 📦 · ${E.P ? `${E.moves}/${E.P.opt + 2}` : ''} ${L('empurrões', 'pushes')} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    dropTarget(E);
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`golpeie (ou encoste em) a caixa com a <b>seta dourada</b>: ela desliza para longe de você até bater numa coluna ou na borda. As colunas de pedra não se mexem. Leve a caixa até o anel dourado; o placar mostra o máximo de empurrões (2 a mais que o mínimo). Passar disso conta um erro e a caixa volta; a placa vermelha ↺ recomeça sem erro. ${IC_ROUNDS} caixas; ${TRIES} erros e acabou.`, `hit (or touch) the crate with the <b>gold arrow</b>: it slides away from you until it hits a pillar or the edge. The stone pillars do not move. Get it onto the gold ring; the counter shows the most pushes allowed (2 over the minimum). Going over is a mistake and the crate goes back; the red ↺ plate restarts with no penalty. ${IC_ROUNDS} crates; ${TRIES} mistakes and it is over.`),
});

// ==================================================================
// 153. Curling Neon: golpeie a pedra para deslizar até a casa; corra na frente dela para varrer (desliza mais)
// ==================================================================
const CU_COL = 0x3dc7ff;
const CU_HX = 1.15;
const CU_HZ = 3.7;
const CU_R = 0.22;
const CU_N = 5;
const CU_NEED = 6;
const CU_HOUSE = -2.3;
const CU_RINGS = [0.38, 0.82, 1.24];
const curling = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.4);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(CU_HX * 2, 0.02, CU_HZ * 2), flatMat(0xd8f0ff, 0.25), 0, 0.025, 0);
    frame(g, CU_HX, CU_HZ, lightMat(CU_COL, 0.9));
    const rc = [0xff3355, 0xffffff, 0x3d8bff];
    CU_RINGS.slice().reverse().forEach((r, k) => put(g, mats().ring, lightMat(rc[k], 1.2), 0, 0.04 + k * 0.005, CU_HOUSE, r, 1, r));
    put(g, box(CU_HX * 2, 0.03, 0.06), lightMat(0xffd23d, 0.8), 0, 0.04, 1.9);
    const stones = [];
    for (let k = 0; k < CU_N; k++) {
      const m = new THREE.Group();
      put(m, cyl(), new THREE.MeshLambertMaterial({ color: 0x8a90a0 }), 0, 0.1, 0, CU_R, 0.2, CU_R);
      put(m, cyl(), glowMat(0xffd23d, 1.6), 0, 0.23, 0, 0.06, 0.08, 0.06);
      m.visible = false;
      g.add(m);
      stones.push({ m, x: 0, z: 2.7, vx: 0, vz: 0, live: false });
    }
    const pow = tag(g, '', 0x39ff88, 0, 0.9, 2.7, 0.6, 3);
    const e = hitTarget(s.x, s.z, 0.3, 0.4, L('Pedra', 'Stone'));
    return { kind: 'curling', x: s.x, z: s.z, rot: true, g, stones, pow, e, hits: 0, st: 'idle', cur: -1, score: 0, t: 0, sweep: 0 };
  },
  next(E) {
    E.cur++;
    if (E.cur >= CU_N) return;
    const st = E.stones[E.cur];
    st.x = 0;
    st.z = 2.7;
    st.vx = st.vz = 0;
    st.live = true;
    st.m.visible = true;
    st.m.position.set(0, 0, 2.7);
  },
  points(E) {
    let sc = 0;
    for (const st of E.stones) {
      if (!st.live) continue;
      const d = Math.hypot(st.x, st.z - CU_HOUSE);
      sc += d < CU_RINGS[0] ? 3 : d < CU_RINGS[1] ? 2 : d < CU_RINGS[2] ? 1 : 0;
    }
    return sc;
  },
  update(E, dt) {
    const n = hitsNow(E);
    if (E.st === 'idle') {
      if (!near(E, 3.8)) return;
      E.st = 'run';
      banner(L('CURLING NEON!', 'NEON CURLING!'), L(`Faça ${CU_NEED} pontos com ${CU_N} pedras`, `Score ${CU_NEED} points with ${CU_N} stones`));
      curling.next(E);
      return;
    }
    const st = E.stones[E.cur];
    const moving = E.stones.some((o) => o.live && Math.hypot(o.vx, o.vz) > 0.04);
    if (!moving) {
      for (const o of E.stones) o.vx = o.vz = 0;
      if (st && st.z < 2.2) {
        // a pedra parou: conta os pontos e passa para a próxima
        E.score = curling.points(E);
        if (E.score >= CU_NEED) {
          curling.dim(E);
          complete(E, 1.2 + (E.cur < 3 ? 0.3 : 0), L('NA CASA!', 'IN THE HOUSE!'), L(`${E.score} pontos`, `${E.score} points`), E.x, E.z, { extra: E.cur < 3 });
          return;
        }
        say(E, L(`${E.score} PONTOS`, `${E.score} POINTS`), 'up', 0, CU_HOUSE);
        curling.next(E);
        if (E.cur >= CU_N) {
          curling.dim(E);
          failed(E, L(`Só ${E.score} pontos com ${CU_N} pedras.`, `Only ${E.score} points with ${CU_N} stones.`));
          return;
        }
      }
      const s2 = E.stones[E.cur];
      follow(E, s2.x, s2.z);
      E.t += dt;
      const pw = 0.5 - 0.5 * Math.cos(E.t * 2.4);
      const k = Math.round(pw * 8);
      setTag(E.pow, '▮'.repeat(k) + '▯'.repeat(8 - k), pw > 0.75 ? 0xff3355 : pw > 0.4 ? 0xffd23d : 0x39ff88);
      E.pow.visible = true;
      if (!n) return;
      const [lx, lz] = loc(E);
      // lança para longe do jogador, sempre para cima (no máximo ~22° de lado)
      let ax = s2.x - lx;
      let az = Math.min(-0.2, s2.z - lz);
      const l = Math.hypot(ax, az) || 1;
      ax /= l;
      az /= l;
      if (Math.abs(ax) > 0.37) {
        ax = Math.sign(ax) * 0.37;
        az = -Math.sqrt(1 - ax * ax);
      }
      const v = 2.0 + pw * 2.8;
      s2.vx = ax * v;
      s2.vz = az * v;
      s2.z = 2.15;
      E.pow.visible = false;
      sfx.punch();
      return;
    }
    // varrer: o jogador logo à frente da pedra que anda deixa o gelo mais liso
    const [lx, lz] = loc(E);
    const steps = 3;
    const h = dt / steps;
    for (let it = 0; it < steps; it++) {
      for (const o of E.stones) {
        if (!o.live) continue;
        o.x += o.vx * h;
        o.z += o.vz * h;
        if (Math.abs(o.x) > CU_HX - CU_R || o.z < -CU_HZ + CU_R) {
          // fora da pista: pedra perdida
          o.live = false;
          o.m.visible = false;
          o.vx = o.vz = 0;
          say(E, L('FORA!', 'OUT!'), 'hurt', clamp(o.x, -CU_HX, CU_HX), Math.max(o.z, -CU_HZ));
        }
      }
      for (let i = 0; i < CU_N; i++)
        for (let j = i + 1; j < CU_N; j++) {
          const a = E.stones[i];
          const b = E.stones[j];
          if (!a.live || !b.live) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dd = Math.hypot(dx, dz);
          if (dd >= CU_R * 2 || dd < 1e-4) continue;
          const nx = dx / dd;
          const nz = dz / dd;
          const ov = (CU_R * 2 - dd) / 2;
          a.x -= nx * ov;
          a.z -= nz * ov;
          b.x += nx * ov;
          b.z += nz * ov;
          const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (rel <= 0) continue;
          a.vx -= rel * nx * 0.92;
          a.vz -= rel * nz * 0.92;
          b.vx += rel * nx * 0.92;
          b.vz += rel * nz * 0.92;
          sfx.click();
        }
    }
    let sweeping = false;
    for (const o of E.stones) {
      if (!o.live) continue;
      const sp = Math.hypot(o.vx, o.vz);
      if (sp <= 0) continue;
      const ahead = ((lx - o.x) * o.vx + (lz - o.z) * o.vz) / sp;
      const side = Math.abs(((lx - o.x) * o.vz - (lz - o.z) * o.vx) / sp);
      const sw = ahead > 0.1 && ahead < 1.4 && side < 0.7;
      if (sw) sweeping = true;
      const k = Math.max(0, sp - (sw ? 0.45 : 0.95) * dt) / sp;
      o.vx *= k;
      o.vz *= k;
      o.m.position.set(o.x, 0, o.z);
    }
    E.sweep -= dt;
    if (sweeping && E.sweep <= 0) {
      E.sweep = 0.6;
      say(E, L('VARRE!', 'SWEEP!'), 'up', lx, lz);
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na pista', 'reach the sheet') : `${E.score}/${CU_NEED} ${L('pts', 'pts')} · 🥌 ${Math.max(0, CU_N - E.cur)}/${CU_N}`),
  dim(E) {
    dropTarget(E);
    E.pow.visible = false;
  },
  reload(E) {
    resetHit(E);
  },
  intro: () => L(`golpeie (ou encoste em) a pedra quando tudo estiver parado: ela desliza para longe de você com a força da barra em cima dela. Pedra no centro vale 3, no anel do meio 2 e no de fora 1; pedras de antes continuam valendo (e dá para empurrar uma com a outra). Corra logo à frente da pedra para varrer o gelo: ela desliza mais. Faça ${CU_NEED} pontos com ${CU_N} pedras.`, `hit (or touch) the stone while everything is still: it slides away from you with the strength of the bar above it. A stone in the center is worth 3, the middle ring 2 and the outer ring 1; earlier stones keep counting (and can be knocked around). Run just ahead of a moving stone to sweep the ice: it slides farther. Score ${CU_NEED} points with ${CU_N} stones.`),
});

// ==================================================================
// 154. Corda Bamba: atravesse o abismo andando em cima do cabo de luz; rajadas de vento empurram de lado
// ==================================================================
const RO_COL = 0xffb347;
const RO_HX = 1.9;
const RO_HZ = 3;
const RO_PATHS = [
  [[0, 3], [-1.2, 1.5], [1.1, 0], [-1, -1.5], [0, -3]],
  [[0, 3], [1.2, 1.6], [1.2, 0.2], [-1.2, -0.6], [-0.4, -3]],
  [[0, 3], [-1.3, 2], [-1.3, 0.4], [1.1, -0.9], [1.1, -2.2], [0, -3]],
];
const rope = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.9);
    if (!s) return null;
    const g = scrGroup(s);
    put(g, box(RO_HX * 2, 0.02, RO_HZ * 2), flatMat(0x000000, 0.88), 0, 0.03, 0);
    frame(g, RO_HX, RO_HZ, lightMat(0xff3355, 0.6));
    const path = pick(RO_PATHS);
    const ropeMat = lightMat(RO_COL, 1.6);
    for (let k = 0; k < path.length - 1; k++) {
      const [ax, az] = path[k];
      const [bx, bz] = path[k + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const m = put(g, box(len + 0.1, 0.05, 0.14), ropeMat, (ax + bx) / 2, 0.07, (az + bz) / 2);
      m.rotation.y = -Math.atan2(bz - az, bx - ax);
      put(g, cyl(), mats().metal, ax, 0.12, az, 0.1, 0.24, 0.1);
    }
    const start = plate(g, 0, RO_HZ + 0.6, 1.6, 1.2, 0xffffff, 0.6);
    const goal = plate(g, path[path.length - 1][0], -RO_HZ - 0.6, 1.6, 1.2, 0xffd23d, 1);
    const wind = tag(g, '', 0x9ad7ff, 0, 2.2, 0, 0.8, 4);
    wind.visible = false;
    return { kind: 'rope', x: s.x, z: s.z, rot: true, g, path, start, goal, wind, ropeMat, st: 'idle', miss: 0, on: false, gt: 3, gd: 0, warn: false };
  },
  off(E, lx, lz) {
    let best = 9;
    const P = E.path;
    for (let k = 0; k < P.length - 1; k++) best = Math.min(best, segDist(lx, lz, P[k][0], P[k][1], P[k + 1][0], P[k + 1][1]));
    return best;
  },
  update(E, dt) {
    const p = G.player;
    if (E.st === 'idle') {
      if (plateAt(E, [E.start]) < 0) return;
      E.st = 'run';
      banner(L('CORDA BAMBA!', 'TIGHTROPE!'), L('Atravesse em cima do cabo de luz', 'Cross on top of the light cable'));
    }
    const [lx, lz] = loc(E);
    const inside = p.alive && Math.abs(lx) < RO_HX && Math.abs(lz) < RO_HZ;
    if (plateAt(E, [E.start]) >= 0) E.on = true;
    if (E.on && plateAt(E, [E.goal], 0) >= 0) {
      rope.dim(E);
      complete(E, 1.3 - E.miss * 0.05, L('EQUILIBRISTA!', 'TIGHTROPE WALKER!'), L(`${E.miss} quedas`, `${E.miss} falls`), E.x, E.z, { extra: E.miss === 0 });
      return;
    }
    if (inside && !E.on) {
      // entrou no abismo sem passar pela largada
      say(E, L('COMECE NA LARGADA', 'START AT THE START'), 'up', lx, lz);
      sendTo(E, 0, RO_HZ + 0.6);
      return;
    }
    if (E.on && (inside || (Math.abs(lz) < RO_HZ && Math.abs(lx) < RO_HX + 0.6)) && rope.off(E, lx, lz) > 0.36) {
      // caiu
      const w = toW(E, lx, lz);
      burst(w.x, 0.2, w.z, RO_COL, 18, 3, 0.07, 0.6, { up: -1 });
      wrongAns(E, L('CAIU!', 'FELL!'));
      sendTo(E, 0, RO_HZ + 0.6);
      E.gt = 2.5;
      E.wind.visible = false;
      E.warn = false;
      if (E.miss >= TRIES) {
        rope.dim(E);
        failed(E, L('O abismo venceu.', 'The chasm won.'));
      }
      return;
    }
    // saiu andando pelo lado de fora: tem que recomeçar na largada
    if (E.on && !inside && plateAt(E, [E.start, E.goal], 0) < 0) E.on = false;
    // rajadas de vento (avisam antes)
    if (!E.on || !inside) return;
    E.gt -= dt;
    if (!E.warn && E.gt <= 0.9) {
      E.warn = true;
      E.gd = Math.random() < 0.5 ? -1 : 1;
      E.wind.visible = true;
      setTag(E.wind, E.gd < 0 ? L('⇠⇠ VENTO', '⇠⇠ WIND') : L('VENTO ⇢⇢', 'WIND ⇢⇢'), 0x9ad7ff);
      E.wind.position.set(lx, 2.2, lz);
    }
    if (E.warn) E.wind.position.set(lx, 2.2, lz);
    if (E.gt <= 0) {
      E.warn = false;
      E.wind.visible = false;
      E.gt = 2.4 + Math.random() * 1.8;
      const f = 1.6 + Math.min(1.6, G.floor / 20);
      const RC = Math.SQRT1_2;
      p.kx = (p.kx || 0) + E.gd * RC * f;
      p.kz = (p.kz || 0) - E.gd * RC * f;
      sfx.click();
    }
  },
  hud: (E) => (E.st === 'idle' ? L('pise na largada', 'step on the start') : `${E.miss}/${TRIES} ${L('quedas', 'falls')}`),
  dim(E) {
    E.wind.visible = false;
  },
  intro: () => L(`pise na largada e atravesse o abismo andando em cima do cabo de luz até a placa amarela. Saiu do cabo, caiu: volta para a largada. Rajadas de vento empurram de lado (a seta avisa antes: incline para o outro lado). ${TRIES} quedas e acabou.`, `step on the start and cross the chasm walking on the light cable to the yellow plate. Step off the cable and you fall back to the start. Wind gusts push you sideways (the arrow warns first: lean the other way). ${TRIES} falls and it is over.`),
});

// ==================================================================
// 155. Joias em Linha: fique numa joia e depois na vizinha para trocar; 3 iguais em linha somem
// ==================================================================
const JW_COL = 0xff4df0;
const JW_N = 5;
const JW_CS = 0.85;
const JW_NEED = 18;
const JW_MOVES = 12;
const JW_HUES = [0xff3355, 0x39ff88, 0x3d8bff, 0xffd23d, 0xff4df0];
let jwGeo = null;
const jewels = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.1);
    if (!s) return null;
    const g = scrGroup(s);
    jwGeo = jwGeo || new THREE.OctahedronGeometry(0.24, 0);
    const cells = [];
    const gems = [];
    for (let k = 0; k < JW_N * JW_N; k++) {
      const x = ((k % JW_N) - (JW_N - 1) / 2) * JW_CS;
      const z = (((k / JW_N) | 0) - (JW_N - 1) / 2) * JW_CS;
      cells.push(plate(g, x, z, JW_CS - 0.05, JW_CS - 0.05, 0x5a4a8a, 0.4));
      const mat = lightMat(0xffffff, 1.6);
      gems.push({ m: put(g, jwGeo, mat, x, 0.55, z), mat, y: 0.55 });
    }
    return { kind: 'jewels', x: s.x, z: s.z, rot: true, g, cells, gems, b: [], st: 'idle', miss: 0, got: 0, moves: 0, sel: -1, phase: 'play', t: 0 };
  },
  matches(b) {
    const out = new Set();
    for (let j = 0; j < JW_N; j++)
      for (let i = 0; i < JW_N; i++) {
        const c = b[j * JW_N + i];
        if (c < 0) continue;
        if (i <= JW_N - 3 && b[j * JW_N + i + 1] === c && b[j * JW_N + i + 2] === c) for (let k = i; k < JW_N && b[j * JW_N + k] === c; k++) out.add(j * JW_N + k);
        if (j <= JW_N - 3 && b[(j + 1) * JW_N + i] === c && b[(j + 2) * JW_N + i] === c) for (let k = j; k < JW_N && b[k * JW_N + i] === c; k++) out.add(k * JW_N + i);
      }
    return out;
  },
  hasMove(b) {
    for (let k = 0; k < b.length; k++)
      for (const o of [1, JW_N]) {
        const q = k + o;
        if (q >= b.length || (o === 1 && q % JW_N === 0)) continue;
        [b[k], b[q]] = [b[q], b[k]];
        const ok = jewels.matches(b).size > 0;
        [b[k], b[q]] = [b[q], b[k]];
        if (ok) return true;
      }
    return false;
  },
  fill(E) {
    const nc = 5;
    for (let t = 0; t < 50; t++) {
      E.b = [];
      for (let k = 0; k < JW_N * JW_N; k++) {
        let c;
        do c = rint(0, nc - 1);
        while ((k % JW_N >= 2 && E.b[k - 1] === c && E.b[k - 2] === c) || (k >= JW_N * 2 && E.b[k - JW_N] === c && E.b[k - JW_N * 2] === c));
        E.b.push(c);
      }
      if (jewels.hasMove(E.b)) break;
    }
  },
  paint(E) {
    E.gems.forEach((o, k) => {
      const c = E.b[k];
      o.m.visible = c >= 0;
      if (c >= 0) setLight(o.mat, JW_HUES[c], 1.6);
      o.m.scale.setScalar(k === E.sel ? 1.35 : 1);
    });
    E.cells.forEach((c, k) => setLight(c.ring, k === E.sel ? 0xffffff : 0x5a4a8a, k === E.sel ? 1.6 : 0.4));
  },
  // limpa as linhas, derruba as joias de cima e enche o topo (em passos, para dar para ver)
  step(E) {
    const m = jewels.matches(E.b);
    if (!m.size) {
      E.phase = 'play';
      if (!jewels.hasMove(E.b)) {
        say(E, L('EMBARALHANDO', 'SHUFFLING'), 'up');
        jewels.fill(E);
      }
      jewels.paint(E);
      return;
    }
    E.got += m.size;
    sfx.coin();
    for (const k of m) {
      const c = E.cells[k];
      const w = toW(E, c.x, c.z);
      burst(w.x, 0.6, w.z, JW_HUES[E.b[k]], 8, 3, 0.06, 0.4, { up: 1.5 });
      E.b[k] = -1;
    }
    if (m.size >= 4) say(E, L(`+${m.size} COMBO!`, `+${m.size} COMBO!`), 'crit');
    const fresh = [];
    for (let i = 0; i < JW_N; i++) {
      const col = [];
      for (let j = JW_N - 1; j >= 0; j--) if (E.b[j * JW_N + i] >= 0) col.push(E.b[j * JW_N + i]);
      for (let j = JW_N - 1, r = 0; j >= 0; j--, r++) {
        E.b[j * JW_N + i] = r < col.length ? col[r] : -1;
        if (r >= col.length) fresh.push(j * JW_N + i);
      }
    }
    // joias novas: sorteia uma cor que não fecha linha na hora (senão uma troca vira uma chuva de cascatas grátis)
    for (const k of fresh) {
      const bad = new Set();
      for (let c = 0; c < 5; c++) {
        E.b[k] = c;
        if (jewels.matches(E.b).has(k)) bad.add(c);
      }
      const ok = [0, 1, 2, 3, 4].filter((c) => !bad.has(c));
      E.b[k] = ok.length ? rpick(ok) : rint(0, 4);
    }
    E.phase = 'fall';
    E.t = 0.45;
    jewels.paint(E);
  },
  update(E, dt) {
    for (const o of E.gems) o.m.rotation.y += dt * 1.5;
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('JOIAS EM LINHA!', 'JEWEL LINES!'), L('Troque vizinhas para alinhar 3 iguais', 'Swap neighbors to line up 3 of a kind'));
      jewels.fill(E);
      jewels.paint(E);
      return;
    }
    if (E.phase === 'fall') {
      dwellHold(E, E.cells);
      E.t -= dt;
      if (E.t > 0) return;
      jewels.step(E);
      if (E.phase === 'play') jewels.end(E);
      return;
    }
    const k = dwell(E, E.cells, dt, 0.35);
    if (k < 0) return;
    if (E.sel < 0 || k === E.sel) {
      E.sel = k === E.sel ? -1 : k;
      sfx.click();
      jewels.paint(E);
      return;
    }
    const a = E.sel;
    const adj = (Math.abs(a - k) === 1 && ((a / JW_N) | 0) === ((k / JW_N) | 0)) || Math.abs(a - k) === JW_N;
    if (!adj) {
      E.sel = k;
      sfx.click();
      jewels.paint(E);
      return;
    }
    E.sel = -1;
    [E.b[a], E.b[k]] = [E.b[k], E.b[a]];
    if (!jewels.matches(E.b).size) {
      [E.b[a], E.b[k]] = [E.b[k], E.b[a]];
      wrongAns(E, L('NÃO FORMA LINHA', 'NO LINE'));
      jewels.paint(E);
      if (E.miss >= TRIES) failed(E, L('As joias não se alinharam.', 'The jewels did not line up.'));
      return;
    }
    E.moves++;
    jewels.step(E);
  },
  end(E) {
    if (E.got >= JW_NEED) complete(E, 1.2 + (E.moves <= 8 ? 0.3 : 0), L('JOALHEIRO!', 'JEWELER!'), L(`${E.got} joias em ${E.moves} trocas`, `${E.got} jewels in ${E.moves} swaps`), E.x, E.z, { extra: E.moves <= 7 });
    else if (E.moves >= JW_MOVES) failed(E, L(`Só ${E.got} joias em ${JW_MOVES} trocas.`, `Only ${E.got} jewels in ${JW_MOVES} swaps.`));
  },
  hud: (E) => (E.st === 'idle' ? L('chegue nas joias', 'reach the jewels') : `${Math.min(E.got, JW_NEED)}/${JW_NEED} 💎 · ${E.moves}/${JW_MOVES} ${L('trocas', 'swaps')} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    for (const o of E.gems) o.m.visible = false;
  },
  intro: () => L(`fique parado numa joia para escolher (ela cresce) e depois na vizinha (lado, cima ou baixo) para trocar as duas. 3 ou mais iguais em linha somem e as de cima caem. Junte ${JW_NEED} joias em ${JW_MOVES} trocas; troca que não forma linha conta um erro (${TRIES} e acabou).`, `stand still on a jewel to pick it (it grows), then on a neighbor (side, up or down) to swap them. 3 or more alike in a line vanish and the ones above fall. Collect ${JW_NEED} jewels in ${JW_MOVES} swaps; a swap with no line is a mistake (${TRIES} and it is over).`),
});

// ==================================================================
// 156. Funde os Números: tabuleiro 4×4; as placas de seta empurram tudo; números iguais se somam. Chegue no 64
// ==================================================================
const MG_COL = 0xffd23d;
const MG_N = 4;
const MG_CS = 0.74;
const MG_GOAL = 64;
const MG_HUE = { 2: 0x3d8bff, 4: 0x3dc7ff, 8: 0x39ff88, 16: 0xffd23d, 32: 0xff9a3d, 64: 0xff3355, 128: 0xff4df0 };
const merge = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 2.7);
    if (!s) return null;
    const g = scrGroup(s);
    const cells = [];
    const tags = [];
    for (let k = 0; k < MG_N * MG_N; k++) {
      const x = ((k % MG_N) - (MG_N - 1) / 2) * MG_CS;
      const z = (((k / MG_N) | 0) - (MG_N - 1) / 2) * MG_CS;
      const fill = flatMat(0x222a3a, 0.7);
      put(g, box(MG_CS - 0.06, 0.05, MG_CS - 0.06), fill, x, 0.04, z);
      cells.push(fill);
      tags.push(tag(g, '', 0xffffff, x, 0.5, z, 0.55, 1.4));
    }
    frame(g, (MG_N * MG_CS) / 2 + 0.06, (MG_N * MG_CS) / 2 + 0.06, lightMat(MG_COL, 0.9));
    const D = 2.35;
    const arrows = [
      [0, -D, '▲'],
      [D, 0, '▶'],
      [0, D, '▼'],
      [-D, 0, '◀'],
    ];
    const plates = arrows.map(([x, z, t]) => {
      const q = plate(g, x, z, 1.05, 1.05, 0x9ad7ff, 0.8);
      tag(g, t, 0x9ad7ff, x, 0.55, z, 0.7);
      return q;
    });
    return { kind: 'merge', x: s.x, z: s.z, rot: true, g, cells, tags, plates, b: [], st: 'idle', best: 0, moves: 0 };
  },
  add(E) {
    const free = [];
    E.b.forEach((v, k) => !v && free.push(k));
    if (free.length) E.b[rpick(free)] = Math.random() < 0.88 ? 2 : 4;
  },
  // empurra para a direção d (índice em DIRS); devolve se algo mexeu
  slide(E, d) {
    const [dx, dz] = DIRS[d];
    let moved = false;
    for (let line = 0; line < MG_N; line++) {
      // casas da linha, da frente (lado da seta) para trás
      const idx = [];
      for (let t = 0; t < MG_N; t++) {
        const f = MG_N - 1 - t;
        const i = dx ? (dx > 0 ? f : t) : line;
        const j = dz ? (dz > 0 ? f : t) : line;
        idx.push(j * MG_N + i);
      }
      const vals = idx.map((k) => E.b[k]).filter((v) => v);
      const out = [];
      for (let t = 0; t < vals.length; t++) {
        if (vals[t] === vals[t + 1]) {
          out.push(vals[t] * 2);
          E.best = Math.max(E.best, vals[t] * 2);
          t++;
        } else out.push(vals[t]);
      }
      idx.forEach((k, t) => {
        const v = out[t] || 0;
        if (E.b[k] !== v) moved = true;
        E.b[k] = v;
      });
    }
    return moved;
  },
  canMove(E) {
    if (E.b.some((v) => !v)) return true;
    for (let k = 0; k < E.b.length; k++) {
      if (k % MG_N < MG_N - 1 && E.b[k] === E.b[k + 1]) return true;
      if (k + MG_N < E.b.length && E.b[k] === E.b[k + MG_N]) return true;
    }
    return false;
  },
  paint(E) {
    E.b.forEach((v, k) => {
      setTag(E.tags[k], v ? String(v) : '', 0xffffff);
      E.cells[k].color.setHex(v ? MG_HUE[v] || 0xffffff : 0x222a3a);
    });
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.2)) return;
      E.st = 'run';
      banner(L('FUNDE OS NÚMEROS!', 'MERGE THE NUMBERS!'), L(`Junte iguais até chegar no ${MG_GOAL}`, `Merge equal tiles up to ${MG_GOAL}`));
      E.b = new Array(MG_N * MG_N).fill(0);
      merge.add(E);
      merge.add(E);
      merge.paint(E);
      return;
    }
    const k = dwellRep(E, E.plates, dt, 0.3, 0.55);
    if (k < 0) return;
    if (!merge.slide(E, k)) {
      sfx.deny();
      return;
    }
    E.moves++;
    sfx.click();
    merge.add(E);
    merge.paint(E);
    if (E.best >= MG_GOAL) {
      merge.dim(E);
      complete(E, 1.3 + (E.moves <= 45 ? 0.2 : 0), L(`CHEGOU NO ${MG_GOAL}!`, `REACHED ${MG_GOAL}!`), L(`${E.moves} jogadas`, `${E.moves} moves`), E.x, E.z, { extra: E.moves <= 40 });
    } else if (!merge.canMove(E)) {
      merge.dim(E);
      failed(E, L(`Tabuleiro cheio (o maior foi ${E.best}).`, `Board full (best was ${E.best}).`));
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no tabuleiro', 'reach the board') : `${L('maior', 'best')} ${E.best || 2}/${MG_GOAL} · ${E.moves} ${L('jogadas', 'moves')}`),
  dim(E) {
    for (const t of E.tags) t.visible = false;
  },
  intro: () => L(`fique parado numa placa de seta para empurrar todos os números para aquele lado (parado nela, empurra de novo). Dois números iguais que se encostam viram um só com a soma, e a cada jogada nasce um 2 (às vezes um 4). Chegue no ${MG_GOAL}; com o tabuleiro cheio e sem jogada, acabou.`, `stand still on an arrow plate to push every number that way (stay on it to push again). Two equal numbers that bump merge into their sum, and each move spawns a 2 (sometimes a 4). Reach ${MG_GOAL}; with the board full and no move left, it is over.`),
});

// ==================================================================
// 157. Pixel Lógico: nonograma 5×5. Os números dizem os blocos pintados de cada linha e coluna
// ==================================================================
const PX_COL = 0x39ff88;
const PX_N = 5;
const PX_CS = 0.78;
const PX_HINT = 35;
const PX_PICS = [
  ['.#.#.', '#####', '#####', '.###.', '..#..'],
  ['..#..', '.###.', '#.#.#', '..#..', '..#..'],
  ['..#..', '..#..', '#####', '..#..', '..#..'],
  ['.###.', '#.#.#', '#####', '.#.#.', '#.#.#'],
  ['#...#', '#...#', '.###.', '..#..', '.###.'],
  ['....#', '...#.', '#.#..', '.#...', '#.#..'],
  ['..#..', '#####', '.###.', '.#.#.', '#...#'],
  ['..#..', '.###.', '#####', '.#.#.', '.###.'],
  ['#.#.#', '.###.', '##.##', '.###.', '#.#.#'],
  ['.##..', '###..', '.####', '.###.', '..#..'],
  ['##.##', '#...#', '..#..', '#...#', '##.##'],
  ['.#...', '###..', '.#.#.', '...##', '..###'],
];
const runs = (arr) => {
  const out = [];
  let c = 0;
  for (const v of arr) {
    if (v) c++;
    else if (c) {
      out.push(c);
      c = 0;
    }
  }
  if (c) out.push(c);
  return out.length ? out : [0];
};
// número de dica que guarda o próprio texto (para recolorir)
function ctag(g, v, x, z) {
  const t = tag(g, String(v), 0xffffff, x, 0.3, z, 0.42);
  t.userData.txt = String(v);
  return t;
}
const pixel = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.3);
    if (!s) return null;
    const g = scrGroup(s);
    const pic = pick(PX_PICS);
    const sol = [];
    for (let j = 0; j < PX_N; j++) for (let i = 0; i < PX_N; i++) sol.push(pic[j][i] === '#');
    const off = 0.35;
    const cells = [];
    for (let k = 0; k < PX_N * PX_N; k++) cells.push(plate(g, ((k % PX_N) - (PX_N - 1) / 2) * PX_CS + off, (((k / PX_N) | 0) - (PX_N - 1) / 2) * PX_CS + off, PX_CS - 0.05, PX_CS - 0.05, 0x2a6a4a, 0.4));
    const half = (PX_N * PX_CS) / 2;
    const rowC = [];
    const colC = [];
    for (let j = 0; j < PX_N; j++) {
      const r = runs(sol.slice(j * PX_N, j * PX_N + PX_N));
      rowC.push({ want: r.join(','), tags: r.map((v, t) => ctag(g, v, -half + off - 0.3 - (r.length - 1 - t) * 0.36, (j - (PX_N - 1) / 2) * PX_CS + off)) });
    }
    for (let i = 0; i < PX_N; i++) {
      const r = runs([0, 1, 2, 3, 4].map((j) => sol[j * PX_N + i]));
      colC.push({ want: r.join(','), tags: r.map((v, t) => ctag(g, v, (i - (PX_N - 1) / 2) * PX_CS + off, -half + off - 0.3 - (r.length - 1 - t) * 0.36)) });
    }
    const gold = cells.map((c) => {
      const m = put(g, mats().ring, lightMat(0xffd23d, 2), c.x, 0.07, c.z, PX_CS * 0.42, 1, PX_CS * 0.42);
      m.visible = false;
      return m;
    });
    return { kind: 'pixel', x: s.x, z: s.z, rot: true, g, sol, cells, rowC, colC, gold, on: new Set(), lock: new Set(), st: 'idle', ht: 0, hints: 0 };
  },
  paint(E) {
    E.lines = 0;
    const paintTags = (list, ok) => list.forEach((t) => setTag(t, t.userData.txt, ok ? 0x39ff88 : 0xffffff));
    E.rowC.forEach((r, j) => {
      r.ok = runs([0, 1, 2, 3, 4].map((i) => E.on.has(j * PX_N + i))).join(',') === r.want;
      if (r.ok) E.lines++;
      paintTags(r.tags, r.ok);
    });
    E.colC.forEach((c, i) => {
      c.ok = runs([0, 1, 2, 3, 4].map((j) => E.on.has(j * PX_N + i))).join(',') === c.want;
      if (c.ok) E.lines++;
      paintTags(c.tags, c.ok);
    });
    E.cells.forEach((c, k) => {
      const on = E.on.has(k);
      c.fill.color.setHex(on ? 0x39ff88 : 0x2a6a4a);
      c.fill.opacity = on ? 0.75 : 0.12;
      setLight(c.ring, on ? 0x39ff88 : 0x2a6a4a, on ? 1.2 : 0.4);
    });
  },
  hint(E) {
    const list = [];
    E.sol.forEach((v, k) => v && !E.lock.has(k) && list.push(k));
    if (list.length <= 2) return;
    const k = rpick(list);
    E.lock.add(k);
    E.on.add(k);
    E.gold[k].visible = true;
    E.hints++;
    const c = E.cells[k];
    const w = toW(E, c.x, c.z);
    ringFx(w.x, w.z, 0.7, 0xffd23d, 0.5);
    say(E, L('DICA', 'HINT'), 'up', c.x, c.z);
    sfx.coin();
    pixel.paint(E);
    pixel.check(E);
  },
  check(E) {
    if (E.lines !== PX_N * 2) return;
    E.cells.forEach((c, i) => {
      if (!E.on.has(i)) return;
      const w = toW(E, c.x, c.z);
      burst(w.x, 0.4, w.z, 0x39ff88, 5, 2, 0.05, 0.4, { up: 1.5 });
    });
    complete(E, Math.max(1, 1.4 - E.hints * 0.08), L('FIGURA REVELADA!', 'PICTURE REVEALED!'), L(`${E.hints} dicas`, `${E.hints} hints`), E.x, E.z, { extra: E.hints === 0 });
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.6)) return;
      E.st = 'run';
      banner(L('PIXEL LÓGICO!', 'LOGIC PIXELS!'), L('Pinte as casas seguindo os números', 'Paint the cells following the numbers'));
      pixel.paint(E);
      return;
    }
    E.ht += dt;
    if (E.ht >= PX_HINT) {
      E.ht = 0;
      pixel.hint(E);
    }
    const k = dwell(E, E.cells, dt, 0.35);
    if (k < 0) return;
    if (E.lock.has(k)) {
      sfx.deny();
      return;
    }
    if (E.on.has(k)) E.on.delete(k);
    else E.on.add(k);
    sfx.click();
    pixel.paint(E);
    pixel.check(E);
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no quadro', 'reach the grid') : `${E.lines || 0}/${PX_N * 2} ${L('linhas', 'lines')} ✔ · ${L('dicas', 'hints')} ${E.hints}`),
  reload(E) {
    E.on = new Set();
    E.lock = new Set();
    for (const m of E.gold) m.visible = false;
  },
  intro: () => L(`fique parado numa casa para pintar ou apagar. Os números na frente de cada linha e em cima de cada coluna dizem os blocos seguidos de casas pintadas, na ordem (2 1 = duas pintadas, um vão, uma pintada). O número fica verde quando a linha está certa; com tudo verde a figura aparece. A cada ${PX_HINT}s uma casa certa acende em dourado de dica.`, `stand still on a cell to paint or clear it. The numbers before each row and above each column give the runs of painted cells, in order (2 1 = two painted, a gap, one painted). A number turns green when its line is right; with everything green the picture shows up. Every ${PX_HINT}s a correct cell lights up gold as a hint.`),
});

// ==================================================================
// 158. Revezamento da Tocha: pegue a tocha e acenda os braseiros na ordem antes que ela apague. Água apaga!
// ==================================================================
const TO_COL = 0xff9a3d;
const TO_R = 3.3;
const to_leg = () => (G.floor >= 15 ? 2.6 : 3.0);
const torch = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 4.1);
    if (!s) return null;
    const g = groupAt(s.x, s.z);
    put(g, mats().ring, lightMat(TO_COL, 0.7), 0, 0.03, 0, 4.2, 1, 4.2);
    put(g, cyl(), mats().metal, 0, 0.45, 0, 0.3, 0.9, 0.3);
    const flameMat = glowMat(0xffb347, 2.6);
    const flame = put(g, sphere(), flameMat, 0, 1.15, 0, 0.18, 0.3, 0.18);
    const n = floor >= 12 ? 5 : 4;
    const a0 = rr(0, Math.PI * 2);
    const order = [];
    for (let k = 0; k < n; k++) order.push(k);
    for (let k = n - 1; k > 0; k--) {
      const j = ri(0, k);
      [order[k], order[j]] = [order[j], order[k]];
    }
    const brz = [];
    for (let k = 0; k < n; k++) {
      const a = a0 + (k / n) * Math.PI * 2 + rr(-0.2, 0.2);
      const x = Math.cos(a) * TO_R;
      const z = Math.sin(a) * TO_R;
      put(g, cyl(), mats().dark, x, 0.35, z, 0.32, 0.7, 0.32);
      const bowl = lightMat(0x553322, 1);
      put(g, cyl(), bowl, x, 0.75, z, 0.42, 0.12, 0.42);
      const fire = put(g, sphere(), glowMat(0xff6a1a, 2.6), x, 1.05, z, 0.26, 0.4, 0.26);
      fire.visible = false;
      const num = tag(g, String(order[k] + 1), 0xffd23d, x, 1.8, z, 0.7);
      brz.push({ x, z, n: order[k], bowl, fire, num, lit: false });
    }
    // poças d'água entre os braseiros (desvie com a tocha na mão)
    const pools = [];
    for (let k = 0; k < (floor >= 8 ? 4 : 3); k++) {
      const a = a0 + ((k + 0.5) / n) * Math.PI * 2;
      const r = rr(1.2, 2.3);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      put(g, mats().disc, flatMat(0x3d8bff, 0.45), x, 0.04, z, 0.55, 1, 0.55);
      put(g, mats().ring, lightMat(0x3d8bff, 1), x, 0.05, z, 0.58, 1, 0.58);
      pools.push({ x, z });
    }
    const held = put(g, sphere(), glowMat(0xffb347, 2.6), 0, 2, 0, 0.18, 0.3, 0.18);
    held.visible = false;
    return { kind: 'torch', x: s.x, z: s.z, rot: false, g, flame, held, brz, pools, st: 'idle', miss: 0, carry: false, next: 0, t: 0 };
  },
  drop(E, msg) {
    E.carry = false;
    E.held.visible = false;
    E.flame.visible = true;
    E.next = 0;
    for (const b of E.brz) {
      b.lit = false;
      b.fire.visible = false;
      setLight(b.bowl, 0x553322, 1);
    }
    wrongAns(E, msg);
    if (E.miss >= TRIES) {
      torch.dim(E);
      failed(E, L('A tocha apagou vezes demais.', 'The torch went out too many times.'));
    }
  },
  update(E, dt) {
    const p = G.player;
    const lx = p.x - E.x;
    const lz = p.z - E.z;
    if (E.st === 'idle') {
      if (!near(E, 4.4)) return;
      E.st = 'run';
      banner(L('TOCHA ACESA!', 'TORCH RELAY!'), L('Pegue a tocha e acenda os braseiros na ordem', 'Grab the torch and light the braziers in order'));
    }
    if (!E.carry) {
      if (Math.hypot(lx, lz) < 0.9 && p.alive) {
        E.carry = true;
        E.held.visible = true;
        E.flame.visible = false;
        E.t = to_leg() + 0.8;
        sfx.coin();
        say(E, L('CORRA!', 'RUN!'), 'crit');
      }
      return;
    }
    E.t -= dt;
    const k = clamp(E.t / to_leg(), 0.15, 1);
    E.held.position.set(lx, 2 + Math.sin(G.t * 20) * 0.04, lz);
    E.held.scale.set(0.18 * k + 0.05, 0.3 * k + 0.06, 0.18 * k + 0.05);
    if (E.t <= 0) return torch.drop(E, L('APAGOU!', 'IT WENT OUT!'));
    for (const q of E.pools)
      if (Math.hypot(lx - q.x, lz - q.z) < 0.55) {
        burst(p.x, 1.6, p.z, 0x9ad7ff, 14, 3, 0.06, 0.5, { up: 1 });
        return torch.drop(E, L('APAGOU NA ÁGUA!', 'DOUSED IN WATER!'));
      }
    for (const b of E.brz) {
      if (b.lit || Math.hypot(lx - b.x, lz - b.z) > 0.95) continue;
      if (b.n !== E.next) {
        if (!b.warned || G.t - b.warned > 1.2) {
          b.warned = G.t;
          say(E, L(`É O ${E.next + 1}!`, `GO TO ${E.next + 1}!`), 'hurt', b.x, b.z);
        }
        continue;
      }
      b.lit = true;
      b.fire.visible = true;
      setLight(b.bowl, 0xff6a1a, 2);
      ringFx(E.x + b.x, E.z + b.z, 0.9, TO_COL, 0.5);
      burst(E.x + b.x, 1.1, E.z + b.z, TO_COL, 18, 4, 0.07, 0.6, { up: 2 });
      sfx.coin();
      E.next++;
      E.t = to_leg();
      if (E.next >= E.brz.length) {
        torch.dim(E);
        complete(E, 1.3 - E.miss * 0.05, L('CHAMA ACESA!', 'FLAME LIT!'), L(`${E.brz.length} braseiros`, `${E.brz.length} braziers`), E.x, E.z, { extra: E.miss === 0 });
      }
      return;
    }
  },
  hud: (E) => (E.st === 'idle' ? L('chegue na tocha', 'reach the torch') : E.carry ? `🔥 ${E.next}/${E.brz.length} · ${Math.max(0, E.t).toFixed(1)}s` : `${L('pegue a tocha', 'grab the torch')} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.held.visible = false;
    for (const b of E.brz) b.num.visible = false;
  },
  intro: () => L(`encoste no pedestal do meio para pegar a tocha e acenda os braseiros na ordem dos números, encostando neles. A chama dura só ${to_leg()}s entre um braseiro e outro, e as poças azuis apagam a tocha. Apagou: tudo recomeça do pedestal. ${TRIES} vezes e acabou.`, `touch the middle pedestal to grab the torch and light the braziers in number order by touching them. The flame lasts only ${to_leg()}s between braziers, and the blue puddles put it out. If it goes out, everything restarts at the pedestal. ${TRIES} times and it is over.`),
});

// ==================================================================
// 159. Buraco na Parede: paredes de luz vêm pela pista; fique na faixa do buraco quando ela passar
// ==================================================================
const WL_COL = 0x3dc7ff;
const WL_LANES = 5;
const WL_W = 0.8;
const WL_HZ = 3;
const WL_NEED = 8;
const wallhole = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.6);
    if (!s) return null;
    const g = scrGroup(s);
    const hx = (WL_LANES * WL_W) / 2;
    for (let i = 0; i < WL_LANES; i++) put(g, box(WL_W - 0.06, 0.03, WL_HZ * 2), flatMat(i % 2 ? 0x1a3a5a : 0x24507a, 0.5), (i - (WL_LANES - 1) / 2) * WL_W, 0.03, 0);
    frame(g, hx, WL_HZ, lightMat(WL_COL, 0.8));
    const wall = new THREE.Group();
    const segs = [];
    for (let i = 0; i < WL_LANES; i++) {
      const mat = lightMat(WL_COL, 1);
      const m = put(wall, box(WL_W - 0.04, 1.5, 0.22), mat, (i - (WL_LANES - 1) / 2) * WL_W, 0.75, 0);
      segs.push({ m, mat });
    }
    wall.visible = false;
    g.add(wall);
    return { kind: 'wallhole', x: s.x, z: s.z, rot: true, g, wall, segs, holes: [], st: 'idle', ok: 0, miss: 0, wz: -WL_HZ, phase: 'wait', t: 0, n: 0, sh: 0, shT: 0, pz: 0 };
  },
  launch(E) {
    E.n++;
    const two = G.floor < 8 || E.n <= 2;
    const a = rint(0, WL_LANES - 1);
    E.holes = [a];
    if (two) E.holes.push(a === WL_LANES - 1 ? a - 1 : a + 1);
    // de vez em quando o buraco muda de faixa no meio do caminho (pisca antes)
    E.sh = E.n >= 4 && Math.random() < 0.45 ? (a <= 1 ? 2 : a >= WL_LANES - 2 ? -2 : rpick([-2, 2])) : 0;
    E.shT = 0;
    E.wz = -WL_HZ - 0.2;
    E.v = 1.5 + E.n * 0.12 + Math.min(0.8, G.floor / 40);
    E.wall.visible = true;
    E.wall.position.z = E.wz;
    E.phase = 'move';
    E.pz = loc(E)[1];
    wallhole.paint(E);
  },
  paint(E) {
    E.segs.forEach((s, i) => {
      const hole = E.holes.includes(i);
      s.m.visible = !hole;
      setLight(s.mat, E.shT > 0 && E.holes.includes(i - E.sh) ? 0xffd23d : WL_COL, 1);
    });
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!inBox(E, (WL_LANES * WL_W) / 2, WL_HZ)) return;
      E.st = 'run';
      banner(L('BURACO NA PAREDE!', 'HOLE IN THE WALL!'), L('Fique na faixa do buraco', 'Stand in the lane with the hole'));
      E.phase = 'wait';
      E.t = 1.2;
      return;
    }
    if (E.phase === 'wait') {
      E.t -= dt;
      if (E.t <= 0) wallhole.launch(E);
      return;
    }
    const prev = E.wz;
    E.wz += E.v * dt;
    E.wall.position.z = E.wz;
    // buraco que muda: pisca amarelo na faixa nova e troca no meio da pista
    if (E.sh && E.wz > -WL_HZ * 0.85 && E.shT === 0) {
      E.shT = 0.7;
      sfx.click();
    }
    if (E.shT > 0) {
      E.shT -= dt;
      wallhole.paint(E);
      if (E.shT <= 0) {
        E.holes = E.holes.map((h) => clamp(h + E.sh, 0, WL_LANES - 1));
        E.sh = 0;
        E.shT = -1;
        wallhole.paint(E);
      }
    }
    const [lx, lz] = loc(E);
    const p = G.player;
    if (p.alive && prev < lz && E.wz >= lz && Math.abs(lz) < WL_HZ + 0.3) {
      const lane = Math.round(lx / WL_W + (WL_LANES - 1) / 2);
      const inLane = Math.abs(lx) < (WL_LANES * WL_W) / 2 + 0.2;
      E.checked = true;
      if (inLane && E.holes.includes(lane)) {
        rightAns(E, L('PASSOU!', 'THROUGH!'));
      } else {
        const w = toW(E, lx, lz - 1);
        if (inLane) eventHurt(0.06, w.x, w.z, 5);
        wrongAns(E, inLane ? L('BATEU NA PAREDE', 'HIT THE WALL') : L('FIQUE NA PISTA', 'STAY ON THE TRACK'));
      }
    }
    if (E.wz < WL_HZ + 0.2) return;
    if (!E.checked) wrongAns(E, L('FIQUE NA PISTA', 'STAY ON THE TRACK'));
    E.checked = false;
    E.wall.visible = false;
    if (E.ok >= WL_NEED) {
      complete(E, 1.25 - E.miss * 0.04, L('ENCAIXOU!', 'PERFECT FIT!'), L(`${E.ok} paredes`, `${E.ok} walls`), E.x, E.z, { extra: E.miss === 0 });
      return;
    }
    if (E.miss >= TRIES) {
      failed(E, L('A parede levou a melhor.', 'The wall won.'));
      return;
    }
    E.phase = 'wait';
    E.t = 0.7;
  },
  hud: (E) => (E.st === 'idle' ? L('entre na pista', 'step on the track') : `${E.ok}/${WL_NEED} ✔ · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.wall.visible = false;
  },
  intro: () => L(`entre na pista: paredes de luz descem por ela, cada uma com um buraco. Fique na faixa do buraco quando a parede passar por você. Às vezes o buraco pisca amarelo numa faixa nova e muda para lá logo depois que a parede sai. ${WL_NEED} paredes; ${TRIES} batidas (ou paredes passando com você fora da pista) e acabou.`, `step on the track: light walls slide down it, each with a hole. Be in the lane with the hole when the wall reaches you. Sometimes the hole blinks yellow in a new lane and moves there right after the wall sets off. ${WL_NEED} walls; ${TRIES} hits (or walls passing while you are off the track) and it is over.`),
});

// ==================================================================
// 160. Robôs Teimosos: o robô só anda reto. Ponha setas no chão para guiá-lo até o portal, depois pise em VAI
// ==================================================================
const AR_COL = 0x39ff88;
const AR_N = 5;
const AR_CS = 0.85;
const AR_ROUNDS = 3;
const AR_ROT = [Math.PI, Math.PI / 2, 0, -Math.PI / 2]; // cima, direita, baixo, esquerda (frente do cone = +z)
const arrows = mk({
  setup(d, floor, rooms) {
    const s = findSpot(d, rooms, 3.2);
    if (!s) return null;
    const g = scrGroup(s);
    const half = (AR_N * AR_CS) / 2;
    const cells = [];
    const arr = [];
    const arrMat = lightMat(0xffd23d, 1.8);
    for (let k = 0; k < AR_N * AR_N; k++) {
      const x = ((k % AR_N) - (AR_N - 1) / 2) * AR_CS;
      const z = (((k / AR_N) | 0) - (AR_N - 1) / 2) * AR_CS;
      cells.push(plate(g, x, z, AR_CS - 0.05, AR_CS - 0.05, 0x2a5a4a, 0.4));
      const m = put(g, mats().cone, arrMat, x, 0.12, z, 2, 2, 2);
      m.visible = false;
      arr.push(m);
    }
    const pillars = [];
    for (let k = 0; k < 8; k++) {
      const m = put(g, box(AR_CS * 0.8, 0.8, AR_CS * 0.8), mats().metal, 0, 0.4, 0);
      m.visible = false;
      pillars.push(m);
    }
    const goalM = put(g, mats().ring, lightMat(0xff4df0, 2), 0, 0.07, 0, AR_CS * 0.44, 1, AR_CS * 0.44);
    const go = plate(g, 0, half + 0.85, 1.6, 0.8, AR_COL, 1);
    const goTag = tag(g, L('VAI', 'GO'), AR_COL, 0, 0.6, half + 0.85, 0.6, 2);
    const b = bot(g, 0x3dc7ff, 0, 0, 0.5);
    b.m.visible = false;
    return { kind: 'arrows', x: s.x, z: s.z, rot: true, g, cells, arr, pillars, goalM, go, goTag, b, st: 'idle', miss: 0, round: 0, P: null, A: [], phase: 'plan', t: 0, ri: 0, rj: 0, rd: 0, steps: 0 };
  },
  pos: (i, j) => [(i - (AR_N - 1) / 2) * AR_CS, (j - (AR_N - 1) / 2) * AR_CS],
  // menor número de setas de (casa, direção) até o portal (0-1 BFS)
  solve(wall, st, d0, goal) {
    const N = AR_N;
    const INF = 99;
    const dist = new Array(N * N * 4).fill(INF);
    const dq = [[st, d0, 0]];
    while (dq.length) {
      const [c, d, w] = dq.shift();
      if (w > dist[c * 4 + d]) continue;
      if (c === goal) return w;
      for (let nd = 0; nd < 4; nd++) {
        const cost = w + (nd !== d ? 1 : 0);
        const i = (c % N) + DIRS[nd][0];
        const j = ((c / N) | 0) + DIRS[nd][1];
        if (i < 0 || j < 0 || i >= N || j >= N || wall.has(j * N + i)) continue;
        const k = (j * N + i) * 4 + nd;
        if (cost >= dist[k]) continue;
        dist[k] = cost;
        if (cost === w) dq.unshift([j * N + i, nd, cost]);
        else dq.push([j * N + i, nd, cost]);
      }
    }
    return INF;
  },
  gen(E) {
    const N = AR_N;
    for (let t = 0; t < 300; t++) {
      const wall = new Set();
      const np = 3 + E.round;
      // entrada numa borda, olhando para dentro
      const side = rint(0, 3);
      const p = rint(0, N - 1);
      const [si, sj, d0] = side === 0 ? [p, 0, 2] : side === 1 ? [N - 1, p, 3] : side === 2 ? [p, N - 1, 0] : [0, p, 1];
      const st = sj * N + si;
      while (wall.size < np) {
        const k = rint(0, N * N - 1);
        if (k !== st) wall.add(k);
      }
      const goal = rint(0, N * N - 1);
      if (goal === st || wall.has(goal)) continue;
      const opt = arrows.solve(wall, st, d0, goal);
      if (opt < 2 || opt > 3 + (E.round ? 1 : 0)) continue;
      return { wall, st, d0, goal, opt };
    }
    return null;
  },
  newRound(E) {
    E.P = arrows.gen(E);
    if (!E.P) {
      E.round++;
      return;
    }
    E.A = new Array(AR_N * AR_N).fill(-1);
    const walls = [...E.P.wall];
    E.pillars.forEach((m, k) => {
      m.visible = k < walls.length;
      if (!m.visible) return;
      const [x, z] = arrows.pos(walls[k] % AR_N, (walls[k] / AR_N) | 0);
      m.position.set(x, 0.4, z);
    });
    const [gx, gz] = arrows.pos(E.P.goal % AR_N, (E.P.goal / AR_N) | 0);
    E.goalM.position.set(gx, 0.07, gz);
    arrows.home(E);
    arrows.paint(E);
  },
  home(E) {
    E.ri = E.P.st % AR_N;
    E.rj = (E.P.st / AR_N) | 0;
    E.rd = E.P.d0;
    E.steps = 0;
    E.phase = 'plan';
    const [x, z] = arrows.pos(E.ri, E.rj);
    E.b.x = x;
    E.b.z = z;
    E.b.m.position.set(x, 0, z);
    E.b.m.rotation.y = AR_ROT[E.rd];
    E.b.m.visible = true;
  },
  used: (E) => E.A.filter((v) => v >= 0).length,
  paint(E) {
    E.arr.forEach((m, k) => {
      m.visible = E.A[k] >= 0;
      if (m.visible) m.rotation.y = AR_ROT[E.A[k]];
    });
  },
  update(E, dt) {
    if (E.st === 'idle') {
      if (!near(E, 3.4)) return;
      E.st = 'run';
      banner(L('ROBÔS TEIMOSOS!', 'STUBBORN ROBOTS!'), L('Setas no chão guiam o robô até o portal', 'Floor arrows guide the robot to the portal'));
      arrows.newRound(E);
      return;
    }
    if (!E.P) return;
    E.goalM.rotation.y += dt * 2;
    if (E.phase === 'plan') {
      const list = E.cells.concat([E.go]);
      const k = dwell(E, list, dt, 0.4);
      if (k < 0) return;
      if (k === E.cells.length) {
        E.phase = 'run';
        E.t = 0.3;
        sfx.coin();
        return;
      }
      if (E.P.wall.has(k) || k === E.P.goal) {
        sfx.deny();
        return;
      }
      // gira a seta: nada → cima → direita → baixo → esquerda → nada
      const nv = E.A[k] >= 3 ? -1 : E.A[k] + 1;
      if (E.A[k] < 0 && arrows.used(E) >= E.P.opt + 1) {
        sfx.deny();
        say(E, L(`MÁXIMO ${E.P.opt + 1} SETAS`, `MAX ${E.P.opt + 1} ARROWS`), 'hurt', E.cells[k].x, E.cells[k].z);
        return;
      }
      E.A[k] = nv;
      sfx.click();
      arrows.paint(E);
      return;
    }
    // andando: uma casa por passo
    dwellHold(E, E.cells.concat([E.go]));
    const [tx, tz] = arrows.pos(E.ri, E.rj);
    E.b.x += (tx - E.b.x) * Math.min(1, dt * 12);
    E.b.z += (tz - E.b.z) * Math.min(1, dt * 12);
    E.b.m.position.set(E.b.x, 0, E.b.z);
    E.t -= dt;
    if (E.t > 0) return;
    E.t = 0.42;
    const here = E.rj * AR_N + E.ri;
    if (here === E.P.goal) {
      E.round++;
      sfx.coin();
      say(E, L('CHEGOU!', 'MADE IT!'), 'crit', tx, tz);
      const w = toW(E, tx, tz);
      ringFx(w.x, w.z, 1, 0xff4df0, 0.5);
      if (E.round >= AR_ROUNDS) {
        arrows.dim(E);
        complete(E, 1.35 - E.miss * 0.06, L('ROBÔS NA LINHA!', 'ROBOTS ON TRACK!'), L(`${AR_ROUNDS} portais`, `${AR_ROUNDS} portals`), E.x, E.z, { extra: E.miss === 0 });
      } else arrows.newRound(E);
      return;
    }
    if (E.A[here] >= 0) E.rd = E.A[here];
    E.b.m.rotation.y = AR_ROT[E.rd];
    const ni = E.ri + DIRS[E.rd][0];
    const nj = E.rj + DIRS[E.rd][1];
    E.steps++;
    if (ni < 0 || nj < 0 || ni >= AR_N || nj >= AR_N || E.P.wall.has(nj * AR_N + ni) || E.steps > 40) {
      const w = toW(E, tx, tz);
      burst(w.x, 0.8, w.z, 0xff3355, 16, 4, 0.07, 0.5, { up: 1 });
      wrongAns(E, E.steps > 40 ? L('ANDOU EM CÍRCULOS', 'WENT IN CIRCLES') : L('BATEU!', 'CRASHED!'));
      if (E.miss >= TRIES) {
        arrows.dim(E);
        failed(E, L('O robô teimou demais.', 'The robot was too stubborn.'));
        return;
      }
      arrows.home(E);
      return;
    }
    E.ri = ni;
    E.rj = nj;
  },
  hud: (E) => (E.st === 'idle' ? L('chegue no tabuleiro', 'reach the board') : `${E.round}/${AR_ROUNDS} 🤖 · ${E.P ? `${arrows.used(E)}/${E.P.opt + 1}` : ''} ${L('setas', 'arrows')} · ${E.miss}/${TRIES} ✖`),
  dim(E) {
    E.goTag.visible = false;
  },
  intro: () => L(`o robô só anda reto. Fique parado numa casa para pôr uma seta e de novo para girá-la (cima, direita, baixo, esquerda, nenhuma); quando o robô passa por uma seta, vira para onde ela aponta. Com as setas no lugar, pise em VAI. Ele precisa chegar no portal rosa sem bater nas caixas nem sair do tabuleiro. ${AR_ROUNDS} portais; ${TRIES} batidas e acabou.`, `the robot only walks straight. Stand still on a cell to place an arrow and again to turn it (up, right, down, left, none); when the robot steps on an arrow it turns that way. With the arrows set, step on GO. It must reach the pink portal without hitting the boxes or leaving the board. ${AR_ROUNDS} portals; ${TRIES} crashes and it is over.`),
});

// ------------------------------------------------------------------
// Registro (events.js junta com os outros)
// ------------------------------------------------------------------
export const NEW6_KIND = { redlight, icecrate, curling, rope, jewels, merge, pixel, torch, wallhole, arrows };
export const NEW6_IDS = Object.keys(NEW6_KIND);
export const NEW6_INFO = {
  redlight: { icon: '🚦', css: '#39ff88', name: L('Batatinha Frita 1, 2, 3', 'Red Light, Green Light'), short: L('Batatinha', 'Red Light') },
  icecrate: { icon: '🧊', css: '#7ad7ff', name: L('Caixas no Gelo', 'Ice Crates'), short: L('Gelo', 'Ice') },
  curling: { icon: '🥌', css: '#3dc7ff', name: L('Curling Neon', 'Neon Curling'), short: L('Curling', 'Curling') },
  rope: { icon: '🎪', css: '#ffb347', name: L('Corda Bamba', 'Tightrope'), short: L('Corda', 'Rope') },
  jewels: { icon: '💎', css: '#ff4df0', name: L('Joias em Linha', 'Jewel Lines'), short: L('Joias', 'Jewels') },
  merge: { icon: '🔢', css: '#ffd23d', name: L('Funde os Números', 'Merge the Numbers'), short: L('Números', 'Numbers') },
  pixel: { icon: '🖼️', css: '#39ff88', name: L('Pixel Lógico', 'Logic Pixels'), short: L('Pixel', 'Pixels') },
  torch: { icon: '🔥', css: '#ff9a3d', name: L('Revezamento da Tocha', 'Torch Relay'), short: L('Tocha', 'Torch') },
  wallhole: { icon: '🧱', css: '#3dc7ff', name: L('Buraco na Parede', 'Hole in the Wall'), short: L('Parede', 'Wall') },
  arrows: { icon: '🤖', css: '#39ff88', name: L('Robôs Teimosos', 'Stubborn Robots'), short: L('Robôs', 'Robots') },
};

// peças compartilhadas com a próxima leva (events7.js)
export { mk, clamp, hitsNow, resetHit, rightAns, wrongAns, follow, dwellRep, DIRS, TRIES };
