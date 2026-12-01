// 統計口徑與日期運算，全部是純函式（瀏覽器與 node 測試共用）。
// 日期一律是 'YYYY-MM-DD' 字串，可直接用字串比大小。

const pad = n => String(n).padStart(2, '0');
const toDate = s => new Date(s + 'T00:00:00Z');
export const fmtDate = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(s, n) {
  const d = toDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fmtDate(d);
}

// 月底溢位時夾到該月最後一天（1/31 + 1 個月 = 2/28）
export function addMonths(s, n) {
  const d = toDate(s);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return fmtDate(d);
}

export const monthStart = s => s.slice(0, 8) + '01';
export const monthEnd = s => addDays(addMonths(monthStart(s), 1), -1);
export const yearStart = s => s.slice(0, 4) + '-01-01';
export const yearEnd = s => s.slice(0, 4) + '-12-31';
export const weekday = s => toDate(s).getUTCDay(); // 0 = 週日

// 一週從週一開始
export function weekStart(s) {
  return addDays(s, -((weekday(s) + 6) % 7));
}

// mode: 'day' | 'week' | 'month' | 'year'
export function periodRange(mode, anchor) {
  if (mode === 'day') return { from: anchor, to: anchor };
  if (mode === 'week') { const f = weekStart(anchor); return { from: f, to: addDays(f, 6) }; }
  if (mode === 'year') return { from: yearStart(anchor), to: yearEnd(anchor) };
  return { from: monthStart(anchor), to: monthEnd(anchor) };
}

export function shiftAnchor(mode, anchor, n) {
  if (mode === 'day') return addDays(anchor, n);
  if (mode === 'week') return addDays(anchor, 7 * n);
  if (mode === 'year') return addMonths(anchor, 12 * n);
  return addMonths(monthStart(anchor), n);
}

// 帳單週期：每月 day 號到次月 day-1 號（day=1 就是整月），回傳包含 today 的那一期；該月沒有 day 號時用月底
export function cycleRange(day, today) {
  const on = m => m.slice(0, 8) + pad(Math.min(day, +monthEnd(m).slice(8)));
  let from = on(monthStart(today));
  if (from > today) from = on(addMonths(monthStart(today), -1));
  return { from, to: addDays(on(addMonths(monthStart(from), 1)), -1) };
}

// 上一期／下一期：週期（有 day）跳到相鄰那一期；固定日期依同樣天數往前或往後
export function shiftRange(r, n) {
  if (r.day) return { day: r.day, ...cycleRange(r.day, n > 0 ? addDays(r.to, 1) : addDays(r.from, -1)) };
  const len = (toDate(r.to) - toDate(r.from)) / 864e5 + 1;
  return n > 0 ? { from: addDays(r.to, 1), to: addDays(r.to, len) } : { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}

// 從某個帳戶看一筆交易的進出：收入、轉入為正，支出、轉出為負
export function flow(t, id) {
  if (t.type === 'income') return t.account_id === id ? t.amount : 0;
  if (t.type === 'expense') return t.account_id === id ? -t.amount : 0;
  return (t.to_account_id === id ? t.amount : 0) - (t.account_id === id ? t.amount : 0);
}

export const inRange = (tx, from, to) => (!from || tx.date >= from) && (!to || tx.date <= to);

// 收支不含轉帳；轉帳只影響帳戶餘額
export function totals(txs) {
  let income = 0, expense = 0;
  for (const t of txs) {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  }
  return { income, expense, net: income - expense };
}

// 帳戶餘額 = 初始資產 + 交易加總；upto 有給時只算到那一天（含）
export function balances(accounts, txs, upto) {
  const bal = new Map(accounts.map(a => [a.id, a.initial_balance || 0]));
  const add = (id, v) => { if (bal.has(id)) bal.set(id, bal.get(id) + v); };
  for (const t of txs) {
    if (upto && t.date > upto) continue;
    if (t.type === 'income') add(t.account_id, t.amount);
    else if (t.type === 'expense') add(t.account_id, -t.amount);
    else { add(t.account_id, -t.amount); add(t.to_account_id, t.amount); }
  }
  return bal;
}

// 資產 = 正餘額加總，負債 = 負餘額加總；封存帳戶照算（餘額通常是 0）
export function netWorth(bal) {
  let assets = 0, debts = 0;
  for (const v of bal.values()) v >= 0 ? (assets += v) : (debts += v);
  return { assets, debts, net: assets + debts };
}

// 把區間切成長條圖／折線圖的格子。gran: 'day' | 'month' | 'year'
export function buckets(from, to, gran) {
  const out = [];
  let cur = gran === 'day' ? from : gran === 'month' ? monthStart(from) : yearStart(from);
  while (cur <= to) {
    const end = gran === 'day' ? cur : gran === 'month' ? monthEnd(cur) : yearEnd(cur);
    const label = gran === 'day' ? String(+cur.slice(8)) : gran === 'month' ? `${+cur.slice(5, 7)}月` : cur.slice(0, 4);
    out.push({ from: cur, to: end, label });
    cur = addDays(end, 1);
  }
  return out;
}

// 區間長度決定格子粒度：兩個月內看日、三年內看月、其餘看年
export function autoGran(from, to) {
  const days = (toDate(to) - toDate(from)) / 864e5 + 1;
  return days <= 62 ? 'day' : days <= 1100 ? 'month' : 'year';
}

// 依 keyOf(tx) 分組加總金額，回傳依金額由大到小排序的 [{key, amount, count}]
export function sumBy(txs, keyOf) {
  const m = new Map();
  for (const t of txs) {
    const k = keyOf(t);
    const e = m.get(k) || { key: k, amount: 0, count: 0 };
    e.amount += t.amount; e.count++;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
}

export const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
