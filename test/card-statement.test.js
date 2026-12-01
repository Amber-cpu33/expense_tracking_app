import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement, isDuplicate, guessCategory } from '../js/card-statement.js';

// 一行寫成 [y, [x, 字串]...]，轉成 pdf.js 的字塊格式
const items = lines => lines.flatMap(([y, ...cells]) => cells.map(([x, s]) => ({ page: 1, x, y, s })));

test('玉山：兩張卡、回饋、退貨、外幣、跨年、略過繳款與說明列', () => {
  const r = parseStatement(items([
    [700, [28, '這是您'], [66, '2027年1月'], [127, '信用卡帳單']],
    [382, [112, '上期應繳金額：'], [379, 'TWD'], [427, '500']],
    [359, [34, '01/05'], [112, '感謝您辦理本行自動轉帳繳款！'], [379, 'TWD'], [423, '-500']],
    [314, [34, '01/07'], [80, '01/07'], [112, '一般消費１％現金回饋'], [464, 'TWD'], [525, '-39']],
    [201, [112, '卡號：1111-XXXX-XXXX-2222（甲卡－正卡）']],
    [178, [34, '12/28'], [80, '01/02'], [112, '測試商店'], [464, 'TWD'], [525, '1,235']],
    [159, [352, '退貨']],
    [155, [34, '01/03'], [80, '01/04'], [112, '測試商店'], [464, 'TWD'], [521, '-120']],
    [133, [34, '01/03'], [80, '01/04'], [112, '使用點數折現金']],
    [110, [112, '卡號：3333-XXXX-XXXX-4444（乙卡－正卡）']],
    [87, [34, '01/04'], [80, '01/05'], [112, 'SHOP'], [144, '*ABC'], [229, 'US'], [310, '01/05'], [379, 'TWD'], [441, '670'], [464, 'TWD'], [525, '670']],
    [65, [34, '01/04'], [80, '01/05'], [112, '國外交易服務費'], [464, 'TWD'], [530, '10']],
    [40, [112, '本期合計：'], [379, 'TWD'], [427, '1,756']],
  ]));
  assert.equal(r.bank, '玉山');
  assert.equal(r.total, 1756);
  assert.equal(r.sum, 1756);
  assert.deepEqual(r.rows.map(x => [x.date, x.desc, x.amount, x.kind, x.card]), [
    ['2027-01-07', '一般消費１％現金回饋', -39, 'rebate', '回饋與費用'],
    ['2026-12-28', '測試商店', 1235, 'spend', '1111-XXXX-XXXX-2222（甲卡－正卡）'],
    ['2027-01-03', '測試商店', -120, 'refund', '1111-XXXX-XXXX-2222（甲卡－正卡）'],
    ['2027-01-04', 'SHOP *ABC', 670, 'spend', '3333-XXXX-XXXX-4444（乙卡－正卡）'],
    ['2027-01-04', '國外交易服務費', 10, 'fee', '3333-XXXX-XXXX-4444（乙卡－正卡）'],
  ]);
  // 台幣計價的海外消費不記原金額
  assert.ok(r.rows.every(x => !x.currency));
});

test('台新：說明印在上下兩行、折算日不當金額、外幣原金額、手續費隔一列也配得到', () => {
  const r = parseStatement(items([
    [700, [61, '+本期新增款項'], [186, '2,687']],
    [576, [160, '某商店－分期']],
    [571, [75, '115/05/09'], [118, '115/06/12'], [332, '2,238'], [420, 'TW']],
    [566, [160, '02/03期/TW']],
    [553, [75, '115/05/29'], [118, '115/06/02'], [160, 'SUBSCRIPTION'], [338, '628'], [370, '0528'], [421, 'US'], [452, 'USD'], [487, '20.00']],
    [541, [75, '115/05/29'], [118, '115/06/09'], [160, '信用卡消費折抵_SUBSCRIPTION'], [336, '-188']],
    [529, [75, '115/05/29'], [118, '115/06/02'], [160, '國外交易服務費－628.00'], [347, '9']],
  ]));
  assert.equal(r.bank, '台新');
  assert.equal(r.sum, r.total);
  assert.deepEqual(r.rows.map(x => [x.desc, x.amount, x.kind, x.currency, x.original, x.merged]), [
    ['某商店－分期 02/03期/TW', 2238, 'spend', undefined, undefined, undefined],
    ['SUBSCRIPTION', 628, 'spend', 'USD', 20, 637],
    ['信用卡消費折抵_SUBSCRIPTION', -188, 'rebate', undefined, undefined, undefined],
    ['國外交易服務費－628.00', 9, 'fee', undefined, undefined, 637],
  ]);
});

test('玉山：外幣計價的消費記下幣別與原金額', () => {
  const r = parseStatement(items([
    [700, [66, '2027年1月']],
    [110, [112, '卡號：3333-XXXX-XXXX-4444（乙卡－正卡）']],
    [87, [34, '01/04'], [80, '01/05'], [112, 'HOTEL'], [229, 'JP'], [310, '01/05'], [379, 'JPY'], [431, '12,000'], [464, 'TWD'], [525, '2,580']],
    [65, [34, '01/04'], [80, '01/05'], [112, '國外交易服務費'], [464, 'TWD'], [530, '39']],
  ]));
  assert.deepEqual(r.rows.map(x => [x.amount, x.currency, x.original]), [[2580, 'JPY', 12000], [39, undefined, undefined]]);
});

test('台新：民國年、略過折行的繳款列', () => {
  const r = parseStatement(items([
    [700, [61, '+本期新增款項'], [186, '1,621']],
    [633, [160, '帳戶自動轉帳扣繳信用']],
    [628, [75, '115/11/09'], [118, '115/11/09'], [329, '-4,015']],
    [623, [160, '卡款']],
    [611, [160, '測試卡 (卡號末四碼:9999)']],
    [598, [75, '115/11/02'], [118, '115/11/03'], [160, 'Test CLOUD Singap'], [332, '1,597'], [421, 'SG']],
    [586, [75, '115/11/02'], [118, '115/11/03'], [160, '國外交易服務費－1597.00'], [343, '24']],
  ]));
  assert.equal(r.bank, '台新');
  assert.equal(r.total, r.sum);
  assert.deepEqual(r.rows.map(x => [x.date, x.amount, x.kind, x.card]), [
    ['2026-11-02', 1597, 'spend', '測試卡 (卡號末四碼:9999)'],
    ['2026-11-02', 24, 'fee', '測試卡 (卡號末四碼:9999)'],
  ]);
});

test('isDuplicate：同帳戶同金額、日期差 3 天內', () => {
  const txs = [{ account_id: 1, type: 'expense', amount: 235, date: '2026-10-08' }];
  const row = { date: '2026-10-06', amount: 235 };
  assert.equal(isDuplicate(row, 1, txs), true);
  assert.equal(isDuplicate(row, 2, txs), false);
  assert.equal(isDuplicate({ ...row, date: '2026-10-01' }, 1, txs), false);
  assert.equal(isDuplicate({ ...row, amount: -235 }, 1, txs), false);
});

test('手續費和消費記成一筆的舊紀錄也算重複', () => {
  const r = parseStatement(items([
    [611, [160, '測試卡 (卡號末四碼:9999)']],
    [598, [75, '115/11/02'], [118, '115/11/03'], [160, 'Test CLOUD Singap'], [332, '1,597'], [421, 'SG']],
    [586, [75, '115/11/02'], [118, '115/11/03'], [160, '國外交易服務費－1597.00'], [343, '24']],
  ]));
  const [spend, fee] = r.rows;
  assert.equal(spend.merged, 1621);
  const merged = [{ account_id: 1, type: 'expense', amount: 1621, date: '2026-11-02' }];
  assert.equal(isDuplicate(spend, 1, merged), true);
  assert.equal(isDuplicate(fee, 1, merged), true);
  // 剛好有一筆 24 元的不相干紀錄，不能把手續費當成重複
  assert.equal(isDuplicate(fee, 1, [{ account_id: 1, type: 'expense', amount: 24, date: '2026-11-02' }]), false);
});

test('guessCategory：全形半形都認得，車隊先於優步，猜不到回 null', () => {
  assert.equal(guessCategory('高鐵智慧型手機Ａｎｄｒｏｉｄ'), '大眾運輸');
  assert.equal(guessCategory('優步－某某大車隊'), '計程車');
  assert.equal(guessCategory('優步－某某漢堡'), '餐飲');
  assert.equal(guessCategory('富邦ｍｏｍｏ－ＥＣTAIPEI'), '網購');
  assert.equal(guessCategory('Google Some Game'), '休閒玩樂');
  assert.equal(guessCategory('Google CLOUD abc'), null);
  assert.equal(guessCategory('某某肉乾'), null);
});
