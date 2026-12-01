import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/ledger.js';

const accounts = [
  { id: 1, initial_balance: 1000 },
  { id: 2, initial_balance: 0 },
];
const txs = [
  { date: '2026-01-31', type: 'income', amount: 500, account_id: 1 },
  { date: '2026-02-01', type: 'expense', amount: 300, account_id: 2 },
  { date: '2026-02-10', type: 'transfer', amount: 200, account_id: 1, to_account_id: 2 },
  { date: '2026-03-05', type: 'expense', amount: 50, account_id: 1 },
];

test('收支不含轉帳', () => {
  assert.deepEqual(L.totals(txs), { income: 500, expense: 350, net: 150 });
});

test('餘額 = 初始資產 + 交易加總，轉帳兩邊都動', () => {
  const b = L.balances(accounts, txs);
  assert.equal(b.get(1), 1000 + 500 - 200 - 50);
  assert.equal(b.get(2), -300 + 200);
  assert.deepEqual(L.netWorth(b), { assets: 1250, debts: -100, net: 1150 });
});

test('upto 只算到該日', () => {
  const b = L.balances(accounts, txs, '2026-02-01');
  assert.equal(b.get(1), 1500);
  assert.equal(b.get(2), -300);
});

test('日期運算', () => {
  assert.equal(L.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(L.monthEnd('2024-02-10'), '2024-02-29');
  assert.equal(L.weekStart('2026-11-29'), '2026-11-23'); // 週日歸在週一開始的那一週
  assert.deepEqual(L.periodRange('month', '2026-11-30'), { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(L.shiftAnchor('month', '2026-01-31', 1), '2026-02-01');
});

test('buckets 與 autoGran', () => {
  assert.equal(L.buckets('2026-01-01', '2026-12-31', 'month').length, 12);
  assert.equal(L.buckets('2026-02-01', '2026-02-28', 'day').length, 28);
  assert.equal(L.buckets('2016-11-05', '2026-11-30', 'year').length, 11);
  assert.equal(L.autoGran('2026-11-01', '2026-11-30'), 'day');
  assert.equal(L.autoGran('2026-01-01', '2026-12-31'), 'month');
  assert.equal(L.autoGran('2016-01-01', '2026-12-31'), 'year');
});

test('money', () => {
  assert.equal(L.money(12345), '$12,345');
  assert.equal(L.money(-899), '-$899');
});

test('cycleRange：每月 N 號起的帳單週期', () => {
  assert.deepEqual(L.cycleRange(17, '2026-12-01'), { from: '2026-11-17', to: '2026-12-16' });
  assert.deepEqual(L.cycleRange(17, '2026-12-17'), { from: '2026-12-17', to: '2027-01-16' });
  assert.deepEqual(L.cycleRange(1, '2026-02-10'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(L.cycleRange(31, '2026-02-28'), { from: '2026-02-28', to: '2026-03-30' });
});

test('shiftRange 與 flow：帳戶頁的上一期／下一期與進出', () => {
  const r = { day: 17, ...L.cycleRange(17, '2026-12-01') };
  assert.deepEqual(L.shiftRange(r, 1), { day: 17, from: '2026-12-17', to: '2027-01-16' });
  assert.deepEqual(L.shiftRange(r, -1), { day: 17, from: '2026-10-17', to: '2026-11-16' });
  const feb = { day: 31, ...L.cycleRange(31, '2026-03-10') };
  assert.deepEqual(L.shiftRange(feb, 1), { day: 31, from: '2026-03-31', to: '2026-04-29' });
  assert.deepEqual(L.shiftRange({ from: '2026-01-01', to: '2026-01-10' }, 1), { from: '2026-01-11', to: '2026-01-20' });
  const tr = { type: 'transfer', amount: 500, account_id: 1, to_account_id: 2 };
  assert.equal(L.flow(tr, 1), -500);
  assert.equal(L.flow(tr, 2), 500);
  assert.equal(L.flow({ type: 'expense', amount: 80, account_id: 2 }, 2), -80);
  assert.equal(L.flow({ type: 'income', amount: 80, account_id: 2 }, 1), 0);
});
