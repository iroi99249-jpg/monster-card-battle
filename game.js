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

// ---------- アイコン（インラインSVG線画。絵文字は使わない） ----------
const ICON_PATHS = {
  home: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  pack: '<rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M6 7h12"/><path d="m12 10 1 2.2 2.4.3-1.8 1.7.5 2.4L12 15.4l-2.1 1.2.5-2.4-1.8-1.7 2.4-.3z"/>',
  collection: '<rect x="4" y="6" width="11" height="14" rx="1.5"/><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3H18a2 2 0 0 1 2 2v11a1.5 1.5 0 0 1-1.5 1.5H17"/>',
  deck: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  battle: '<path d="M5 4l11 11"/><path d="M19 4 8 15"/><path d="m13.5 17.5 5-5"/><path d="m5.5 12.5 5 5"/><path d="M16 15l3 3"/><path d="M8 15l-3 3"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/>',
  ticket: '<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2.5a2.5 2.5 0 0 0 0 5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2.5a2.5 2.5 0 0 0 0-5z"/><path d="M14 6v2M14 11v2M14 16v2"/>',
  none: '<circle cx="12" cy="12" r="6"/>',
};
function icon(name, cls = '') {
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}
// タイプアイコンは単純な図形のシルエット。cards.jsの絵文字データは描画に使わない
const TYPE_ICON_PATHS = {
  fire: 'M12 3c1 3-2 4.5-2 7a2.5 2.5 0 0 0 5 0c0-1-.5-2-1-2.7C16.5 9 18 11 18 13.5A6 6 0 0 1 6 13.5C6 9 10 7 12 3z',
  water: 'M12 3.5c3 4 6 7.3 6 10.5a6 6 0 1 1-12 0C6 10.8 9 7.5 12 3.5z',
  grass: 'M19 5C11 5 5.5 10 5 18.5 13.5 18 18.5 13 19 5z',
  lightning: 'M13 2 5 13.5h5L9.5 22 19 10h-5.5z',
  dark: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z',
  colorless: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
};
function typeIcon(type, cls = '') {
  const inner = type === 'psychic'
    ? '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="3.2" fill="currentColor"/>'
    : `<path d="${TYPE_ICON_PATHS[type]}" fill="currentColor"/>`;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
}
// カードフレーム色（タイプ色を沈めた印刷物寄りの色）と淡い地色
const TYPE_FRAME = {
  fire: '#C24B33', water: '#1F6FA8', grass: '#3E7C4F', lightning: '#B97F16',
  psychic: '#6D4C9F', dark: '#2E3A45', colorless: '#8A7D63',
};
const TYPE_TINT = {
  fire: '#FAEDE8', water: '#E7F1F8', grass: '#EAF3EC', lightning: '#FBF3DF',
  psychic: '#F0EAF7', dark: '#E8ECEF', colorless: '#F3EFE5',
};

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
  return `<svg viewBox="0 0 100 92" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(card.name)}">
    <defs><linearGradient id="g-${card.id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${g1}"/><stop offset="1" stop-color="${g2}"/></linearGradient></defs>
    <rect width="100" height="92" fill="url(#g-${card.id})"/>
    <circle cx="16" cy="16" r="9" fill="#fff" opacity=".25"/><circle cx="86" cy="78" r="13" fill="#fff" opacity=".18"/>
    <circle cx="82" cy="18" r="5" fill="#fff" opacity=".3"/>
    ${shapeSvg}${face}</svg>`;
}

function energyDots(cost, card) {
  if (!cost) return `<span class="energy-dot plain" title="エネルギー不要">${icon('none')}</span>`;
  return Array.from({ length: cost }, () =>
    `<span class="energy-dot" style="background:${TYPE_FRAME[card.type]}">${typeIcon(card.type)}</span>`).join('');
}

function cardHTML(card, opts = {}) {
  const t = TYPES[card.type];
  const size = opts.size || (opts.small ? 'small' : 'full');
  const atk = card.attacks.map((a) =>
    `<span class="card-atk"><span class="atk-cost">${energyDots(a.cost, card)}</span>
       <span class="atk-name">${esc(a.name)}</span>
       <span class="atk-dmg">${a.damage || ''}</span></span>
     ${a.text ? `<span class="atk-text">${esc(a.text)}</span>` : ''}`).join('');
  const hpNow = opts.hpNow != null ? opts.hpNow : card.hp;
  const hpCls = card.hp && hpNow <= card.hp * 0.3 ? ' hp-low' : '';
  const foot = card.kind === 'monster'
    ? `<span class="foot-weak">弱点 <span class="weak-ico" style="color:${TYPE_FRAME[card.weakness]}">${typeIcon(card.weakness)}</span>+20</span>
       <span class="foot-retreat">にげる ${card.retreat ? `<span class="retreat-dots">${'<i></i>'.repeat(card.retreat)}</span>` : 'なし'}</span>
       <span class="rarity-mark">${RARITIES[card.rarity].mark}</span>`
    : `<span>${stageLabel(card)}</span><span class="rarity-mark">${RARITIES[card.rarity].mark}</span>`;
  return `<button type="button" class="card ${size === 'full' ? '' : size} rarity-${card.rarity} ${opts.cls || ''} ${opts.silhouette ? 'silhouette' : ''}"
      style="--frame:${TYPE_FRAME[card.type]};--tint:${TYPE_TINT[card.type]};${opts.style || ''}" ${opts.attrs || ''}>
    ${opts.owned != null ? `<span class="owned-badge">×${opts.owned}</span>` : ''}
    ${opts.isNew ? '<span class="new-badge">NEW</span>' : ''}
    <span class="card-head">
      <span class="stage-pill">${stageLabel(card)}</span>
      <span class="card-name">${esc(card.name)}</span>
      ${card.hp ? `<span class="card-hp${hpCls}"><span class="hp-label">HP</span>${Math.max(0, hpNow)}</span>` : ''}
      <span class="type-ico" style="color:${TYPE_FRAME[card.type]}">${typeIcon(card.type)}</span>
    </span>
    <span class="card-art">${creatureSVG(card)}</span>
    ${atk ? `<span class="card-attacks">${atk}</span>` : ''}
    ${card.text ? `<span class="card-text">${esc(card.text)}</span>` : ''}
    <span class="card-foot">${foot}</span>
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
let currentScreen = 'home';
function navigate(name) {
  currentScreen = name;
  for (const s of SCREENS) $(`#screen-${s}`).classList.toggle('hidden', s !== name);
  document.body.classList.toggle('in-battle', name === 'battle');
  // 没入開封シーンはパック画面にいる間だけ表示する（戻れば同じ段階を復元）
  if (name !== 'pack') document.body.classList.remove('in-pack-scene');
  document.querySelectorAll('#bottom-nav button').forEach((b) =>
    b.classList.toggle('active', b.dataset.nav === name || (name === 'battle' && b.dataset.nav === 'battle-setup')));
  if (name === 'home') renderHome();
  if (name === 'collection') renderCollection();
  if (name === 'deck') renderDeck();
  if (name === 'pack') renderPack();
  $('#app').scrollTop = 0;
}

function renderHome() {
  refreshWallet();
  const kinds = Object.keys(save.collection).filter((id) => save.collection[id] > 0).length;
  $('#home-stats').innerHTML = `
    <div class="stat-row"><span>コレクション</span><b>${kinds} / 40種</b></div>
    <div class="stat-row"><span>戦績</span><b>${save.record.win}勝 ${save.record.loss}敗</b></div>
    <div class="stat-row"><span>デッキ</span><b>${save.deck.length}枚</b></div>`;
}

// ---------- パック開封フロー ----------
// idle → tear → tearing → reveal → complete
// 抽選・チケット消費・コレクション加算は beginPackOpening の1回だけ。
let packFlow = { phase: 'idle', ids: [], news: [], index: 0, faceUp: false, beganAt: 0, lockUntil: 0, justFlipped: false, justTorn: false, justBegan: false };

const packReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const packVibrate = (pattern) => {
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern); } catch { /* 対応端末のみ */ }
};
const isPackRare = (card) => card.rarity === 'ex' || card.rarity === 'star';

// 裂け目: 銀箔の内側を、細かく不規則な破れ縁のSVGで描く。
// 進行度に応じて幅（裂けた長さ）と高さ（開き）が広がる。歯のような大きな三角は避ける。
function packRipSVG() {
  // 決定的な擬似乱数で、毎回同じ「破れ方」にする
  const jitter = (i, salt) => {
    const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return (v - Math.floor(v)) * 2 - 1; // -1..1
  };
  const W = 316, step = 5;
  const top = [], bottom = [], seam = [];
  for (let x = 0, i = 0; x <= W; x += step, i++) {
    top.push(`${x},${(13.5 + jitter(i, 1) * 2.6).toFixed(1)}`);
    bottom.unshift(`${x},${(22.5 + jitter(i, 2) * 2.6).toFixed(1)}`);
    seam.push(`${x},${(18 + jitter(i, 3) * 1.6).toFixed(1)}`);
  }
  return `<svg viewBox="0 0 ${W} 36" preserveAspectRatio="none" aria-hidden="true">`
    + `<defs><linearGradient id="pack-rip-foil" x1="0" y1="0" x2="0" y2="1">`
    + `<stop offset="0" stop-color="#d7e0e2"/><stop offset=".45" stop-color="#aebfc4"/>`
    + `<stop offset=".72" stop-color="#cfd9dc"/><stop offset="1" stop-color="#93a8ae"/></linearGradient></defs>`
    + `<polygon points="${top.concat(bottom).join(' ')}" fill="url(#pack-rip-foil)" stroke="rgba(70,95,102,.55)" stroke-width=".7"/>`
    + `<polyline points="${seam.join(' ')}" fill="none" stroke="rgba(70,95,102,.35)" stroke-width=".8"/></svg>`;
}

// EX/★をめくった瞬間の小さな光の粒（決定的な角度・距離）
function packBurstHTML() {
  const parts = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.round(i * 36 + (i % 3) * 9 - 12);
    const dist = 74 + (i % 4) * 16;
    return `<i style="--a:${angle}deg;--d:${dist}px"></i>`;
  }).join('');
  return `<span class="pack-burst" aria-hidden="true">${parts}</span>`;
}

// 裂け切った瞬間の「ビリッ」音。WebAudioでノイズを合成（外部ファイルなし）。
// ユーザー操作起点でのみ呼ばれる。Reduced Motion時は鳴らさない。
let packAudioCtx = null;
function packTearSound() {
  if (packReducedMotion()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    packAudioCtx = packAudioCtx || new AC();
    const ctx = packAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    // フィルムが裂ける高域ノイズ + 袋がたわむ低い紙鳴りを重ねる。
    const duration = 0.52;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const envelope = Math.pow(1 - i / data.length, 1.8);
      data[i] = (Math.random() * 2 - 1) * envelope;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.72;
    band.frequency.setValueAtTime(3400, now);
    band.frequency.exponentialRampToValueAtTime(420, now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.13, now + 0.025);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.12);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.21);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.36);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(band).connect(gain).connect(ctx.destination);
    source.start(now);
    source.stop(now + duration);

    // シールが剥がれる瞬間の低い「ペリッ」という胴鳴り。
    const low = ctx.createOscillator();
    low.type = 'triangle';
    low.frequency.setValueAtTime(118, now);
    low.frequency.exponentialRampToValueAtTime(54, now + 0.22);
    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.0001, now);
    lowGain.gain.exponentialRampToValueAtTime(0.045, now + 0.018);
    lowGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    low.connect(lowGain).connect(ctx.destination);
    low.start(now);
    low.stop(now + 0.25);
  } catch { /* 音が出なくても開封は続行 */ }
}

// カードの厚みを感じさせる、短いスライド音と角の軽い打音。
function packCardSlideSound() {
  if (packReducedMotion()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    packAudioCtx = packAudioCtx || new AC();
    const ctx = packAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.11), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1700, now);
    filter.frequency.exponentialRampToValueAtTime(850, now + 0.11);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.026, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.12);

    const tick = ctx.createOscillator();
    tick.type = 'triangle';
    tick.frequency.setValueAtTime(620, now + 0.075);
    const tickGain = ctx.createGain();
    tickGain.gain.setValueAtTime(0.0001, now + 0.075);
    tickGain.gain.exponentialRampToValueAtTime(0.016, now + 0.082);
    tickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    tick.connect(tickGain).connect(ctx.destination);
    tick.start(now + 0.075);
    tick.stop(now + 0.14);
  } catch { /* 音が出なくても開封は続行 */ }
}

// レア排出だけに鳴る、控えめで短い二音のチャイム。
function packRareChime() {
  if (packReducedMotion()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    packAudioCtx = packAudioCtx || new AC();
    const ctx = packAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    [880, 1320].forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hz;
      const start = now + i * 0.075;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(i ? 0.035 : 0.025, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.29);
    });
  } catch { /* 音が出なくても開封は続行 */ }
}

// ドラッグ中のかすかな擦れ音。進行度が進んだ分だけ短く鳴らす（控えめ）。
let packDragSoundAt = 0;
let packDragSoundProgress = 0;
function packDragSound(progress) {
  if (packReducedMotion()) return;
  const nowMs = Date.now();
  if (progress <= packDragSoundProgress + 0.04 || nowMs - packDragSoundAt < 80) return;
  packDragSoundAt = nowMs;
  packDragSoundProgress = progress;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    packAudioCtx = packAudioCtx || new AC();
    const ctx = packAudioCtx;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    const duration = 0.06;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.2;
    band.frequency.value = 1500 + progress * 1400;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(band).connect(gain).connect(ctx.destination);
    source.start(now);
    source.stop(now + duration);
  } catch { /* 音が出なくても開封は続行 */ }
}

function packGraphic(cls = '') {
  return `<div class="pack3d pack3d-large ${cls}">
    <div class="pack-band"></div>
    <div class="pack-foil" aria-hidden="true"></div>
    <div class="pack3d-top">NEXUS</div>
    <div class="pack3d-name">モンスターカード</div>
    <div class="pack3d-emblem"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/></svg></div>
    <div class="pack3d-sub">ブースターパック<br>5枚入り</div>
  </div>`;
}

function packCardBackHTML(card, { ghost = false, style = '' } = {}) {
  const rare = !ghost && isPackRare(card);
  const inner = `<span class="back-emblem"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z"/></svg></span><b>NEXUS</b><small>モンスターカード</small>${rare ? '<i class="rare-spark s1"></i><i class="rare-spark s2"></i><i class="rare-spark s3"></i>' : ''}`;
  if (ghost) return `<div class="pack-card-back ghost" style="${style}" aria-hidden="true">${inner}</div>`;
  return `<button type="button" class="pack-card-back ${rare ? 'rare-glow' : ''}" data-pack-flip aria-label="カードをめくる">${inner}</button>`;
}

function renderPackRates() {
  const body = $('#pack-rates-body');
  if (!body || body.dataset.done) return;
  body.dataset.done = '1';
  const pct = (p) => `${Math.round(p * 100)}%`;
  body.innerHTML = PACK_RATES.map((rates, i) =>
    `<div class="rate-row"><span>${i + 1}枚目</span><span>${Object.entries(rates).filter(([, p]) => p > 0)
      .map(([r, p]) => `${RARITIES[r].label} ${pct(p)}`).join('／')}</span></div>`).join('');
}

function renderPackFlow() {
  const visual = $('#pack-visual');
  const instruction = $('#pack-instruction');
  const step = $('#pack-step');
  const progress = $('#pack-progress');
  const result = $('#pack-result');
  const action = $('#open-pack');
  const rates = $('#pack-rates');
  $('#pack-ticket-label').textContent = save.tickets;
  renderPackRates();
  if (rates) rates.classList.toggle('hidden', packFlow.phase !== 'idle');
  // 開封中は没入シーン（全画面）。idleでは通常UIに戻る。
  // 全画面化は #pack-visual 自体の scene-mode クラスで行い、bodyクラスは補助。
  // 万一fixedが効かなくてもボタン等が覗かないよう、通常UIはhiddenにする。
  const inScene = packFlow.phase !== 'idle';
  document.body.classList.toggle('in-pack-scene', inScene && currentScreen === 'pack');
  visual.classList.toggle('scene-mode', inScene);
  visual.classList.toggle('is-tearing', packFlow.phase === 'tearing');
  for (const sel of ['.pack-page-heading', '.pack-step-row', '#pack-instruction', '#pack-progress', '#open-pack', '#pack-result']) {
    const el = document.querySelector(`#screen-pack ${sel}`);
    if (el) el.classList.toggle('hidden', inScene);
  }

  if (packFlow.phase === 'idle') {
    step.textContent = 'パック選択';
    visual.innerHTML = `<div class="pack-pedestal">${packGraphic()}</div>`;
    instruction.textContent = 'チケット1枚で、カードが5枚入っています。';
    progress.innerHTML = '';
    result.innerHTML = '';
    action.textContent = save.tickets > 0 ? 'パックを開ける' : 'チケットがありません';
    action.disabled = save.tickets < 1;
    return;
  }

  // 没入シーン共通の骨格: 右上にスキップ/閉じるだけ、下部にヒント1行
  const sceneTop = packFlow.phase === 'complete'
    ? '<button type="button" class="pack-scene-close" data-pack-close>閉じる</button>'
    : '<button type="button" class="pack-scene-close" data-pack-skip>スキップ</button>';

  if (packFlow.phase === 'tear' || packFlow.phase === 'tearing') {
    const tearing = packFlow.phase === 'tearing';
    const entered = packFlow.justBegan;
    packFlow.justBegan = false;
    visual.innerHTML = `<div class="pack-scene ${entered ? 'scene-enter' : ''}">
      ${sceneTop}
      <div class="pack-tear-stage" data-pack-gesture data-rip-dir="1">
        <div class="pack-tear-wrap" data-pack-tear role="button" tabindex="0" aria-label="パックを裂いて開ける">
          <div class="pack-stack-preview" aria-hidden="true">${packCardBackHTML(null, { ghost: true })}${packCardBackHTML(null, { ghost: true })}</div>
          ${packGraphic('pack-tear-body')}
          <div class="pack-rip" aria-hidden="true">${packRipSVG()}</div>
          <div class="pack-perf" aria-hidden="true"></div>
          <div class="pack-strip" data-pack-strip aria-hidden="true"></div>
        </div>
      </div>
      <p class="pack-scene-hint">${tearing ? '' : '横に引いて裂く（タップでも開けられます）'}</p>
    </div>`;
    instruction.textContent = '';
    progress.innerHTML = '';
    result.innerHTML = '';
    action.disabled = tearing;
    return;
  }

  if (packFlow.phase === 'reveal') {
    const id = packFlow.ids[packFlow.index];
    const card = CARD_MAP[id];
    const owned = save.collection[id] || 0;
    const remaining = 4 - packFlow.index;
    const ghosts = Array.from({ length: Math.min(remaining, 3) }, (_, i) =>
      packCardBackHTML(null, { ghost: true, style: `--i:${i + 1}` })).join('');
    const rare = isPackRare(card);
    const justFlipped = packFlow.justFlipped;
    // NEWは下部バッジの1つだけ。カード内のnew-badgeは付けない（名前行に被るため）
    const main = packFlow.faceUp
      ? `<div class="pack-reveal-front ${justFlipped ? 'flip-in' : ''}">${cardHTML(card, { owned })}</div>`
        + (rare && justFlipped ? packBurstHTML() : '')
      : packCardBackHTML(card);
    const dots = Array.from({ length: 5 }, (_, i) =>
      `<i class="${i < packFlow.index || (i === packFlow.index && packFlow.faceUp) ? 'done' : i === packFlow.index ? 'current' : ''}"></i>`).join('');
    visual.innerHTML = `<div class="pack-scene">
      ${sceneTop}
      <div class="pack-reveal-stage ${packFlow.justTorn ? 'emerging' : ''}">
        <div class="pack-reveal-stack" data-pack-card>
          ${ghosts}
          <div class="pack-reveal-main ${packFlow.justAdvanced ? 'next-in' : ''}" data-pack-main>${main}</div>
          ${packFlow.faceUp && (rare || packFlow.news[packFlow.index])
            ? `<div class="pack-reveal-badges ${justFlipped ? 'stamp-in' : ''}">${rare ? `<span class="rarity-banner rarity-${card.rarity}">${RARITIES[card.rarity].label}</span>` : ''}${packFlow.news[packFlow.index] ? '<span class="new-banner">NEW</span>' : ''}</div>`
            : ''}
        </div>
      </div>
      <div class="pack-scene-progress"><span class="pack-scene-dots">${dots}</span><span>${packFlow.index + 1} / 5</span></div>
      <p class="pack-scene-hint">${packFlow.faceUp
        ? (packFlow.index < 4 ? '左にスワイプ、またはタップで次へ' : 'タップで結果へ')
        : 'タップしてめくる'}</p>
    </div>`;
    packFlow.justFlipped = false;
    packFlow.justTorn = false;
    packFlow.justAdvanced = false;
    instruction.textContent = '';
    progress.innerHTML = '';
    result.innerHTML = '';
    action.disabled = false;
    return;
  }

  // complete: 同じ没入シーンで結果を見せる
  visual.innerHTML = `<div class="pack-scene">
    ${sceneTop}
    <div class="pack-complete-scene">
      <p class="pack-complete-title">開封完了</p>
      <div class="pack-complete-grid">${packFlow.ids.map((id, i) => cardHTML(CARD_MAP[id], {
        owned: save.collection[id] || 0, isNew: packFlow.news[i], small: true, attrs: `data-detail="${id}"`,
      })).join('')}</div>
      <div class="pack-complete-actions">
        <button type="button" class="pack-scene-btn primary" data-pack-again ${save.tickets < 1 ? 'disabled' : ''}>もう1パック</button>
        <button type="button" class="pack-scene-btn" data-nav="collection">コレクションを見る</button>
        <button type="button" class="pack-scene-btn" data-pack-close>閉じる</button>
      </div>
      ${save.tickets < 1 ? '<p class="pack-scene-note">チケットがありません</p>' : ''}
    </div>
  </div>`;
  instruction.textContent = '';
  progress.innerHTML = '';
  result.innerHTML = '';
  action.disabled = save.tickets < 1;
}

function renderPack() {
  refreshWallet();
  renderPackFlow();
}

function beginPackOpening() {
  if (packFlow.phase === 'tear' || packFlow.phase === 'tearing' || packFlow.phase === 'reveal') return;
  if (save.tickets < 1) { toast('チケットが足りません'); return; }
  const ids = drawPack();
  const news = ids.map((id) => !(save.collection[id] > 0));
  save.tickets -= 1;
  for (const id of ids) save.collection[id] = (save.collection[id] || 0) + 1;
  persist();
  packFlow = { phase: 'tear', ids, news, index: 0, faceUp: false, beganAt: Date.now(), lockUntil: 0, justFlipped: false, justTorn: false, justBegan: true };
  packDragSoundProgress = 0;
  refreshWallet();
  renderPackFlow();
}

function tearPackOpen(dir = 1) {
  if (packFlow.phase !== 'tear') return;
  packFlow.phase = 'tearing';
  packVibrate(15);
  packTearSound();
  const visual = $('#pack-visual');
  visual.classList.add('is-tearing');
  const stage = visual.querySelector('[data-pack-gesture]');
  if (stage) {
    stage.dataset.ripDir = String(dir);
    stage.classList.remove('straining');
    stage.style.setProperty('--tear-progress', '1');
    stage.style.setProperty('--tear-x', `${dir * 215}px`);
    stage.style.setProperty('--tear-rot', `${dir * 34}deg`);
    stage.style.setProperty('--tear-y', '-64px');
  }
  $('#open-pack').disabled = true;
  const skip = visual.querySelector('[data-pack-skip]');
  if (skip) skip.disabled = true;
  const hint = visual.querySelector('.pack-scene-hint');
  if (hint) hint.textContent = '';
  setTimeout(() => {
    if (packFlow.phase !== 'tearing') return;
    packFlow.phase = 'reveal';
    packFlow.index = 0;
    packFlow.faceUp = false;
    packFlow.justTorn = true;
    renderPackFlow();
  }, packReducedMotion() ? 60 : 580);
}

function revealPackCard() {
  if (packFlow.phase !== 'reveal' || packFlow.leaving) return;
  if (Date.now() < packFlow.lockUntil) return;
  const reduced = packReducedMotion();
  if (!packFlow.faceUp) {
    packFlow.faceUp = true;
    packFlow.justFlipped = true;
    packFlow.lockUntil = Date.now() + (reduced ? 0 : 620);
    packCardSlideSound();
    packVibrate(isPackRare(CARD_MAP[packFlow.ids[packFlow.index]]) ? [18, 35, 26] : 8);
    if (isPackRare(CARD_MAP[packFlow.ids[packFlow.index]])) packRareChime();
  } else if (packFlow.index < 4) {
    const advance = () => {
      packFlow.leaving = false;
      packFlow.index += 1;
      packFlow.faceUp = false;
      packFlow.justAdvanced = true;
      renderPackFlow();
    };
    if (reduced) { advance(); return; }
    // 大きく飛ばさず、短く横へ滑って消えてから次カードを定位置に出す
    packFlow.leaving = true;
    packFlow.lockUntil = Date.now() + 260;
    const visual = $('#pack-visual');
    const main = visual ? visual.querySelector('[data-pack-main]') : null;
    const badges = visual ? visual.querySelector('.pack-reveal-badges') : null;
    if (main) main.classList.add('leaving');
    if (badges) badges.classList.add('leaving');
    setTimeout(() => {
      if (packFlow.phase !== 'reveal' || !packFlow.leaving) return;
      advance();
    }, 190);
    return;
  } else {
    packFlow.phase = 'complete';
    packFlow.faceUp = true;
  }
  renderPackFlow();
}

function closePackScene() {
  if (packFlow.phase !== 'complete') return;
  packFlow = { phase: 'idle', ids: [], news: [], index: 0, faceUp: false, beganAt: 0, lockUntil: 0, justFlipped: false, justTorn: false, justBegan: false };
  renderPackFlow();
}

function skipPackReveal() {
  if (packFlow.phase !== 'tear' && packFlow.phase !== 'reveal') return;
  packFlow.leaving = false;
  packFlow.phase = 'complete';
  packFlow.faceUp = true;
  packFlow.index = 4;
  renderPackFlow();
}

function openPack() {
  if (packFlow.phase === 'idle' || packFlow.phase === 'complete') {
    beginPackOpening();
    return;
  }
  if (packFlow.phase === 'tear') {
    // 開けるボタンの連打でそのまま裂けないようにする
    if (Date.now() - packFlow.beganAt < 350) return;
    tearPackOpen(1);
    return;
  }
  if (packFlow.phase === 'reveal') revealPackCard();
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
  validEl.textContent = v.ok ? '対戦可能' : v.errors[0];
  validEl.className = v.ok ? 'ok' : 'ng';
  $('#energy-options').innerHTML = Object.entries(TYPES).map(([key, t]) =>
    `<button class="chip ${editingEnergy === key ? 'active' : ''}" data-energy="${key}"><span class="chip-ico" style="color:${TYPE_FRAME[key]}">${typeIcon(key)}</span>${t.label}</button>`).join('');
  const counts = {};
  for (const id of editingDeck) counts[id] = (counts[id] || 0) + 1;
  $('#deck-list').innerHTML = Object.entries(counts).map(([id, n]) => {
    const c = CARD_MAP[id];
    return `<div class="deck-row"><span class="deck-row-name"><span class="chip-ico" style="color:${TYPE_FRAME[c.type]}">${typeIcon(c.type)}</span>${esc(c.name)} <span class="muted">(${stageLabel(c)})</span></span>
      <span>×${n} <button data-deck-remove="${id}" aria-label="1枚外す">−</button></span></div>`;
  }).join('') || '<p class="muted">まだカードが入っていません</p>';
  const ownedCount = CARDS.reduce((sum, c) => sum + (save.collection[c.id] || 0), 0);
  const poolHeading = document.querySelector('#screen-deck .sub-title');
  if (poolHeading) poolHeading.textContent = `所持カード（${ownedCount}枚・タップで追加）`;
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
    log: [], selectedHand: null, pending: null, resume: null, uiSheet: null, lastEvolveUid: null,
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
  B.selectedHand = null; B.pending = null; B.uiSheet = null;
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
  B.phase = 'over'; B.result = winner; B.pending = null; B.selectedHand = null; B.uiSheet = null;
  blog(message);
  if (!B.rewarded) {
    B.rewarded = true;
    if (winner === 'player') {
      const r = REWARDS[B.level];
      save.coins += r.coin; save.tickets += r.ticket; save.record.win += 1;
      B.rewardText = `コイン${r.coin}枚${r.ticket ? `とチケット${r.ticket}枚` : ''}を獲得しました。`;
    } else if (winner === 'cpu') {
      save.coins += LOSE_COIN; save.record.loss += 1;
      B.rewardText = `参加賞としてコイン${LOSE_COIN}枚を獲得しました。`;
    } else {
      save.coins += 30; B.rewardText = 'コイン30枚を獲得しました。';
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
  mon.cardId = newId; mon.evolvedTurn = B.turn; B.lastEvolveUid = mon.uid;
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
  B.phase = 'anim'; B.pending = null; B.selectedHand = null; B.uiSheet = null;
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
  B.lastAnim = { slot: `${oppKey}-active`, text: dmg > 0 ? `-${dmg}` : '', cls: '', shake: dmg > 0, attackerSlot: `${key}-active`, attackerKey: key };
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
      blog(`${B.cpuName}は ${CARD_MAP[target.cardId].name}にエネルギーを付けた。`);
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

// ---------- 対戦描画（1画面固定・タップのみ） ----------
function selectedBasic() {
  if (B.selectedHand == null) return false;
  const c = CARD_MAP[B.player.hand[B.selectedHand]];
  return !!c && c.kind === 'monster' && c.stage === 0;
}

function monSlotHTML(key, mon, slot, size) {
  if (!mon) {
    const isActive = slot.endsWith('-active');
    const tappable = key === 'player' && selectedBasic()
      && ((isActive && B.phase === 'setup' && !B.player.active)
        || (!isActive && (B.phase === 'setup' || B.phase === 'player') && B.player.bench.length < 3));
    return `<div class="empty-slot ${isActive ? 'active' : 'bench'} ${tappable ? 'tappable' : ''}"
      ${tappable ? `data-empty="${isActive ? 'active' : 'bench'}"` : ''}>${isActive ? 'バトル場' : 'ベンチ'}</div>`;
  }
  const card = CARD_MAP[mon.cardId];
  const pct = Math.max(0, Math.round((mon.hp / card.hp) * 100));
  const anim = B.lastAnim?.slot === slot ? B.lastAnim : null;
  const lunging = B.lastAnim?.attackerSlot === slot;
  const playable = (B.phase === 'promote' && key === 'player' && slot.startsWith('player-bench'))
    || (B.pending && (
      (['attachEnergy', 'evolve', 'healOne', 'extraEnergy'].includes(B.pending.type) && key === 'player')
      || (B.pending.type === 'retreat' && slot.startsWith('player-bench'))
      || (B.pending.type === 'switch' && slot.startsWith('player-bench'))
      || (B.pending.type === 'benchDamage' && slot.startsWith('cpu-bench'))));
  const pips = mon.energy > 0
    ? `<div class="energy-pips">${mon.energy <= 6
        ? `<span class="pip" style="background:${TYPE_FRAME[B[key].energyType]}">${typeIcon(B[key].energyType)}</span>`.repeat(mon.energy)
        : `<span class="pip" style="background:${TYPE_FRAME[B[key].energyType]}">${typeIcon(B[key].energyType)}</span><b>×${mon.energy}</b>`}</div>`
    : '';
  const tags = (mon.poison || mon.paralysis)
    ? `<div class="status-tags">
        ${mon.poison ? '<span class="status-tag status-poison">どく</span>' : ''}
        ${mon.paralysis ? '<span class="status-tag status-paralysis">まひ</span>' : ''}
      </div>` : '';
  return `<div class="slot-wrap">
    ${anim?.text ? `<div class="dmg-float ${anim.cls}">${anim.text}</div>` : ''}
    ${cardHTML(card, {
      size: size === 'active' ? 'active-card' : 'mini', hpNow: mon.hp,
      cls: `${anim?.shake ? 'shake' : ''} ${lunging ? (key === 'player' ? 'lunge-up' : 'lunge-down') : ''}
            ${mon.ko ? 'ko-anim' : ''} ${B.lastEvolveUid === mon.uid ? 'evolve-anim' : ''}
            ${playable ? 'playable' : ''}`,
      attrs: `data-mon="${key}:${mon.uid}" data-slot="${slot}"`,
    })}
    <div class="hpbar ${pct <= 30 ? 'low' : ''}"><div style="width:${pct}%"></div></div>
    ${pips}${tags}
  </div>`;
}
function pointsHTML(side) {
  return `<span class="points">${[0, 1, 2].map((i) =>
    `<span class="point-dot ${side.points > i ? 'got' : ''}"></span>`).join('')}</span>`;
}

function handFanHTML() {
  const p = B.player;
  const n = p.hand.length;
  const interactive = B.phase === 'setup' || B.phase === 'player';
  const step = n > 1 ? Math.min(13.5, 80 / (n - 1)) : 0;
  const cards = p.hand.map((id, i) => {
    const off = i - (n - 1) / 2;
    const selected = B.selectedHand === i;
    const style = selected
      ? `left:${50 + off * step}%;transform:translate(-50%,-24px) scale(1.16);z-index:40`
      : `left:${50 + off * step}%;transform:translateX(-50%) rotate(${(off * 4).toFixed(1)}deg) translateY(${Math.abs(off) * 4}px);z-index:${10 + i}`;
    return cardHTML(CARD_MAP[id], {
      size: 'hand', cls: selected ? 'selected' : '', style,
      attrs: interactive ? `data-hand="${i}"` : 'tabindex="-1"',
    });
  }).join('');
  return `<div class="hand-area ${interactive ? '' : 'dimmed'}">
    <span class="hand-label">あなた ${pointsHTML(p)}　手札${n}枚・デッキ${p.deck.length}枚</span>
    ${cards}
  </div>`;
}

function handPopupHTML() {
  if (B.selectedHand == null || (B.phase !== 'setup' && B.phase !== 'player')) return '';
  const p = B.player;
  const card = CARD_MAP[p.hand[B.selectedHand]];
  if (!card) return '';
  const btns = [];
  if (B.phase === 'setup') {
    if (card.kind === 'monster' && card.stage === 0) {
      if (!p.active) btns.push('<button class="btn primary" data-act="setup-active">バトル場に出す</button>');
      if (p.bench.length < 3) btns.push('<button class="btn accent" data-act="setup-bench">ベンチに出す</button>');
    } else btns.push('<span class="muted">セットアップでは たねだけ出せます</span>');
  } else if (card.kind === 'monster' && card.stage === 0) {
    btns.push(`<button class="btn primary" data-act="play-bench" ${p.bench.length >= 3 ? 'disabled' : ''}>ベンチに出す${p.bench.length >= 3 ? '（いっぱい）' : ''}</button>`);
  } else if (card.kind === 'monster') {
    const targets = allMons(p).filter((m) => canEvolve('player', card, m));
    btns.push(`<button class="btn primary" data-act="evolve" ${targets.length ? '' : 'disabled'}>進化させる${targets.length ? '' : '（対象なし）'}</button>`);
  } else if (card.kind === 'support') {
    btns.push(`<button class="btn primary" data-act="use-trainer" ${p.supportUsed ? 'disabled' : ''}>サポートを使う${p.supportUsed ? '（使用済み）' : ''}</button>`);
  } else {
    btns.push('<button class="btn primary" data-act="use-trainer">グッズを使う</button>');
  }
  btns.push('<button class="btn" data-act="detail-hand">詳細</button>');
  btns.push('<button class="btn" data-act="deselect">キャンセル</button>');
  return `<div class="hand-popup">
    <div class="hand-popup-title"><span class="title-ico" style="color:${TYPE_FRAME[card.type]}">${typeIcon(card.type)}</span>${esc(card.name)}
      <span class="muted" style="font-size:12px">${stageLabel(card)}</span></div>
    <div class="btn-row">${btns.join('')}</div>
  </div>`;
}

function attackSheetHTML() {
  if (B.uiSheet !== 'attack' || B.phase !== 'player' || !B.player.active) return '';
  const p = B.player;
  const card = CARD_MAP[p.active.cardId];
  const rows = card.attacks.map((a, i) => {
    const ok = p.active.energy >= a.cost && !p.active.paralysis && !isFirstOverallTurn();
    const reason = isFirstOverallTurn() ? '先攻1ターン目は攻撃できません'
      : p.active.paralysis ? 'まひで使えません'
      : p.active.energy < a.cost ? `エネルギーがあと${a.cost - p.active.energy}個必要です` : '';
    return `<button class="attack-row" data-act="attack" data-idx="${i}" ${ok ? '' : 'disabled'}>
      <span class="atk-cost">${energyDots(a.cost, card)}</span>
      <span class="atk-main">${esc(a.name)}
        ${a.text ? `<small>${esc(a.text)}</small>` : ''}
        ${reason ? `<small>${reason}</small>` : ''}</span>
      <span class="atk-big-dmg">${a.damage || ''}</span>
    </button>`;
  }).join('');
  const canRetreat = !p.retreatUsed && !p.active.paralysis && p.bench.length > 0
    && p.active.energy >= card.retreat;
  const retreatReason = p.retreatUsed ? '（使用済み）' : p.active.paralysis ? '（まひ）'
    : !p.bench.length ? '（ベンチがいない）'
    : p.active.energy < card.retreat ? `（エネルギー不足）` : '';
  return `<div class="sheet-backdrop"></div>
  <div class="sheet" role="dialog" aria-label="ワザ選択">
    <div class="sheet-grip"></div>
    <div class="sheet-title"><span class="title-ico" style="color:${TYPE_FRAME[card.type]}">${typeIcon(card.type)}</span>${esc(card.name)}
      <span class="muted">HP ${Math.max(0, p.active.hp)}/${card.hp}・エネルギー${p.active.energy}個</span></div>
    ${rows}
    <div class="btn-row">
      <button class="btn accent" data-act="retreat" ${canRetreat ? '' : 'disabled'}>
        にげる（コスト${card.retreat}）${retreatReason}</button>
      <button class="btn" data-act="detail-active">詳細</button>
      <button class="btn" data-act="close-sheet">閉じる</button>
    </div>
  </div>`;
}

function logSheetHTML() {
  if (B.uiSheet !== 'log') return '';
  return `<div class="sheet-backdrop"></div>
  <div class="sheet" role="dialog" aria-label="対戦ログ">
    <div class="sheet-grip"></div>
    <div class="sheet-title">対戦ログ</div>
    <div class="log-list">${B.log.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
    <div class="btn-row"><button class="btn primary" data-act="close-sheet">閉じる</button></div>
  </div>`;
}

function renderBattle() {
  if (!B) return;
  const p = B.player, c = B.cpu;
  const turnPill = B.phase === 'setup' ? '準備中'
    : B.phase === 'promote' ? '繰り出し'
    : B.phase === 'over' ? '対戦終了'
    : B.current === 'player' ? 'あなたのターン' : '相手のターン';
  const latest = B.log[0] || '';
  const centerBand = B.pending
    ? `<div class="center-band pending">
        <span class="turn-pill mine">${esc(turnPill)}</span>
        <span class="center-msg">${esc(B.pending.hint || '対象を選んでね')}</span>
        <button class="cancel-btn" data-act="cancel">キャンセル</button>
      </div>`
    : `<button class="center-band" data-act="open-log" aria-label="対戦ログを開く">
        <span class="turn-pill ${B.current === 'player' && B.phase === 'player' ? 'mine' : ''}">${esc(turnPill)}</span>
        <span class="center-msg">${esc(latest)}</span>
        <span class="log-hint">ログ ›</span>
      </button>`;
  const ezAvailable = B.phase === 'player' && p.energyAvailable;
  const ezSub = B.pending?.type === 'attachEnergy' ? '付け先のモンスターをタップ'
    : ezAvailable ? 'タップして付け先を選ぶ'
    : B.phase === 'setup' ? '対戦開始後に使えます'
    : B.phase === 'player' ? 'このターンは使用済み' : '相手のターンです';
  const rightBtn = B.phase === 'setup'
    ? `<button class="turn-end-btn" data-act="begin" ${p.active ? '' : 'disabled'}>対戦開始！</button>`
    : B.phase === 'player'
      ? '<button class="turn-end-btn" data-act="end">ターン終了</button>'
      : `<button class="turn-end-btn" disabled>${B.phase === 'over' ? '対戦終了' : B.phase === 'promote' ? '繰り出し中' : '相手のターン'}</button>`;
  const resultOverlay = B.phase === 'over' ? `
    <div class="result-overlay">
      <div class="result-card ${B.result === 'player' ? 'win' : ''}">
        <div class="big">${B.result === 'player' ? '勝利' : B.result === 'cpu' ? '敗北' : '引き分け'}</div>
        <p>${esc(B.rewardText || '')}</p>
        <p class="muted" style="font-size:12.5px">通算 ${save.record.win}勝 ${save.record.loss}敗</p>
        <div class="btn-row">
          <button class="btn primary" data-act="rematch">もう一戦</button>
          <button class="btn" data-act="home">ホームへ</button>
        </div>
      </div>
    </div>` : '';
  $('#battle-root').innerHTML = `
    <div class="opp-bar">
      <span class="opp-name">${esc(B.cpuName)}</span>
      ${pointsHTML(c)}
      <span class="opp-counts">手札${c.hand.length}・デッキ${c.deck.length}</span>
      <button class="quit-btn" data-act="quit">やめる</button>
    </div>
    <div class="bench-row">${[0, 1, 2].map((i) => monSlotHTML('cpu', c.bench[i], `cpu-bench-${i}`, 'mini')).join('')}</div>
    <div class="active-row">${monSlotHTML('cpu', c.active, 'cpu-active', 'active')}</div>
    ${centerBand}
    <div class="active-row">${monSlotHTML('player', p.active, 'player-active', 'active')}</div>
    <div class="bench-row mine">${[0, 1, 2].map((i) => monSlotHTML('player', p.bench[i], `player-bench-${i}`, 'mini')).join('')}</div>
    <div class="action-row">
      <button class="energy-zone ${ezAvailable || B.pending?.type === 'attachEnergy' ? 'available' : ''}"
        data-act="attach" ${ezAvailable || B.pending?.type === 'attachEnergy' ? '' : 'disabled'}>
        <span class="ez-orb" style="background:${TYPE_FRAME[p.energyType]}">${typeIcon(p.energyType)}</span>
        <span class="ez-label">エネルギーゾーン<span class="ez-sub">${ezSub}</span></span>
      </button>
      ${rightBtn}
    </div>
    ${handFanHTML()}
    ${handPopupHTML()}
    ${attackSheetHTML()}
    ${logSheetHTML()}
    ${resultOverlay}`;
  B.lastEvolveUid = null;
}

// ---------- プレイヤー操作（すべてタップ） ----------
function monDetail(key, mon) {
  const card = CARD_MAP[mon.cardId];
  const status = [mon.poison ? 'どく' : '', mon.paralysis ? 'まひ' : ''].filter(Boolean).join('・');
  showModal(`${cardHTML(card, { hpNow: mon.hp })}
    <p class="center muted">${key === 'player' ? 'あなた' : B.cpuName}のモンスター／
    HP ${Math.max(0, mon.hp)}/${card.hp}／エネルギー${mon.energy}個${status ? `／${status}` : ''}</p>`);
}

async function onBattleClick(e) {
  if (!B) return;
  const p = B.player;

  // シートの背景タップで閉じる
  if (e.target.classList?.contains('sheet-backdrop')) {
    B.uiSheet = null; renderBattle(); return;
  }

  // 手札タップ：選択 / 再タップで解除
  const handEl = e.target.closest('[data-hand]');
  if (handEl && (B.phase === 'setup' || B.phase === 'player')) {
    const idx = Number(handEl.dataset.hand);
    B.selectedHand = B.selectedHand === idx ? null : idx;
    B.pending = null; B.uiSheet = null; renderBattle(); return;
  }

  // 空きスロットタップ：選択中の たねをそのまま出す
  const emptyEl = e.target.closest('[data-empty]');
  if (emptyEl && selectedBasic()) {
    const id = p.hand[B.selectedHand];
    if (emptyEl.dataset.empty === 'active' && B.phase === 'setup' && !p.active) {
      p.active = makeInst(id, 0);
      blog(`${CARD_MAP[id].name}をバトル場に出した。`);
    } else if (emptyEl.dataset.empty === 'bench' && p.bench.length < 3) {
      p.bench.push(makeInst(id, B.phase === 'setup' ? 0 : B.turn));
      blog(`${CARD_MAP[id].name}をベンチに出した。`);
    } else return;
    p.hand.splice(B.selectedHand, 1); B.selectedHand = null; renderBattle(); return;
  }

  // 場のモンスタータップ
  const monEl = e.target.closest('[data-mon]');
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
        blog(`${CARD_MAP[mon.cardId].name}にエネルギーを付けた。`);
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
      return;
    }
    // 自分のバトル場タップ → ワザシート。それ以外は詳細表示
    if (B.phase === 'player' && key === 'player' && p.active?.uid === uid) {
      B.selectedHand = null; B.uiSheet = 'attack'; renderBattle(); return;
    }
    const mon = findMon(key, uid);
    if (mon) monDetail(key, mon);
    return;
  }

  const actEl = e.target.closest('[data-act]');
  if (!actEl || actEl.disabled) return;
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
  if (act === 'deselect') { B.selectedHand = null; renderBattle(); return; }
  if (act === 'open-log') { B.uiSheet = 'log'; renderBattle(); return; }
  if (act === 'close-sheet') { B.uiSheet = null; renderBattle(); return; }
  if (act === 'detail-active' && p.active) { monDetail('player', p.active); return; }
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
    if (B.pending?.type === 'attachEnergy') { B.pending = null; renderBattle(); return; }
    B.pending = { type: 'attachEnergy', hint: 'エネルギーを付けるモンスターをタップ' };
    B.selectedHand = null; B.uiSheet = null; renderBattle(); return;
  }
  if (act === 'retreat') {
    B.uiSheet = null;
    B.pending = { type: 'retreat', hint: '入れ替えるベンチのモンスターをタップ' };
    renderBattle(); return;
  }
  if (act === 'end') {
    B.phase = 'anim'; B.uiSheet = null; B.selectedHand = null; B.pending = null;
    blog('あなたはターンを終了した。'); renderBattle();
    await endTurn('player'); return;
  }
  if (act === 'attack') {
    const idx = Number(actEl.dataset.idx);
    const attack = CARD_MAP[p.active.cardId].attacks[idx];
    B.uiSheet = null;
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
let packSwipeStart = null;
let packSuppressClickUntil = 0;
function init() {
  loadSave();
  // フィルタ選択肢
  $('#filter-type').innerHTML = '<option value="">すべてのタイプ</option>'
    + Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.label}タイプ</option>`).join('')
    + '<option value="support">サポート</option>';
  $('#filter-rarity').innerHTML = '<option value="">すべてのレアリティ</option>'
    + Object.entries(RARITIES).map(([k, r]) => `<option value="${k}">${r.label}</option>`).join('');
  // CPU選択肢
  const cpuInfo = [
    ['easy', 'よわい', 'ハッパ', '草デッキ。まずはここから。勝利でコイン50枚'],
    ['normal', 'ふつう', 'シズク', '水・雷の進化デッキ。勝利でコイン80枚'],
    ['hard', 'つよい', 'ヨルカゲ', '悪・超＋EX・★入り。勝利でコイン120枚とチケット1枚'],
  ];
  $('#cpu-choices').innerHTML = cpuInfo.map(([level, label, name, desc]) =>
    `<button class="cpu-card" data-cpu="${level}">
       <span class="cpu-level">${label}</span>
       <span class="cpu-main"><b>${name}</b><span class="muted">${desc}</span></span>
       <span class="cpu-arrow" aria-hidden="true">›</span>
     </button>`).join('');

  document.addEventListener('click', (e) => {
    if (Date.now() < packSuppressClickUntil) return;
    const skipPack = e.target.closest('[data-pack-skip]');
    if (skipPack) { skipPackReveal(); return; }
    const closePack = e.target.closest('[data-pack-close]');
    if (closePack) { closePackScene(); return; }
    const againPack = e.target.closest('[data-pack-again]');
    if (againPack) { beginPackOpening(); return; }
    const flipPackCard = e.target.closest('[data-pack-flip]');
    if (flipPackCard) { revealPackCard(); return; }
    const nextPackCard = e.target.closest('[data-pack-main]');
    if (nextPackCard && packFlow.phase === 'reveal' && packFlow.faceUp) { revealPackCard(); return; }
    const tearPackButton = e.target.closest('[data-pack-tear]');
    if (tearPackButton && packFlow.phase === 'tear') {
      // パック自体のタップで開ける。開始直後の連打では裂けないようにする
      if (Date.now() - packFlow.beganAt < 350) return;
      tearPackOpen(1);
      return;
    }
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
  // パック開封ジェスチャ: 裂く（横スワイプ・指追従・3Dチルト）と、表カードの左スワイプ
  const packVisual = $('#pack-visual');
  packVisual.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-pack-tear]')
      && packFlow.phase === 'tear' && Date.now() - packFlow.beganAt >= 350) {
      e.preventDefault();
      tearPackOpen(1);
    }
  });
  packVisual.addEventListener('pointerdown', (e) => {
    if (packFlow.phase === 'tear' && e.target.closest('[data-pack-gesture]')) {
      // ドラッグ開始はパック上半分全体で受け付ける
      const wrap = packVisual.querySelector('.pack-tear-wrap');
      const rect = wrap ? wrap.getBoundingClientRect() : null;
      const onUpperPack = rect && e.clientX >= rect.left - 24 && e.clientX <= rect.right + 24
        && e.clientY >= rect.top - 16 && e.clientY <= rect.top + rect.height * 0.62;
      if (!onUpperPack) return;
      // 裂け切る距離はパック幅の6割程度
      const thresholdX = rect ? Math.max(90, rect.width * 0.6) : 144;
      packSwipeStart = { kind: 'tear', x: e.clientX, y: e.clientY, pointerId: e.pointerId, thresholdX, thresholdY: rect ? rect.height * 0.42 : 150 };
    } else if (packFlow.phase === 'reveal' && packFlow.faceUp && e.target.closest('[data-pack-card]')) {
      packSwipeStart = { kind: 'next', x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    } else return;
    try { packVisual.setPointerCapture(e.pointerId); } catch { /* capture unavailable */ }
  });
  packVisual.addEventListener('pointermove', (e) => {
    if (!packSwipeStart || e.pointerId !== packSwipeStart.pointerId) return;
    const dx = e.clientX - packSwipeStart.x;
    const dy = e.clientY - packSwipeStart.y;
    if (packSwipeStart.kind === 'tear' && packFlow.phase === 'tear') {
      const stage = packVisual.querySelector('[data-pack-gesture]');
      if (!stage) return;
      stage.classList.remove('snapping');
      // 横方向を主、縦は下方向のみ少し許容。
      // 進行度に応じて裂け目（白い内側層）が開き、ミシン目が消え、帯がめくれ上がる
      const tx = Math.max(-260, Math.min(260, dx));
      const ty = Math.max(0, Math.min(90, dy * 0.5));
      const progress = Math.min(1, Math.max(Math.abs(dx) / packSwipeStart.thresholdX, dy / packSwipeStart.thresholdY));
      if (dx < -6) stage.dataset.ripDir = '-1';
      else if (dx > 6) stage.dataset.ripDir = '1';
      stage.classList.toggle('straining', progress >= 0.55);
      stage.classList.toggle('dragging', progress > 0.02);
      stage.style.setProperty('--tear-x', `${tx}px`);
      stage.style.setProperty('--tear-y', `${ty}px`);
      stage.style.setProperty('--tear-rot', `${tx * 0.07}deg`);
      stage.style.setProperty('--tear-progress', `${progress}`);
      // パック全体の3Dチルトと箔の光沢移動
      stage.style.setProperty('--tilt-y', `${Math.max(-14, Math.min(14, dx * 0.07))}deg`);
      stage.style.setProperty('--tilt-x', `${Math.max(-8, Math.min(8, -dy * 0.05))}deg`);
      stage.style.setProperty('--foil-x', `${50 + Math.max(-60, Math.min(60, dx * 0.35))}%`);
      packDragSound(progress);
    } else if (packSwipeStart.kind === 'next' && packFlow.phase === 'reveal') {
      const main = packVisual.querySelector('[data-pack-main]');
      if (!main) return;
      main.classList.remove('snapping');
      const tx = Math.max(-72, Math.min(18, dx));
      main.style.setProperty('--swipe-x', `${tx}px`);
      main.style.setProperty('--swipe-rot', `${tx * 0.018}deg`);
      main.style.setProperty('--swipe-opacity', `${1 - Math.min(0.3, Math.abs(tx) / 240)}`);
    }
  });
  const endPackGesture = (e, cancelled) => {
    if (!packSwipeStart || e.pointerId !== packSwipeStart.pointerId) return;
    const { kind, thresholdX, thresholdY } = packSwipeStart;
    const dx = e.clientX - packSwipeStart.x;
    const dy = e.clientY - packSwipeStart.y;
    packSwipeStart = null;
    if (kind === 'tear' && packFlow.phase === 'tear') {
      if (!cancelled && (Math.abs(dx) >= thresholdX || dy >= thresholdY)) {
        packSuppressClickUntil = Date.now() + 300;
        tearPackOpen(dx < 0 ? -1 : 1);
        return;
      }
      // ドラッグした場合は直後のクリック（タップ開封）を抑止する
      if (Math.abs(dx) > 12 || Math.abs(dy) > 12) packSuppressClickUntil = Date.now() + 300;
      packDragSoundProgress = 0;
      // 途中で離したら裂け目が閉じて帯が戻る
      const stage = packVisual.querySelector('[data-pack-gesture]');
      if (stage) {
        stage.classList.remove('straining');
        stage.classList.remove('dragging');
        stage.classList.add('snapping');
        stage.style.setProperty('--tear-x', '0px');
        stage.style.setProperty('--tear-y', '0px');
        stage.style.setProperty('--tear-rot', '0deg');
        stage.style.setProperty('--tear-progress', '0');
        stage.style.setProperty('--tilt-x', '0deg');
        stage.style.setProperty('--tilt-y', '0deg');
        stage.style.setProperty('--foil-x', '50%');
      }
    } else if (kind === 'next' && packFlow.phase === 'reveal' && packFlow.faceUp) {
      if (!cancelled && dx <= -64) {
        packSuppressClickUntil = Date.now() + 300;
        revealPackCard();
        return;
      }
      if (Math.abs(dx) > 12) packSuppressClickUntil = Date.now() + 300;
      const main = packVisual.querySelector('[data-pack-main]');
      if (main) {
        main.classList.add('snapping');
        main.style.setProperty('--swipe-x', '0px');
        main.style.setProperty('--swipe-rot', '0deg');
        main.style.setProperty('--swipe-opacity', '1');
      }
    }
  };
  packVisual.addEventListener('pointerup', (e) => endPackGesture(e, false));
  packVisual.addEventListener('pointercancel', (e) => endPackGesture(e, true));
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
