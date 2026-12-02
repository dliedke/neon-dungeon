// Personagens que conversam e dão pequenas missões: Eco (fantasma de uma netrunner), Doc Vex (cientista)
// e Kira (caçadora de recompensas). Um deles aparece em alguns andares (sorteio com a semente do andar,
// na etapa 7 do buildFloor). As missões ficam no personagem (c.quests) e valem entre andares.
// O mercador também lembra de você (merchantLine, mostrado na loja).
import * as THREE from 'three';
import { G, gk } from './state.js';
import { rr, chance, pick, fmt } from './utils.js';
import { L } from './i18n.js';
import { isWalkable, randomFloorInRoom, isBossFloor, FINAL_FLOOR } from './dungeon.js';
import { humanoid, glowMat, box, addShadow } from './models.js';
import { burst, ringFx, floatText } from './fx.js';
import { ETYPES, rewardK } from './enemies.js';
import { toast } from './ui.js';
import { sfx } from './audio.js';
import { achAdd, achMark } from './ach.js';
import { clearBonus, MAX_TIER } from './run.js';
import { dropLoot } from './loot.js';
import { gainXp, xpNeeded } from './player.js';
import { saveGame } from './main.js';
import { Input } from './input.js';
import { padText } from './padglyphs.js';

const $ = (id) => document.getElementById(id);

export const NPCS = {
  eco: { icon: '👻', css: '#7affff', color: 0x7affff, name: 'Eco', role: L('fantasma de uma netrunner', 'ghost of a netrunner') },
  vex: { icon: '🧪', css: '#39ff88', color: 0x39ff88, name: 'Doc Vex', role: L('cientista renegada', 'rogue scientist') },
  kira: { icon: '🎯', css: '#ff4fd8', color: 0xff4fd8, name: 'Kira', role: L('caçadora de recompensas', 'bounty hunter') },
};
const NPC_IDS = Object.keys(NPCS);
const NPC_CHANCE = 0.45;

// As memórias da Eco: um capítulo por fragmento encontrado
const ECO_MEM = [
  [`Eu me chamava Iris. Fui a melhor netrunner do distrito... até invadir o servidor errado.`, `My name was Iris. I was the best netrunner in the district... until I breached the wrong server.`],
  [`A corporação não me matou. Ela me copiou. Meu corpo ficou lá em cima; minha mente ficou aqui embaixo, presa nos cabos.`, `The corporation didn't kill me. It copied me. My body stayed up there; my mind stayed down here, trapped in the cables.`],
  [`Cada andar é um setor do mesmo cérebro. Os chefes são os anticorpos: eles protegem o núcleo.`, `Every floor is a sector of the same brain. The bosses are the antibodies: they guard the core.`],
  [`Eu vi o LED vermelho no coração da torre. Enquanto ele brilhar, ninguém sai daqui. Nem os vivos, nem os ecos.`, `I saw the red LED at the heart of the tower. While it glows, nobody leaves. Not the living, not the echoes.`],
  [`As gangues? A corporação alimenta uma contra a outra. Briga de rua dá menos trabalho que revolução.`, `The gangs? The corporation feeds them against each other. Street fights are less trouble than a revolution.`],
  [`Eu tinha uma irmã. Ela vendia peças no Mercado Noturno. Se você vir um mercador de chapéu... diga que eu ainda estou aqui.`, `I had a sister. She sold parts at the Night Market. If you see a merchant in a hat... tell her I'm still here.`],
  [`O elevador não leva para baixo. Ele leva para dentro. Cada andar que você desce, a torre te conhece melhor.`, `The elevator doesn't take you down. It takes you in. Every floor you descend, the tower knows you better.`],
  [`Agora eu lembro de tudo. Quando você apagar o último LED, eu vou junto com a luz. Obrigada, viajante. De verdade.`, `Now I remember everything. When you put out the last LED, I'll go with the light. Thank you, traveler. Truly.`],
];

const GREET = {
  eco: {
    first: [`...você consegue me ver? Faz tanto tempo que ninguém olha para mim. Eu sou Eco. Ou o que sobrou dela.`, `...you can see me? It's been so long since anyone looked at me. I'm Eco. Or what's left of her.`],
    again: [
      [`Você de novo. Os cabos cantam mais baixo quando você está perto.`, `You again. The cables hum quieter when you're near.`],
      [`Ainda descendo? Eu também desci, um dia. Não esqueça de voltar.`, `Still going down? I went down once too. Don't forget to come back.`],
      [`Eu ouço seus passos dois andares antes de você chegar.`, `I hear your steps two floors before you arrive.`],
    ],
  },
  vex: {
    first: [`Não encoste em nada! Ah, é um ser humano. Ótimo. Sou a Doc Vex e preciso de cobaias... digo, de ajuda.`, `Don't touch anything! Oh, a human. Great. I'm Doc Vex and I need test subjects... I mean, help.`],
    again: [
      [`Meu assistente favorito! O último explodiu, então você é o favorito por padrão.`, `My favorite assistant! The last one exploded, so you're the favorite by default.`],
      [`Os dados que você me trouxe da última vez renderam três artigos e um processo.`, `The data you brought me last time got me three papers and a lawsuit.`],
      [`Ciência não para. Nem os monstros. Coincidência? Não. Fui eu.`, `Science never stops. Neither do the monsters. Coincidence? No. That was me.`],
    ],
  },
  kira: {
    first: [`Abaixa essa arma. Se eu quisesse você morto, você nem teria me visto. Sou a Kira. Tenho trabalho, se quiser.`, `Lower that weapon. If I wanted you dead, you wouldn't have seen me. I'm Kira. I've got work, if you want it.`],
    again: [
      [`Você é bom de serviço. Raro por aqui.`, `You're good at the job. That's rare down here.`],
      [`Tem gente grande com a cabeça a prêmio neste andar. Interessa?`, `There's a big name with a price on its head on this floor. Interested?`],
      [`Ainda vivo? Bom. Defunto não cobra recompensa.`, `Still alive? Good. Corpses don't collect bounties.`],
    ],
  },
};

// ------------------------------------------------------------------
// Save: c.quests = { act: { eco, vex, kira }, done: { eco, vex, kira }, met: { ... }, shop: { n, buy, deaths } }
// ------------------------------------------------------------------
export function sanitizeQuests(c) {
  const q = (c.quests = c.quests && typeof c.quests === 'object' ? c.quests : {});
  for (const k of ['act', 'done', 'met']) if (!q[k] || typeof q[k] !== 'object') q[k] = {};
  for (const id of NPC_IDS) {
    q.done[id] = q.done[id] | 0;
    q.met[id] = q.met[id] | 0;
    const a = q.act[id];
    if (a && (typeof a !== 'object' || !a.k)) q.act[id] = null;
    if (a && a.k === 'hunt' && !ETYPES[a.type]) q.act[id] = null;
  }
  if (!q.shop || typeof q.shop !== 'object') q.shop = { n: 0, buy: 0, deaths: c.deaths | 0 };
  return q;
}
const Q = () => sanitizeQuests(G.char);

// ------------------------------------------------------------------
// Andar novo: personagem, fragmento da Eco e alvo da Kira
// ------------------------------------------------------------------
let npc = null; // { id, x, z, g, model, sign, mark, offer }
let frag = null; // fragmento de memória da Eco no chão
let bounty = null; // alvo marcado pela Kira
let lastNpc = null;

const echoFloor = (f) => (isBossFloor(f) ? f + 1 : f); // os andares ímpares não têm chefe

export function npcFloor(d, floor) {
  npc = null;
  frag = null;
  bounty = null;
  if (!G.char) return;
  const q = Q();
  const boss = isBossFloor(floor) || floor >= FINAL_FLOOR;
  // fragmento da Eco: se o jogador passou do andar (ou mudou de modo), o fragmento vai para o próximo andar sem chefe
  const m = q.act.eco;
  if (m && m.k === 'mem') {
    if (floor > m.floor || m.floor - floor > 4) {
      m.floor = echoFloor(floor + (boss ? 1 : 0));
      if (m.floor >= FINAL_FLOOR) q.act.eco = null;
      else setTimeout(() => G.floor === floor && toast(L(`👻 <b>Eco</b>: o fragmento se perdeu nos cabos... agora está no <b>andar ${m.floor}</b>.`, `👻 <b>Eco</b>: the fragment drifted through the cables... it's now on <b>floor ${m.floor}</b>.`), 'item', 'ecofrag'), 3600);
    }
    if (q.act.eco && m.floor === floor) placeFrag(d);
  }
  // alvo da Kira: só vale no andar em que foi marcado
  const k = q.act.kira;
  if (k && k.k === 'bounty') {
    if (k.floor !== floor) {
      q.act.kira = null;
      setTimeout(() => toast(L('🎯 <b>Kira</b>: o alvo escapou quando você saiu do andar. Fica para a próxima.', '🎯 <b>Kira</b>: the target got away when you left the floor. Next time.'), 'warn', 'kira'), 3000);
    }
  }
  if (boss || floor < 2) return;
  // o primeiro encontro vem cedo (andar 3); depois, de vez em quando
  const metAny = NPC_IDS.some((id) => q.met[id] > 0);
  const roll = chance(NPC_CHANCE);
  const score = {};
  for (const n of NPC_IDS) score[n] = (q.act[n] ? 1 : 0) + (n === lastNpc ? 0.5 : 0) + rr(-0.3, 0.3);
  // andar retomado (recarregar a página): volta o mesmo personagem de antes
  const kept = q.npcAt && q.npcAt.f === floor && NPCS[q.npcAt.id] ? q.npcAt.id : null;
  q.npcAt = null;
  if (!kept && !roll && !(!metAny && floor >= 3)) return;
  // de preferência alguém sem missão ativa e diferente do último andar
  const id = kept || NPC_IDS.slice().sort((a, b) => score[a] - score[b])[0];
  const pt = npcSpot(d);
  if (!pt) return;
  lastNpc = id;
  q.npcAt = { f: floor, id };
  buildNpc(d, id, pt.x, pt.z);
}

function npcSpot(d) {
  const rooms = d.rooms.filter((r) => r !== d.rooms[0] && r !== d.exitRoom && !r.safe && !r.hall && Math.hypot(r.cx - d.start.x, r.cy - d.start.z) > 8);
  if (!rooms.length) return null;
  let fallback = null;
  for (let k = 0; k < 60; k++) {
    const r = pick(rooms);
    const pt = randomFloorInRoom(d, r, 2);
    let ok = true;
    for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1 && ok; dx++) if (!isWalkable(d, pt.x + dx, pt.z + dz)) ok = false;
    if (!ok) continue;
    if ((G.events || []).some((E) => E.x != null && Math.hypot(E.x - pt.x, E.z - pt.z) < 7)) continue;
    if (G.pickups.some((o) => Math.hypot(o.x - pt.x, o.z - pt.z) < 3)) continue;
    if (d.props.some((o) => Math.hypot(o.x - pt.x, o.z - pt.z) < 2.5)) continue;
    if (Math.hypot(pt.x - d.exit.x, pt.z - d.exit.z) < 5) continue;
    if (!fallback) fallback = pt;
    if (G.enemies.some((e) => e.alive && !e.inert && Math.hypot(e.x - pt.x, e.z - pt.z) < 6)) continue;
    return pt;
  }
  return fallback;
}

function nameSign(text, color) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.font = 'bold 40px Orbitron, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 128, 34, 240);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.35), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color(gk(1.5), gk(1.5), gk(1.5)) }));
}

const padGeo = new THREE.RingGeometry(0.9, 1, 32).rotateX(-Math.PI / 2);
function buildNpc(d, id, x, z) {
  const N = NPCS[id];
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  let m;
  if (id === 'eco') {
    m = humanoid({ body: 0x2a7a8a, dark: 0x0a2a32, accent: 0x7affff });
    // fantasma: materiais próprios, translúcidos
    m.root.traverse((o) => {
      if (!o.material) return;
      o.material = o.material.clone();
      o.material.transparent = true;
      o.material.opacity = 0.55;
      o.material.depthWrite = false;
    });
  } else if (id === 'vex') {
    m = humanoid({ body: 0xd8dde8, dark: 0x2a3040, accent: 0x39ff88 });
    const flask = new THREE.Mesh(box(0.12, 0.2, 0.12), glowMat(0x39ff88, 2.4));
    flask.position.y = -0.3;
    m.handR.add(flask);
  } else {
    m = humanoid({ body: 0x3a1a3a, dark: 0x140814, accent: 0xff4fd8 });
    const rifle = new THREE.Mesh(box(0.08, 0.08, 0.9), new THREE.MeshLambertMaterial({ color: 0x22222a }));
    rifle.position.set(0, -0.25, 0.3);
    m.handR.add(rifle);
  }
  g.add(m.root);
  addShadow(g, 0.4);
  const pad = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(N.color).multiplyScalar(gk(1.5)), transparent: true, opacity: 0.6, depthWrite: false }));
  pad.scale.setScalar(1.2);
  pad.position.y = 0.03;
  g.add(pad);
  const sign = nameSign(N.name, N.css);
  sign.position.y = 2.25;
  g.add(sign);
  // "!" quando tem missão para oferecer
  const mark = new THREE.Group();
  const bar = new THREE.Mesh(box(0.1, 0.32, 0.1), glowMat(0xffd23d, 2.6));
  bar.position.y = 0.2;
  const dot = new THREE.Mesh(box(0.1, 0.1, 0.1), glowMat(0xffd23d, 2.6));
  mark.add(bar, dot);
  mark.position.y = 2.6;
  g.add(mark);
  G.world.add(g);
  const pr = { type: 'quest', npc: id, x, z, near: false, g, model: m, sign, mark, t: rr(0, 6) };
  d.props.push(pr);
  npc = pr;
}

// depois que o andar guardou os inimigos do começo (G.floorRun): marca de novo o alvo da Kira
export function npcAfter() {
  const k = G.char && G.char.quests && G.char.quests.act.kira;
  if (k && k.k === 'bounty' && k.floor === G.floor && G.floorRun) markBounty(G.floorRun.foes[k.idx]);
}

// fragmento de memória: num canto longe do início
function placeFrag(d) {
  const far = d.rooms.filter((r) => r !== d.rooms[0] && !r.safe && Math.hypot(r.cx - d.start.x, r.cy - d.start.z) > 14);
  const rooms = far.length ? far : d.rooms.filter((r) => r !== d.rooms[0]);
  for (let k = 0; k < 30 && rooms.length; k++) {
    const pt = randomFloorInRoom(d, pick(rooms), 1);
    if (!isWalkable(d, pt.x, pt.z) || G.pickups.some((o) => Math.hypot(o.x - pt.x, o.z - pt.z) < 2)) continue;
    const g = new THREE.Group();
    g.position.set(pt.x, 0, pt.z);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), glowMat(0x7affff, 2.8));
    core.position.y = 1;
    const ring = new THREE.Mesh(padGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7affff).multiplyScalar(gk(1.5)), transparent: true, opacity: 0.7, depthWrite: false }));
    ring.scale.setScalar(0.8);
    ring.position.y = 0.04;
    g.add(core, ring);
    G.world.add(g);
    frag = { x: pt.x, z: pt.z, g, core };
    return;
  }
}

const ringGeo = new THREE.RingGeometry(0.82, 1, 24).rotateX(-Math.PI / 2);
let bountyMat = null;
function markBounty(e) {
  if (!e || !e.alive) return;
  bounty = e;
  e.bounty = true;
  if (!bountyMat) bountyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4fd8).multiplyScalar(gk(1.8)), transparent: true, opacity: 0.9, depthWrite: false });
  const m = new THREE.Mesh(ringGeo, bountyMat);
  m.position.y = 0.05;
  m.scale.setScalar(e.T.r * 2.1);
  e.model.root.add(m);
}

// ------------------------------------------------------------------
// Missões
// ------------------------------------------------------------------
const QUEST_XP = 0.2; // fração de um nível
function makeOffer(id) {
  const f = G.floor;
  if (id === 'eco') {
    const to = echoFloor(f + 2);
    if (to >= FINAL_FLOOR) return null;
    return { k: 'mem', floor: to };
  }
  if (id === 'vex') {
    const cnt = {};
    for (const e of G.enemies) {
      if (!e.alive || e.inert || e.boss || e.decoy || e.hunter || e.T.big || e.T.dmg <= 0 || e.type === 'thief' || e.type === 'pylon') continue;
      cnt[e.type] = (cnt[e.type] || 0) + 1;
    }
    const types = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
    if (!types.length) return null;
    const type = types[0];
    return { k: 'hunt', type, n: 0, goal: Math.max(4, Math.min(15, Math.round(cnt[type] * 0.7))) };
  }
  const elites = (G.floorRun ? G.floorRun.foes : []).map((e, i) => ({ e, i })).filter(({ e }) => e.alive && e.elite && !e.hunter && !e.boss);
  const p = G.player;
  const far = elites.filter(({ e }) => Math.hypot(e.x - p.x, e.z - p.z) > 10);
  const pickE = far.length ? pick(far) : elites.length ? pick(elites) : null;
  if (pickE) return { k: 'bounty', floor: f, idx: pickE.i, name: pickE.e.name };
  return { k: 'elites', n: 0, goal: 3 };
}

function questText(a) {
  if (!a) return '';
  if (a.k === 'mem') return L(`Encontre o fragmento de memória no <b>andar ${a.floor}</b>`, `Find the memory fragment on <b>floor ${a.floor}</b>`);
  if (a.k === 'hunt') return L(`Derrote <b>${a.goal}</b> ${ETYPES[a.type].name} (qualquer andar)`, `Defeat <b>${a.goal}</b> ${ETYPES[a.type].name} (any floor)`);
  if (a.k === 'bounty') return L(`Derrote o alvo marcado neste andar: <b>${a.name}</b> (anel rosa, no mapa)`, `Defeat the marked target on this floor: <b>${a.name}</b> (pink ring, on the map)`);
  return L(`Derrote <b>${a.goal}</b> inimigos de elite (qualquer andar)`, `Defeat <b>${a.goal}</b> elite enemies (any floor)`);
}
function questShort(id, a) {
  if (a.k === 'mem') return { text: L('Memória da Eco', "Eco's memory"), prog: G.floor === a.floor ? L('neste andar', 'this floor') : `→ ${L('andar', 'floor')} ${a.floor}` };
  if (a.k === 'hunt') return { text: ETYPES[a.type].name, prog: `${a.n}/${a.goal}` };
  if (a.k === 'bounty') {
    const p = G.player;
    return { text: L('Alvo da Kira', "Kira's target"), prog: bounty && bounty.alive && p ? `${Math.round(Math.hypot(bounty.x - p.x, bounty.z - p.z))}m` : '?' };
  }
  return { text: L('Elites', 'Elites'), prog: `${a.n}/${a.goal}` };
}
const OFFER_LINE = {
  mem: [`Um pedaço de mim caiu mais fundo, no andar {f}. Se você encontrar, talvez eu lembre de mais alguma coisa.`, `A piece of me fell deeper, to floor {f}. If you find it, maybe I'll remember something else.`],
  hunt: [`Preciso de amostras frescas de {t}. Muitas. Não pergunte para quê.`, `I need fresh samples of {t}. Lots of them. Don't ask what for.`],
  bounty: [`Tem um alvo grande neste andar: {n}. Eu marquei para você. Derrube antes de sair daqui.`, `There's a big target on this floor: {n}. I marked it for you. Take it down before you leave.`],
  elites: [`Neste andar não tem nada que valha a pena. Derrube 3 elites onde achar e a gente conversa.`, `Nothing worth it on this floor. Take down 3 elites wherever you find them and we'll talk.`],
};
const PROG_LINE = {
  eco: [`O fragmento ainda está lá embaixo. Eu sinto ele chamando.`, `The fragment is still down there. I can feel it calling.`],
  vex: [`Ainda faltam amostras. A ciência é paciente. Eu não.`, `Still missing samples. Science is patient. I'm not.`],
  kira: [`O contrato continua de pé. Não me faça esperar.`, `The contract still stands. Don't keep me waiting.`],
};
const NO_OFFER = {
  eco: [`O coração da torre está perto demais. Daqui não caem mais pedaços de mim... só fique comigo um pouco.`, `The heart of the tower is too close. No more pieces of me fall from here... just stay with me a while.`],
  vex: [`Sem nada interessante para coletar aqui. Que tédio científico.`, `Nothing interesting to collect here. How scientifically boring.`],
  kira: [`Sem trabalho hoje. Até os monstros tiram folga.`, `No work today. Even monsters take a day off.`],
};

function reward() {
  const p = G.player;
  const cr = Math.round(clearBonus() * 0.8 * rewardK('cr'));
  G.char.credits += cr;
  dropLoot(p.x, p.z, { contract: true });
  gainXp(xpNeeded(G.char.level) * QUEST_XP, true);
  ringFx(p.x, p.z, 3, 0xffd23d, 0.6);
  burst(p.x, 1.2, p.z, 0xffd23d, 40, 6, 0.08, 0.8, { up: 1.5 });
  sfx.legendary();
  return cr;
}

function complete(id) {
  const q = Q();
  const a = q.act[id];
  if (!a) return;
  q.act[id] = null;
  const ch = q.done[id];
  q.done[id]++;
  achAdd('quests');
  const cr = reward();
  const N = NPCS[id];
  if (id === 'eco') {
    const mem = ECO_MEM[ch % ECO_MEM.length];
    if (ch < ECO_MEM.length) achMark('ecoMem', String(ch));
    toast(`👻 <b>${L('Memória', 'Memory')} ${Math.min(ch + 1, ECO_MEM.length)}/${ECO_MEM.length}</b> · <i>“${L(...mem)}”</i><br><small>+${fmt(cr)}¢ · ${L('itens no chão', 'items on the ground')}</small>`, 'myth', 'quest');
  } else {
    const msg = id === 'vex' ? L('Perfeito! Amostras recebidas. Mandei um pagamento e uns brinquedos.', 'Perfect! Samples received. I sent a payment and some toys.') : L('Serviço limpo. O pagamento está aos seus pés.', 'Clean job. Your pay is at your feet.');
    toast(`${N.icon} <b>${N.name}</b>: ${msg}<br><small>+${fmt(cr)}¢ · ${L('itens no chão', 'items on the ground')}</small>`, 'leg', 'quest');
  }
  saveGame();
}

// inimigo derrubado (run.js chama em runKill)
export function questKill(e) {
  const c = G.char;
  if (!c || !c.quests) return;
  const q = c.quests.act;
  const v = q.vex;
  if (v && v.k === 'hunt' && e.type === v.type && !e.hunter) {
    v.n++;
    if (v.n >= v.goal) complete('vex');
  }
  const k = q.kira;
  if (k && k.k === 'elites' && e.elite) {
    k.n++;
    if (k.n >= k.goal) complete('kira');
  } else if (k && k.k === 'bounty' && e === bounty) {
    bounty = null;
    complete('kira');
  }
}

// ------------------------------------------------------------------
// Conversa (painel #panel-talk)
// ------------------------------------------------------------------
let talking = null;
export function openTalk(pr) {
  if (G.mode !== 'play') return;
  const q = Q();
  const id = pr.npc;
  talking = pr;
  const first = !q.met[id];
  q.met[id]++;
  G.mode = 'talk';
  Input.reset();
  renderTalk(first);
  $('panel-talk').classList.remove('hidden');
  sfx.rare();
}

export function closeTalk() {
  $('panel-talk').classList.add('hidden');
  if (G.mode === 'talk') G.mode = 'play';
  talking = null;
  Input.reset();
  saveGame();
}

function greet(id, first) {
  const c = G.char;
  const p = G.player;
  if (first) return L(...GREET[id].first);
  const extra = [];
  if (p && p.hp < p.stats.maxHp * 0.35) extra.push([`Você está sangrando no meu chão. Tome cuidado.`, `You're bleeding on my floor. Be careful.`]);
  if ((c.bestTier | 0) > MAX_TIER) extra.push([`A Lenda Neon em pessoa. Os cabos falam de você.`, `The Neon Legend in person. The cables talk about you.`]);
  if (G.gangs) extra.push([`Cuidado com as gangues neste andar. Ou use elas a seu favor.`, `Careful with the gangs on this floor. Or use them to your advantage.`]);
  if (G.anomaly === 'invasion') extra.push([`Tem um Caçador da corporação atrás de você. Eu correria.`, `There's a corporate Hunter after you. I'd run.`]);
  if (G.anomaly === 'dark') extra.push([`Que escuridão... aqui embaixo só o neon é de confiança.`, `So dark... down here only the neon can be trusted.`]);
  const list = extra.length && chance(0.6) ? extra : GREET[id].again;
  return L(...pick(list));
}

function renderTalk(first) {
  const pr = talking;
  const id = pr.npc;
  const N = NPCS[id];
  const q = Q();
  const a = q.act[id];
  $('talk-face').textContent = N.icon;
  $('talk-face').style.setProperty('--c', N.css);
  $('talk-name').textContent = N.name;
  $('talk-name').style.color = N.css;
  $('talk-role').textContent = N.role;
  let body = `<p class="talk-line">“${greet(id, first)}”</p>`;
  let btns = '';
  if (a) {
    body += `<p class="talk-line">“${L(...PROG_LINE[id])}”</p><div class="talk-quest" style="--c:${N.css}"><b>${L('Missão ativa', 'Active quest')}</b><span>${questText(a)}${a.n != null ? ` · ${a.n}/${a.goal}` : ''}</span></div>`;
    btns = `<button class="btn" data-nav data-talk="bye">${L('Até logo', 'See you')}</button><button class="btn ghost" data-nav data-talk="drop">${L('Desistir da missão', 'Drop the quest')}</button>`;
  } else {
    if (pr.offer === undefined) pr.offer = makeOffer(id);
    const o = pr.offer;
    if (o) {
      const line = L(...OFFER_LINE[o.k]).replace('{f}', o.floor).replace('{t}', o.type ? ETYPES[o.type].name : '').replace('{n}', o.name || '');
      const cr = Math.round(clearBonus() * 0.8 * rewardK('cr'));
      body += `<p class="talk-line">“${line}”</p><div class="talk-quest" style="--c:${N.css}"><b>${L('Missão', 'Quest')}</b><span>${questText(o)}</span><small>${L(`Recompensa: ${fmt(cr)}¢, itens raros ou melhores e experiência`, `Reward: ${fmt(cr)}¢, rare or better items and experience`)}${id === 'eco' ? L(' · e uma memória', ' · and a memory') : ''}</small></div>`;
      btns = `<button class="btn" data-nav data-talk="ok">${L('Aceitar', 'Accept')}</button><button class="btn ghost" data-nav data-talk="bye">${L('Agora não', 'Not now')}</button>`;
    } else {
      body += `<p class="talk-line">“${L(...NO_OFFER[id])}”</p>`;
      btns = `<button class="btn" data-nav data-talk="bye">${L('Até logo', 'See you')}</button>`;
    }
  }
  if (id === 'eco' && q.done.eco) body += `<p class="talk-mem">${L('Memórias recuperadas', 'Memories recovered')}: ${Math.min(q.done.eco, ECO_MEM.length)}/${ECO_MEM.length}</p>`;
  $('talk-body').innerHTML = body;
  $('talk-btns').innerHTML = btns;
  $('talk-pad').innerHTML = G.lastInput === 'pad' ? padText(L('{A} Escolher · {B} Fechar', '{A} Choose · {B} Close')) : '';
  $('talk-btns').querySelectorAll('[data-talk]').forEach((b) => (b.onclick = () => talkAction(b.dataset.talk)));
}

function talkAction(what) {
  const pr = talking;
  if (!pr) return;
  const id = pr.npc;
  const q = Q();
  const N = NPCS[id];
  if (what === 'ok' && pr.offer) {
    const o = pr.offer;
    q.act[id] = o;
    pr.offer = null;
    if (o.k === 'bounty') markBounty(G.floorRun && G.floorRun.foes[o.idx]);
    if (o.k === 'mem' && o.floor === G.floor) placeFrag(G.dungeon);
    sfx.upgrade();
    toast(`${N.icon} <b>${L('Missão aceita', 'Quest accepted')}</b>: ${questText(o)}`, 'item', 'quest');
  } else if (what === 'drop') {
    q.act[id] = null;
    if (id === 'kira' && bounty) bounty = null;
    pr.offer = undefined;
    sfx.deny();
    toast(`${N.icon} ${L('Missão abandonada', 'Quest dropped')}`, 'warn', 'quest');
  }
  closeTalk();
}

// ------------------------------------------------------------------
// Atualização, HUD e minimapa
// ------------------------------------------------------------------
export function updateNpcs(dt) {
  const p = G.player;
  const cam = G.camera;
  if (npc) {
    const pr = npc;
    pr.t += dt;
    if (cam) pr.sign.quaternion.copy(cam.quaternion);
    const q = Q();
    const offer = !q.act[pr.npc] && pr.offer !== null;
    pr.mark.visible = offer;
    if (offer) {
      pr.mark.position.y = 2.6 + Math.sin(pr.t * 3) * 0.08;
      pr.mark.rotation.y += dt * 2;
    }
    if (pr.npc === 'eco') pr.model.root.position.y = 0.15 + Math.sin(pr.t * 1.6) * 0.1;
    if (p && p.alive && Math.hypot(p.x - pr.x, p.z - pr.z) < 9) pr.model.root.rotation.y = Math.atan2(p.x - pr.x, p.z - pr.z);
  }
  if (frag) {
    frag.core.rotation.y += dt * 2;
    frag.core.position.y = 1 + Math.sin(G.t * 2.5) * 0.12;
    if (Math.random() < dt * 8) burst(frag.x, 1, frag.z, 0x7affff, 1, 0.6, 0.06, 0.5, { grav: -1 });
    if (p && p.alive && Math.hypot(p.x - frag.x, p.z - frag.z) < 1.3) {
      const f = frag;
      frag = null;
      G.world.remove(f.g);
      floatText(p.x, 2.2, p.z, L('MEMÓRIA RECUPERADA', 'MEMORY RECOVERED'), 'up');
      complete('eco');
    }
  }
  // alvo da Kira sumiu sem ser derrubado por você (ex.: andar retomado)
  const k = G.char && G.char.quests && G.char.quests.act.kira;
  if (bounty && !bounty.alive && k && k.k === 'bounty') {
    bounty = null;
    complete('kira');
  }
}

function activeList() {
  const c = G.char;
  if (!c || !c.quests) return [];
  return NPC_IDS.filter((id) => c.quests.act[id]).map((id) => ({ id, a: c.quests.act[id] }));
}

export function questHud() {
  let h = '';
  for (const { id, a } of activeList()) {
    const s = questShort(id, a);
    h += `<div class="ri-con ri-quest" style="--c:${NPCS[id].css}">${NPCS[id].icon} ${s.text}<b> ${s.prog}</b></div>`;
  }
  return h;
}

export function questMissions(out, px, pz) {
  for (const { id, a } of activeList()) {
    const s = questShort(id, a);
    let d2 = Infinity;
    if (id === 'eco' && frag) d2 = (frag.x - px) ** 2 + (frag.z - pz) ** 2;
    if (id === 'kira' && bounty && bounty.alive) d2 = (bounty.x - px) ** 2 + (bounty.z - pz) ** 2;
    out.push({ id: 'q' + id, icon: NPCS[id].icon, css: NPCS[id].css, text: s.text, prog: s.prog, d2, quiet: a.k === 'bounty' });
  }
}

export function drawNpcMarks(ctx, d) {
  if (npc && d.explored[Math.floor(npc.z) * d.W + Math.floor(npc.x)]) {
    ctx.fillStyle = NPCS[npc.npc].css;
    ctx.beginPath();
    ctx.moveTo(npc.x, npc.z - 1.4);
    ctx.lineTo(npc.x + 1.1, npc.z);
    ctx.lineTo(npc.x, npc.z + 1.4);
    ctx.lineTo(npc.x - 1.1, npc.z);
    ctx.fill();
  }
  if (frag) {
    ctx.strokeStyle = '#7affff';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.arc(frag.x, frag.z, 1.6 + Math.sin(G.t * 5) * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#7affff';
    ctx.fillRect(frag.x - 0.6, frag.z - 0.6, 1.2, 1.2);
  }
  if (bounty && bounty.alive) {
    ctx.strokeStyle = '#ff4fd8';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.arc(bounty.x, bounty.z, 2 + Math.sin(G.t * 6) * 0.4, 0, Math.PI * 2);
    ctx.stroke();
  }
}
export function npcArrows(arrow) {
  if (frag) arrow(frag.x, frag.z, '#7affff', 1);
  if (bounty && bounty.alive) arrow(bounty.x, bounty.z, '#ff4fd8', 1);
}
export const npcName = (pr) => (NPCS[pr.npc] ? NPCS[pr.npc].name : '');

// ------------------------------------------------------------------
// O mercador lembra de você
// ------------------------------------------------------------------
export function merchantLine() {
  const c = G.char;
  const q = Q();
  const S = q.shop;
  S.n++;
  const died = (c.deaths | 0) > (S.deaths | 0);
  S.deaths = c.deaths | 0;
  const opts = [];
  if (S.n === 1) return L('Rosto novo! Bem-vindo ao meu balcão. Aqui, crédito fala mais alto que bala.', 'New face! Welcome to my counter. Down here, credits talk louder than bullets.');
  if (died) opts.push(['Você de novo? Ouvi dizer que você caiu lá embaixo. Que bom que voltou: defunto não compra.', "You again? I heard you went down hard. Glad you're back: corpses don't shop."]);
  if ((c.bestTier | 0) > MAX_TIER) opts.push(['A Lenda Neon no meu balcão! Vou até tirar a poeira das prateleiras.', "The Neon Legend at my counter! I'll even dust off the shelves."]);
  if ((c.tier | 0) > 0) opts.push(['Descendo de novo, e mais fundo? Os preços sobem junto com o perigo, sabe como é.', 'Going down again, and deeper? Prices rise with the danger, you know how it is.']);
  if (S.buy >= 10) opts.push(['Meu melhor cliente! Separei umas peças só para você.', 'My best customer! I set aside a few pieces just for you.']);
  else if (S.buy === 0 && S.n >= 3) opts.push(['Você sempre vem, olha tudo e não leva nada. Hoje vai ser diferente, eu sinto.', 'You always come, look at everything and buy nothing. Today will be different, I can feel it.']);
  if ((c.quests.done.eco | 0) >= 6) opts.push(['Você fala com fantasmas, é? Minha irmã também falava... Iris. Faz tempo.', 'You talk to ghosts, huh? My sister did too... Iris. Long time ago.']);
  if (G.gangs) opts.push(['As gangues estão brigando lá fora. Ótimo para o meu estoque de curativos.', 'The gangs are fighting out there. Great for my bandage stock.']);
  opts.push([`${S.n}ª visita. Mais algumas e você vira sócio.`, `Visit number ${S.n}. A few more and you're a partner.`]);
  opts.push(['Peças fresquinhas, tiradas de corporativos que não precisam mais delas.', "Fresh parts, taken from corporates who don't need them anymore."]);
  return L(...pick(opts));
}
export function noteBuy() {
  Q().shop.buy++;
}
export const npcDebug = () => ({ npc, frag, bounty });
