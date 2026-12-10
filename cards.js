// カードデータ（完全オリジナル）
// type: fire/water/grass/lightning/psychic/dark/colorless
// kind: monster / support / goods
// stage: 0=たね, 1=1進化, 2=2進化（モンスターのみ）
// rarity: common / rare / ex / star
// effect.type: healSelf / draw / benchDamage / poison / paralysis /
//              discardOpponentEnergy / coinFlipBonus / healBenchAll

export const TYPES = {
  fire:      { label: '炎',   icon: '🔥', grad: ['#ff9a56', '#e83e2b'], weakTo: 'water' },
  water:     { label: '水',   icon: '💧', grad: ['#55d6f5', '#1b6fd1'], weakTo: 'lightning' },
  grass:     { label: '草',   icon: '🌿', grad: ['#8ee06a', '#1e9e57'], weakTo: 'fire' },
  lightning: { label: '雷',   icon: '⚡', grad: ['#ffe259', '#f59e0b'], weakTo: 'dark' },
  psychic:   { label: '超',   icon: '🔮', grad: ['#d8a7ff', '#7c3aed'], weakTo: 'dark' },
  dark:      { label: '悪',   icon: '🌙', grad: ['#6b7a99', '#11151c'], weakTo: 'grass' },
  colorless: { label: '無色', icon: '⭐', grad: ['#f5f0e6', '#b8ab8f'], weakTo: 'lightning' },
};

export const RARITIES = {
  common: { label: 'コモン', mark: '◆' },
  rare:   { label: 'レア',   mark: '◆◆' },
  ex:     { label: 'EX',     mark: 'EX' },
  star:   { label: '★フルアート', mark: '★' },
};

const M = (id, name, type, stage, hp, retreat, rarity, shape, attacks, evolvesFrom = null) => ({
  id, name, kind: 'monster', type, stage, hp, retreat, rarity, shape, attacks,
  weakness: TYPES[type].weakTo, evolvesFrom,
});
const A = (name, cost, damage, text = '', effect = null) => ({ name, cost, damage, text, effect });
const T = (id, name, kind, rarity, text, effect, shape = 'item') => ({
  id, name, kind, type: 'colorless', stage: null, hp: null, retreat: null,
  rarity, shape, attacks: [], weakness: null, evolvesFrom: null, text, effect,
});

export const CARDS = [
  // ---- 炎ライン ----
  M('m01', 'モフヒ', 'fire', 0, 60, 1, 'common', 'cat', [
    A('ひのこタックル', 1, 20),
  ]),
  M('m02', 'モフヒート', 'fire', 1, 90, 1, 'common', 'cat', [
    A('かえんパンチ', 2, 50),
    A('あったか回復', 1, 10, '自分のHPを20回復する。', { type: 'healSelf', amount: 20 }),
  ], 'm01'),
  M('m03', 'モフブレイズ', 'fire', 2, 140, 2, 'rare', 'lion', [
    A('ブレイズクロー', 2, 70),
    A('大炎上アタック', 3, 110, 'コインを投げて表なら30ダメージ追加。', { type: 'coinFlipBonus', amount: 30 }),
  ], 'm02'),
  // ---- 水ライン ----
  M('m04', 'シズクン', 'water', 0, 60, 1, 'common', 'fish', [
    A('みずでっぽう', 1, 20),
  ]),
  M('m05', 'シズクード', 'water', 1, 90, 1, 'common', 'fish', [
    A('うずまきショット', 2, 50),
    A('しぶきドロー', 1, 10, 'カードを1枚引く。', { type: 'draw', amount: 1 }),
  ], 'm04'),
  M('m06', 'オオシズク', 'water', 2, 150, 2, 'rare', 'whale', [
    A('タイダルウェーブ', 3, 100),
    A('いやしの潮', 2, 40, 'ベンチ全員のHPを20回復する。', { type: 'healBenchAll', amount: 20 }),
  ], 'm05'),
  // ---- 草ライン ----
  M('m07', 'ハッパ', 'grass', 0, 60, 1, 'common', 'plant', [
    A('はっぱカッター', 1, 20),
  ]),
  M('m08', 'ハッパーナ', 'grass', 1, 90, 1, 'common', 'plant', [
    A('つるムチ', 2, 50),
    A('どくの粉', 1, 10, '相手をどくにする。', { type: 'poison' }),
  ], 'm07'),
  M('m09', 'モリッパ', 'grass', 2, 140, 2, 'rare', 'tree', [
    A('もりの怒り', 3, 100),
    A('ねむり胞子', 2, 30, '相手をどくにする。', { type: 'poison' }),
  ], 'm08'),
  // ---- 雷ライン ----
  M('m10', 'ビリッコ', 'lightning', 0, 50, 0, 'common', 'bird', [
    A('でんきショック', 1, 20, 'コインを投げて表なら相手をまひにする。', { type: 'paralysisCoin' }),
  ]),
  M('m11', 'ビリッカン', 'lightning', 1, 80, 0, 'common', 'bird', [
    A('スパークダイブ', 2, 60),
  ], 'm10'),
  M('m12', 'ビリライオン', 'lightning', 2, 130, 1, 'rare', 'lion', [
    A('サンダーファング', 2, 80),
    A('ベンチ雷撃', 3, 60, '相手ベンチ1体にも30ダメージ。', { type: 'benchDamage', amount: 30 }),
  ], 'm11'),
  // ---- 超ライン ----
  M('m13', 'ユメミ', 'psychic', 0, 60, 1, 'common', 'star', [
    A('ゆめビーム', 1, 20),
  ]),
  M('m14', 'ユメミル', 'psychic', 1, 90, 1, 'rare', 'star', [
    A('ねんりき波', 2, 50),
    A('未来予知', 1, 0, 'カードを2枚引く。', { type: 'draw', amount: 2 }),
  ], 'm13'),
  M('m15', 'ユメミライ', 'psychic', 2, 130, 1, 'rare', 'star', [
    A('コスモブラスト', 3, 110),
    A('エナジー吸収', 2, 50, '相手のエネルギーを1個トラッシュする。', { type: 'discardOpponentEnergy', amount: 1 }),
  ], 'm14'),
  // ---- 悪ライン ----
  M('m16', 'カゲネコ', 'dark', 0, 60, 0, 'common', 'cat', [
    A('かげひっかき', 1, 20),
  ]),
  M('m17', 'カゲニャン', 'dark', 1, 90, 0, 'common', 'cat', [
    A('やみうち', 2, 50),
    A('ベンチ狙撃', 2, 20, '相手ベンチ1体にも40ダメージ。', { type: 'benchDamage', amount: 40 }),
  ], 'm16'),
  M('m18', 'ヨルカゲ', 'dark', 2, 140, 1, 'rare', 'wolf', [
    A('ミッドナイトクロー', 3, 110),
    A('どく牙', 2, 50, '相手をどくにする。', { type: 'poison' }),
  ], 'm17'),
  // ---- 無色ライン ----
  M('m19', 'ポワン', 'colorless', 0, 70, 1, 'common', 'round', [
    A('たいあたり', 1, 20),
  ]),
  M('m20', 'ポワーン', 'colorless', 1, 110, 2, 'rare', 'round', [
    A('おおきなたいあたり', 2, 60),
    A('ほっぺ回復', 1, 20, '自分のHPを30回復する。', { type: 'healSelf', amount: 30 }),
  ], 'm19'),
  // ---- 単体たね ----
  M('m21', 'ヒバナ', 'fire', 0, 70, 1, 'common', 'bird', [
    A('ひばな散らし', 1, 30, 'コインを投げて表なら20ダメージ追加。', { type: 'coinFlipBonus', amount: 20 }),
  ]),
  M('m22', 'アワタマ', 'water', 0, 70, 1, 'common', 'round', [
    A('あわショット', 2, 50),
  ]),
  M('m23', 'タネモ', 'grass', 0, 70, 1, 'common', 'plant', [
    A('タネマシンガン', 1, 20, 'コインを投げて表なら20ダメージ追加。', { type: 'coinFlipBonus', amount: 20 }),
  ]),
  M('m24', 'ライデン', 'lightning', 0, 70, 1, 'common', 'round', [
    A('ほうでん', 2, 60, '相手をまひにする。', { type: 'paralysis' }),
  ]),
  M('m25', 'ホシグモ', 'psychic', 0, 70, 1, 'rare', 'spider', [
    A('ほしくも糸', 1, 20, '相手をまひにする。', { type: 'paralysis' }),
    A('サイコショット', 2, 50),
  ]),
  M('m26', 'カラスケ', 'dark', 0, 70, 0, 'common', 'bird', [
    A('つつく', 1, 20),
    A('ベンチつつき', 2, 10, '相手ベンチ1体にも30ダメージ。', { type: 'benchDamage', amount: 30 }),
  ]),
  M('m27', 'フワリン', 'colorless', 0, 80, 1, 'rare', 'round', [
    A('ふわふわパンチ', 2, 50),
    A('いやしの風', 1, 0, 'ベンチ全員のHPを30回復する。', { type: 'healBenchAll', amount: 30 }),
  ]),
  // ---- EX ----
  M('m28', 'ブレイズキングEX', 'fire', 0, 180, 2, 'ex', 'lion', [
    A('キングフレイム', 3, 120),
    A('炎の咆哮', 2, 60, 'コインを投げて表なら40ダメージ追加。', { type: 'coinFlipBonus', amount: 40 }),
  ]),
  M('m29', 'ウミガミEX', 'water', 0, 190, 2, 'ex', 'whale', [
    A('ディープウェーブ', 3, 110),
    A('大潮のいやし', 2, 50, '自分のHPを40回復する。', { type: 'healSelf', amount: 40 }),
  ]),
  M('m30', 'モリノカミEX', 'grass', 0, 180, 2, 'ex', 'tree', [
    A('森羅万象', 3, 110),
    A('猛毒の森', 2, 60, '相手をどくにする。', { type: 'poison' }),
  ]),
  M('m31', 'ライジンEX', 'lightning', 0, 170, 1, 'ex', 'wolf', [
    A('雷神撃', 3, 120),
    A('落雷狙撃', 2, 40, '相手ベンチ1体にも50ダメージ。', { type: 'benchDamage', amount: 50 }),
  ]),
  // ---- ★フルアート ----
  M('m32', 'ホシユメ★', 'psychic', 0, 150, 1, 'star', 'star', [
    A('スターダスト', 2, 80),
    A('星読み', 1, 20, 'カードを2枚引く。', { type: 'draw', amount: 2 }),
  ]),
  M('m33', 'ヨゾラネコ★', 'dark', 0, 150, 0, 'star', 'cat', [
    A('夜空の爪', 2, 80),
    A('月明かり狙撃', 3, 50, '相手ベンチ1体にも40ダメージ。', { type: 'benchDamage', amount: 40 }),
  ]),
  // ---- サポート ----
  T('t01', '研究者ミオ', 'support', 'rare', 'カードを2枚引く。', { type: 'draw', amount: 2 }, 'person'),
  T('t02', '回復の歌姫', 'support', 'common', 'バトル場の自分のモンスターのHPを40回復する。', { type: 'healActive', amount: 40 }, 'person'),
  T('t03', '応援団長', 'support', 'rare', 'このターン、自分のワザのダメージが+20される。', { type: 'damageBuff', amount: 20 }, 'person'),
  // ---- グッズ ----
  T('t04', '回復ドリンク', 'goods', 'common', '自分のモンスター1体のHPを30回復する。', { type: 'healOne', amount: 30 }, 'item'),
  T('t05', 'なかまボール', 'goods', 'common', 'デッキからたねモンスターを1枚手札に加える。', { type: 'searchBasic' }, 'item'),
  T('t06', '入れ替えロープ', 'goods', 'common', 'バトル場とベンチを入れ替える。', { type: 'switch' }, 'item'),
  T('t07', 'エナジードリンク', 'goods', 'rare', 'エネルギーゾーンのエネルギーを追加で1個付ける。', { type: 'extraEnergy' }, 'item'),
];

export const CARD_MAP = Object.fromEntries(CARDS.map((c) => [c.id, c]));
export const cardById = (id) => CARD_MAP[id];

// スターターデッキ（最初から所持。すぐ対戦可能）
export const STARTER_DECK = [
  'm01', 'm01', 'm02', 'm02', 'm03',
  'm07', 'm07', 'm08', 'm08', 'm09',
  'm19', 'm19', 'm20', 'm21', 'm23',
  't01', 't02', 't04', 't04', 't05',
];
export const STARTER_ENERGY = 'fire';

// CPUデッキ（強さ別・20枚）
export const CPU_DECKS = {
  easy: {
    name: 'よわいCPU・ハッパ', energy: 'grass',
    deck: ['m07','m07','m08','m19','m19','m20','m23','m23','m04','m04','m05','m22','m01','m01','m02','t04','t04','t02','t05','t01'],
  },
  normal: {
    name: 'ふつうCPU・シズク', energy: 'water',
    deck: ['m04','m04','m05','m05','m06','m10','m10','m11','m11','m12','m22','m24','m19','m20','m27','t01','t02','t04','t05','t06'],
  },
  hard: {
    name: 'つよいCPU・ヨルカゲ', energy: 'dark',
    deck: ['m16','m16','m17','m17','m18','m13','m13','m14','m14','m15','m26','m26','m25','m33','m28','t01','t03','t04','t05','t07'],
  },
};

// パック排出率（スロット別）
export const PACK_RATES = [
  { common: 0.85, rare: 0.15, ex: 0, star: 0 },
  { common: 0.85, rare: 0.15, ex: 0, star: 0 },
  { common: 0.85, rare: 0.15, ex: 0, star: 0 },
  { common: 0, rare: 0.70, ex: 0.20, star: 0.10 },
  { common: 0.60, rare: 0.30, ex: 0.07, star: 0.03 },
];
