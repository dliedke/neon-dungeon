# Plano: Abismo, divinos, raridade Primordial e árvore expandida

Plano de trabalho para continuar em qualquer sessão/conta. Leia o `AGENTS.md` antes (fluxo: testar no Edge headless, commit em português, push no `main`, acompanhar o build do Pages e avisar quando estiver no ar).
Marque `[x]` ao concluir cada passo e faça commit deste arquivo junto. Faça uma fase por vez, cada uma com seu próprio commit/push.

Pedidos do usuário:
1. Dificuldades acima da Morte com mais recompensa (o baú compartilhado deixou o jogo fácil). → **Fase 1 (Abismo)**
2. Itens divinos mais frequentes. → **Fase 2**
3. Uma raridade nova acima do divino, rara mas alcançável. → **Fase 3 (Primordial)**
4. Árvore de habilidades com mais 4 passivos e 4 ataques novos para todas as 10 classes. → **Fase 7**
5. Santuários mais divertidos (super velocidade, superpoderes, superteleporte...). → **Fase 4**
6. Duas músicas novas, sons mais variados. → **Fase 5 (concluída)**
7. 10 eventos novos e uns 5 eventos por andar. → **Fase 6 (concluída)**

---

## Fase 1 — Abismo I–X (concluída)

Ideia: no Morte, um seletor separado (não no slider de dificuldade) com 10 níveis de Abismo. Cada nível empurra o andar efetivo +6 (`ABYSS_STEP`), soma uma regra cumulativa (`ABYSS_RULES`) e aumenta créditos/loot (`REWARD` ganha 10 entradas: créditos 8.2×…17.2×, loot 5.85…8.1). Desbloqueia matando chefes: o Morte com chefe abatido (`flags.deathBoss`) abre o Abismo I; matar um chefe no Abismo N abre o N+1 (fica em `stats.sets.abyss`, que já sincroniza na nuvem por união).

Regras (índice = nível): I Horda de Elites, II Caçadores Velozes (+15% velocidade), III Feridas Profundas (cura −30%), IV Afixo Extra, V Fúria Precoce (chefe enfurece a 60%), VI Elites Instáveis (explodem), VII Tiros Acelerados (+25%), VIII Frenesi (ataque 20% mais rápido), IX Enxame (+20% inimigos), X Senhores do Abismo (+50% vida de chefes/elites).

Feito:
- [x] `enemies.js`: `ABYSS_MAX/STEP`, `ABYSS_NUM`, `ABYSS_RULES`, `abyssLvl/abyssOn/abyssUnlocked/abyssBest/abyssName/abyssColor`, `diffRank` soma o Abismo, `REWARD` estendido, `diffIlvl` com Abismo, `rescaleLive` + `setDifficulty`/`setAbyss` (reescala inimigos vivos), regras em `spawnEnemy`, `bossPressure`, `populateFloor`; chefes guardam `e.abyMin` (menor Abismo durante a luta, contra exploit de subir no fim).
- [x] `run.js`: `tierFloor()` (sem Abismo) e `effFloor()` (com Abismo); elites explodem no Abismo VI.
- [x] `events.js`: caça-níquel usa `tierFloor()` + `diffIlvl()`.
- [x] `loot.js`: divino +10% por nível de Abismo; inimigos comuns não ganham mais itens que no Morte; Abismo V+ dá +1 item em chefes e baús.
- [x] `combat.js`: cura ×0.7 (III), tiros inimigos ×1.25 (VII).

Falta:
- [x] `ach.js`: em `achKill` (chefe): `const ab = Math.min(abyssLvl(), e.abyMin ?? abyssLvl()); if (ab) achMark('abyss', String(ab));` e avisar a UI se `abyssUnlocked()` subiu (banner "O ABISMO SE ABRIU" no I, toast nos outros). Medalhas: Abismo I, V, X (via `abyssBest()`), `winAbyss`.
- [x] `enemies.js` batalha final: `if (abyssLvl() >= 10) achMark('flags', 'winAbyss');` junto do `winDeath`.
- [x] `state.js`/`main.js`: `abyss: 0` no padrão das configurações; ao carregar, limitar a `abyssUnlocked()` e zerar se a dificuldade não for `death`.
- [x] `ui.js` + `index.html` + `css/style.css`: linha do Abismo dentro de `#diff-ctl` (só aparece no Morte): `−`, 10 marcadores, `+`, nome em algarismo romano com a cor `abyssColor(n)`, regras ativas no tooltip; bloqueado mostra cadeado com dica. Moldura `#diff-ctl.abyss` com brilho girando. Nas Opções, um range `opt-abyss` (`data-nav`) para o controle. Banner ao subir, toast ao descer. Toque: botões grandes em `body.touch`. Chaves do `DICT` em `i18n.js` para textos novos do HTML.
- [x] Docs: README (dificuldades + Abismo, contagem de medalhas: conferir `achList().length`), `docs/ARCHITECTURE.md` (campo `abyss` nas configurações, seção de dificuldade). Meta/og do `index.html` se mencionar dificuldades.
- [x] Testar (CDP): `__G.save.stats.sets.flags = {deathBoss:1}`, `setAbyss(n)`, conferir `effFloor()`, `rewardK`, reescala de inimigos, HUD no desktop e toque (screenshots), nenhum erro de módulo.
- [x] Commit + push + build do Pages.

---

## Fase 2 — Divinos mais frequentes (concluída)

Hoje (`loot.js`, `divChance`): só a partir do andar efetivo 10; `k` = Morte 1.5 (Abismo +10%/nível), Apocalipse 1, Caos/Insano/Brutal no Pesadelo/Inferno 0.6/0.5/0.4; base por fonte: chefe 2%, fenda 1.5%, ladrão/fera 1.25%, contrato 0.75%, baú 0.4%, elite 0.2%, comum 0.03%.

- [x] Dobrar o `k` de todas as faixas (Morte 3, Apocalipse 2, 1.2/1.0/0.8 no tier) e liberar o Brutal+ no tier 0 com `k` pequeno (0.3/0.4/0.5)? Combinar com o usuário só se ficar em dúvida; senão: dobrar e abrir o Caos (k 0.5) no tier 0.
- [x] Caça-níquel (`events.js` ~1267): divino de 2.5% → 5% no prêmio máximo.
- [x] Baixar o piso de andar efetivo de 10 para 8.
- [x] Testar estatisticamente com `__dbg.makeItem` / chamando `dropLoot` em loop (ou expor `divChance` no `__dbg`) e anotar as chances novas no README.

Resultado (medido com 600–1000 drops de chefe no andar 10): chefe com pelo menos 1 divino: Caos 5,5%, Apocalipse 17%, Morte 27% (antes ~14%), Abismo VI 45%, Abismo X 51%. `k` final: Morte 3 (+10%/Abismo), Apocalipse 2, Caos 0,6 (tier 0) / 1,2 (tier ≥ 1), Insano 1, Brutal 0,8 no tier.

---

## Fase 3 — Raridade nova: **Primordial** (acima do Divino) (concluída)

Tema: antes dos deuses vieram os Primordiais (Caos, Gaia, Nyx, Cronos, Érebo, Urano). Visual: nome com gradiente prismático animado (arco-íris neon), feixe de loot trocando de cor, banner próprio ("✺ ITEM PRIMORDIAL ✺"), som próprio.

Dados (`items.js`):
- [x] `RARITY[6] = { name: L('Primordial', 'Primordial'), color: '#7dfff0', hex: 0x7dfff0, n: [6, 6], mult: 1.95 }` e `export const PRIMORDIAL = 6;` (cor base ciano-branco; o prisma vem do CSS).
- [x] `makeItem`: afixos ×1.6, um poder mítico + o poder divino do espaço + um poder primordial do espaço (`it.prim`). Campo ausente = sem poder (saves antigos ok).
- [x] `PRIMORDIALS` (um por espaço, lógica em `mythic.js`), sugestões:
  - arma `chaos` — Lâmina do Caos: 15% dos acertos abrem uma fenda que repete o golpe em todos os inimigos a 6m (120%).
  - cabeça `nyx` — Olhar de Nyx: críticos marcam o alvo; marcados recebem +40% de dano por 4s.
  - peito `gaia` — Pele de Gaia: 20% menos dano recebido e regenera 1% da vida por segundo.
  - mãos `cronos` — Mãos de Cronos: a cada 8 golpes, recarrega 1s de todos os poderes.
  - pés `erebus` — Passos de Érebo: +10% de esquiva (teto 35%); ao esquivar deixa uma sombra que explode (300%).
  - chip `uranus` — Coroa de Urano: a cada 12s caem 8 meteoros nos inimigos a 10m (220% cada).
  - Conjunto `GENESIS` (6 peças): "Gênese" — +50% de dano e todo poder usado solta uma onda prismática (300%).
- [x] `itemName` (prefixo ✺), `itemScore` (+160), `itemCardHtml`/`itemDiffHtml` (linha `.it-prim`), forja (`forgeMax`, custos, `recycleValue`: conferir arrays indexados por raridade), `sortInventory`.

Drop (`loot.js`):
- [x] `primChance(o, find)`: só com `rewardRank() >= 8` (Morte/Abismo) **ou** tier ≥ 1 no Apocalipse+, andar efetivo ≥ 15, apenas chefes/fendas/feras/ladrões/baús (nunca inimigo comum). Valor = `divChance × 0.1 × (1 + 0.1 × nível do Abismo)`. Rolado depois do divino (e o substitui).
- [x] Recompensa garantida: primeira vitória da batalha final no Abismo X dá 1 Primordial (flag em `stats.sets.flags`).
- [x] Ground loot: cor, feixe maior, rótulo `.ilabel.r6`, `achAdd('primordials')`, banner/toast `prim`, som (`sfx.primordial` em `audio.js`, sintetizado).
- [x] `events.js` caça-níquel: Primordial só no Abismo, 0.5%.

Resto:
- [x] `player.js` `computeStats`: `s.prims = new Set()` e bônus passivos (Gaia, conjunto).
- [x] `mythic.js`: lógica dos 6 poderes + conjunto (evitar alocação por frame, reaproveitar geometrias/fx).
- [x] `ui.js`: lista de bônus do personagem (perto da linha que mostra `DIVINES` em `s.divs`), minimapa (`RARITY[...]` já cobre), forja, baú.
- [x] `css/style.css`: `--r6`, `.cell.r6`, `.item-card.r6`, `.ilabel.r6`, `.toast.prim`, `.it-prim` com `@keyframes` de gradiente; tamanhos em `body.touch`.
- [x] `ach.js`: medalhas "Primordial" (achar 1), "Gênese" (6 equipados), contador `primordials`; conferir `divPlus`/`div6` que usam `rarity >= 5` (Primordial também conta como "divino ou melhor"? Sim, manter `>= 5`).
- [x] `sync.js`: o melhor item por espaço usa `itemScore` (conferir que o Primordial ganha).
- [x] Docs: README (raridades e poderes), `docs/CONTENT.md` (receita de raridade), og/meta se citarem raridades.

Resultado medido (qualquer Primordial por chefe): Morte andar 10 = 0% (piso 15), Morte andar 20 ≈ 3%, Abismo V ≈ 7%, Abismo X ≈ 13%; baú no Morte ≈ 0,4%. Apocalipse no tier 0 = 0%. O mercador nunca vende. 153 medalhas.

---

## Fase 4 — Santuários mais divertidos (concluída)

Antes (`loot.js` `SHRINES`): 11 buffs de números, 30s, 2–3 por andar.
- [x] 6 santuários especiais acrescentados no fim de `SHRINES` (`super: true`, ícone, gema maior com anéis girando, banner e `sfx.superShrine`):
  - `blitz` — Supervelocidade: +80% de movimento, +40% de ataque, rastro de imagens (`ghostFx`) e atropela (0,7 a cada 0,2s em 1,6m).
  - `giant` — Gigante: modelo ×1,45 (convive com as transformações), +60% de dano, −40% de dano recebido, golpes empurram, passos tremem o chão (0,5 em 2,6m).
  - `phase` — Superteleporte: Teleporte/Salto de Rede sem custo, recarga 0,35s, explosão na chegada (2,4×) e na saída (1,8×, 0,45s depois). Só aparece com o Teleporte aprendido e num atalho (`shrineOk`).
  - `surge` — Superpoderes: habilidades sem custo e recarga 4×.
  - `midas` — Toque de Midas: recompensa por abate ×5 com chuva de moedas.
  - `clone` — Gêmeos Neon: 2 clones (`spawnAlly('clone')`, `a.shrine`), recriados ao trocar de andar/carregar.
- [x] Duração 30s → 40s; brilho em volta do jogador com a cor de cada santuário ativo; ícones na barra de buffs.
- [x] 3–4 santuários por andar (2 nos primeiros), um especial garantido do andar 2 em diante; Santuário Supremo (~25% dos andares a partir do 3): dourado, dois efeitos (pelo menos um especial) por 60s; contorno dourado no minimapa.
- [x] Medalhas "Super-Herói" (usar os 6 especiais) e "Supremo" (usar um Supremo): 155 medalhas.
- [x] Docs: README, `docs/CONTENT.md`, `docs/ARCHITECTURE.md`.

## Fase 5 — 2 músicas novas (concluída)

- [x] Música 6 "Fliperama Fantasma / Ghost Arcade": chiptune 144 bpm em Mi maior, lead `pulse` (onda de pulso 25% via `createPeriodicWave`), baixo `tri` em oitavas (`bassOct: 12`), bateria de 8 bits (`chip: true`: `chipKick`/`chipSnare`), arpejo rápido de 3 notas.
- [x] Música 7 "Velocidade Terminal / Terminal Velocity": drum & bass 174 bpm em Sol menor, bateria quebrada (bumbo 1 e 3½, caixa 2 e 4), baixo `reese` (serras desafinadas ±20 cents + sub), lead `pluck` com eco.
- [x] Timbres novos em `LEADS` (`pulse`, `pluck`, com `fe`/`fd` próprios) e `BASSES` (`saw`, `tri`, `reese`); músicas antigas inalteradas.
- [x] Volume igualado renderizando offline (RMS ~0,075–0,08); seletor nas Opções mostra as 7; README, AGENTS e `docs/CONTENT.md`.

## Fase 6 — 10 eventos novos, ~5 por andar (concluída)

Estado: Fases 1–6 no ar. **Próxima: Fase 7.**

- [x] 10 eventos em `events.js` (helpers `eventHurt`, `segDist`, `hitTarget`, `hitsOf`, `ambush`, `fighterType`); `o.model` em `spawnEnemy`; `spotOk` olha `E.pts`.
- [x] `setupEvents`: 3 (andar < 4), 4 (< 8), 5 depois, +1 às vezes; mesmos sorteios.
- [x] Avisos: toast-resumo + intro ao chegar perto; HUD junta os terminados numa linha de ícones.
- [x] Minimapa (bola/gol, largada/chegada) e setas; 12 medalhas (10 de evento + Festival + Reflexo Perfeito), total 167.
- [x] Docs (README, ARCHITECTURE, CONTENT, cabeçalho do events.js); teste no Edge headless (cada evento, continuar o andar).

### Ideias trocadas (já existiam parecidas)
Da lista original, 4 ideias repetiam eventos que já existem: Corrida de Checkpoints = `relay` (Circuito Neon), Caça ao Tesouro = `signal` (Sinal Perdido, quente/frio), Horda e Hacker de Torres ≈ `upload` (ficar no círculo com ondas), Elite Fugitivo = inimigo `thief` (Ladrão de Dados, já foge). Lista final (chave em `KIND`/`MAIN_EVENTS`, só acrescentar no fim):

1. `meteor` — **Chuva de Meteoros / Meteor Shower**: pisar no círculo (raio ~6) começa 25s de meteoros com sombra avisando (`telegraphFx`); cada meteoro deixa um cristal; pegue 12 (andar por cima). Prêmio parcial pelos cristais. Dano do meteoro: helper `eventHurt(frac)` (% da vida máx., nunca mata, respeita `p.invuln`, como a bomba faz).
2. `vault` — **Cofre Rachado / Cracked Vault** ("chuva de créditos"): cofre dourado; o 1º golpe abre 15s; cada golpe (máx. ~5/s) espirra moedas (`spawnPickup('credits', x, z, { amount })`, ímã de 3m já existe). Total ≈ `eventCredits(2)`. Implementar com inimigo `pylon` (static, dmg 0) com vida enorme e modelo escondido + malha própria do cofre; contar golpes pela queda de `e.hp` no update; no fim `e.alive = false; e.selfDestruct = true; onEnemyKilled(e)` (sem XP). Conferir se pylon vivo atrapalha o "andar limpo" (`run.js`).
3. `arena` — **Arena de Gladiadores / Gladiator Arena**: anel no chão; entrar começa 3 ondas (`spawnWave`) dentro do anel e um campeão elite no fim; vencer = matar todas (diferente do upload, que é por tempo). `busy` enquanto ativo.
4. `pandora` — **Caixa de Pandora / Pandora's Box**: encostar abre: ~60% tesouro (créditos + `dropLoot` de baú), ~40% maldição (emboscada de elites + aviso; vencer dá prêmio dobrado). Sempre vale a pena, mas com risco.
5. `shell` — **Jogo dos Baús / Shell Game**: 3 baús; mostra onde está o prêmio, fecha e embaralha (troca de posições animada, cada vez mais rápido); encoste no certo = prêmio grande; errado = mímico (inimigo) e prêmio menor.
6. `mirror` — **Duelo de Espelho / Mirror Duel**: cópia sombria da sua classe (`makePlayerModel(G.char.cls, …)` escurecido). Precisa de `o.model` em `spawnEnemy` (`const model = o.model || makeEnemyModel(...)`), base num tipo humanoide `ai: 'melee'` (ex.: `bladeknight`) para `animWalk` funcionar; vida ~6× elite; avanço com aviso a cada ~4s e onda de choque abaixo de 50%.
7. `ball` — **Bola de Plasma / Plasma Ball**: bola que você empurra andando nela (e golpes chutam); quica nas paredes (`isWalkable`), fere inimigos no caminho; faça 3 gols no anel-alvo em 75s (volta ao centro depois de cada gol).
8. `watcher` — **Olho Vigia / Watcher's Eye**: "batatinha frita 1-2-3": olho gigante alterna verde/vermelho (aviso amarelo antes); se você se mexer no vermelho (delta de `p.x/p.z`), leva choque e é empurrado para trás; chegue até o olho e encoste.
9. `race` — **Corrida Fantasma / Ghost Race**: plataforma de largada; contagem 3-2-1; um corredor fantasma (modelo de jogador translúcido, materiais clonados) segue `findPath(d, sx, sz, tx, tz)` até a chegada; chegue antes dele (Teleporte vale).
10. `spinner` — **Laser Giratório / Laser Spinner**: 2 feixes girando a partir do centro de uma arena; chegue ao centro e fique 2s; tocar no feixe = `eventHurt` + empurrão (distância ponto–segmento).

### Regras de implementação
- `setupEvents`: hoje `want = boss || !free.length ? 0 : roll ? 2 : 1`; passar para 4–6 conforme salas livres (0 em andar de chefe), mantendo **o mesmo número de sorteios** com ou sem andar salvo (`forcedMain`, `isolateRandom` por evento, `shuffle` da lista inteira) e `lastMain` (não repetir do andar anterior). Setup só com `rr/ri/pick/chance/shuffle` (semente); runtime pode usar `Math.random`.
- Com 5 eventos os avisos de começo (`announceEvents`, 4,3s cada) viram spam: mostrar 1 toast-resumo com ícones/nomes + intro detalhada só dos eventos sem posição (`E.x == null`: bomba, procurado, fragmentos, circuito, servidores) e do sinal; os com posição mostram a intro ao chegar perto (~9m, flag `E.told`). A bomba precisa continuar recebendo `E.delay`.
- Cada evento: `setup/update/hud/save/load/intro` (+ `busy`, `kill` se precisar), entrada em `EVENT_INFO` (ícone, cor, nome bilíngue, `short`), marca no minimapa (`drawEventMarks`; o `else` padrão já desenha quadrado+losango para eventos com `E.x`), seta (`eventArrows`) se for preciso, prêmio por `complete(E, mult, título, sub, x, z, o)`, falha por `failed(E, msg)`.
- Só andar/encostar/atacar (sem botão novo): funciona em teclado, controle e toque. Textos com `L('pt','en')`.
- Medalha que conta tipos de evento (`achMark('evDone', kind)` em `ach.js`): conferir a meta; medalhas novas sugeridas: "Festival" (5 eventos num andar) e uma por evento marcante (ex.: 3 gols, vencer o espelho).
- Docs: README (tabela/lista de eventos), cabeçalho de `events.js`, `docs/CONTENT.md` (receita de evento), `docs/ARCHITECTURE.md`.
- Teste: `__dbg.startFloor(n)` várias vezes contando `G.events.length` e tipos; forçar cada evento (chamar `KIND[k].setup` não é exportado — exportar um helper de debug ou usar `eventsResume({ ev: [{ k }] })` antes do `startFloor`); salvar/continuar o andar refaz igual.

### Referências de código levantadas
- `spawnEnemy(type, x, z, { elite, anomaly, decoy })` em `enemies.js:331`; `onEnemyKilled` exportado; `pylon` = estático, dmg 0, `ai: 'pylon'`.
- `damagePlayer(amount)`, `explosion(x, z, r, mult, o)`, `enemyExplosion`, `after(t, fn)` em `combat.js`.
- `telegraphFx(x, z, r, dur, color)`, `ghostFx(model, color)`, `beamFx`, `ringFx`, `burst`, `floatText` em `fx.js`.
- `findPath(d, sx, sz, tx, tz)`, `routeTime(d, x, z, pts, each)`, `lineOfSight`, `isWalkable` em `dungeon.js`.
- `animWalk(m, phase, moving)` e `makePlayerModel(cls, accent)` em `models.js` (o Prisioneiro já usa).

---

## Fase 7 — Árvore: +4 passivos e +4 ataques por classe (80 poderes novos)

Estrutura atual (`classes.js`): `skills` base → `PASSIVES` → Teleporte (exceto Netrunner) → `LATE_PASSIVES` (níveis 20/28/36, marca `late`) → `ADV_POWERS` (40/50/60/70, marca `adv`, lógica em `SKILL_FN`). A árvore em `ui.js` (`TIERS`, `tierIdx`) agrupa pelas marcas. Nível máximo do personagem é infinito (`MAX_LEVEL`), XP `45·lvl^1.5`, `MAX_RANK = 30`. `sanitizeChar` já completa `c.skills` com zeros, então **só acrescentar no fim** (índices são save).

Progresso: **blade + gunner feitos** (28 habilidades cada: sup = índices 20–23, apex = 24–27). **netrunner + brawler feitos** (netrunner tem 27: sup = 19–22, apex = 23–26; brawler 28). **pyro + frost feitos** (28 cada). **heavy + hunter feitos** (28 cada). Próximo: lancer + biohacker (último par). **Atenção:** depois da parte 4 entrou o passivo Passos Velozes (`pSwift`) no fim da lista de todas as classes (lancer e biohacker: índice 20). Os `SUP_PASSIVES`/`APEX_POWERS` de lancer e biohacker têm de ser empurrados **depois** dele (num `push` próprio após o bloco do `pSwift`), senão o índice dele muda nos saves. Para cada par: `SUP_PASSIVES[cls]`, `APEX_POWERS[cls]` (descs bilíngues), ícones novos, `SKILL_FN` num bloco `Object.assign` novo, teste com `__dbg` (todos causam dano, sem erro) e screenshot.

- [x] Duas fileiras novas na árvore (marcas `sup` e `apex`). Níveis escolhidos (mais baixos que o plano, porque o XP `45·lvl^1.5` sobe rápido):
  - Passivos Supremos: níveis 72, 80, 88, 96.
  - Ataques Supremos: níveis 76, 84, 92, 100.
- [x] `TIERS` em `ui.js`: `{ label: [75, 105], sup: true }`, `{ label: [80, 110], apex: true }`; generalizar `tierIdx` para a marca do tier (`t.mark`). Conferir layout no desktop, toque (paisagem, celular pequeno, rolagem) e navegação do controle.
- [x] Passivos: chaves novas `bossDmg`, `execDmg` (<30% vida), `fullHpDmg` (>90% vida), `xpPct`, lidas em `hitEnemy` (combat.js). Medalhas `supTree` e `apexTree` (total 169). `PFMT` pode ganhar chaves novas (ex.: `bossDmg`, `skillDmg`, `aoePct`), sempre somadas em `computeStats` (`passiveMods`).
- [x] (blade, gunner, netrunner, brawler, pyro, frost, heavy, hunter) Ataques: `adv(...)`-like com `desc(r)` bilíngue, ícone novo em `ICONS` (SVG em linhas), função em `SKILL_FN` (reaproveitar `powers.js`: invocações, orbitais, buracos negros, tempestades), fx e som. Teste de cada um: usar via `__dbg` com inimigos spawnados e conferir dano/sem erro.
- [ ] Fazer **2 classes por commit** (5 commits), na ordem do `CLASS_ORDER`, para caber nos créditos e manter o jogo sempre funcionando.

Sugestões de tema (ajuste livre; nomes em pt/en):

| Classe | Passivos (75/85/95/105) | Ataques (80/90/100/110) |
|---|---|---|
| blade | Lâmina Ancestral, Kata Infinito, Espírito do Ronin, Shogun | Tempestade de Pétalas, Iaijutsu Absoluto, Clones de Sombra, Corte Dimensional |
| gunner | Cano Quente, Mira Fantasma, Sangue Frio, Mito do Velho Oeste | Tiro de Trilha (atravessa tudo), Granada Cluster, Dança das Balas, Canhão Orbital |
| netrunner | Criptografia Quântica, Botnet, Kernel Zero, Deus da Rede | Vírus em Cadeia, Firewall Ofensivo, Exército de Drones, Apagão Total |
| brawler | Punhos de Aço Puro, Couraça Hidráulica, Fúria Inquebrável, Lenda do Ringue | Terremoto, Gancho Foguete, Combo de 100 Socos, Meteoro Humano |
| pyro | Combustão Lenta, Pele de Magma, Chama Azul, Sol Interior | Muralha de Fogo, Dragão de Chamas, Chuva de Napalm, Nova Solar |
| frost | Cristal Vivo, Coração de Geleira, Nevasca Eterna, Rainha do Gelo | Lanças de Gelo, Prisão Glacial, Avalanche, Era do Gelo |
| heavy | Munição Infinita, Chassi Titânico, Calibre Pesado, Arsenal Vivo | Barragem de Mísseis, Torre Pesada, Mech de Batalha, Bomba Tática |
| hunter | Instinto Selvagem, Camuflagem, Veneno Raro, Rainha da Selva | Matilha de Lobos, Flecha Perfurante, Chuva de Flechas, Fera Lendária |
| lancer | Escudo de Valquíria, Raio Cativo, Asas de Aço, Rainha de Asgard | Lança Trovejante, Salto do Céu, Ragnarök, Ponte Bifrost |
| biohacker | DNA Adaptável, Nanocura, Toxina Dupla, Paciente Zero | Nuvem Mutante, Enxame de Nanobots, Pandemia, Forma Quimera |

- [ ] Docs: README (poderes por classe), `docs/CONTENT.md` (receita de "fileira nova da árvore"), og/meta se citarem número de habilidades.

---

## Como testar (resumo)

- Servidor: `npx http-server -p 8000 -c-1` (em segundo plano).
- Edge headless com `--remote-debugging-port=9333` e um perfil próprio (`--user-data-dir` temporário); guarde o PID e mate **só esse PID** no fim (nunca `taskkill` por nome: o usuário usa o Edge).
- Via CDP (Node 22 `WebSocket`): `import('/js/main.js')`, `startGame('blade', true)`, inspecionar `window.__G`, usar `__dbg.*` e `__dbg.sim(seg)`. Capturar `Runtime.exceptionThrown`/console de erro.
- Screenshots fora do repo ou na raiz (`*.png` na raiz é ignorado pelo git).

---

# Plano 2 (2026-11-18): 50 andares, Abismo C, menos míticos, 30 eventos, 10 biomas, 15 inimigos, +10 poderes por classe

Pedido: menos míticos no alto nível; 30 eventos novos; 50 andares por tier (era 30, chefe a cada 3, final no 50); 10 biomas novos; 15 inimigos novos; +10 poderes por classe (5 ataques + 5 defesa); no máximo 1 coisa com relógio por andar (eventos, contratos...); Abismo até C (100 níveis) com seletor simples (sem os 50 quadradinhos).
Uma fase por commit/push. Detalhes completos: este arquivo + o plano aprovado da sessão.

- [x] **Fase 0** — Terminar a Fase 7 antiga: `SUP_PASSIVES`/`APEX_POWERS` de **lancer** e **biohacker** (hoje faltam; ver aviso do `pSwift` acima). Tem de vir ANTES da Fase G (índices são save).
- [x] **Fase A (concluída; mítico por item de chefe: Morte 33→20%, Abismo X ~49→16%)** — Menos míticos (`mythChance` em `loot.js`: `rewardK('loot')` acima de 3,2 cresce só 15%; fator do tier `loot/60`; caça-níquel 3%) + regra de relógio (`TIMED` inclui upload/purge/escort; contrato com relógio nunca junto de evento com relógio; relógio da bomba só começa quando o jogador chega perto).
- [x] **Fase B** — 50 andares: `FINAL_FLOOR = 50` (50 não é múltiplo de 3: `isBossFloor` e `floorShape` tratam o final), `FLOOR_THEMES` até 49, `TIERS.off` 50/100, `armorK`, `loot.js:113`, `events.js` (tier), `ach.js`, `finale.js` (90→150), `i18n.js`, `index.html`, docs.
- [x] **Fase C** — Abismo até C: `ABYSS_MAX = 100`, `ABYSS_NUM` por função, 50 regras novas, cor, gemas, medalhas; seletor novo (− / nome / + / slider; sem `#abyss-pips`).
- [x] **Fase D** — 10 biomas, 2 commits de 5, padrão do `wilds.js` (mecânicas novas em `wilds2.js`). **D1 feito** (aurora, coral, clock, mirrorlake, arcade; andares 30–41). **D2 feito** (mushroom, storm, library, lavafall, garden; andares 27–29, 31, 42–47; 33 biomas nos docs/meta). Falta regerar o `og-image.png` na Fase H.
- [x] **Fase E** — 15 inimigos (5 tech: Drone Espelho, Gravitador, Ceifador de Dados, Construtor, Enxame Mosca; 10 fauna dos biomas novos). Código em `js/enemies2.js` (IA `aiNew`, ganchos), `ETYPES` em `enemies.js`, modelos `newEnemyModel` em `models.js`, overlay `#ink`, `fauna` dos 10 biomas atualizada; README diz 55 tipos.
- [x] **Fase F** (F3 feita: lock, elements, snake, mines, tug, beacon [TIMED], juggle [TIMED], sculpt, portal, king [TIMED]; F1 feita: sokoban, pipes, piano, scale, maze, bridge, paint, hide, statues, cannon; F2 feita: golem, fishing, dominos, bounty2 [TIMED], tower, bells, garden2, courier, ghosthunt, pinata; tudo em `js/events2.js`, medalhas em `ach.js`) — 30 eventos novos (3 commits de 10), só acrescentar no fim de `MAIN_EVENTS`; os com relógio entram em `TIMED`.
- [x] **Fase G** — +10 poderes por classe (5 ataques `myth` + 5 defesas `ward`), 2 classes por commit, no FIM da lista (depois de pSwift, SUP e APEX). **G1 feita** (blade, gunner); **G2 feita** (netrunner, brawler); **G3 feita** (pyro, frost); **G4 feita** (heavy, hunter); **G5 feita** (lancer, biohacker); Fase G concluída; falta, heavy+hunter, lancer+biohacker. Tudo em `js/mythtree.js` (arquétipos `ATK`/`WRD`, ícones `BASE`+`MARK`; só adicionar linhas `myth(...)`/`ward(...)`/`wardP(...)` por classe; marcas `myth`/`ward` em `TIERS` do `ui.js`; medalhas mythTree/wardTree = 224).
- [x] **Fase H** — Docs finais, contagens, `og-image.png` regerado (33 biomas, 50 andares), `mythtree.js` documentado em README/AGENTS/ARCHITECTURE/CONTENT. **Feita.**

## Notas de passagem entre contas (Plano 2) — atualizado após a Fase D

**Plano 2 concluído** (Fases 0, A–H). Estado final: 50 andares por tier, Abismo I–C, 33 biomas, 55 inimigos, 68 eventos, 224 medalhas, 10 poderes míticos por classe (`js/mythtree.js`).

Onde estão as coisas / lições já aprendidas:
- Biomas novos: `js/wilds2.js` (mecânicas), `FEAT` 29–43 em `biomes.js`, `THEMES` em `dungeon.js`, `FLOOR_THEMES` (andares 27–47 usam os 10 biomas novos). A fauna dos biomas novos (era temporária; agora definitiva na Fase E) (reaproveita `icewolf`, `yeti`, `wisp`, `ghost`, `eagle`, `goat`, `toad`, `salamander`, `magmagolem`, `antibody`, `drone`, `tesladrone`, `sentry`, `fossilcrab`, `skyray`, `kamikaze`). A Fase E troca o campo `fauna: [...]` de cada tema pelos inimigos novos: aurora→Lobo Aurora, coral→Polvo Neon, clock→Autômato de Corda, mirrorlake→Espectro de Reflexo, arcade→Bola de Pinball, mushroom→Fungóide, storm→Elemental de Raio, library→Livro Mordedor, lavafall→Salamandra de Basalto, garden→Samurai de Bambu. Os 5 tech (Drone Espelho, Gravitador, Ceifador de Dados, Construtor, Enxame Mosca) entram nos biomas tech (`neon`, `factory`, `data`, `space`, `cryo`...).
- Receita de inimigo: `docs/CONTENT.md` (ETYPES em `enemies.js`, modelo em `models.js` `makeEnemyModel`, IA nova só se preciso, bestiário em `ach.js`). Confira se há contagem "N enemy types" no README e atualize.
- Armadilhas: import circular (nunca usar `FEAT`/consts importadas no topo do módulo; construir tabelas de forma preguiçosa); etapa de montagem do andar com semente só usa `rr/ri/pick/chance`; `G.camFocus` precisa ser setado em testes ao teletransportar o jogador (senão o gating `nearCam` ignora a lógica).
- Testes (fora do repo, em `C:\Temp\nd-test\`, podem não existir na outra conta): servidor `npx http-server -p 8000 -c-1`; script `cdp.mjs` abre Edge headless (perfil próprio, porta 9333), faz stub de `navigator.getGamepads`, roda um arquivo JS via `Runtime.evaluate` e mostra erros da página (env `MOBILE=1 W= H= SHOT=arquivo.png`). Um teste por bloco (rodar tudo junto numa só chamada já travou uma vez). Scripts de patch: escreva com a ferramenta Write (heredoc do bash quebra com aspas/crases).
- Sobreposições antigas que podem ser ignoradas no overlap checker: `#xp-text` × botões de skill, toast × minimapa, ícone 💰 do mercador fora da tela.
- Balanceamento pendente: Inferno andar 50 = efetivo 150 (antes 90); rever `hp/dmg` dos tiers se ficar duro demais.
- Commits: um por fase, mensagem em português + `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; push em `main`; acompanhar `pages-build-deployment` (`gh run watch`) e avisar que está no ar.

---

# Plano 3 (2026-12-01): layouts novos, 10 biomas, 30 eventos

Pedido: "10 novos biomas divertidos, 30 novos eventos bem legais, fases diferentes, como novos layouts. Vamos inovar!"
Uma fase por commit/push (testar desktop + celular, commit em português, push no `main`, acompanhar o Pages).

- [x] **Fase A — Layouts novos** (`dungeon.js`): geradores novos para os andares de campo aberto (3, 7, 11...; ~70% do andar 3 em diante) e às vezes nas masmorras pequenas (5, 9...; ~30% do andar 5 em diante). Andares de chefe e o mercado continuam como estão. Cada um devolve `{grid, rooms}` com `rooms[0]` = início, salas reais (algumas grandes com `plaza` para os quebra-cabeças) e tudo conectado; buracos `TILE.PIT` ganham `d.pitStyle` (água/abismo/estrelas conforme o bioma). `d.shape` = {id, nome, ícone, dica} aparece no banner e num aviso.
  - `islands` Arquipélago (ilhas redondas + pontes, o resto é água/abismo), `river` Rio (margens com praças, rio sinuoso e 3–4 pontes), `rings` Anéis (anéis concêntricos com aberturas alternadas, saída no centro), `hub` Estrela (praça central, raios até salas na borda, anel externo), `serpent` Serpente (faixas em zigue-zague, caminho longo com 1–2 atalhos), `maze` Labirinto (corredores de 3, ciclos, câmaras abertas), `hall` Salão de Colunas (salões enormes com colunas em grade).
- [x] **Fase B — Biomas 1–5** (FEITA) (`js/wilds4.js`, chamado pelo `wilds3.js` como o `wilds3` é pelo `wilds2`; FEAT novos a partir do maior atual): `disco` Boate Neon (pista que pisca no ritmo: pisar no ladrilho aceso dá bônus; caixas de som empurram; globos), `casino` Cassino Neon (roletas que giram quem está em cima, dados gigantes rolando pela sala, pilhas de fichas = créditos), `beach` Praia Neon (areia, ondas que vêm e molham/empurram, castelos de areia quebráveis, bolas de praia chutáveis), `web` Ninho de Teias (teias grudam e queimam com fogo, casulos com prêmio ou surpresa, aranhas que descem do teto com aviso), `moon` Superfície Lunar (gravidade baixa: inimigos voam longe no empurrão, você desliza; crateras; meteoros com aviso).
- [x] **Fase C — Biomas 6–10** (FEITA) (`js/wilds5.js`, chamado pelo `wilds4.js`): `greenhouse` Estufa Gigante (irrigadores giratórios molham = combos elementais, trilhas de lesma lentas, nuvens de pólen), `kitchen` Cozinha Gigante (chapas que esquentam em ciclo, gordura escorregadia, torradeiras que disparam torradas), `pixel` Mundo Pixelado (árvores e nuvens de blocos, caixas de bônus que soltam moedas/corações, moedas no chão), `sky` Reino das Nuvens (layout de ilhas sempre; arco-íris que acelera, nuvens fofas, rajadas), `mansion` Mansão Assombrada (móveis que voam em você com aviso, quadros que atiram quando você passa, candelabros, tapetes).
  - Onde entram: os repetidos (43 library, 47 storm, 48 data → biomas novos fixos) + 7 andares ímpares que sorteiam (pela semente do andar) entre o bioma antigo e um novo. `themeFor(floor)` continua devolvendo o principal (chefe, final); `buildFloor` escolhe com a semente e passa o tema para `generateDungeon`.
  - Cada bioma: `THEMES`, fauna reaproveitada, `BOSS_BY_THEME` se cair em andar par, pets `BY_THEME`, medalha de biomas é automática.
- [x] **Fase D — Eventos 1–10** (FEITA) (`js/events6.js`, `NEW6_KIND/INFO/IDS` mesclados no `events.js` depois do `events5.js`; medalhas em `ach.js` `evMedals`): Batatinha Frita 1-2-3, Empurra-Caixas, Curling Neon, Corda Bamba, Joias em Linha (combine 3), Funde os Números (2048), Pixel Lógico (nonograma), Revezamento da Tocha, Buraco na Parede, Robôs Teimosos (setas que guiam robôs).
- [x] **Fase E — Eventos 11–20** (FEITA, commit af193f3; `js/events7.js`, `NEW7_*` mesclados no `events.js`, todos em `CALM`; tabuleiros girados em `STEP_AREA`): Código Morse, Pratos Giratórios (trocou Caminho Invisível), Corrida de Caracóis (aposta + zap nos obstáculos), Alimente o Monstro, Empurra-Moedas (trocou Chuva de Moedas), Cofre de Combinação (dígitos escondidos na sala), Pontos e Caixas (contra robô), Reversi, Resta Um, Vagão de Carga (escolta em trilhos).
- [x] **Fase F — Eventos 21–30** (feita em `js/events8.js`; Ritmo Neon trocado por Mancala porque repetia o `dance`; Foto Safári é TIMED): Mapa do Tesouro, Foto Safári, Mancala, Laser Tag (3 robôs, coberturas), Forca, Derruba Latas, Corredor dos Pêndulos, Choca o Ovo, Pinball Gigante (flippers por placas), Labirinto Giratório.
- [x] **Fase G — Docs** (FEITA): README (tabelas/contagens de biomas, eventos, medalhas, layouts), meta do `index.html` (43 → 53 biomas), `og-image.png` regerado, AGENTS.md (mapa de módulos: `wilds4.js`, `events6.js`), ARCHITECTURE.md (layouts), CONTENT.md (receita de layout).

## Notas de passagem (Plano 3)

- Eventos já existentes (para não repetir): ver os `*_INFO` de `events.js` a `events5.js` (~190).
- Fase A pronta: `SHAPES` / `OPEN_SHAPES` / `DUNG_SHAPES` e os geradores `genIslands`...`genHalls` ficam antes de `tryGenerate` em `dungeon.js`; o sorteio do layout está em `generateDungeon` (tema com `shapes: [...]` força um deles, menos em andar de chefe; serve para o bioma `sky` da Fase C). Aviso do layout: `startFloor` em `main.js` (2 primeiras vezes por layout, `G.save.shapes`). Corrigido junto: o `buildDungeonMeshes` punha parede em cima de todo `TILE.PIT` (lagos, abismo e vácuo dos biomas antigos ficavam escondidos debaixo de blocos).
- Testar layouts: `layouts.mjs` (conexão de 104 andares por formato), `layoutpics.mjs` (folha com os 7), `ingame.mjs` (cada formato no jogo), `layoutshots.mjs` (fotos desktop/celular + sobreposição), `resume.mjs` (salvar e recarregar o andar). Forçar no console: `(await import('/js/dungeon.js')).themeFor(7).shapes = ['islands']; __dbg.startFloor(7)`.
- Testes em `C:\Temp\Windows\ndtest\` (`cdp.mjs` conecta no Edge da porta 9333; `shots.mjs` tem o verificador de sobreposição). Servidor: `npx http-server -p 8123 -s -c-1 .`.
- Fase B pronta: `js/wilds4.js` (ligado no `wilds3.js`: `default:` do `placeWild3`, fim do `wildGround3`, `obstStyle3`, início do `buildWilds3`/`updateWilds3`; ids em `WILD_IDS` e `OBST_STYLES4` no `wilds.js`). FEAT 63–70 em `biomes.js` (DANCE, SURF, WEB, AMP, SLOTM, PALM, SILK, MOONROCK). Gravidade baixa: `d.lowGrav` → `LOWGRAV` no `groundEffect` (`slide` no `player.js`) e atrito menor do empurrão em `enemies.js`. Pisos novos do `naturalTexture`: `felt`, `regolith`. Nome de feature não pode repetir um já usado (`waves` já era do Mar Petrificado em `biomes.js`, por isso a praia usa `surfwaves`).
- Onde os biomas entram: `FLOOR_THEMES` 43 casino, 47 disco, 48 moon (fixos); `FLOOR_ALT` em `dungeon.js` (`floorTheme(floor, seed)`, bit 9 da semente) 21 web, 27 beach. **Fase C: acrescente 5 entradas no `FLOOR_ALT`** (ímpares livres, ex.: 9, 13, 17, 33, 37; `sky` em andar aberto, ((f-1)/2)%2==1: 3, 7, 11, 15, 19, 23, 31, 35, 39). Chefes: `BOSS_BY_THEME` já tem os 5.
- Testes da Fase B: `biomes4.mjs` (WANT=casino:43,disco:47,... fotos + sobreposição; MOB=1 W= H= para celular), `mech4.mjs` (cada mecânica), `resume4.mjs` (FLOOR=27).
- Fase C pronta: `js/wilds5.js` (ligado no `wilds4.js` do mesmo jeito; helpers `nearCam`, `dmgBase`, `foeDmg`, `credits`, `movable`, `knock`, `touched`, `wrapA` exportados do `wilds4.js`). FEAT 71–81 (SLIME, POT, GRILL, GREASE, STOVE, PXTREE, RAINBOW, FLUFF, PUFF, RUG, ARMCHAIR); `GREASE` também dá `oilT` (fogo = incêndio) em `elements.js`. Pisos novos: `pixel`, `cloud`; `pit: 'sky'` (céu azul com nuvens embaixo das ilhas, `buildNature` em `biomes.js`). Onde entram: `FLOOR_THEMES` 25 kitchen, 37 mansion (eram repetições do mercado); `FLOOR_ALT` 7 sky, 17 greenhouse, 31 pixel. Testes: `biomes5.mjs` (recarrega a página por bioma), `mech5.mjs` (cada mecânica; o quique da nuvem precisa de `__dbg.Input.move`), `resume5.mjs` (FLOOR=37 TH=mansion).
- Fase D pronta: `js/events6.js` (ids 151–160: redlight, icecrate, curling, rope, jewels, merge, pixel, torch, wallhole, arrows). Ligado no `events.js`: import, `MAIN_EVENTS` (concat `NEW6_IDS`), `EVENT_INFO`, `KIND`, `CALM` e linha nova do `STEP_AREA`. Medalhas: 10 entradas em `evMedals` do `ach.js` depois de `basket`. Helpers locais: `hitsNow`/`resetHit` (alvo invisível), `rightAns`/`wrongAns`, `follow`, `dwellRep` (repete enquanto parado). Cuidado: encostar no alvo (`hitTarget`) conta como golpe.
- Testes da Fase D: `ev6.mjs` (robô resolve cada evento; ONLY=kinds; SHOT=1 fotos + sobreposição; MOB=1 W= H= TAG= LANG2=en), `resume6.mjs` (salva/recarrega no meio e terminado; procura andar natural com o evento — `startFloor` em sequência às vezes não reconstrói igual, acontece com eventos antigos também).
- Testes da Fase E: `ev7.mjs` em C:/Temp/Windows/ndtest (mesmas variáveis do ev6; fotos e7-<kind>-<tag>.png). Tabuleiro girado (`scrGroup`): `findSpot` quadrado com R ≈ (max |lx|+|lz|)/√2, senão parte do tabuleiro cai fora da sala.
- Testes da Fase F: `ev8.mjs` + `ev8solve.mjs` (solucionadores) em C:/Temp/Windows/ndtest. `DUMB=1` joga mal (aleatório / sem desviar) para conferir que dá para perder; `PASSIVE=1` deixa o safári parado. Lições: evento que se vence parado (ovo) ou chutando tudo (forca com 8 letras) precisa de regra extra; robô que apanha não pode cancelar a mira.
- Plano 3 CONCLUÍDO (fases A–G). Contagens finais: 53 biomas, 181 eventos de andar (+ sala secreta), 7 layouts novos, 384 medalhas. og-image: o "4" de "43 BIOMAS" foi trocado pelo "5" copiado de "50 ANDARES" (canvas no Edge headless), sem regerar a arte.
