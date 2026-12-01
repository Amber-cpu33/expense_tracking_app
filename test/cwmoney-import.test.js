import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, convert, suggestCategory, guessAccountType } from '../js/cwmoney-import.js';

const HEAD = '"日期","類別","主分類","子分類","帳戶","專案","金額","匯率","小計","更新時間","地址","發票號碼","轉帳","備註"';
const line = (...c) => c.map(v => `"${String(v).replaceAll('"', '""')}"`).join(',');
// 假資料：一般收支、三列一組且順序打散的轉帳、同日同額兩組轉帳、配不到的轉帳、外幣、多行備註
const csv = [HEAD,
  line('2026/1/5', '支出', '吃', '午餐', '錢包', '無特別專案', '120.0', '1.0', '120.0', '2026/1/5', '', '', '否', '便當\n加蛋, "大"'),
  line('2026/1/5', '收入', '工作', '薪水', 'A銀行', '無特別專案', '50000.0', '1.0', '50000.0', '2026/1/5', '', '', '否', ''),
  line('2026/1/6', '支出', '轉帳', '手續費', 'A銀行', '無特別專案', '15.0', '1.0', '15.0', '2026/1/6', '', '', '是', ''),
  line('2026/1/6', '收入', '', '', 'B卡', '無特別專案', '3000.0', '1.0', '3000.0', '2026/1/6', '', '', '是', ''),
  line('2026/1/6', '支出', '', '', 'A銀行', '無特別專案', '3000.0', '1.0', '3000.0', '2026/1/6', '', '', '是', '繳卡費'),
  line('2026/1/7', '支出', '', '', 'A銀行', '旅行', '500.0', '1.0', '500.0', '2026/1/7', '', '', '是', ''),
  line('2026/1/7', '支出', '', '', 'A銀行', '旅行', '500.0', '1.0', '500.0', '2026/1/7', '', '', '是', ''),
  line('2026/1/7', '收入', '', '', '錢包', '旅行', '500.0', '1.0', '500.0', '2026/1/7', '', '', '是', ''),
  line('2026/1/7', '收入', '', '', '悠遊卡', '旅行', '500.0', '1.0', '500.0', '2026/1/7', '', '', '是', ''),
  line('2026/1/7', '支出', '轉帳', '手續費', 'A銀行', '旅行', '0.0', '1.0', '0.0', '2026/1/7', '', '', '是', ''),
  line('2026/1/8', '支出', '', '', 'A銀行', '無特別專案', '77.0', '1.0', '77.0', '2026/1/8', '', '', '是', ''),
  line('2026/1/9', '支出', '玩', '旅遊', 'B卡', '旅行', '1000.0', '0.21', '210.0', '2026/1/9', '', '', '否', ''),
].join('\n') + '\n';

test('parseCsv：引號內的逗號、換行、跳脫', () => {
  const rows = parseCsv(csv);
  assert.equal(rows.length, 13);
  assert.equal(rows[1][13], '便當\n加蛋, "大"');
  assert.ok(rows.every(r => r.length === 14));
});

test('convert：轉帳合併、手續費、配對失敗、外幣', () => {
  const r = convert(parseCsv(csv));
  assert.equal(r.stats.rows, 12);
  assert.equal(r.stats.transfers, 3);
  assert.equal(r.stats.dropped, 1);
  assert.deepEqual(r.stats.unpaired.map(u => u.amount), [77]);
  assert.equal(r.stats.from, '2026-01-05');
  assert.equal(r.stats.to, '2026-01-09');

  const transfers = r.txs.filter(t => t.type === 'transfer');
  assert.deepEqual(transfers.map(t => [t.account, t.to_account, t.amount]),
    [['A銀行', 'B卡', 3000], ['A銀行', '錢包', 500], ['A銀行', '悠遊卡', 500]]);
  assert.equal(transfers[0].note, '繳卡費');
  assert.equal(transfers[1].project, '旅行');
  // 15 元手續費連到同一組（同日、同更新時間、同轉出帳戶）的 3000 轉帳；配不到的 77 元不算手續費
  assert.equal(transfers[0].fee.amount, 15);
  assert.equal(transfers[0].fee.feeOf, transfers[0]);
  assert.equal(r.stats.feeLinked, 1);
  assert.ok(!transfers[1].fee && !r.txs.find(t => t.amount === 77).feeOf);
  assert.deepEqual(r.stats.suspectFees, []);

  // 收支不含轉帳；15 元手續費與配不到的 77 元算支出
  const sum = k => r.txs.filter(t => t.type === k).reduce((s, t) => s + t.amount, 0);
  assert.equal(sum('expense'), 120 + 15 + 77 + 210);
  assert.equal(sum('income'), 50000);

  const fx = r.txs.find(t => t.sub === '旅遊');
  assert.equal(fx.amount, 210);
  assert.equal(fx.original_amount, 1000);

  assert.deepEqual(r.accounts.sort(), ['A銀行', 'B卡', '悠遊卡', '錢包'].sort());
  assert.deepEqual(r.projects, ['旅行']);
  assert.ok(r.cats.some(c => c.key === 'expense||' && c.count === 1)); // 配不到的轉帳列
  assert.equal(r.txs.find(t => t.note.startsWith('便當')).project, '');
});

test('convert：不是 CWMoney 的檔案要報錯', () => {
  assert.throws(() => convert(parseCsv('a,b\n1,2\n')), /缺少欄位/);
});

test('suggestCategory 與 guessAccountType', () => {
  const cats = [
    { id: 1, kind: 'expense', parent_id: null, name: '餐飲' }, { id: 2, kind: 'expense', parent_id: 1, name: '午餐' },
    { id: 3, kind: 'expense', parent_id: null, name: '其他' }, { id: 4, kind: 'expense', parent_id: 3, name: '其他支出' },
    { id: 5, kind: 'income', parent_id: null, name: '工作收入' }, { id: 6, kind: 'income', parent_id: 5, name: '薪水' },
    { id: 7, kind: 'expense', parent_id: null, name: '交通' },
  ];
  assert.equal(suggestCategory({ kind: 'expense', main: '吃', sub: '午餐' }, cats), 2);
  assert.equal(suggestCategory({ kind: 'expense', main: '行車交通', sub: '過路費' }, cats), 7);
  assert.equal(suggestCategory({ kind: 'expense', main: 'X', sub: 'Y' }, cats), 4);
  assert.equal(suggestCategory({ kind: 'income', main: '工作', sub: '薪水' }, cats), 6);
  assert.equal(suggestCategory({ kind: 'income', main: 'X', sub: 'Y' }, cats), null);
  assert.equal(guessAccountType('玉山信用卡'), 'credit');
  assert.equal(guessAccountType('悠遊卡'), 'ticket');
  assert.equal(guessAccountType('郵局'), 'bank');
  assert.equal(guessAccountType('某銀行FlyGo'), 'credit');
  assert.equal(guessAccountType('某銀行UBear'), 'credit');
  assert.equal(guessAccountType('某銀行數位帳戶'), 'bank');
  assert.equal(guessAccountType('現金'), 'cash');
});
