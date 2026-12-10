// カードデータ整合性と対戦ロジック主要関数の検証
// 実行: node tests/validate.mjs
import { CARDS, CARD_MAP, TYPES, STARTER_DECK, CPU_DECKS, PACK_RATES } from '../cards.js';
import { validateDeck, calculateDamage, pointsFor, drawPack, autoBuildDeck, drawOpeningHand, shuffle } from '../game.js';

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ FAIL: ${name}`); }
};
// 決定的な疑似乱数
const seeded = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

console.log('カードデータ');
check('全40種', CARDS.length === 40);
check('id重複なし', new Set(CARDS.map((c) => c.id)).size === 40);
check('名前重複なし', new Set(CARDS.map((c) => c.name)).size === 40);
check('タイプは7種すべて登場', Object.keys(TYPES).every((t) => CARDS.some((c) => c.type === t)));
check('EXが複数', CARDS.filter((c) => c.rarity === 'ex').length >= 2);
check('★フルアートが複数', CARDS.filter((c) => c.rarity === 'star').length >= 2);
check('サポート複数', CARDS.filter((c) => c.kind === 'support').length >= 2);
check('グッズ複数', CARDS.filter((c) => c.kind === 'goods').length >= 2);
check('2進化ラインが複数', CARDS.filter((c) => c.stage === 2).length >= 3);
check('進化元がすべて存在', CARDS.every((c) => !c.evolvesFrom || CARD_MAP[c.evolvesFrom]));
check('進化元の段階が1つ下', CARDS.every((c) => !c.evolvesFrom || CARD_MAP[c.evolvesFrom].stage === c.stage - 1));
check('モンスターはHP・弱点・にげる・ワザあり', CARDS.filter((c) => c.kind === 'monster')
  .every((c) => c.hp > 0 && TYPES[c.weakness] && c.retreat >= 0 && c.attacks.length >= 1));
check('ワザのコスト・ダメージが妥当', CARDS.every((c) => c.attacks.every((a) => a.cost >= 0 && a.cost <= 3 && a.damage >= 0)));
check('トレーナーズは効果テキストあり', CARDS.filter((c) => c.kind !== 'monster').every((c) => c.text && c.effect));
const knownEffects = ['healSelf','draw','benchDamage','poison','paralysis','paralysisCoin','discardOpponentEnergy','coinFlipBonus','healBenchAll','healActive','damageBuff','healOne','searchBasic','switch','extraEnergy'];
check('効果タイプがすべて実装済み一覧内', CARDS.every((c) =>
  c.attacks.every((a) => !a.effect || knownEffects.includes(a.effect.type))
  && (!c.effect || knownEffects.includes(c.effect.type))));
check('排出率の合計が1', PACK_RATES.every((r) => Math.abs(Object.values(r).reduce((a, b) => a + b, 0) - 1) < 1e-9));
check('パックは5スロット', PACK_RATES.length === 5);

console.log('デッキ検証');
const starterCollection = {};
for (const id of STARTER_DECK) starterCollection[id] = (starterCollection[id] || 0) + 1;
check('スターターデッキが20枚で妥当', validateDeck(STARTER_DECK, starterCollection).ok);
for (const [level, def] of Object.entries(CPU_DECKS)) {
  check(`CPUデッキ(${level})が20枚で妥当`, validateDeck(def.deck).ok);
}
check('19枚は不可', !validateDeck(STARTER_DECK.slice(0, 19)).ok);
check('同名3枚は不可', !validateDeck([...STARTER_DECK.slice(0, 17), 'm01', 'm01', 'm01']).ok);
check('たねなしは不可', !validateDeck(Array(20).fill('t04').map((_, i) => ['t01','t02','t03','t04','t05','t06','t07'][i % 7])).ok);
check('所持不足は不可', !validateDeck(STARTER_DECK, {}).ok);

console.log('ダメージ・ポイント');
const fireAtk = { name: 'test', cost: 1, damage: 50 };
check('通常ダメージ', calculateDamage(fireAtk, CARD_MAP.m01, CARD_MAP.m04) === 50);
check('弱点+20（炎→草）', calculateDamage(fireAtk, CARD_MAP.m01, CARD_MAP.m07) === 70);
check('応援バフ+20', calculateDamage(fireAtk, CARD_MAP.m01, CARD_MAP.m04, 20) === 70);
check('0ダメージ技はバフ・弱点でも0', calculateDamage({ damage: 0 }, CARD_MAP.m01, CARD_MAP.m07, 20) === 0);
check('EXは2ポイント', pointsFor(CARD_MAP.m28) === 2);
check('通常は1ポイント', pointsFor(CARD_MAP.m01) === 1);

console.log('パック・初手・おまかせ');
const rng = seeded(42);
let packOk = true; const rarityCount = {};
for (let i = 0; i < 2000; i++) {
  const pack = drawPack(rng);
  if (pack.length !== 5 || pack.some((id) => !CARD_MAP[id])) packOk = false;
  for (const id of pack) rarityCount[CARD_MAP[id].rarity] = (rarityCount[CARD_MAP[id].rarity] || 0) + 1;
}
check('パック2000回すべて5枚・実在カード', packOk);
check('EX・★が排出される', rarityCount.ex > 0 && rarityCount.star > 0);
check('コモンが最多', rarityCount.common > rarityCount.rare);
let handOk = true;
for (let i = 0; i < 500; i++) {
  const { hand, deck } = drawOpeningHand(STARTER_DECK, rng);
  if (hand.length !== 5 || deck.length !== 15
    || !hand.some((id) => CARD_MAP[id].stage === 0)) handOk = false;
}
check('初手5枚・たね保証（500回）', handOk);
const fullCollection = {};
for (const c of CARDS) fullCollection[c.id] = 2;
check('おまかせ構築（全所持）が妥当', validateDeck(autoBuildDeck(fullCollection), fullCollection).ok);
check('おまかせ構築（スターターのみ）が妥当', validateDeck(autoBuildDeck(starterCollection), starterCollection).ok);
check('シャッフルで要素が保存される', shuffle([1,2,3,4,5], rng).sort().join() === '1,2,3,4,5');

console.log(`\n結果: ${pass}件合格 / ${fail}件失敗`);
process.exit(fail ? 1 : 0);
