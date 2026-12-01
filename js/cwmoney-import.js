// CWMoney 匯出 CSV 的解析與換算，純函式（瀏覽器與 node 測試共用）。
// 不寫死任何帳戶、分類名稱；規則見計畫書第 4 節。

// 支援引號內的逗號、換行與 "" 跳脫
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.length > 1 || r[0] !== '');
}

const normDate = s => { const [y, m, d] = s.trim().split(/[/-]/); return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`; };

export function convert(rows) {
  const head = (rows[0] || []).map(s => s.replace(/^﻿/, '').trim());
  const need = ['日期', '類別', '主分類', '子分類', '帳戶', '金額', '轉帳'];
  const missing = need.filter(n => !head.includes(n));
  if (missing.length) throw new Error(`不是 CWMoney 匯出的 CSV（缺少欄位：${missing.join('、')}）`);
  const at = Object.fromEntries(head.map((n, i) => [n, i]));
  const get = (r, n) => (at[n] == null ? '' : (r[at[n]] ?? '')).trim();

  const recs = rows.slice(1).map((r, i) => {
    const raw = parseFloat(get(r, '金額')) || 0, rate = parseFloat(get(r, '匯率')) || 1;
    const foreign = rate !== 1;
    const project = get(r, '專案');
    return {
      row: i + 2, date: normDate(get(r, '日期')), kind: get(r, '類別') === '收入' ? 'income' : 'expense',
      main: get(r, '主分類'), sub: get(r, '子分類'), account: get(r, '帳戶'),
      project: project === '無特別專案' ? '' : project,
      // 匯率不是 1 時，台幣金額取「小計」，原幣金額另外留著
      amount: Math.round(foreign ? (parseFloat(get(r, '小計')) || raw * rate) : raw),
      original_amount: foreign ? raw : null,
      updated: get(r, '更新時間'), transfer: get(r, '轉帳') === '是',
      note: at['備註'] == null ? '' : (r[at['備註']] ?? ''),
    };
  });

  // 一次轉帳是三列（轉出、轉入、手續費），順序不固定：
  // 轉出與轉入用「日期＋金額＋更新時間」配對，同 key 多筆時依列順序就近配
  const txs = [], pools = new Map(), unpaired = [];
  let dropped = 0;
  const plain = r => ({ order: r.row, type: r.kind, date: r.date, amount: r.amount, account: r.account, to_account: '', kind: r.kind,
    main: r.main, sub: r.sub, project: r.project, note: r.note, original_amount: r.original_amount });
  for (const r of recs) {
    if (r.transfer && !r.main) {
      const key = `${r.date}|${r.amount}|${r.updated}`;
      const pool = pools.get(key) || pools.set(key, { expense: [], income: [] }).get(key);
      pool[r.kind].push(r);
    } else if (r.transfer && r.amount === 0) dropped++; // 金額 0 的手續費列
    else txs.push(r.transfer ? { ...plain(r), feeKey: `${r.date}|${r.updated}|${r.account}` } : plain(r)); // 一般收支，以及大於 0 的手續費（算支出）
  }
  let transfers = 0;
  for (const { expense: outs, income: ins } of pools.values()) {
    const n = Math.min(outs.length, ins.length);
    for (let i = 0; i < n; i++) {
      const o = outs[i], inn = ins[i];
      if (!o.amount) { dropped += 2; continue; }
      transfers++;
      txs.push({ order: Math.min(o.row, inn.row), type: 'transfer', date: o.date, amount: o.amount, account: o.account, to_account: inn.account,
        kind: '', main: '', sub: '', project: o.project || inn.project, note: o.note || inn.note, original_amount: null,
        feeKey: `${o.date}|${o.updated}|${o.account}` });
    }
    // 配不到對的不丟，當一般收支匯入並列在摘要
    for (const r of [...outs.slice(n), ...ins.slice(n)]) { unpaired.push(r); txs.push(plain(r)); }
  }
  txs.sort((a, b) => a.order - b.order);
  // 手續費列與它的轉帳共用日期、更新時間、轉出帳戶：連起來，匯入後在轉帳的手續費欄看得到
  const feeByKey = new Map();
  for (const t of txs) if (t.feeKey && t.type !== 'transfer') (feeByKey.get(t.feeKey) || feeByKey.set(t.feeKey, []).get(t.feeKey)).push(t);
  for (const t of txs) {
    const fee = t.type === 'transfer' && feeByKey.get(t.feeKey)?.shift();
    if (fee) { t.fee = fee; fee.feeOf = t; }
  }

  const catCount = new Map(), accounts = new Set(), projects = new Set();
  for (const t of txs) {
    accounts.add(t.account);
    if (t.to_account) accounts.add(t.to_account);
    if (t.project) projects.add(t.project);
    if (t.type === 'transfer') continue;
    const key = `${t.kind}|${t.main}|${t.sub}`;
    const e = catCount.get(key) || catCount.set(key, { key, kind: t.kind, main: t.main, sub: t.sub, count: 0 }).get(key);
    e.count++;
  }
  const dates = txs.map(t => t.date).sort();
  return {
    txs, accounts: [...accounts], projects: [...projects],
    cats: [...catCount.values()].sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : b.count - a.count)),
    stats: { rows: recs.length, count: txs.length, from: dates[0] || '', to: dates.at(-1) || '', transfers, dropped,
      // 手續費和轉帳金額一樣，多半是把金額誤填進手續費欄
      feeLinked: txs.filter(t => t.feeOf).length,
      suspectFees: txs.filter(t => t.feeOf && t.amount === t.feeOf.amount).map(t => ({ date: t.date, account: t.account, amount: t.amount })),
      unpaired: unpaired.map(r => ({ row: r.row, date: r.date, account: r.account, amount: r.amount, kind: r.kind })) },
  };
}

// 幫 CSV 的一組「主分類/子分類」找 App 裡最像的分類；回傳分類 id，找不到回傳 null
export function suggestCategory(pair, categories) {
  const pool = categories.filter(c => c.kind === pair.kind);
  const subs = pool.filter(c => c.parent_id), mainsOnly = pool.filter(c => !c.parent_id);
  const near = (a, b) => a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a));
  const hit = (pair.sub && (subs.find(c => c.name === pair.sub) || subs.find(c => near(c.name, pair.sub))))
    || (pair.main && (mainsOnly.find(c => c.name === pair.main) || mainsOnly.find(c => near(c.name, pair.main))))
    || subs.find(c => c.name === (pair.kind === 'expense' ? '其他支出' : '其他收入'));
  return hit ? hit.id : null;
}

// 帳戶類型只是初值，匯入後可在帳戶頁改
export function guessAccountType(name) {
  if (/現金|錢包/.test(name)) return 'cash';
  if (/悠遊|一卡通|icash|愛金|票證|儲值/i.test(name)) return 'ticket';
  // 名稱沒有「卡」的信用卡：常見的卡片產品名或「信用」字樣，要比銀行字樣先判斷
  if (/信用|UBear|FlyGo|Unicard|CUBE|GoGo/i.test(name)) return 'credit';
  if (/銀行|郵局|帳戶|存款|數位|證券/.test(name)) return 'bank';
  if (/卡|card/i.test(name)) return 'credit';
  return 'bank';
}
