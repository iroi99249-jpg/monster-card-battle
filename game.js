import { CARDS, CARD_MAP, TYPES, RARITIES, STARTER_DECK, STARTER_ENERGY, CPU_DECKS, PACK_RATES } from './cards.js';

export const SAVE_KEY = 'nexus-monster-cards-save-v1';
const TICKET_PRICE = 100;
const REWARDS = { easy: { coin: 50, ticket: 0 }, normal: { coin: 80, ticket: 0 }, hard: { coin: 120, ticket: 1 } };
const LOSE_COIN = 20;

// ---------- 純粋関数（テスト対象） ----------
export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function validateDeck(deckIds, collection = null) {
  const errors = [];
  if (deckIds.length !== 20) errors.push(`デッキは20枚ちょうどにしてください（現在${deckIds.length}枚）`);
  const counts = {};
  for (const id of deckIds) {
    if (!CARD_MAP[id]) { errors.push(`不明なカード: ${id}`); continue; }
    counts[id] = (counts[id] || 0) + 1;
  }
  const nameCounts = {};
  for (const id of deckIds) {
    const c = CARD_MAP[id]; if (!c) continue;
    nameCounts[c.name] = (nameCounts[c.name] || 0) + 1;
  }
  for (const [name, n] of Object.entries(nameCounts)) {
    if (n > 2) errors.push(`同名カードは2枚までです（${name}が${n}枚）`);
  }
  if (collection) {
    for (const [id, n] of Object.entries(counts)) {
      if ((collection[id] || 0) < n) errors.push(`${CARD_MAP[id].name}の所持枚数が足りません`);
    }
  }
  const hasBasic = deckIds.some((id) => CARD_MAP[id]?.kind === 'monster' && CARD_MAP[id].stage === 0);
  if (!hasBasic) errors.push('たねモンスターが最低1枚必要です');
  return { ok: errors.length === 0, errors };
}

export function calculateDamage(attack, attackerCard, defenderCard, buff = 0) {
  if (!attack || attack.damage <= 0) return 0;
  let dmg = attack.damage + buff;
  if (defenderCard && defenderCard.weakness === attackerCard.type) dmg += 20;
  return dmg;
}

export const pointsFor = (card) => (card.rarity === 'ex' ? 2 : 1);

export function drawPack(rng = Math.random) {
  return PACK_RATES.map((rates) => {
    const roll = rng();
    let acc = 0, rarity = 'common';
    for (const [r, p] of Object.entries(rates)) { acc += p; if (roll < acc) { rarity = r; break; } }
    const pool = CARDS.filter((c) => c.rarity === rarity);
    return pool[Math.floor(rng() * pool.length)].id;
  });
}

export function autoBuildDeck(collection) {
  const owned = CARDS.filter((c) => (collection[c.id] || 0) > 0);
  const score = (c) => (c.kind !== 'monster' ? 5
    : c.stage * 100 + c.hp + (c.rarity === 'ex' ? 120 : c.rarity === 'star' ? 110 : c.rarity === 'rare' ? 30 : 0));
  const deck = [];
  const add = (c, max = 2) => {
    const already = deck.filter((id) => id === c.id).length;
    let n = Math.min(max, collection[c.id] || 0) - already;
    while (n-- > 0 && deck.length < 20) deck.push(c.id);
  };
  const basics = owned.filter((c) => c.kind === 'monster' && c.stage === 0).sort((a, b) => score(b) - score(a));
  const evos = owned.filter((c) => c.kind === 'monster' && c.stage > 0).sort((a, b) => score(b) - score(a));
  const trainers = owned.filter((c) => c.kind !== 'monster');
  // まず進化ラインのたねを確保
  for (const e of evos) {
    let base = CARD_MAP[e.evolvesFrom];
    while (base && base.stage > 0) base = CARD_MAP[base.evolvesFrom];
    if (base && deck.filter((id) => id === base.id).length === 0) add(base);
    if (deck.length >= 8) break;
  }
  for (const b of basics) { if (deck.filter((id) => CARD_MAP[id].stage === 0).length >= 8) break; add(b); }
  for (const e of evos) {
    // 進化元がデッキにある進化だけ入れる
    if (deck.includes(e.evolvesFrom)) add(e);
    if (deck.length >= 16) break;
  }
  for (const t of trainers) { if (deck.length >= 19) break; add(t, 1); }
  for (const c of [...basics, ...evos, ...trainers]) { if (deck.length >= 20) break; add(c); }
  return deck.slice(0, 20);
}

export function drawOpeningHand(deckIds, rng = Math.random) {
  // たね保証つき初手5枚
  for (let attempt = 0; attempt < 200; attempt++) {
    const deck = shuffle(deckIds, rng);
    const hand = deck.slice(0, 5);
    if (hand.some((id) => CARD_MAP[id].kind === 'monster' && CARD_MAP[id].stage === 0)) {
      return { hand, deck: deck.slice(5) };
    }
  }
  const deck = shuffle(deckIds, rng);
  const basicIdx = deck.findIndex((id) => CARD_MAP[id].stage === 0);
  [deck[0], deck[basicIdx]] = [deck[basicIdx], deck[0]];
  return { hand: deck.slice(0, 5), deck: deck.slice(5) };
}

// ---------- セーブ ----------
function defaultSave() {
  const collection = {};
  for (const id of STARTER_DECK) collection[id] = (collection[id] || 0) + 1;
  return {
    tickets: 10, coins: 300, collection,
    deck: [...STARTER_DECK], energyType: STARTER_ENERGY,
    record: { win: 0, loss: 0 },
  };
}
let save = defaultSave();
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) save = { ...defaultSave(), ...JSON.parse(raw) };
  } catch { /* 破損時は初期化 */ }
}
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* 保存不可でも続行 */ }
}

// ---------- カード描画 ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stageLabel = (c) => c.kind !== 'monster' ? (c.kind === 'support' ? 'サポート' : 'グッズ')
  : c.stage === 0 ? 'たね' : `${c.stage}進化`;

function creatureSVG(card) {
  const [g1, g2] = TYPES[card.type].grad;
  const seed = [...card.id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const body = ['#ffffff', '#ffe9c9', '#d9f2ff', '#ffe3ec', '#e6ffd9'][seed % 5];
  const accent = g2;
  const eyes = '<circle cx="42" cy="52" r="4" fill="#1b2430"/><circle cx="58" cy="52" r="4" fill="#1b2430"/>'
    + '<circle cx="43.5" cy="50.5" r="1.4" fill="#fff"/><circle cx="59.5" cy="50.5" r="1.4" fill="#fff"/>';
  const cheeks = '<circle cx="33" cy="60" r="4.5" fill="#ffb3c1" opacity=".85"/><circle cx="67" cy="60" r="4.5" fill="#ffb3c1" opacity=".85"/>';
  const mouth = '<path d="M46 61 Q50 65 54 61" stroke="#1b2430" stroke-width="2" fill="none" stroke-linecap="round"/>';
  let shapeSvg = '';
  switch (card.shape) {
    case 'cat':
      shapeSvg = `<path d="M30 38 L26 18 L44 30 Z" fill="${body}"/><path d="M70 38 L74 18 L56 30 Z" fill="${body}"/>`
        + `<ellipse cx="50" cy="56" rx="26" ry="24" fill="${body}"/><path d="M74 74 Q92 70 88 52" stroke="${accent}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
      break;
    case 'lion':
      shapeSvg = `<circle cx="50" cy="54" r="32" fill="${accent}"/><circle cx="50" cy="54" r="23" fill="${body}"/>`;
      break;
    case 'wolf':
      shapeSvg = `<path d="M28 40 L22 14 L46 30 Z" fill="${accent}"/><path d="M72 40 L78 14 L54 30 Z" fill="${accent}"/>`
        + `<ellipse cx="50" cy="58" rx="25" ry="23" fill="${body}"/><ellipse cx="50" cy="70" rx="10" ry="7" fill="#fff"/>`;
      break;
    case 'fish':
      shapeSvg = `<path d="M72 54 L92 38 L92 70 Z" fill="${accent}"/><ellipse cx="48" cy="54" rx="30" ry="22" fill="${body}"/>`
        + `<path d="M40 34 Q50 22 62 34" fill="${accent}"/>`;
      break;
    case 'whale':
      shapeSvg = `<path d="M74 50 L94 34 L90 58 L96 66 L76 66 Z" fill="${accent}"/><ellipse cx="46" cy="58" rx="34" ry="24" fill="${body}"/>`
        + '<path d="M34 36 Q30 24 22 20 M40 34 Q40 20 32 14" stroke="#bfeaff" stroke-width="3" fill="none" stroke-linecap="round"/>';
      break;
    case 'plant':
      shapeSvg = `<ellipse cx="50" cy="62" rx="24" ry="20" fill="${body}"/>`
        + `<path d="M50 44 Q34 26 18 30 Q26 48 50 44 Z" fill="${accent}"/><path d="M50 44 Q66 26 82 30 Q74 48 50 44 Z" fill="${accent}" opacity=".75"/>`;
      break;
    case 'tree':
      shapeSvg = `<rect x="44" y="62" width="12" height="20" rx="4" fill="#8a5a33"/>`
        + `<circle cx="50" cy="42" r="27" fill="${accent}"/><circle cx="30" cy="54" r="16" fill="${accent}" opacity=".8"/><circle cx="70" cy="54" r="16" fill="${accent}" opacity=".8"/>`;
      break;
    case 'bird':
      shapeSvg = `<ellipse cx="50" cy="58" rx="24" ry="22" fill="${body}"/>`
        + `<path d="M28 56 Q12 48 16 34 Q30 40 34 52 Z" fill="${accent}"/><path d="M72 56 Q88 48 84 34 Q70 40 66 52 Z" fill="${accent}"/>`
        + '<path d="M45 58 L55 58 L50 66 Z" fill="#f59e0b"/>';
      break;
    case 'star':
      shapeSvg = `<path d="M50 12 L60 40 L90 40 L66 58 L75 88 L50 70 L25 88 L34 58 L10 40 L40 40 Z" fill="${body}" stroke="${accent}" stroke-width="3"/>`;
      break;
    case 'spider':
      shapeSvg = `<path d="M28 46 L10 34 M26 58 L8 58 M28 70 L12 82 M72 46 L90 34 M74 58 L92 58 M72 70 L88 82" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>`
        + `<circle cx="50" cy="58" r="24" fill="${body}"/>`;
      break;
    case 'person':
      shapeSvg = `<circle cx="50" cy="38" r="15" fill="#ffd9b3"/><path d="M26 88 Q28 60 50 60 Q72 60 74 88 Z" fill="${accent}"/>`
        + '<path d="M35 36 Q36 20 50 20 Q64 20 65 36 Q58 28 50 28 Q42 28 35 36Z" fill="#4a3428"/>';
      break;
    case 'item':
      shapeSvg = `<rect x="30" y="34" width="40" height="46" rx="10" fill="${body}"/><rect x="42" y="22" width="16" height="14" rx="4" fill="${accent}"/>`
        + `<path d="M50 48 L50 68 M40 58 L60 58" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>`;
      break;
    default: // round
      shapeSvg = `<circle cx="50" cy="56" r="27" fill="${body}"/><circle cx="50" cy="30" r="7" fill="${accent}"/>`;
  }
  const face = card.shape === 'person'
    ? '<circle cx="44" cy="38" r="2.6" fill="#1b2430"/><circle cx="56" cy="38" r="2.6" fill="#1b2430"/><path d="M46 45 Q50 48 54 45" stroke="#1b2430" stroke-width="2" fill="none" stroke-linecap="round"/>'
    : card.shape === 'item' ? '' : eyes + cheeks + mouth;
  return `<svg viewBox="0 0 100 92" role="img" aria-label="${esc(card.name)}">
    <defs><linearGradient id="g-${card.id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${g1}"/><stop offset="1" stop-color="${g2}"/></linearGradient></defs>
    <rect width="100" height="92" fill="url(#g-${card.id})"/>
    <circle cx="16" cy="16" r="9" fill="#fff" opacity=".25"/><circle cx="86" cy="78" r="13" fill="#fff" opacity=".18"/>
    <circle cx="82" cy="18" r="5" fill="#fff" opacity=".3"/>
    ${shapeSvg}${face}</svg>`;
}

function cardHTML(card, opts = {}) {
  const t = TYPES[card.type];
  const atk = card.attacks.map((a) =>
    `<div class="card-atk"><b>${'●'.repeat(a.cost)} ${esc(a.name)}</b> ${a.damage || ''}${a.text ? `<br><span>${esc(a.text)}</span>` : ''}</div>`).join('');
  const meta = card.kind === 'monster'
    ? `${t.icon}${t.label}・${stageLabel(card)}・弱点${TYPES[card.weakness].icon}・にげる${card.retreat}`
    : `${stageLabel(card)}`;
  return `<button type="button" class="card rarity-${card.rarity} ${opts.small ? 'small' : ''} ${opts.cls || ''} ${opts.silhouette ? 'silhouette' : ''}"
      style="background:linear-gradient(165deg,#ffffff,${t.grad[0]}55)" ${opts.attrs || ''}>
    ${opts.owned != null ? `<span class="owned-badge">×${opts.owned}</span>` : ''}
    ${opts.isNew ? '<span class="new-badge">NEW</span>' : ''}
    <span class="card-head"><span>${esc(card.name)}</span>${card.hp ? `<span class="card-hp">HP${card.hp}</span>` : ''}</span>
    <span class="card-art">${creatureSVG(card)}</span>
    <span class="card-meta">${meta}・${RARITIES[card.rarity].mark}</span>
    ${atk}${card.text ? `<span class="card-text">${esc(card.text)}</span>` : ''}
  </button>`;
}

// ---------- 画面共通 ----------
const $ = (sel) => document.querySelector(sel);
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
}
function showModal(html) { $('#modal-content').innerHTML = html; $('#modal').classList.remove('hidden'); }
function hideModal() { $('#modal').classList.add('hidden'); }
function cardDetail(card) {
  const owned = save.collection[card.id] || 0;
  showModal(`${cardHTML(card, { owned })}
    <p class="center muted">${RARITIES[card.rarity].label}／所持 ${owned}枚${card.evolvesFrom ? `／${esc(CARD_MAP[card.evolvesFrom].name)}から進化` : ''}</p>`);
}
function refreshWallet() {
  $('#wallet-tickets').textContent = save.tickets;
  $('#wallet-coins').textContent = save.coins;
}
const SCREENS = ['home', 'pack', 'collection', 'deck', 'battle-setup', 'battle', 'help'];
function navigate(name) {
  for (const s of SCREENS) $(`#screen-${s}`).classList.toggle('hidden', s !== name);
  document.querySelectorAll('#bottom-nav button').forEach((b) =>
    b.classList.toggle('active', b.dataset.nav === name || (name === 'battle' && b.dataset.nav === 'battle-setup')));
  if (name === 'home') renderHome();
  if (name === 'collection') renderCollection();
  if (name === 'deck') renderDeck();
  if (name === 'pack') renderPack();
  window.scrollTo(0, 0);
}

function renderHome() {
  refreshWallet();
  const kinds = Object.keys(save.collection).filter((id) => save.collection[id] > 0).length;
  $('#home-stats').innerHTML = `
    <span class="stat-chip">📚 ${kinds}/40種</span>
    <span class="stat-chip">🏆 ${save.record.win}勝 ${save.record.loss}敗</span>
    <span class="stat-chip">🃏 デッキ${save.deck.length}枚</span>`;
}

// ---------- パック ----------
function renderPack() {
  refreshWallet();
  $('#open-pack').disabled = save.tickets < 1;
  $('#open-pack').textContent = save.tickets < 1 ? 'チケットが足りません' : '🎟️1枚で開ける';
  const pct = (p) => `${Math.round(p * 100)}%`;
  $('#pack-rates').innerHTML = PACK_RATES.map((r, i) => {
    const parts = Object.entries(r).filter(([, p]) => p > 0)
      .map(([rar, p]) => `${RARITIES[rar].label} ${pct(p)}`).join('／');
    return `<div class="rate-row"><span>${i + 1}枚目</span><span>${parts}</span></div>`;
  }).join('');
}
function openPack() {
  if (save.tickets < 1) { toast('チケットが足りません'); return; }
  save.tickets -= 1;
  const ids = drawPack();
  const news = ids.map((id) => !(save.collection[id] > 0));
  for (const id of ids) save.collection[id] = (save.collection[id] || 0) + 1;
  persist(); renderPack();
  $('#pack-result').innerHTML = ids.map((id, i) =>
    cardHTML(CARD_MAP[id], { owned: save.collection[id], isNew: news[i], attrs: `data-detail="${id}"` })).join('');
  const best = ids.some((id) => CARD_MAP[id].rarity === 'star') ? '★フルアートが出た！'
    : ids.some((id) => CARD_MAP[id].rarity === 'ex') ? 'EXが出た！' : 'パックを開けた！';
  toast(best);
}

// ---------- コレクション ----------
function renderCollection() {
  const typeF = $('#filter-type').value;
  const rarF = $('#filter-rarity').value;
  const kinds = CARDS.filter((c) => (save.collection[c.id] || 0) > 0).length;
  $('#collection-count').textContent = `(${kinds}/40種)`;
  const list = CARDS.filter((c) =>
    (!typeF || (typeF === 'support' ? c.kind !== 'monster' : c.type === typeF))
    && (!rarF || c.rarity === rarF));
  $('#collection-grid').innerHTML = list.map((c) => {
    const owned = save.collection[c.id] || 0;
    return cardHTML(c, { owned, silhouette: owned === 0, small: true, attrs: `data-detail="${c.id}"` });
  }).join('') || '<p class="muted">該当するカードがありません</p>';
}

// ---------- デッキ構築 ----------
let editingDeck = null;
let editingEnergy = null;
function renderDeck() {
  if (!editingDeck) { editingDeck = [...save.deck]; editingEnergy = save.energyType; }
  const v = validateDeck(editingDeck, save.collection);
  $('#deck-count').textContent = editingDeck.length;
  const validEl = $('#deck-valid');
  validEl.textContent = v.ok ? '✓ 対戦可能' : v.errors[0];
  validEl.className = v.ok ? 'ok' : 'ng';
  $('#energy-options').innerHTML = Object.entries(TYPES).map(([key, t]) =>
    `<button class="chip ${editingEnergy === key ? 'active' : ''}" data-energy="${key}">${t.icon}${t.label}</button>`).join('');
  const counts = {};
  for (const id of editingDeck) counts[id] = (counts[id] || 0) + 1;
  $('#deck-list').innerHTML = Object.entries(counts).map(([id, n]) => {
    const c = CARD_MAP[id];
    return `<div class="deck-row"><span>${TYPES[c.type].icon} ${esc(c.name)} <span class="muted">(${stageLabel(c)})</span></span>
      <span>×${n} <button data-deck-remove="${id}" aria-label="1枚外す">−</button></span></div>`;
  }).join('') || '<p class="muted">まだカードが入っていません</p>';
  $('#deck-pool').innerHTML = CARDS.filter((c) => (save.collection[c.id] || 0) > 0).map((c) => {
    const inDeck = counts[c.id] || 0;
    return cardHTML(c, {
      owned: save.collection[c.id], small: true,
      cls: inDeck >= Math.min(2, save.collection[c.id]) ? 'selected' : '',
      attrs: `data-deck-add="${c.id}"`,
    });
  }).join('');
}

// ---------- 対戦エンジン ----------
let B = null;
let uidSeq = 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const coinFlip = () => Math.random() < 0.5;

function makeInst(cardId, playedTurn) {
  return { uid: uidSeq++, cardId, hp: CARD_MAP[cardId].hp, energy: 0, poison: false, paralysis: false, playedTurn, evolvedTurn: 0, ko: false };
}
function makeSide(deckIds, energyType) {
  const { hand, deck } = drawOpeningHand(deckIds);
  return {
    deck, hand, active: null, bench: [], points: 0, energyType,
    energyAvailable: false, supportUsed: false, retreatUsed: false, buff: 0,
  };
}
const oppOf = (key) => (key === 'player' ? 'cpu' : 'player');
const sideName = (key) => (key === 'player' ? 'あなた' : B.cpuName);
function blog(msg) { B.log.unshift(msg); if (B.log.length > 60) B.log.pop(); }
function allMons(side) { return [side.active, ...side.bench].filter(Boolean); }
function findMon(key, uid) { return allMons(B[key]).find((m) => m.uid === uid) || null; }
const isFirstOverallTurn = () => B.turn === 1;

function startBattle(level) {
  const v = validateDeck(save.deck, save.collection);
  if (!v.ok) { toast(`デッキが不正です: ${v.errors[0]}`); navigate('deck'); return; }
  const cpuDef = CPU_DECKS[level];
  B = {
    id: Date.now(), level, cpuName: cpuDef.name, turn: 1, current: null,
    firstPlayer: coinFlip() ? 'player' : 'cpu', phase: 'setup',
    player: makeSide(save.deck, save.energyType),
    cpu: makeSide(cpuDef.deck, cpuDef.energy),
    log: [], selectedHand: null, pending: null, resume: null,
    rewarded: false, result: null, lastAnim: null,
  };
  // CPUセットアップ：HPの高い たねをバトル場へ、残りはベンチへ
  const cpuBasics = B.cpu.hand.filter((id) => CARD_MAP[id].stage === 0)
    .sort((a, b) => CARD_MAP[b].hp - CARD_MAP[a].hp);
  B.cpu.active = makeInst(cpuBasics[0], 0);
  B.cpu.hand.splice(B.cpu.hand.indexOf(cpuBasics[0]), 1);
  for (const id of cpuBasics.slice(1, 4)) {
    B.cpu.bench.push(makeInst(id, 0));
    B.cpu.hand.splice(B.cpu.hand.indexOf(id), 1);
  }
  blog(`コインの結果、${B.firstPlayer === 'player' ? 'あなた' : B.cpuName}の先攻です。`);
  blog('手札から たねモンスターをバトル場に出してください。');
  navigate('battle');
  renderBattle();
}

function drawCards(key, n) {
  const side = B[key];
  for (let i = 0; i < n; i++) {
    if (side.deck.length === 0) return false;
    side.hand.push(side.deck.pop());
  }
  return true;
}

async function beginTurn(key) {
  const side = B[key];
  B.current = key;
  side.supportUsed = false; side.retreatUsed = false; side.buff = 0;
  side.energyAvailable = !isFirstOverallTurn();
  B.selectedHand = null; B.pending = null;
  if (!isFirstOverallTurn()) {
    if (!drawCards(key, 1)) { await gameOver(oppOf(key), `${sideName(key)}はデッキが尽きました。`); return; }
  }
  blog(`―― ${sideName(key)}のターン ――`);
  if (key === 'player') { B.phase = 'player'; renderBattle(); }
  else { B.phase = 'cpu'; renderBattle(); await runCpuTurn(B.id); }
}

async function endTurn(key) {
  if (!B || B.phase === 'over') return;
  const side = B[key];
  if (side.active) side.active.paralysis = false; // まひは自分のターン終了で回復
  // どくダメージ（両者のバトル場）
  let poisoned = false;
  for (const k of ['player', 'cpu']) {
    const m = B[k].active;
    if (m && m.poison && m.hp > 0) {
      m.hp -= 10; poisoned = true;
      B.lastAnim = { slot: `${k}-active`, text: '-10', cls: '' };
      blog(`${CARD_MAP[m.cardId].name}は どくで10ダメージ。`);
    }
  }
  if (poisoned) { renderBattle(); await sleep(650); }
  await handleKOs(async () => {
    B.turn += 1;
    await beginTurn(oppOf(key));
  });
}

// きぜつ処理。プレイヤーの繰り出し待ちになったら resume を保持する
async function handleKOs(resume) {
  if (!B) return;
  const battleId = B.id;
  let anyKo = false;
  for (const key of ['player', 'cpu']) {
    const side = B[key];
    for (const m of allMons(side)) {
      if (m.hp <= 0 && !m.ko) { m.ko = true; anyKo = true; }
    }
  }
  if (anyKo) {
    B.lastAnim = null; renderBattle(); await sleep(750);
    if (!B || B.id !== battleId) return;
    for (const key of ['player', 'cpu']) {
      const side = B[key];
      for (const m of allMons(side).filter((x) => x.ko)) {
        const pts = pointsFor(CARD_MAP[m.cardId]);
        B[oppOf(key)].points += pts;
        blog(`${CARD_MAP[m.cardId].name}は きぜつ！ ${sideName(oppOf(key))}が${pts}ポイント獲得。`);
      }
      if (side.active?.ko) side.active = null;
      side.bench = side.bench.filter((m) => !m.ko);
    }
    renderBattle();
  }
  const p = B.player, c = B.cpu;
  const pOut = !p.active && p.bench.length === 0;
  const cOut = !c.active && c.bench.length === 0;
  if (p.points >= 3 || c.points >= 3 || pOut || cOut) {
    let winner = null;
    if (p.points !== c.points && (p.points >= 3 || c.points >= 3)) winner = p.points > c.points ? 'player' : 'cpu';
    else if (cOut && !pOut) winner = 'player';
    else if (pOut && !cOut) winner = 'cpu';
    await gameOver(winner, winner ? `${sideName(winner)}の勝利！` : '引き分けです。');
    return;
  }
  if (!c.active && c.bench.length) {
    c.active = c.bench.splice(bestMonIndex(c.bench), 1)[0];
    blog(`${B.cpuName}は ${CARD_MAP[c.active.cardId].name}をバトル場に出した。`);
  }
  if (!p.active && p.bench.length) {
    B.phase = 'promote'; B.resume = resume; B.pending = null; B.selectedHand = null;
    blog('ベンチからモンスターをバトル場に出してください。');
    renderBattle();
    return;
  }
  renderBattle();
  if (resume) await resume();
}

function bestMonIndex(mons) {
  let best = 0;
  mons.forEach((m, i) => { if (m.hp + m.energy * 20 > mons[best].hp + mons[best].energy * 20) best = i; });
  return best;
}

async function gameOver(winner, message) {
  if (!B) return;
  B.phase = 'over'; B.result = winner; B.pending = null; B.selectedHand = null;
  blog(message);
  if (!B.rewarded) {
    B.rewarded = true;
    if (winner === 'player') {
      const r = REWARDS[B.level];
      save.coins += r.coin; save.tickets += r.ticket; save.record.win += 1;
      B.rewardText = `🪙${r.coin}枚${r.ticket ? `と🎟️${r.ticket}枚` : ''}を獲得！`;
    } else if (winner === 'cpu') {
      save.coins += LOSE_COIN; save.record.loss += 1;
      B.rewardText = `参加賞🪙${LOSE_COIN}枚を獲得。`;
    } else {
      save.coins += 30; B.rewardText = '🪙30枚を獲得。';
    }
    persist(); refreshWallet();
  }
  renderBattle();
}

function canEvolve(key, handCard, mon) {
  return mon && handCard.evolvesFrom === mon.cardId
    && mon.playedTurn < B.turn && mon.evolvedTurn < B.turn
    && !isFirstOverallTurn();
}
function evolveMon(key, handIdx, mon) {
  const side = B[key];
  const newId = side.hand[handIdx];
  const old = CARD_MAP[mon.cardId], neu = CARD_MAP[newId];
  mon.hp = neu.hp - (old.hp - mon.hp);
  mon.cardId = newId; mon.evolvedTurn = B.turn;
  mon.poison = false; mon.paralysis = false;
  side.hand.splice(handIdx, 1);
  blog(`${old.name}は ${neu.name}に進化した！`);
}

function applyTrainer(key, handIdx, targetUid = null) {
  const side = B[key], opp = B[oppOf(key)];
  const card = CARD_MAP[side.hand[handIdx]];
  const eff = card.effect;
  const target = targetUid ? findMon(key, targetUid) : null;
  switch (eff.type) {
    case 'draw': drawCards(key, eff.amount); blog(`${sideName(key)}は「${card.name}」で${eff.amount}枚引いた。`); break;
    case 'healActive':
      if (side.active) { side.active.hp = Math.min(CARD_MAP[side.active.cardId].hp, side.active.hp + eff.amount); }
      blog(`${sideName(key)}は「${card.name}」で回復した。`); break;
    case 'damageBuff': side.buff += eff.amount; blog(`${sideName(key)}は「${card.name}」！ このターンのダメージ+${eff.amount}。`); break;
    case 'healOne':
      if (target) target.hp = Math.min(CARD_MAP[target.cardId].hp, target.hp + eff.amount);
      blog(`${sideName(key)}は「${card.name}」で${target ? CARD_MAP[target.cardId].name : ''}を回復した。`); break;
    case 'searchBasic': {
      const idx = side.deck.findIndex((id) => CARD_MAP[id].kind === 'monster' && CARD_MAP[id].stage === 0);
      if (idx >= 0) { side.hand.push(side.deck.splice(idx, 1)[0]); side.deck = shuffle(side.deck); }
      blog(`${sideName(key)}は「${card.name}」で たねモンスターを手札に加えた。`); break;
    }
    case 'switch': {
      const bi = side.bench.findIndex((m) => m.uid === targetUid);
      if (bi >= 0 && side.active) { side.active.poison = false; side.active.paralysis = false; [side.active, side.bench[bi]] = [side.bench[bi], side.active]; }
      blog(`${sideName(key)}は「${card.name}」で入れ替えた。`); break;
    }
    case 'extraEnergy':
      if (target) target.energy += 1;
      blog(`${sideName(key)}は「${card.name}」で${target ? CARD_MAP[target.cardId].name : ''}にエネルギーを付けた。`); break;
    default: break;
  }
  if (card.kind === 'support') side.supportUsed = true;
  side.hand.splice(handIdx, 1);
  void opp;
}

async function resolveAttack(key, attackIdx, benchTargetUid = null) {
  const battleId = B.id;
  const side = B[key], oppKey = oppOf(key), opp = B[oppKey];
  const attacker = side.active, defender = opp.active;
  const atkCard = CARD_MAP[attacker.cardId], defCard = CARD_MAP[defender.cardId];
  const attack = atkCard.attacks[attackIdx];
  B.phase = 'anim'; B.pending = null; B.selectedHand = null;
  let bonus = 0;
  const eff = attack.effect;
  if (eff?.type === 'coinFlipBonus') {
    const heads = coinFlip();
    blog(`コインは${heads ? '表' : '裏'}！`);
    if (heads) bonus = eff.amount;
  }
  const dmg = calculateDamage(attack, atkCard, defCard, side.buff) + (attack.damage > 0 ? bonus : 0);
  blog(`${atkCard.name}の「${attack.name}」！${dmg > 0 ? ` ${defCard.name}に${dmg}ダメージ。` : ''}${defCard.weakness === atkCard.type && dmg > 0 ? '（弱点！）' : ''}`);
  defender.hp -= dmg;
  B.lastAnim = { slot: `${oppKey}-active`, text: dmg > 0 ? `-${dmg}` : '', cls: '', shake: dmg > 0 };
  renderBattle(); await sleep(700);
  if (!B || B.id !== battleId) return;
  // 効果
  if (eff) {
    if (eff.type === 'healSelf') {
      attacker.hp = Math.min(atkCard.hp, attacker.hp + eff.amount);
      B.lastAnim = { slot: `${key}-active`, text: `+${eff.amount}`, cls: 'heal' };
      blog(`${atkCard.name}はHPを${eff.amount}回復した。`);
    } else if (eff.type === 'draw') { drawCards(key, eff.amount); blog(`${sideName(key)}は${eff.amount}枚引いた。`); }
    else if (eff.type === 'poison' && defender.hp > 0) { defender.poison = true; blog(`${defCard.name}は どくになった。`); }
    else if (eff.type === 'paralysis' && defender.hp > 0) { defender.paralysis = true; blog(`${defCard.name}は まひになった。`); }
    else if (eff.type === 'paralysisCoin' && defender.hp > 0) {
      if (coinFlip()) { defender.paralysis = true; blog(`コインは表！ ${defCard.name}は まひになった。`); }
      else blog('コインは裏。');
    } else if (eff.type === 'discardOpponentEnergy' && defender.energy > 0) {
      defender.energy -= eff.amount; blog(`${defCard.name}のエネルギーが${eff.amount}個トラッシュされた。`);
    } else if (eff.type === 'healBenchAll') {
      for (const m of side.bench) m.hp = Math.min(CARD_MAP[m.cardId].hp, m.hp + eff.amount);
      blog(`ベンチ全員が${eff.amount}回復した。`);
    } else if (eff.type === 'benchDamage') {
      const target = benchTargetUid ? findMon(oppKey, benchTargetUid) : opp.bench[0];
      if (target) {
        target.hp -= eff.amount;
        const bi = opp.bench.findIndex((m) => m.uid === target.uid);
        B.lastAnim = { slot: `${oppKey}-bench-${bi}`, text: `-${eff.amount}`, cls: '', shake: true };
        blog(`ベンチの${CARD_MAP[target.cardId].name}にも${eff.amount}ダメージ。`);
      }
    }
    renderBattle(); await sleep(550);
    if (!B || B.id !== battleId) return;
  }
  B.lastAnim = null;
  await handleKOs(async () => { await endTurn(key); });
}

// ---------- CPU思考 ----------
async function cpuStep(battleId, fn) {
  if (!B || B.id !== battleId || B.phase === 'over') return false;
  fn(); renderBattle(); await sleep(600);
  return B && B.id === battleId && B.phase !== 'over';
}
async function runCpuTurn(battleId) {
  const side = B.cpu;
  const alive = () => B && B.id === battleId && B.phase !== 'over';
  await sleep(700); if (!alive()) return;
  // ベンチに たねを出す
  for (let i = side.hand.length - 1; i >= 0; i--) {
    const c = CARD_MAP[side.hand[i]];
    if (c.kind === 'monster' && c.stage === 0 && side.bench.length < 3) {
      const id = side.hand.splice(i, 1)[0];
      if (!await cpuStep(battleId, () => { side.bench.push(makeInst(id, B.turn)); blog(`${B.cpuName}は ${CARD_MAP[id].name}をベンチに出した。`); })) return;
    }
  }
  // 進化（バトル場優先）
  for (let i = side.hand.length - 1; i >= 0; i--) {
    const c = CARD_MAP[side.hand[i]];
    if (c.kind !== 'monster' || c.stage === 0) continue;
    const target = allMons(side).find((m) => canEvolve('cpu', c, m));
    if (target) {
      if (!await cpuStep(battleId, () => evolveMon('cpu', i, target))) return;
    }
  }
  // サポート・グッズ
  for (let i = side.hand.length - 1; i >= 0; i--) {
    const c = CARD_MAP[side.hand[i]];
    if (c.kind === 'monster') continue;
    if (c.kind === 'support' && side.supportUsed) continue;
    const eff = c.effect;
    let use = false, targetUid = null;
    if (eff.type === 'draw') use = side.hand.length <= 5;
    else if (eff.type === 'healActive' || eff.type === 'healOne') {
      use = side.active && side.active.hp <= CARD_MAP[side.active.cardId].hp - 30;
      targetUid = side.active?.uid;
    } else if (eff.type === 'searchBasic') use = side.bench.length < 3;
    else if (eff.type === 'extraEnergy') { use = !!side.active; targetUid = side.active?.uid; }
    else if (eff.type === 'damageBuff') use = B.level !== 'easy' && !!side.active && !isFirstOverallTurn();
    if (use) { if (!await cpuStep(battleId, () => applyTrainer('cpu', i, targetUid))) return; }
  }
  // エネルギーを付ける
  if (side.energyAvailable && side.active) {
    let target = side.active;
    if (B.level === 'hard') {
      const need = Math.min(...CARD_MAP[side.active.cardId].attacks.map((a) => a.cost));
      if (side.active.energy > need && side.bench.length) target = side.bench[bestMonIndex(side.bench)];
    }
    if (!await cpuStep(battleId, () => {
      target.energy += 1; side.energyAvailable = false;
      blog(`${B.cpuName}は ${CARD_MAP[target.cardId].name}に${TYPES[side.energyType].icon}エネルギーを付けた。`);
    })) return;
  }
  // にげる（ふつう以上：瀕死で代わりが育っている場合）
  if (B.level !== 'easy' && side.active && !side.retreatUsed && !side.active.paralysis
      && side.active.hp <= 30 && side.bench.length) {
    const cand = side.bench[bestMonIndex(side.bench)];
    const cost = CARD_MAP[side.active.cardId].retreat;
    if (cand.hp > side.active.hp + 40 && side.active.energy >= cost
        && cand.energy >= Math.min(...CARD_MAP[cand.cardId].attacks.map((a) => a.cost))) {
      if (!await cpuStep(battleId, () => {
        side.active.energy -= cost; side.active.poison = false; side.active.paralysis = false;
        const bi = side.bench.indexOf(cand);
        [side.active, side.bench[bi]] = [cand, side.active];
        side.retreatUsed = true;
        blog(`${B.cpuName}は ${CARD_MAP[side.active.cardId].name}と入れ替えた。`);
      })) return;
    }
  }
  // ワザ
  const active = side.active;
  const affordable = active && !active.paralysis && !isFirstOverallTurn()
    ? CARD_MAP[active.cardId].attacks.map((a, idx) => ({ a, idx })).filter(({ a }) => active.energy >= a.cost)
    : [];
  if (affordable.length && !(B.level === 'easy' && Math.random() < 0.3)) {
    let choice;
    if (B.level === 'easy') choice = affordable[Math.floor(Math.random() * affordable.length)];
    else {
      const defCard = CARD_MAP[B.player.active.cardId];
      choice = affordable.sort((x, y) =>
        calculateDamage(y.a, CARD_MAP[active.cardId], defCard, side.buff)
        - calculateDamage(x.a, CARD_MAP[active.cardId], defCard, side.buff))[0];
    }
    let benchUid = null;
    if (choice.a.effect?.type === 'benchDamage' && B.player.bench.length) {
      const target = B.level === 'hard'
        ? [...B.player.bench].sort((a, b) => a.hp - b.hp)[0]
        : B.player.bench[Math.floor(Math.random() * B.player.bench.length)];
      benchUid = target.uid;
    }
    await resolveAttack('cpu', choice.idx, benchUid);
    return;
  }
  blog(`${B.cpuName}はターンを終了した。`);
  renderBattle(); await sleep(500);
  if (alive()) await endTurn('cpu');
}

// ---------- 対戦描画 ----------
function monSlotHTML(key, mon, slot, small) {
  if (!mon) return `<div class="empty-slot">あき</div>`;
  const card = CARD_MAP[mon.cardId];
  const pct = Math.max(0, Math.round((mon.hp / card.hp) * 100));
  const anim = B.lastAnim?.slot === slot ? B.lastAnim : null;
  const playable = (B.phase === 'promote' && key === 'player' && slot.startsWith('player-bench'))
    || (B.pending && (
      (['attachEnergy', 'evolve', 'healOne', 'extraEnergy'].includes(B.pending.type) && key === 'player')
      || (B.pending.type === 'retreat' && slot.startsWith('player-bench'))
      || (B.pending.type === 'switch' && slot.startsWith('player-bench'))
      || (B.pending.type === 'benchDamage' && slot.startsWith('cpu-bench'))));
  return `<div class="slot-wrap">
    ${anim?.text ? `<div class="dmg-float ${anim.cls}">${anim.text}</div>` : ''}
    ${cardHTML(card, {
      small, cls: `${anim?.shake ? 'shake' : ''} ${mon.ko ? 'ko-anim' : ''} ${playable ? 'playable' : ''}`,
      attrs: `data-mon="${key}:${mon.uid}" data-slot="${slot}"`,
    })}
    <div class="hpbar ${pct <= 30 ? 'low' : ''}"><div style="width:${pct}%"></div></div>
    <div class="mon-status">HP ${Math.max(0, mon.hp)}/${card.hp}
      ${mon.poison ? '<span class="status-tag status-poison">どく</span>' : ''}
      ${mon.paralysis ? '<span class="status-tag status-paralysis">まひ</span>' : ''}</div>
    <div class="energy-pips">${TYPES[B[key].energyType].icon.repeat(mon.energy)}</div>
  </div>`;
}
function pointsHTML(side) {
  return `<span class="points">${[0, 1, 2].map((i) =>
    `<span class="point-dot ${side.points > i ? 'got' : ''}"></span>`).join('')}</span>`;
}

function renderBattle() {
  if (!B) return;
  const p = B.player, c = B.cpu;
  const banner = B.phase === 'setup' ? 'バトル場に出す たねを選んでね'
    : B.phase === 'promote' ? 'ベンチから繰り出してね'
    : B.phase === 'over' ? '対戦終了'
    : B.current === 'player' ? 'あなたのターン' : `${B.cpuName}のターン`;
  let actions = '';
  if (B.phase === 'setup') {
    actions = `<button class="btn primary" data-act="begin" ${p.active ? '' : 'disabled'}>対戦開始！</button>`;
  } else if (B.phase === 'player') {
    const atkBtns = p.active ? CARD_MAP[p.active.cardId].attacks.map((a, i) => {
      const ok = p.active.energy >= a.cost && !p.active.paralysis && !isFirstOverallTurn();
      const reason = isFirstOverallTurn() ? '（先攻1ターン目は攻撃不可）'
        : p.active.paralysis ? '（まひで使えない）'
        : p.active.energy < a.cost ? `（エネルギーあと${a.cost - p.active.energy}個）` : '';
      return `<button class="attack-btn" data-act="attack" data-idx="${i}" ${ok ? '' : 'disabled'}>
        ${'●'.repeat(a.cost)} ${esc(a.name)}　${a.damage ? `${a.damage}ダメージ` : ''} ${reason}
        ${a.text ? `<small>${esc(a.text)}</small>` : ''}</button>`;
    }).join('') : '';
    actions = `${atkBtns}
      <div class="battle-actions">
        <button class="btn accent" data-act="attach" ${p.energyAvailable ? '' : 'disabled'}>
          ${TYPES[p.energyType].icon}エネルギー${p.energyAvailable ? 'を付ける' : '（使用済み）'}</button>
        <button class="btn" data-act="retreat" ${p.active && !p.retreatUsed && !p.active.paralysis && p.bench.length && p.active.energy >= CARD_MAP[p.active.cardId].retreat ? '' : 'disabled'}>
          にげる（コスト${p.active ? CARD_MAP[p.active.cardId].retreat : '-'}）</button>
        <button class="btn" data-act="end">ターン終了</button>
      </div>
      ${B.pending ? `<p class="center" style="color:var(--accent);font-weight:800">${esc(B.pending.hint || '対象を選んでね')} <button class="btn" data-act="cancel">キャンセル</button></p>` : ''}`;
  } else if (B.phase === 'over') {
    const title = B.result === 'player' ? '🎉 勝利！' : B.result === 'cpu' ? '敗北…' : '引き分け';
    actions = `<div class="result-banner ${B.result === 'player' ? 'win' : ''}">
      <div class="big">${title}</div><p>${esc(B.rewardText || '')}</p>
      <div class="btn-row" style="justify-content:center">
        <button class="btn primary" data-act="rematch">もう一戦</button>
        <button class="btn" data-act="home">ホームへ</button>
      </div></div>`;
  }
  const handHTML = (B.phase === 'setup' || B.phase === 'player')
    ? `<div class="side-label">手札（${p.hand.length}枚）／デッキ残り${p.deck.length}枚</div>
       <div class="hand-row">${p.hand.map((id, i) => cardHTML(CARD_MAP[id], {
         small: true, cls: B.selectedHand === i ? 'selected playable' : '',
         attrs: `data-hand="${i}"`,
       })).join('') || '<p class="muted">手札がありません</p>'}</div>
       <div id="hand-actions">${handActionsHTML()}</div>`
    : `<div class="side-label">手札 ${p.hand.length}枚／デッキ残り${p.deck.length}枚</div>`;
  $('#battle-root').innerHTML = `
    <div class="battle-top"><span>${esc(B.cpuName)} ${pointsHTML(c)}</span>
      <span class="muted">手札${c.hand.length}・デッキ${c.deck.length}</span>
      <button class="btn" data-act="quit" style="padding:4px 10px">やめる</button></div>
    <div class="turn-banner ${B.current === 'player' && B.phase === 'player' ? 'mine' : ''}">${esc(banner)}</div>
    <div class="field">
      <div class="side-label">${esc(B.cpuName)}のベンチ</div>
      <div class="bench-row">${[0, 1, 2].map((i) => monSlotHTML('cpu', c.bench[i], `cpu-bench-${i}`, true)).join('')}</div>
      <div class="active-slot">${monSlotHTML('cpu', c.active, 'cpu-active', false)}</div>
      <div class="vs-divider">VS</div>
      <div class="active-slot">${monSlotHTML('player', p.active, 'player-active', false)}</div>
      <div class="side-label">あなたのベンチ</div>
      <div class="bench-row">${[0, 1, 2].map((i) => monSlotHTML('player', p.bench[i], `player-bench-${i}`, true)).join('')}</div>
    </div>
    ${handHTML}
    <div id="battle-actions">${actions}</div>
    <div class="battle-log">${B.log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>`;
}

function handActionsHTML() {
  if (B.selectedHand == null) return '';
  const p = B.player;
  const card = CARD_MAP[p.hand[B.selectedHand]];
  if (!card) return '';
  const btns = [];
  if (B.phase === 'setup') {
    if (card.kind === 'monster' && card.stage === 0) {
      if (!p.active) btns.push('<button class="btn primary" data-act="setup-active">バトル場に出す</button>');
      if (p.bench.length < 3) btns.push('<button class="btn" data-act="setup-bench">ベンチに出す</button>');
    } else btns.push('<span class="muted">セットアップでは たねだけ出せます</span>');
  } else if (B.phase === 'player') {
    if (card.kind === 'monster' && card.stage === 0) {
      btns.push(`<button class="btn primary" data-act="play-bench" ${p.bench.length >= 3 ? 'disabled' : ''}>ベンチに出す</button>`);
    } else if (card.kind === 'monster') {
      const targets = allMons(p).filter((m) => canEvolve('player', card, m));
      btns.push(`<button class="btn primary" data-act="evolve" ${targets.length ? '' : 'disabled'}>進化させる${targets.length ? '' : '（対象なし）'}</button>`);
    } else if (card.kind === 'support') {
      btns.push(`<button class="btn primary" data-act="use-trainer" ${p.supportUsed ? 'disabled' : ''}>サポートを使う${p.supportUsed ? '（使用済み）' : ''}</button>`);
    } else {
      btns.push('<button class="btn primary" data-act="use-trainer">グッズを使う</button>');
    }
  }
  btns.push('<button class="btn" data-act="detail-hand">詳細</button>');
  return `<div class="panel" style="margin:4px 0"><b>${esc(card.name)}</b>
    <div class="btn-row">${btns.join('')}</div></div>`;
}

// ---------- プレイヤー操作 ----------
async function onBattleClick(e) {
  if (!B) return;
  const handEl = e.target.closest('[data-hand]');
  const monEl = e.target.closest('[data-mon]');
  const actEl = e.target.closest('[data-act]');
  const p = B.player;

  if (handEl && (B.phase === 'setup' || B.phase === 'player')) {
    B.selectedHand = Number(handEl.dataset.hand); B.pending = null; renderBattle(); return;
  }
  if (monEl) {
    const [key, uidStr] = monEl.dataset.mon.split(':');
    const uid = Number(uidStr);
    if (B.phase === 'promote' && key === 'player') {
      const bi = p.bench.findIndex((m) => m.uid === uid);
      if (bi >= 0) {
        p.active = p.bench.splice(bi, 1)[0];
        blog(`${CARD_MAP[p.active.cardId].name}をバトル場に出した。`);
        const resume = B.resume; B.resume = null; B.phase = 'anim';
        renderBattle();
        if (resume) await resume();
      }
      return;
    }
    if (B.phase === 'player' && B.pending) {
      const pend = B.pending;
      if (pend.type === 'attachEnergy' && key === 'player') {
        const mon = findMon('player', uid);
        mon.energy += 1; p.energyAvailable = false; B.pending = null;
        blog(`${CARD_MAP[mon.cardId].name}に${TYPES[p.energyType].icon}エネルギーを付けた。`);
        renderBattle(); return;
      }
      if (pend.type === 'evolve' && key === 'player') {
        const mon = findMon('player', uid);
        const card = CARD_MAP[p.hand[pend.handIdx]];
        if (canEvolve('player', card, mon)) {
          evolveMon('player', pend.handIdx, mon);
          B.pending = null; B.selectedHand = null; renderBattle();
        } else toast('そのモンスターには進化できません');
        return;
      }
      if (['healOne', 'extraEnergy'].includes(pend.type) && key === 'player') {
        applyTrainer('player', pend.handIdx, uid);
        B.pending = null; B.selectedHand = null; renderBattle(); return;
      }
      if (pend.type === 'switch' && key === 'player' && p.bench.some((m) => m.uid === uid)) {
        applyTrainer('player', pend.handIdx, uid);
        B.pending = null; B.selectedHand = null; renderBattle(); return;
      }
      if (pend.type === 'retreat' && key === 'player' && p.bench.some((m) => m.uid === uid)) {
        const cost = CARD_MAP[p.active.cardId].retreat;
        p.active.energy -= cost; p.active.poison = false; p.active.paralysis = false;
        const bi = p.bench.findIndex((m) => m.uid === uid);
        [p.active, p.bench[bi]] = [p.bench[bi], p.active];
        p.retreatUsed = true; B.pending = null;
        blog(`${CARD_MAP[p.active.cardId].name}と入れ替えた。`);
        renderBattle(); return;
      }
      if (pend.type === 'benchDamage' && key === 'cpu' && B.cpu.bench.some((m) => m.uid === uid)) {
        await resolveAttack('player', pend.attackIdx, uid);
        return;
      }
    }
    return;
  }
  if (!actEl) return;
  const act = actEl.dataset.act;
  if (act === 'quit') {
    if (B.phase === 'over' || confirm('対戦をやめますか？（負けにはなりません）')) {
      B = null; navigate('home');
    }
    return;
  }
  if (act === 'home') { B = null; navigate('home'); return; }
  if (act === 'rematch') { startBattle(B.level); return; }
  if (act === 'cancel') { B.pending = null; renderBattle(); return; }
  if (act === 'begin' && B.phase === 'setup' && p.active) {
    blog('対戦開始！');
    await beginTurn(B.firstPlayer);
    return;
  }
  if (B.phase !== 'player' && B.phase !== 'setup') return;
  const sel = B.selectedHand;
  if (act === 'setup-active' || act === 'setup-bench' || act === 'play-bench') {
    const id = p.hand[sel];
    if (!id || CARD_MAP[id].stage !== 0) return;
    if (act === 'setup-active') { p.active = makeInst(id, 0); blog(`${CARD_MAP[id].name}をバトル場に出した。`); }
    else {
      if (p.bench.length >= 3) { toast('ベンチがいっぱいです'); return; }
      p.bench.push(makeInst(id, B.phase === 'setup' ? 0 : B.turn));
      blog(`${CARD_MAP[id].name}をベンチに出した。`);
    }
    p.hand.splice(sel, 1); B.selectedHand = null; renderBattle(); return;
  }
  if (act === 'detail-hand') { cardDetail(CARD_MAP[p.hand[sel]]); return; }
  if (B.phase !== 'player') return;
  if (act === 'attach') {
    B.pending = { type: 'attachEnergy', hint: 'エネルギーを付けるモンスターをタップ' };
    B.selectedHand = null; renderBattle(); return;
  }
  if (act === 'retreat') {
    B.pending = { type: 'retreat', hint: '入れ替えるベンチのモンスターをタップ' };
    renderBattle(); return;
  }
  if (act === 'end') {
    B.phase = 'anim'; blog('あなたはターンを終了した。'); renderBattle();
    await endTurn('player'); return;
  }
  if (act === 'attack') {
    const idx = Number(actEl.dataset.idx);
    const attack = CARD_MAP[p.active.cardId].attacks[idx];
    if (attack.effect?.type === 'benchDamage' && B.cpu.bench.length) {
      B.pending = { type: 'benchDamage', attackIdx: idx, hint: 'ダメージを与える相手ベンチをタップ' };
      renderBattle(); return;
    }
    await resolveAttack('player', idx, null); return;
  }
  if (act === 'evolve') {
    B.pending = { type: 'evolve', handIdx: sel, hint: '進化させるモンスターをタップ' };
    renderBattle(); return;
  }
  if (act === 'use-trainer') {
    const card = CARD_MAP[p.hand[sel]];
    const eff = card.effect;
    if (['healOne', 'extraEnergy'].includes(eff.type)) {
      B.pending = { type: eff.type, handIdx: sel, hint: '対象のモンスターをタップ' };
      renderBattle(); return;
    }
    if (eff.type === 'switch') {
      if (!p.bench.length) { toast('ベンチにモンスターがいません'); return; }
      B.pending = { type: 'switch', handIdx: sel, hint: '入れ替えるベンチをタップ' };
      renderBattle(); return;
    }
    if (eff.type === 'searchBasic' && !p.deck.some((id) => CARD_MAP[id].stage === 0)) { toast('デッキに たねがいません'); return; }
    applyTrainer('player', sel, null);
    B.selectedHand = null; renderBattle(); return;
  }
}

// ---------- 初期化 ----------
function init() {
  loadSave();
  // フィルタ選択肢
  $('#filter-type').innerHTML = '<option value="">すべてのタイプ</option>'
    + Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.icon}${t.label}</option>`).join('')
    + '<option value="support">サポート</option>';
  $('#filter-rarity').innerHTML = '<option value="">すべてのレアリティ</option>'
    + Object.entries(RARITIES).map(([k, r]) => `<option value="${k}">${r.label}</option>`).join('');
  // CPU選択肢
  const cpuInfo = [
    ['easy', '🌱 よわいCPU・ハッパ', '草デッキ。まずはここから。勝利で🪙50枚'],
    ['normal', '💧 ふつうCPU・シズク', '水・雷の進化デッキ。勝利で🪙80枚'],
    ['hard', '🌙 つよいCPU・ヨルカゲ', '悪・超＋EX・★入り。勝利で🪙120枚＋🎟️1枚'],
  ];
  $('#cpu-choices').innerHTML = cpuInfo.map(([level, name, desc]) =>
    `<button class="cpu-card" data-cpu="${level}"><b>${name}</b><span class="muted">${desc}</span></button>`).join('');

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { navigate(nav.dataset.nav); return; }
    const detail = e.target.closest('[data-detail]');
    if (detail) { cardDetail(CARD_MAP[detail.dataset.detail]); return; }
    const cpu = e.target.closest('[data-cpu]');
    if (cpu) { startBattle(cpu.dataset.cpu); return; }
    const energy = e.target.closest('[data-energy]');
    if (energy) { editingEnergy = energy.dataset.energy; renderDeck(); return; }
    const add = e.target.closest('[data-deck-add]');
    if (add) {
      const id = add.dataset.deckAdd;
      const inDeck = editingDeck.filter((x) => x === id).length;
      if (editingDeck.length >= 20) toast('デッキは20枚までです');
      else if (inDeck >= 2) toast('同名カードは2枚までです');
      else if (inDeck >= (save.collection[id] || 0)) toast('所持枚数を超えています');
      else { editingDeck.push(id); renderDeck(); }
      return;
    }
    const remove = e.target.closest('[data-deck-remove]');
    if (remove) {
      const idx = editingDeck.indexOf(remove.dataset.deckRemove);
      if (idx >= 0) editingDeck.splice(idx, 1);
      renderDeck(); return;
    }
  });
  $('#battle-root').addEventListener('click', onBattleClick);
  $('#open-pack').addEventListener('click', openPack);
  $('#buy-ticket').addEventListener('click', () => {
    if (save.coins < TICKET_PRICE) { toast('コインが足りません'); return; }
    save.coins -= TICKET_PRICE; save.tickets += 1; persist(); renderHome();
    toast('チケットを1枚交換した！');
  });
  $('#reset-save').addEventListener('click', () => {
    if (!confirm('セーブデータをリセットしますか？コレクション・デッキ・戦績がすべて初期化されます。')) return;
    save = defaultSave(); editingDeck = null; editingEnergy = null;
    persist(); renderHome(); toast('リセットしました');
  });
  $('#filter-type').addEventListener('change', (e) => {
    // サポート絞り込みはタイプ欄で代用（kind判定）
    if (e.target.value === 'support') {
      const list = CARDS.filter((c) => c.kind !== 'monster');
      $('#collection-grid').innerHTML = list.map((c) => cardHTML(c, {
        owned: save.collection[c.id] || 0, silhouette: !(save.collection[c.id] > 0),
        small: true, attrs: `data-detail="${c.id}"`,
      })).join('');
      return;
    }
    renderCollection();
  });
  $('#filter-rarity').addEventListener('change', renderCollection);
  $('#deck-auto').addEventListener('click', () => {
    editingDeck = autoBuildDeck(save.collection);
    renderDeck(); toast('おまかせで構築しました');
  });
  $('#deck-clear').addEventListener('click', () => { editingDeck = []; renderDeck(); });
  $('#deck-save').addEventListener('click', () => {
    const v = validateDeck(editingDeck, save.collection);
    if (!v.ok) { toast(v.errors[0]); return; }
    save.deck = [...editingDeck]; save.energyType = editingEnergy;
    persist(); toast('デッキを保存しました！');
  });
  $('#modal-close').addEventListener('click', hideModal);
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') hideModal(); });
  navigate('home');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
