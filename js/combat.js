import { formMods, timeFactor, shieldCatch } from './powers.js';
// Dano, projéteis, explosões, torres e temporizadores.
import * as THREE from 'three';
import { G, gk, hitStop, slowMo } from './state.js';
import { rr, chance, fmt, short } from './utils.js';
import { isWalkable, lineOfSight, blocksSight } from './dungeon.js';
import { glowMat, makeTurretModel } from './models.js';
import { burst, floatText, floatDmg, ringFx, beamFx, telegraphFx } from './fx.js';
import { sfx } from './audio.js';
import { dropLoot, killBounty } from './loot.js';
import { gainXp, playerDie } from './player.js';
import { onEnemyKilled, abyssOn, abyssFx } from './enemies.js';
import { hurtFlash, toast, banner } from './ui.js';
import { mythDmgMult, mythOnHit, mythOnKill, mythSave, divOnHit, divBlock, divAmbrosia, primDmgMult, primOnHit, primDodge, transOnHit, transHurt, gemOnHit, gemOnKill, gemBlock } from './mythic.js';
import { achKill, achAdd, achTotal } from './ach.js';
import { L } from './i18n.js';
import { amod, runKill, runHurt, armorTaken } from './run.js';
import { propBroken } from './events.js';
import { preDamage, postDamage, reflectShot } from './enemies2.js';
import { wildBlast, wildKill, projZone } from './wilds.js';
import { react } from './elements.js';
import { feudShot } from './world.js';
import { runeCtx, actCtx, setRune, runeHit } from './runes.js';

// ---------------- temporizadores ----------------
export function after(t, fn) {
  // guarda a runa do poder que agendou (golpes atrasados também carregam a runa)
  G.timers.push({ t, fn, rn: actCtx() });
}
export function updateTimers(dt) {
  const cur = G.timers;
  G.timers = [];
  for (const tm of cur) {
    tm.t -= dt;
    if (tm.t <= 0) {
      if (tm.rn) {
        const prev = setRune(tm.rn);
        try {
          tm.fn();
        } finally {
          setRune(prev);
        }
      } else tm.fn();
    } else G.timers.push(tm);
  }
}

// ---------------- consultas ----------------
export function enemiesInRadius(x, z, r) {
  const out = [];
  for (const e of G.enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - x, e.z - z);
    if (d < r + e.r) out.push(e);
  }
  return out;
}

export function enemiesInCone(x, z, dx, dz, r, arc) {
  const out = [];
  const half = arc / 2;
  for (const e of G.enemies) {
    if (!e.alive) continue;
    const ex = e.x - x;
    const ez = e.z - z;
    const d = Math.hypot(ex, ez);
    if (d > r + e.r) continue;
    if (d < e.r + 0.3) {
      out.push(e);
      continue;
    }
    const cos = (ex * dx + ez * dz) / d;
    const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
    const slack = Math.atan2(e.r, d);
    if (ang <= half + slack) out.push(e);
  }
  return out;
}

export function nearestEnemy(x, z, maxD, needLos = true, exclude = null) {
  let best = null;
  let bd = maxD;
  for (const e of G.enemies) {
    if (!e.alive || e.inert || e.invulnerable || e === exclude || (exclude && exclude.has && exclude.has(e))) continue;
    const d = Math.hypot(e.x - x, e.z - z);
    if (d < bd && (!needLos || lineOfSight(G.dungeon, x, z, e.x, e.z))) {
      bd = d;
      best = e;
    }
  }
  return best;
}

// ---------------- dano no inimigo ----------------
export function playerDamageRoll(mult, forceCrit) {
  const p = G.player;
  const s = p.stats;
  const fm = formMods(p);
  let d = rr(s.wMin, s.wMax) * mult * (1 + s.dmgPct / 100) * (s.dmgMul || 1) * (fm ? fm.dmg : 1) * (p.buffs.fury > 0 ? 1.5 : 1) * (p.buffs.giant > 0 ? 1.6 : 1) * (p.buffs.avatar > 0 ? 1.5 : 1) * (p.buffs.perfect > 0 ? 1.5 : 1) * amod('pdmg');
  let crit = false;
  if (forceCrit || Math.random() < (s.crit + (p.buffs.crit > 0 ? 25 : 0)) / 100) {
    crit = true;
    d *= 1 + s.critDmg / 100;
  }
  return { d, crit };
}

export function hitEnemy(e, mult, o = {}) {
  if (!e.alive) return;
  const p = G.player;
  e.pHitT = G.t; // gangues: quem leva golpe do jogador briga com o jogador primeiro
  const rune = o.rune !== undefined ? o.rune : runeCtx();
  const r = playerDamageRoll(mult, o.forceCrit);
  // bônus dos poderes passivos
  const ps = p.stats;
  if (ps.eliteDmg && (e.elite || e.boss)) r.d *= 1 + ps.eliteDmg / 100;
  if (ps.lowHpDmg && p.hp < ps.maxHp * 0.5) r.d *= 1 + ps.lowHpDmg / 100;
  if (ps.chillDmg && (e.slowT > 0 || e.frozenT > 0)) r.d *= 1 + ps.chillDmg / 100;
  if (ps.bossDmg && e.boss) r.d *= 1 + ps.bossDmg / 100;
  if (ps.execDmg && e.hp < e.maxHp * 0.3) r.d *= 1 + ps.execDmg / 100;
  if (ps.fullHpDmg && e.hp > e.maxHp * 0.9) r.d *= 1 + ps.fullHpDmg / 100;
  if (ps.myths.size) r.d *= mythDmgMult(e);
  if (ps.prims && ps.prims.size) r.d *= primDmgMult(e);
  const dealt = damageEnemy(e, r.d, r.crit, { ...o, kx: o.kx ?? p.x, kz: o.kz ?? p.z, knock: p.buffs.giant > 0 ? Math.max(o.knock || 0, 3) : o.knock });
  const fm = formMods(p);
  const ls = p.stats.lifeSteal + (p.buffs.overclock > 0 ? 8 : 0) + (p.buffs.vamp > 0 ? 6 : 0) + (p.buffs.leech > 0 ? 10 : 0) + (fm && fm.lifeSteal ? fm.lifeSteal : 0);
  if (ls > 0 && dealt > 0) healPlayer(capHeal('ls', (dealt * ls) / 100, (p.stats.maxHp * ls * 0.75) / 100), false);
  if (o.energy) p.en = Math.min(p.stats.maxEn, p.en + o.energy);
  applyStatus(e, o);
  // runa do poder (runes.js): só nos golpes do próprio poder
  if (G.evCalm) return; // num evento, nada dispara sozinho (runas, raios e poderes de itens e gemas)
  if (rune && !o.auto && !o.dot && dealt > 0) runeHit(e, rune, dealt, r.crit);
  if (!o.noProc && p.stats.legs.has('arc') && chance(0.15)) {
    after(0.05, () => chainFrom(e, 3, 0.8, 5.5, 0x88ccff, true));
  }
  if (ps.myths.size || p.buffs.avatar > 0) mythOnHit(e, r.crit, o);
  if (ps.divs && ps.divs.size) divOnHit(e, o);
  if (ps.prims && ps.prims.size) primOnHit(e, r.crit, o);
  if (ps.trans && ps.trans.size) transOnHit(e, o);
  if (ps.gpow && (ps.gpow.topaz || ps.gpow.amethyst)) gemOnHit(e, r.crit, o);
}

// Efeitos de status causados pelo jogador
export function applyStatus(e, o) {
  if (!e.alive || e.inert) return;
  // reações entre elementos (elements.js): vapor, estilhaçar, curto-circuito, congelar, explosão tóxica, incêndio
  const rx = react(e, o);
  if (rx === 1) return;
  const s = G.player.stats;
  const avg = ((s.wMin + s.wMax) / 2) * (1 + s.dmgPct / 100) * (s.dmgMul || 1);
  if (o.burn) {
    const dps = avg * o.burn * (1 + (s.burnPct || 0) / 100) * (rx === 2 ? 2.5 : 1);
    const poison = !!o.poison || (!!G.char && G.char.cls === 'biohacker');
    e.burnT = rx === 2 ? 5 : 3;
    e.burnKind = poison ? 'poison' : 'fire';
    e.burnColor = poison ? 0x9dff3a : 0;
    e.burnDps = Math.max(e.burnT > 0 ? e.burnDps || 0 : 0, dps);
  }
  if (o.slow) e.slowT = Math.max(e.slowT || 0, o.slow * (e.boss ? 0.5 : 1));
  if (o.freeze && !e.boss) {
    e.stun = Math.max(e.stun, o.freeze * stunK(e));
    e.frozenT = e.stun;
  }
}

// dano recebido dentro do anel do Guardião (50% menos)
const WARD_K = 0.5;
// quanto do atordoamento pega: pesados resistem; o Behemoth resiste muito e não é interrompido no meio de um golpe
const stunK = (e) => (e.T.big ? (e.bm ? 0 : 0.35) : e.heavy ? 0.5 : 1);

let shieldHintShown = false;
export function damageEnemy(e, amount, crit, o = {}) {
  if (!e.alive) return 0;
  if (e.invulnerable) {
    if (!o.dot && Math.random() < 0.35) floatText(e.x, e.height + 0.4, e.z, L('IMUNE', 'IMMUNE'), 'shield');
    if (!o.dot) burst(e.x, e.height * 0.7, e.z, 0x00f0ff, 3, 2, 0.05, 0.25);
    return 0;
  }
  // objeto quebrável (parede rachada): cada golpe tira 1, no máximo 4 por segundo; veneno/queimadura não
  if (e.T.prop) {
    // alvo de evento (e.aimed): só conta golpe de verdade, nascido de uma ação do jogador agora (ataque, poder,
    // avanço/salto/turbilhão, ou encostar). Nada automático mexe nos eventos: míticos, gemas, runas (eco, raios,
    // vazio), raios em cadeia, aliados, auras, santuários, poças, explosões do próprio evento e perigos do bioma
    if (o.dot || (e.aimed && (o.auto || !(o.touch || o.act || actCtx()))) || G.t - (e.propT ?? -9) < 0.25) return 0;
    e.propT = G.t;
    e.hp -= 1;
    e.flash = 0.09;
    floatText(e.x, e.height + 0.3, e.z, 1, 'dmg');
    sfx.hit();
    burst(e.x + Math.sin(e.facing) * 0.5, 1, e.z + Math.cos(e.facing) * 0.5, 0x9aa4c0, 8, 3, 0.07, 0.4);
    if (e.hp <= 0) killEnemy(e);
    return 1;
  }
  if (e.vulnerable) amount *= 1.5;
  // inimigos novos: guarda do Samurai de Bambu
  if (e.T.x2 && e.parry > 0) {
    amount = preDamage(e, amount, o);
    if (amount <= 0) return 0;
  }
  // reduções de dano (Blindado, Behemoth, anel do Guardião) se multiplicam, mas juntas nunca passam de 60%:
  // sem esse teto um elite grande blindado dentro de um anel parecia imortal
  let red = e.dr ? 1 - e.dr : 1;
  // Tropa de Choque: o escudo bloqueia quase tudo que vem pela frente
  if (e.T.shield && e.stun <= 0 && o.kx !== undefined) {
    const ax = o.kx - e.x;
    const az = o.kz - e.z;
    const l = Math.hypot(ax, az) || 1;
    if ((ax * Math.sin(e.facing) + az * Math.cos(e.facing)) / l > 0.3) {
      amount *= 0.15;
      sfx.shieldBlock();
      burst(e.x + Math.sin(e.facing) * 0.45, 1, e.z + Math.cos(e.facing) * 0.45, 0x4d9bff, 5, 3, 0.05, 0.25);
      if (Math.random() < 0.3) floatText(e.x, e.height + 0.6, e.z, L('BLOQUEADO', 'BLOCKED'), 'shield');
      if (!shieldHintShown) {
        shieldHintShown = true;
        toast(L('O escudo bloqueia ataques pela frente: ataque pelos lados ou atordoe!', 'Shields block attacks from the front: hit them from the side or stun them!'), 'warn');
      }
    }
  }
  // dentro do anel de um elite Guardião
  if (e.wardT > 0) {
    red *= WARD_K;
    if (!o.dot && Math.random() < 0.15) floatText(e.x, e.height + 0.6, e.z, L('PROTEGIDO', 'WARDED'), 'shield');
  }
  amount *= Math.max(0.4, red);
  amount = Math.max(1, Math.round(amount));
  e.hp -= amount;
  if (e.T.split) postDamage(e);
  // piscar branco ao levar golpe: no máximo a cada 0,2s (com muitos golpes por segundo o inimigo ficava branco direto
  // e, com o bloom, virava uma mancha que escondia o modelo e os avisos de ataque)
  if (!o.dot && G.t - (e.flashT ?? -9) > 0.2) {
    e.flash = 0.08;
    e.flashT = G.t;
  }
  e.hpShow = 4;
  // briga entre gangues não chama a atenção para o jogador
  if (!e.aggro && !o.feud) {
    e.aggro = true;
    e.alerted = true;
  }
  if (o.quiet || o.dot) {
    // ataques contínuos: soma o dano e mostra um número a cada 0,4s
    e.qAcc = (e.qAcc || 0) + amount;
    if (G.t - (e.qT || 0) > 0.4 || crit) {
      floatDmg(e, e.qAcc, crit ? 'crit' : o.dot ? 'dot' : 'dmg');
      e.qAcc = 0;
      e.qT = G.t;
    }
  } else floatDmg(e, amount, crit ? 'crit' : 'dmg');
  if (crit) sfx.crit();
  else if (!o.dot && !o.quiet) sfx.hit();
  if (o.knock && !e.boss) {
    let dx = e.x - (o.kx ?? G.player.x);
    let dz = e.z - (o.kz ?? G.player.z);
    const l = Math.hypot(dx, dz) || 1;
    const k = o.knock * (e.heavy ? 0.25 : 1);
    e.kx += (dx / l) * k;
    e.kz += (dz / l) * k;
  }
  if (o.stun && !e.boss) e.stun = Math.max(e.stun, o.stun * stunK(e));
  // faíscas do golpe: no máximo a cada 0,1s por inimigo (críticos sempre)
  if (!o.dot && (crit || G.t - (e.sparkT ?? -9) > 0.1)) {
    e.sparkT = G.t;
    burst(e.x, e.height * 0.6, e.z, crit ? 0xffee55 : e.bloodColor, crit ? 6 : 4, 3, 0.05, 0.3);
  }
  // golpe forte no chefe: pausa curtinha (no máximo uma a cada 1,2s, para não travar com muitos golpes)
  if (e.boss && !o.dot && !o.auto && e.hp > 0 && amount > e.maxHp * 0.03 && G.t - bossStopT > 1.2) {
    bossStopT = G.t;
    hitStop(0.045);
  }
  if (e.hp <= 0) killEnemy(e);
  return amount;
}

let bossStopT = -9;
export function killEnemy(e) {
  if (!e.alive) return;
  e.alive = false;
  e.hp = 0;
  const p = G.player;
  sfx.die();
  if (!e.selfDestruct && !e.decoy && !e.T.prop && !e.T.breakable) achKill(e);
  burst(e.x, e.height * 0.5, e.z, e.bloodColor, e.boss ? 80 : e.elite ? 30 : 16, e.boss ? 9 : 5, 0.08, 0.7);
  // pausa no impacto: chefe e Behemoth caem em câmera lenta; elite, uma pausa curtinha
  if (!e.decoy && !e.T.prop && !e.T.breakable) {
    if (e.boss || e.T.big) {
      hitStop(0.12);
      slowMo(1, 0.3);
    } else if (e.elite) hitStop(0.06);
  }
  if (e.T.prop) {
    // parede da Sala Secreta
    propBroken(e);
  } else if (e.type === 'barrel') {
    // barril: explode ferindo inimigos (e o jogador, se estiver perto)
    const x = e.x;
    const z = e.z;
    after(0.06, () => {
      explosion(x, z, 2.8, 2.5, { color: 0xff7a1a, noProc: true, auto: true, knock: 6 });
      const p = G.player;
      if (Math.hypot(p.x - x, p.z - z) < 2.8 + p.r) damagePlayer(e.dmg);
    });
  } else if (e.T.breakable) {
    // pilha de ossos / cristal de sal: o efeito fica em wildKill
  } else if (!e.selfDestruct && !e.decoy) {
    gainXp(e.xp);
    const credits = dropLoot(e.x, e.z, { elite: !!e.elite, boss: !!e.boss, thief: e.type === 'thief', beast: !!e.T.big });
    killBounty(e);
    if (e.type === 'thief') {
      banner(L('JACKPOT!', 'JACKPOT!'), L('Ladrão de Dados derrubado', 'Data Thief taken down'));
      sfx.legendary();
    } else if (e.T.big) {
      banner(L('FERA ABATIDA!', 'BEAST SLAIN!'), L(`Behemoth Furioso derrubado · ${fmt(credits)}¢ no chão`, `Raging Behemoth taken down · ${fmt(credits)}¢ on the ground`));
      sfx.legendary();
      G.shake = Math.max(G.shake, 0.6);
    }
    G.char.kills = (G.char.kills || 0) + 1;
    runKill(e);
    if (p.stats.legs.has('nano')) healPlayer(capHeal('nano', p.stats.maxHp * 0.04, p.stats.maxHp * 0.06));
    if (p.stats.myths.size) mythOnKill();
    if (p.stats.gpow && (p.stats.gpow.ruby || p.stats.gpow.sapphire)) gemOnKill(e);
    if (p.stats.killHeal) healPlayer(capHeal('kill', (p.stats.maxHp * p.stats.killHeal) / 100, (p.stats.maxHp * p.stats.killHeal * 1.5) / 100), false);
    if (p.stats.killEn) p.en = Math.min(p.stats.maxEn, p.en + p.stats.killEn);
    if (p.stats.legs.has('core')) {
      const x = e.x;
      const z = e.z;
      after(0.08, () => explosion(x, z, 2.5, 0.6, { color: 0xff7a1a, noProc: true, auto: true, small: true }));
    }
  }
  if (e.explodeOnDeath) {
    const x = e.x;
    const z = e.z;
    telegraphFx(x, z, 2.4, 0.7, 0xff5500);
    after(0.7, () => enemyExplosion(x, z, 2.4, e.dmg * 1.6, 0xff5500));
  }
  if (G.dungeon && G.dungeon.wild) wildKill(e);
  onEnemyKilled(e);
}

// Raio em cadeia a partir de um inimigo
export function chainFrom(from, jumps, mult, range, color, noProc = false) {
  const hit = new Set([from]);
  let cur = from;
  for (let j = 0; j < jumps; j++) {
    const n = nearestEnemy(cur.x, cur.z, range, true, hit);
    if (!n) break;
    beamFx(cur.x, cur.height * 0.6, cur.z, n.x, n.height * 0.6, n.z, color);
    hitEnemy(n, mult, { noProc: true, auto: true, shock: true });
    hit.add(n);
    cur = n;
  }
  if (hit.size > 1) sfx.zap();
}

export function explosion(x, z, radius, mult, o = {}) {
  for (const e of enemiesInRadius(x, z, radius)) hitEnemy(e, mult, { knock: o.knock ?? 3, kx: x, kz: z, noProc: o.noProc, auto: o.auto, act: o.act, burn: o.burn, slow: o.slow, freeze: o.freeze, stun: o.stun, shock: o.shock });
  ringFx(x, z, radius, o.color ?? 0xff7a1a, 0.4, { from: 0.3 });
  burst(x, 0.5, z, o.color ?? 0xff7a1a, o.small ? 18 : 40, o.small ? 5 : 9, 0.09, 0.6, { up: 0.8 });
  burst(x, 0.5, z, 0xffffff, o.small ? 4 : 10, 4, 0.06, 0.3);
  sfx.explode();
  G.shake = Math.max(G.shake, o.small ? 0.12 : 0.35);
  if (G.dungeon && G.dungeon.wild) wildBlast(x, z, radius, true);
}

export function enemyExplosion(x, z, radius, dmg, color) {
  const p = G.player;
  if (Math.hypot(p.x - x, p.z - z) < radius + p.r) damagePlayer(dmg);
  ringFx(x, z, radius, color, 0.4, { from: 0.3 });
  burst(x, 0.5, z, color, 30, 7, 0.09, 0.5);
  sfx.explode();
  G.shake = Math.max(G.shake, 0.25);
  if (G.dungeon && G.dungeon.wild) wildBlast(x, z, radius, false);
}

// ---------------- dano no jogador ----------------
// Esquiva perfeita: um golpe que pegaria o jogador chega logo depois de ele usar um poder de movimento (avanço,
// rolamento, salto, teleporte: os que dão uma invulnerabilidade curta, até 0,9s). Câmera lenta e +50% de dano por 3s.
// Dano contínuo (chão tóxico, veneno, poças) não conta, e no máximo uma a cada 2,5s
function perfectDodge(p) {
  const fresh = p.invuln > (p.invPrev || 0) + 0.02; // ganhou a invulnerabilidade agora, antes do jogador atualizar
  const t0 = fresh ? G.t : p.invT ?? -9;
  const grant = fresh ? p.invuln : p.invGrant || 9;
  if (grant > 0.9 || G.t - t0 > 0.45 || G.t - (p.pdodgeT ?? -9) < 2.5) return;
  p.pdodgeT = G.t;
  p.buffs.perfect = 3;
  slowMo(0.6, 0.3);
  floatText(p.x, 2.2, p.z, L('ESQUIVA PERFEITA!', 'PERFECT DODGE!'), 'info');
  ringFx(p.x, p.z, 1.6, 0x7df9ff, 0.35, { from: 0.4 });
  burst(p.x, 1, p.z, 0x7df9ff, 14, 4, 0.06, 0.4);
  sfx.perfect();
  if (!achTotal('pdodge')) toast(L('💨 <b>Esquiva perfeita!</b> Avançar, rolar, saltar ou teleportar bem na hora em que um golpe ia pegar deixa tudo em câmera lenta e dá +50% de dano por 3s.', '💨 <b>Perfect dodge!</b> Dashing, rolling, leaping or teleporting right as a hit was about to land slows everything down and gives +50% damage for 3s.'), 'leg');
  achAdd('pdodge', 1);
}

export function damagePlayer(amount, o) {
  const p = G.player;
  if (!p || !p.alive || G.mode !== 'play') return;
  if (p.invuln > 0) {
    if (!(o && o.tick)) perfectDodge(p);
    return;
  }
  // esquiva (poder passivo)
  const dodge = (p.stats.dodge || 0) + (p.buffs.evade > 0 ? p.evadeK || 0 : 0);
  if (dodge && Math.random() * 100 < dodge) {
    floatText(p.x, 1.8, p.z, L('ESQUIVA', 'DODGE'), 'shield');
    if (p.stats.prims && p.stats.prims.size) primDodge();
    return;
  }
  // Pele de Diamante (gema): bloqueia o golpe inteiro
  if (p.stats.gpow && p.stats.gpow.diamond && gemBlock()) return;
  // Égide Divina: bloqueia o golpe inteiro
  if (p.stats.divs && p.stats.divs.size && divBlock()) return;
  amount *= armorTaken(p.stats.armor);
  amount *= amod('taken');
  if (p.stats.dmgRed) amount *= 1 - p.stats.dmgRed / 100;
  if (p.stats.prims && p.stats.prims.has('gaia')) amount *= 0.8; // Pele de Gaia
  if (p.stats.trans && p.stats.trans.has('horizon')) {
    amount *= 0.75; // Horizonte de Eventos
    transHurt();
  }
  if (p.buffs.titan > 0) amount *= 0.4;
  if (p.buffs.aegis > 0) amount *= 0.5;
  if (p.buffs.giant > 0) amount *= 0.6; // Santuário do Gigante
  if (p.buffs.guard > 0) amount *= p.guardK ?? 0.5; // defesas dos poderes avançados
  const fmd = formMods(p);
  if (fmd) amount *= fmd.taken;
  amount = Math.max(1, Math.round(amount));
  p.inCombat = 5;
  if (p.shield > 0) {
    const ab = Math.min(p.shield, amount);
    p.shield -= ab;
    amount -= ab;
    floatText(p.x, 1.8, p.z, `-${short(ab)}`, 'shield');
    if (amount <= 0) return;
  }
  p.hp -= amount;
  if (amount > p.stats.maxHp * 0.2) hitStop(0.07); // golpe pesado no jogador
  runHurt();
  p.hurtT = 0.12;
  floatText(p.x, 1.8, p.z, `-${short(amount)}`, 'hurt');
  sfx.hurt();
  hurtFlash(amount / p.stats.maxHp);
  G.shake = Math.max(G.shake, Math.min(0.35, 0.08 + (amount / p.stats.maxHp) * 1.5));
  if (p.stats.legs.has('shield') && p.shieldCd <= 0) {
    p.shield = p.stats.maxHp * 0.2;
    p.shieldCd = 10;
    ringFx(p.x, p.z, 1.3, 0x66ccff, 0.4);
  }
  if (p.stats.divs && p.stats.divs.size && divAmbrosia()) return;
  if (p.hp <= 0) {
    if (mythSave()) return;
    p.hp = 0;
    playerDie();
  }
}

// Cura que escala com o dano causado ou com abates tem teto por segundo: sem isso um personagem forte
// (milhares de dano por golpe) se curava inteiro a cada ataque e nunca perdia vida.
// Cada fonte tem um balde que enche perSec por segundo (guarda no máximo 1s de cura).
const healBuckets = {};
export function capHeal(k, amount, perSec) {
  const B = healBuckets[k] || (healBuckets[k] = { v: perSec, t: G.t });
  B.v = Math.min(perSec, B.v + Math.max(0, G.t - B.t) * perSec);
  B.t = G.t;
  const a = Math.max(0, Math.min(amount, B.v));
  B.v -= a;
  return a;
}

export function healPlayer(a, show = true) {
  const p = G.player;
  if (!p.alive) return;
  if (abyssOn(3)) a *= 0.7 * abyssFx().heal; // Abismo III: Feridas Profundas (XIII: Hemorragia)
  const before = p.hp;
  p.hp = Math.min(p.stats.maxHp, p.hp + a);
  const got = p.hp - before;
  if (show && got >= 1) floatText(p.x, 1.9, p.z, `+${short(got)}`, 'heal');
}

// ---------------- projéteis ----------------
const projGeo = new THREE.SphereGeometry(1, 10, 8);

export function spawnProjectile(o) {
  const m = new THREE.Mesh(projGeo, glowMat(o.color, 2.6));
  m.scale.setScalar(o.size || 0.12);
  if (o.from === 'enemy') m.scale.multiplyScalar(gk(1.1));
  const y = o.y ?? 0.95;
  m.position.set(o.x, y, o.z);
  G.world.add(m);
  const pr = { ...o, y, mesh: m, life: o.life ?? 1, hit: new Set(), pierce: o.pierce || 0, alive: true, trail: 0 };
  if (o.from === 'player') pr.rune = o.rune !== undefined ? o.rune : actCtx();
  // tiro teleguiado mirado num alvo de evento (totem, sino...): persegue ele, não o inimigo mais perto
  if (o.from === 'player' && o.homing && G.player && G.player.aimEnemy && G.player.aimEnemy.aimed) pr.lock = G.player.aimEnemy;
  // Abismo VII: tiros inimigos mais rápidos (o alcance continua o mesmo)
  // Abismo XXIII: mais ainda (Chuva de Balas)
  if (o.from === 'enemy' && o.speed && abyssOn(7)) {
    const k = 1.25 * abyssFx().shot;
    pr.speed = o.speed * k;
    pr.life /= k;
  }
  G.projectiles.push(pr);
  return pr;
}

export function lob(o) {
  const m = new THREE.Mesh(projGeo, glowMat(o.color, 2.4));
  m.scale.setScalar(0.16);
  m.position.set(o.x, 1, o.z);
  G.world.add(m);
  const pr = { lob: true, ...o, mesh: m, t: 0, alive: true, from: 'player', rune: actCtx() };
  G.projectiles.push(pr);
  return pr;
}

export function updateProjectiles(dt) {
  const d = G.dungeon;
  const p = G.player;
  for (const pr of G.projectiles) {
    if (!pr.alive) continue;
    if (pr.lob) {
      pr.t += dt;
      const k = Math.min(1, pr.t / pr.time);
      const x = pr.x + (pr.tx - pr.x) * k;
      const z = pr.z + (pr.tz - pr.z) * k;
      const y = 1 + Math.sin(k * Math.PI) * 2.2 - k * 0.9;
      pr.mesh.position.set(x, y, z);
      if (Math.random() < 0.6) burst(x, y, z, pr.color, 1, 0.5, 0.05, 0.25, { grav: 0 });
      if (k >= 1) {
        pr.alive = false;
        const prev = setRune(pr.rune);
        try {
          pr.onLand(x, z);
        } finally {
          setRune(prev);
        }
      }
      continue;
    }
    if (pr.homing) {
      const t = pr.from === 'player' ? (pr.lock && pr.lock.alive && !pr.hit.has(pr.lock) ? pr.lock : nearestEnemy(pr.mesh.position.x, pr.mesh.position.z, 5, false, pr.hit)) : p.alive ? p : null;
      if (t) {
        const ang = Math.atan2(pr.dz, pr.dx);
        const want = Math.atan2(t.z - pr.mesh.position.z, t.x - pr.mesh.position.x);
        let diff = want - ang;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const na = ang + Math.max(-pr.homing * dt, Math.min(pr.homing * dt, diff));
        pr.dx = Math.cos(na);
        pr.dz = Math.sin(na);
      }
    }
    const pos = pr.mesh.position;
    // tiros inimigos ficam lentos dentro de uma dobra temporal
    let tf = pr.from === 'enemy' && G.warps.length ? timeFactor(pos.x, pos.z) : 1;
    // biomas selvagens: crateras deixam os tiros lentos; correntes de chuva barram tiros inimigos
    if (d.wild) {
      const wz = projZone(pr, pos.x, pos.z);
      if (wz < 0) {
        pr.alive = false;
        burst(pos.x, pos.y, pos.z, 0x9ae4ff, 6, 3, 0.05, 0.3, { up: 3 });
        continue;
      }
      tf *= wz;
    }
    pos.x += pr.dx * pr.speed * dt * tf;
    pos.z += pr.dz * pr.speed * dt * tf;
    if (pr.from === 'enemy' && shieldCatch(pr)) {
      pr.alive = false;
      continue;
    }
    pr.life -= dt;
    pr.trail += dt;
    if (pr.trail > 0.03) {
      pr.trail = 0;
      burst(pos.x, pos.y, pos.z, pr.color, 1, 0.3, (pr.size || 0.12) * 0.7, 0.18, { grav: 0 });
    }
    if (blocksSight(d, pos.x, pos.z)) {
      pr.alive = false;
      burst(pos.x - pr.dx * 0.1, pos.y, pos.z - pr.dz * 0.1, pr.color, 5, 3, 0.05, 0.25);
      if (pr.explode) enemyExplosion(pos.x - pr.dx * 0.3, pos.z - pr.dz * 0.3, pr.explode.r, pr.explode.dmg, pr.color);
      if (pr.blast) withRuneOf(pr, () => explosion(pos.x - pr.dx * 0.3, pos.z - pr.dz * 0.3, pr.blast.r, pr.blast.mult, { color: pr.color, burn: pr.blast.burn }));
      continue;
    }
    if (pr.from === 'enemy' && G.barriers.length && hitsBarrier(pos.x, pos.z)) {
      pr.alive = false;
      burst(pos.x, pos.y, pos.z, 0xffd23d, 8, 3, 0.05, 0.3);
      continue;
    }
    if (pr.from === 'player') {
      // tiros do jogador podem derrubar mísseis inimigos
      for (const q of G.projectiles) {
        if (!q.alive || !q.shootable) continue;
        const r = pr.r + 0.3;
        if ((q.mesh.position.x - pos.x) ** 2 + (q.mesh.position.z - pos.z) ** 2 < r * r) {
          q.alive = false;
          pr.alive = false;
          burst(q.mesh.position.x, q.mesh.position.y, q.mesh.position.z, q.color, 16, 4, 0.07, 0.35);
          ringFx(q.mesh.position.x, q.mesh.position.z, 0.9, q.color, 0.25);
          sfx.hit();
          break;
        }
      }
      if (!pr.alive) continue;
      const prevRune = setRune(pr.rune);
      for (const e of G.enemies) {
        if (!e.alive || pr.hit.has(e) || e.invulnerable) continue;
        const r = pr.r + e.r;
        if ((e.x - pos.x) ** 2 + (e.z - pos.z) ** 2 < r * r) {
          pr.hit.add(e);
          if (e.mirrorT > 0 && reflectShot(e, pr)) break; // Drone Espelho devolve o tiro
          hitEnemy(e, pr.mult, { forceCrit: pr.forceCrit, knock: pr.knock ?? 0.8, kx: pos.x - pr.dx, kz: pos.z - pr.dz, slow: pr.slow, burn: pr.burn, freeze: pr.freeze, quiet: pr.quiet, auto: pr.auto });
          if (pr.onHit) pr.onHit(e, pr);
          if (pr.blast) {
            pr.alive = false;
            explosion(pos.x, pos.z, pr.blast.r, pr.blast.mult, { color: pr.color, burn: pr.blast.burn, auto: pr.auto });
            break;
          }
          if (pr.pierce-- <= 0) {
            pr.alive = false;
            break;
          }
        }
      }
      setRune(prevRune);
    } else if (pr.from === 'feud') {
      feudShot(pr, pos);
    } else if (p.alive) {
      const r = pr.r + p.r;
      if ((p.x - pos.x) ** 2 + (p.z - pos.z) ** 2 < r * r) {
        pr.alive = false;
        if (pr.explode) {
          enemyExplosion(pos.x, pos.z, pr.explode.r, pr.explode.dmg, pr.color);
        } else if (pr.fake) {
          // projétil de uma cópia ilusória: só um brilho, sem dano
          burst(pos.x, pos.y, pos.z, pr.color, 8, 2, 0.05, 0.3);
          floatText(p.x, 1.8, p.z, L('ilusão', 'illusion'), 'info');
        } else if (p.invuln > 0) {
          burst(pos.x, pos.y, pos.z, 0xffffff, 3, 2, 0.04, 0.2);
        } else {
          damagePlayer(pr.dmg);
          burst(pos.x, pos.y, pos.z, pr.color, 6, 3, 0.05, 0.25);
        }
      }
    }
    if (pr.life <= 0 && pr.alive) {
      pr.alive = false;
      if (pr.explode) enemyExplosion(pos.x, pos.z, pr.explode.r, pr.explode.dmg, pr.color);
      if (pr.blast) withRuneOf(pr, () => explosion(pos.x, pos.z, pr.blast.r, pr.blast.mult, { color: pr.color, burn: pr.blast.burn }));
    }
  }
  for (let i = G.projectiles.length - 1; i >= 0; i--) {
    const pr = G.projectiles[i];
    if (!pr.alive) {
      pr.mesh.parent && pr.mesh.parent.remove(pr.mesh);
      G.projectiles.splice(i, 1);
    }
  }
}

// ---------------- torres do Netrunner ----------------
export function spawnTurret(x, z, dur, mult) {
  while (G.turrets.length >= 2) {
    const old = G.turrets.shift();
    old.model.root.parent && old.model.root.parent.remove(old.model.root);
  }
  const model = makeTurretModel(0x39ff14);
  model.root.position.set(x, 0, z);
  G.world.add(model.root);
  ringFx(x, z, 1.2, 0x39ff14, 0.35);
  burst(x, 0.6, z, 0x39ff14, 14, 4, 0.06, 0.4);
  G.turrets.push({ x, z, t: dur, fire: 0.3, mult, model });
}

export function updateTurrets(dt) {
  for (let i = G.turrets.length - 1; i >= 0; i--) {
    const t = G.turrets[i];
    t.t -= dt;
    t.fire -= dt;
    if (t.t <= 0) {
      burst(t.x, 0.6, t.z, 0x39ff14, 12, 3, 0.06, 0.4);
      t.model.root.parent && t.model.root.parent.remove(t.model.root);
      G.turrets.splice(i, 1);
      continue;
    }
    const e = G.evCalm ? null : nearestEnemy(t.x, t.z, 9, true); // em evento a torre não atira
    if (e) {
      const a = Math.atan2(e.x - t.x, e.z - t.z);
      t.model.head.rotation.y = a;
      if (t.fire <= 0) {
        t.fire = 0.45;
        const dx = e.x - t.x;
        const dz = e.z - t.z;
        const l = Math.hypot(dx, dz) || 1;
        spawnProjectile({ from: 'player', x: t.x + (dx / l) * 0.4, z: t.z + (dz / l) * 0.4, y: 0.62, dx: dx / l, dz: dz / l, speed: 20, life: 0.6, mult: t.mult, color: 0x39ff14, size: 0.08, r: 0.2, auto: true });
        sfx.shoot();
      }
    } else {
      t.model.head.rotation.y += dt * 1.5;
    }
    if (t.t < 2) t.model.root.visible = Math.floor(t.t * 8) % 2 === 0;
  }
}

// ---------------- Zonas de perigo (ácido da Matriarca) ----------------
const hazardGeo = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
export function spawnHazard(x, z, r, dur, dps, o = {}) {
  const color = o.color ?? 0x39ff14;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.9), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
  const m = new THREE.Mesh(hazardGeo, mat);
  m.position.set(x, 0.03, z);
  m.scale.setScalar(r);
  G.world.add(m);
  burst(x, 0.3, z, color, 14, 4, 0.07, 0.4);
  G.hazards.push({ x, z, r, t: dur, dur, dps, tick: 0, mesh: m, mat, color, faction: o.faction || 'enemy', mult: o.mult || 0, burn: o.burn, slow: o.slow, maxOp: o.opacity ?? 0.45 });
}

export function updateHazards(dt) {
  const p = G.player;
  for (let i = G.hazards.length - 1; i >= 0; i--) {
    const h = G.hazards[i];
    h.t -= dt;
    h.tick -= dt;
    h.mat.opacity = Math.min(h.maxOp, h.t * 0.6) * (0.8 + Math.sin(G.t * 6 + i) * 0.2);
    if (Math.random() < dt * 8) burst(h.x + (Math.random() - 0.5) * h.r * 1.4, 0.1, h.z + (Math.random() - 0.5) * h.r * 1.4, h.color, 1, 0.5, 0.05, 0.6, { grav: -1.5 });
    if (h.tick <= 0) {
      if (h.faction === 'player') {
        h.tick = 0.5;
        if (!G.evCalm) for (const e of enemiesInRadius(h.x, h.z, h.r)) hitEnemy(e, h.mult, { noProc: true, auto: true, burn: h.burn, slow: h.slow, kx: h.x, kz: h.z });
      } else if (p.alive && Math.hypot(p.x - h.x, p.z - h.z) < h.r + p.r * 0.5) {
        h.tick = 0.5;
        damagePlayer(h.dps * 0.5, { tick: true });
      }
    }
    if (h.t <= 0) {
      h.mesh.parent && h.mesh.parent.remove(h.mesh);
      h.mat.dispose();
      G.hazards.splice(i, 1);
    }
  }
}

// ---------------- Barreiras de energia (Colosso) ----------------
const barrierGeo = new THREE.PlaneGeometry(1, 1.6).translate(0, 0.8, 0);
export function spawnBarrier(x, z, dx, dz, half, dur, color = 0xffd23d) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gk(1.4)), transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  const m = new THREE.Mesh(barrierGeo, mat);
  m.scale.x = half * 2;
  m.position.set(x, 0, z);
  m.rotation.y = -Math.atan2(dz, dx);
  G.world.add(m);
  ringFx(x, z, half, color, 0.35);
  G.barriers.push({ x, z, dx, dz, half, t: dur, mesh: m, mat });
}

export function updateBarriers(dt) {
  for (let i = G.barriers.length - 1; i >= 0; i--) {
    const b = G.barriers[i];
    b.t -= dt;
    b.mat.opacity = (b.t < 1.5 ? (Math.floor(b.t * 8) % 2 ? 0.15 : 0.35) : 0.3) + Math.sin(G.t * 8) * 0.05;
    if (b.t <= 0) {
      b.mesh.parent && b.mesh.parent.remove(b.mesh);
      b.mat.dispose();
      G.barriers.splice(i, 1);
    }
  }
}

function hitsBarrier(x, z) {
  for (const b of G.barriers) {
    const rx = x - b.x;
    const rz = z - b.z;
    const along = rx * b.dx + rz * b.dz;
    const across = Math.abs(-rx * b.dz + rz * b.dx);
    if (Math.abs(along) <= b.half && across < 0.3) return b;
  }
  return null;
}

// ---------------- Isca holográfica (Geada) ----------------
export function spawnDecoy(x, z, dur, onEnd) {
  if (G.decoy) G.decoy.t = 0;
  const model = makeDecoyModel();
  model.position.set(x, 0, z);
  G.world.add(model);
  ringFx(x, z, 1.5, 0x8ab4ff, 0.4);
  G.decoy = { x, z, t: dur, model, onEnd, r: 0.4 };
}

export function updateDecoy(dt) {
  const dc = G.decoy;
  if (!dc) return;
  dc.t -= dt;
  dc.model.rotation.y += dt * 2;
  dc.model.children.forEach((c) => c.material && (c.material.opacity = 0.35 + Math.sin(G.t * 10) * 0.15));
  if (dc.t <= 0) {
    dc.model.parent && dc.model.parent.remove(dc.model);
    G.decoy = null;
    if (dc.onEnd) dc.onEnd(dc.x, dc.z);
  }
}

function makeDecoyModel() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8ab4ff).multiplyScalar(gk(1.5)), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.2, 8), mat);
  body.position.y = 0.6;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mat);
  head.position.y = 1.35;
  g.add(body, head);
  return g;
}

// roda fn com a runa do projétil (explosão de granada na parede ou no fim do alcance)
function withRuneOf(pr, fn) {
  const prev = setRune(pr.rune || null);
  try {
    fn();
  } finally {
    setRune(prev);
  }
}
