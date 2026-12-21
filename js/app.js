// 進入點：事件委派、首頁、記一筆、明細（含搜尋）。其餘畫面在 manage／reports／import-view。
import * as db from './db.js';
import { state } from './db.js';
import * as L from './ledger.js';
import { views, actions, ui, route, render, $, esc, money, go, back, href, topBar, seg, txDays, byDateDesc,
  cat, mainOf, mains, subsOf, liveAccounts, bySort, byId, accName, signed, monthLabel, dayLabel, ask, confirmBox, toast } from './ui.js';
import { applyTheme, ACCOUNT_TYPES } from './manage.js';
import './reports.js';
import './import-view.js';
import './statement-view.js';

// ── 共用動作 ───────────────────────────────────────
const setPath = (path, value) => {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), ui)[last] = value;
};
actions.back = back;
actions.go = d => go(d.to, d.q ? JSON.parse(d.q) : undefined);
actions.set = d => { setPath(d.path, d.num != null ? Number(d.value) : d.value); render(); };
actions.edit = d => go('entry', { id: d.id });
actions.add = () => go('entry');

// ── 首頁 ───────────────────────────────────────────
ui.home = { day: L.today() };
views.home = {
  nav: 'home',
  render() {
    const day = ui.home.day, isToday = day === L.today();
    const sumOf = mode => { const r = L.periodRange(mode, day); return L.totals(state.transactions.filter(t => L.inRange(t, r.from, r.to))); };
    const m = L.periodRange('month', day), wk = L.periodRange('week', day);
    const monthTxs = state.transactions.filter(t => L.inRange(t, m.from, m.to));
    // 月曆下面只列點選那天所在那一週（週一到週日，可能跨月）
    const weekTxs = state.transactions.filter(t => L.inRange(t, wk.from, wk.to)).sort(byDateDesc);
    const s = L.totals(monthTxs), budget = state.settings.monthly_budget || 0, left = budget - s.expense;
    const per = (label, mode) => { const t = sumOf(mode); return `<div class="per"><span>${label}</span><span class="num"><span class="exp">-${money(t.expense)}</span>　<span class="inc">+${money(t.income)}</span></span></div>`; };
    // 整個月的月曆，週一開頭；1 號前面補空格對齊星期
    const week = [...'一二三四五六日'].map(w => `<span>${w}</span>`).join('') + '<i></i>'.repeat((L.weekday(m.from) + 6) % 7)
      + [...Array(+m.to.slice(8))].map((_, i) => {
        const d = L.addDays(m.from, i), spent = L.totals(monthTxs.filter(t => t.date === d)).expense;
        return `<button class="${d === day ? 'on' : ''}" data-act="set" data-path="home.day" data-value="${d}"><b class="num">${i + 1}</b><span class="dot">${spent ? '●' : '&nbsp;'}</span></button>`;
      }).join('');
    const lastBackup = state.settings.last_backup_at;
    // 沒備份過就從最早建立的那筆起算，不在剛記第一筆時就提醒
    const since = lastBackup || state.transactions.reduce((m, t) => (t.created_at < m ? t.created_at : m), new Date().toISOString());
    const backupDue = state.transactions.length && Date.now() - new Date(since) > 30 * 864e5;
    return `
      <div class="top"><button class="ibtn" data-act="homeMonth" data-n="-1" aria-label="上個月">‹</button>
        <h1><button data-act="homeToday">${monthLabel(day)}</button></h1>
        <button class="ibtn" data-act="homeMonth" data-n="1" aria-label="下個月">›</button></div>
      <div class="card">
        <div class="lbl">本月支出</div><div class="big exp num">${money(s.expense)}</div>
        <div class="split"><div><div class="lbl">收入</div><div class="v inc num">${money(s.income)}</div></div>
          <div><div class="lbl">結餘</div><div class="v num">${money(s.net)}</div></div></div>
        ${budget ? `<div class="bar"><i style="width:${Math.min(100, s.expense / budget * 100)}%"></i></div>
          <button class="note" data-act="setBudget">預算 <span class="num">${money(budget)}</span>・${left >= 0 ? '可用' : '已超支'} <span class="num">${money(Math.abs(left))}</span> ✎</button>`
          : `<button class="note" data-act="setBudget">設定每月預算 ›</button>`}
      </div>
      ${backupDue ? `<div class="card"><div class="lbl">${lastBackup ? '超過 30 天沒備份了。' : '還沒備份過。'}資料只存在這支手機，建議匯出一份。</div><button class="btn alt" style="margin-top:12px" data-act="backup">匯出備份</button></div>` : ''}
      <div class="week">${week}</div>
      <div class="card list" style="padding:8px 20px">${per(isToday ? '本日' : dayLabel(day), 'day')}${per(isToday ? '本週' : '當週', 'week')}${per(isToday ? '本年' : `${day.slice(0, 4)} 年`, 'year')}</div>
      <div class="day"><span>${wk.from.slice(5).replace('-', '/')} – ${wk.to.slice(5).replace('-', '/')} 這週</span><a href="${href('list', { open: 1, from: m.from, to: m.to })}">⌕ 搜尋</a></div>
      ${txDays(weekTxs) || '<p class="empty">這週還沒有紀錄，按「記一筆」開始</p>'}
      <button class="fab" data-act="add">＋ 記一筆</button>`;
  },
};
actions.homeMonth = d => {
  const m = L.shiftAnchor('month', ui.home.day, +d.n), t = L.today();
  ui.home.day = L.monthStart(t) === m ? t : m;
  render();
};
actions.homeToday = () => { ui.home.day = L.today(); render(); };

// ── 記一筆／編輯 ───────────────────────────────────
const lastCat = kind => {
  const c = cat(state.settings['last_cat_' + kind]);
  return c && !c.hidden ? c.id : null;
};
// 幣別選單：瀏覽器內建的 ISO 4217 代碼表加中文名稱，打代碼或中文（例如「日圓」）都能篩選
let currencyHtml;
const currencyOptions = () => currencyHtml ??= (() => {
  const zh = new Intl.DisplayNames(['zh-Hant'], { type: 'currency' });
  return Intl.supportedValuesOf('currency').filter(c => c !== 'TWD').map(c => `<option value="${c}" label="${esc(zh.of(c))}"></option>`).join('');
})();
// 存檔時把中文名稱（例如「日圓」）換回代碼
function currencyCode(v) {
  v = (v || '').trim();
  if (/^[a-z]{3}$/i.test(v)) return v.toUpperCase();
  const zh = new Intl.DisplayNames(['zh-Hant'], { type: 'currency' });
  return Intl.supportedValuesOf('currency').find(c => zh.of(c) === v) || v;
}
views.entry = {
  enter(p) {
    const t = p.id && byId('transactions', +p.id);
    const acc = liveAccounts()[0]?.id ?? null;
    ui.entry = t
      ? { ...t, cur: String(t.amount), acc: 0, fee: String(byId('transactions', t.fee_id)?.amount || '') }
      : { type: 'expense', cur: '', acc: 0, date: ui.home.day <= L.today() ? ui.home.day : L.today(), note: '',
          account_id: byId('accounts', state.settings.last_account_id)?.archived === false ? state.settings.last_account_id : acc,
          to_account_id: null, category_id: lastCat('expense'), project_id: null, currency: '', original_amount: '', fee: '' };
  },
  render() {
    const e = ui.entry, kind = e.type, total = e.acc + Number(e.cur || 0);
    // 帳戶和分類一樣分兩層：先點類型，下面展開那個類型的帳戶。沒有帳戶的類型不顯示
    const accPicker = (label, field) => {
      const sel = byId('accounts', e[field]), live = liveAccounts(e[field]);
      return `<div class="pager" style="margin:0 4px 6px"><span class="lbl">${label}</span></div>
        <div class="mains">${Object.entries(ACCOUNT_TYPES).filter(([k]) => live.some(a => a.type === k)).map(([k, [name, icon]]) =>
          `<button class="${sel?.type === k ? 'on' : ''}" data-act="pickAccType" data-field="${field}" data-type="${k}"><span>${icon}</span>${name}</button>`).join('')}</div>
        ${sel ? `<div class="subs chips">${live.filter(a => a.type === sel.type).map(a =>
          `<button class="chip ${a.id === sel.id ? 'on' : ''}" data-act="pickAcc" data-field="${field}" data-id="${a.id}">${esc(a.name)}</button>`).join('')}</div>` : '<div style="height:12px"></div>'}`;
    };
    const selMain = mainOf(cat(e.category_id));
    const subs = selMain ? subsOf(selMain.id).filter(c => !c.hidden || c.id === e.category_id) : [];
    const cats = kind === 'transfer' ? '' : `
      <div class="pager" style="margin:0 4px 6px"><span class="lbl">分類</span><a class="lbl" href="${href('categories', { kind })}">✎ 編輯</a></div>
      <div class="mains">${mains(kind).filter(m => !m.hidden || m.id === selMain?.id).map(m =>
        `<button class="${m.id === selMain?.id ? 'on' : ''}" data-act="pickMain" data-id="${m.id}"><span>${esc(m.icon || '📁')}</span>${esc(m.name)}</button>`).join('')}</div>
      ${subs.length ? `<div class="subs chips">${subs.map(c => `<button class="chip ${c.id === e.category_id ? 'on' : ''}" data-act="pickSub" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>` : '<div style="height:12px"></div>'}`;
    const projects = state.projects.filter(p => !p.archived || p.id === e.project_id);
    return `
      ${topBar(e.id ? '編輯' : '記一筆', { left: '✕', right: e.id ? '🗑' : '', rightAct: 'deleteTx' })}
      ${seg('entry.type', [['expense', '支出'], ['income', '收入'], ['transfer', '轉帳']], kind, 'entryType')}
      <div class="amt"><div class="lbl">${e.acc ? `<span class="num">${money(e.acc)} ＋ ${money(Number(e.cur || 0))}</span>` : '金額'}</div>
        <div class="big num ${kind === 'expense' ? 'exp' : kind === 'income' ? 'inc' : ''}">${money(total)}</div></div>
      ${cats}
      ${accPicker(kind === 'transfer' ? '轉出帳戶' : '帳戶', 'account_id')}
      ${kind === 'transfer' ? accPicker('轉入帳戶', 'to_account_id') : ''}
      <div class="card list" style="padding:4px 20px">
        <label class="fld"><span>日期</span><input type="date" data-bind="entry.date" value="${e.date}" required></label>
        ${kind === 'transfer' ? `<label class="fld"><span>手續費</span><input data-bind="entry.fee" value="${esc(e.fee)}" inputmode="numeric" placeholder="0" autocomplete="off"></label>` : ''}
        <label class="fld"><span>備註</span><input data-bind="entry.note" value="${esc(e.note)}" placeholder="選填" autocomplete="off"></label>
        <details ${e.project_id || e.currency || e.original_amount ? 'open' : ''}><summary>其他（專案、外幣）</summary>
          <label class="fld"><span>專案</span><select data-bind="entry.project_id" data-num><option value="">無</option>${projects.map(p => `<option value="${p.id}" ${p.id === e.project_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
          <label class="fld"><span>幣別</span><input data-bind="entry.currency" value="${esc(e.currency)}" placeholder="打 JPY 或 日圓" list="currencies" autocapitalize="characters" autocomplete="off"></label>
          <datalist id="currencies">${currencyOptions()}</datalist>
          <label class="fld"><span>原幣金額</span><input data-bind="entry.original_amount" value="${esc(e.original_amount ?? '')}" inputmode="decimal" autocomplete="off"></label>
          <p class="note">外幣只是記錄，統計一律用台幣金額</p>
        </details>
      </div>
      <div class="keys num"><div>${['1', '2', '3', '⌫', '4', '5', '6', 'save', '7', '8', '9', '00', '0', '＋'].map(k => k === 'save'
        ? '<button class="save" data-act="saveTx">儲存</button>' : `<button data-act="key" data-k="${k}">${k}</button>`).join('')}</div></div>`;
  },
};
actions.key = d => {
  const e = ui.entry;
  if (d.k === '⌫') e.cur = e.cur.slice(0, -1);
  else if (d.k === '＋') { e.acc += Number(e.cur || 0); e.cur = ''; }
  else if ((e.cur + d.k).length <= 9) e.cur = String(Number(e.cur + d.k) || '');
  render();
};
actions.entryType = d => {
  ui.entry.type = d.value;
  ui.entry.category_id = d.value === 'transfer' ? null : lastCat(d.value);
  render();
};
// 選主分類時先帶入它的第一個子分類，少按一下；沒有子分類就記在主分類上
actions.pickMain = d => { ui.entry.category_id = subsOf(+d.id).find(c => !c.hidden)?.id ?? +d.id; render(); };
actions.pickSub = d => { ui.entry.category_id = +d.id; render(); };
// 點類型時先帶入該類型的第一個帳戶，和選主分類的行為一致
actions.pickAccType = d => { ui.entry[d.field] = liveAccounts().find(a => a.type === d.type)?.id ?? null; render(); };
actions.pickAcc = d => { ui.entry[d.field] = +d.id; render(); };
actions.saveTx = async () => {
  const e = ui.entry, amount = e.acc + Number(e.cur || 0), transfer = e.type === 'transfer';
  const err = !amount ? '請輸入金額' : !e.date ? '請選日期' : !e.account_id ? '請選帳戶'
    : transfer && !e.to_account_id ? '請選轉入帳戶' : transfer && e.to_account_id === e.account_id ? '轉出和轉入不能是同一個帳戶'
    : !transfer && !e.category_id ? '請選分類' : '';
  if (err) return toast(err);
  const now = new Date().toISOString();
  const original = parseFloat(e.original_amount);
  const fee = transfer ? Math.round(Number(e.fee) || 0) : 0;
  if (fee < 0) return toast('手續費不能是負數');
  const saved = await db.save('transactions', {
    id: e.id, date: e.date, type: e.type, amount, account_id: e.account_id, fee_id: e.fee_id || null, fee_of: e.fee_of || null,
    to_account_id: transfer ? e.to_account_id : null, category_id: transfer ? null : e.category_id,
    project_id: e.project_id || null, note: (e.note || '').trim(),
    currency: currencyCode(e.currency), original_amount: Number.isFinite(original) ? original : null,
    created_at: e.created_at || now, updated_at: now,
  });
  await saveTransferFee(saved, fee, now);
  await db.setSetting('last_account_id', e.account_id);
  if (!transfer) await db.setSetting('last_cat_' + e.type, e.category_id);
  ui.home.day = e.date;
  back();
};
actions.deleteTx = async () => {
  const e = ui.entry;
  if (!await confirmBox('刪除這筆紀錄？', e.fee_id ? '連同這筆轉帳的手續費一起刪除，刪除後無法復原。' : '刪除後無法復原。', '刪除', 'danger')) return;
  await db.remove('transactions', [e.id, e.fee_id].filter(Boolean));
  // 刪的是某筆轉帳的手續費：把轉帳上的連結拿掉
  const owner = e.fee_of && byId('transactions', e.fee_of);
  if (owner) await db.save('transactions', { ...owner, fee_id: null });
  back();
};

// 轉帳手續費另存成一筆從轉出帳戶扣的支出（分類「手續費」），報表與餘額照一般支出算；
// 轉帳記 fee_id、手續費記 fee_of 互相連結。手續費改 0 或轉帳改成收支就刪掉
async function saveTransferFee(t, fee, now) {
  const old = t.fee_id && byId('transactions', t.fee_id);
  if (!fee) {
    if (old) { await db.remove('transactions', old.id); await db.save('transactions', { ...t, fee_id: null }); }
    return;
  }
  const feeCat = state.categories.find(c => c.kind === 'expense' && c.name === '手續費' && !c.hidden) || mains('expense')[0];
  const f = await db.save('transactions', { ...(old || { created_at: now, category_id: feeCat?.id ?? null, note: '轉帳手續費', project_id: null, currency: '', original_amount: null }),
    date: t.date, type: 'expense', amount: fee, account_id: t.account_id, to_account_id: null, fee_of: t.id, updated_at: now });
  if (t.fee_id !== f.id) await db.save('transactions', { ...t, fee_id: f.id });
}

// ── 明細與搜尋 ─────────────────────────────────────
// 參數：month（明細分頁）或 from/to/q/account/cat/project/type/min/max（搜尋、各頁點進來的明細）
const FILTER_KEYS = ['from', 'to', 'q', 'account', 'cat', 'project', 'type', 'min', 'max'];
function filterTxs(p) {
  const catIds = p.cat ? new Set([+p.cat, ...subsOf(+p.cat).map(c => c.id)]) : null;
  const q = (p.q || '').trim().toLowerCase();
  return state.transactions.filter(t =>
    L.inRange(t, p.from, p.to)
    && (!p.account || t.account_id === +p.account || t.to_account_id === +p.account)
    && (!catIds || catIds.has(t.category_id))
    && (!p.project || (p.project === 'none' ? !t.project_id : t.project_id === +p.project))
    && (!p.type || t.type === p.type)
    && (!p.min || t.amount >= +p.min) && (!p.max || t.amount <= +p.max)
    && (!q || (t.note || '').toLowerCase().includes(q) || (cat(t.category_id)?.name || '').toLowerCase().includes(q)
      || (mainOf(cat(t.category_id))?.name || '').toLowerCase().includes(q)
      || (t.type === 'transfer' && `轉帳 ${accName(t.account_id)} ${accName(t.to_account_id)}`.toLowerCase().includes(q))));
}
// 搜尋結果頁：從首頁搜尋、帳戶、報表、專案點進來，不在底部導覽
views.list = {
  enter() { ui.list = { month: ui.list?.month || L.monthStart(L.today()), limit: 300 }; },
  render(p) {
    const searching = FILTER_KEYS.some(k => p[k]);
    const f = searching ? p : { ...L.periodRange('month', ui.list.month) };
    const accId = +p.account || 0, txs = filterTxs(f).sort(byDateDesc), s = accFlows(txs, accId) || L.totals(txs);
    const opt = (v, label, cur) => `<option value="${v}" ${String(v) === String(cur ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
    const catOpts = ['expense', 'income'].map(k => mains(k).map(m => opt(m.id, m.name, p.cat) + subsOf(m.id).map(c => opt(c.id, '　' + c.name, p.cat)).join('')).join('')).join('');
    const acc = p.account && byId('accounts', +p.account);
    const title = acc ? acc.name : p.title || (searching ? '搜尋結果' : '明細');
    return `
      ${searching ? topBar(title) : `<div class="top"><button class="ibtn" data-act="listMonth" data-n="-1" aria-label="上個月">‹</button><h1>${monthLabel(ui.list.month)}</h1><button class="ibtn" data-act="listMonth" data-n="1" aria-label="下個月">›</button></div>`}
      <search><form class="card list" data-act="search" style="padding:4px 20px"><details ${p.open ? 'open' : ''}><summary>⌕ 搜尋與篩選</summary>
        <label class="fld"><span>關鍵字</span><input type="search" name="q" value="${esc(p.q)}" placeholder="備註或分類" autocomplete="off" enterkeyhint="search"></label>
        <label class="fld"><span>開始</span><input type="date" name="from" value="${esc(p.from)}"></label>
        <label class="fld"><span>結束</span><input type="date" name="to" value="${esc(p.to)}"></label>
        <label class="fld"><span>類型</span><select name="type">${opt('', '全部', p.type)}${opt('expense', '支出', p.type)}${opt('income', '收入', p.type)}${opt('transfer', '轉帳', p.type)}</select></label>
        <label class="fld"><span>帳戶</span><select name="account">${opt('', '全部', p.account)}${bySort(state.accounts).map(a => opt(a.id, a.name, p.account)).join('')}</select></label>
        <label class="fld"><span>分類</span><select name="cat">${opt('', '全部', p.cat)}${catOpts}</select></label>
        <label class="fld"><span>專案</span><select name="project">${opt('', '全部', p.project)}${opt('none', '無特別專案', p.project)}${state.projects.map(x => opt(x.id, x.name, p.project)).join('')}</select></label>
        <label class="fld"><span>金額下限</span><input name="min" inputmode="numeric" value="${esc(p.min)}"></label>
        <label class="fld"><span>金額上限</span><input name="max" inputmode="numeric" value="${esc(p.max)}"></label>
        <div style="padding:12px 0"><button class="btn">搜尋</button></div>
      </details></form></search>
      <div class="card" style="padding:14px 20px"><div class="lbl">共 <span class="num">${txs.length.toLocaleString()}</span> 筆</div>
        <div class="split" style="margin-top:8px"><div><div class="lbl">支出</div><div class="v exp num">${money(s.expense)}</div></div>
        <div><div class="lbl">收入</div><div class="v inc num">${money(s.income)}</div></div></div></div>
      ${txDays(txs.slice(0, ui.list.limit), accId) || '<p class="empty">沒有符合的紀錄</p>'}
      ${txs.length > ui.list.limit ? `<button class="btn alt" data-act="listMore">顯示更多（還有 ${(txs.length - ui.list.limit).toLocaleString()} 筆）</button>` : ''}
      <button class="fab" data-act="add">＋ 記一筆</button>`;
  },
};
actions.listMonth = d => { ui.list.month = L.shiftAnchor('month', ui.list.month, +d.n); render(); };
actions.listMore = () => { ui.list.limit += 300; render(); };
actions.search = values => go('list', { ...values, open: FILTER_KEYS.some(k => values[k]) ? 1 : '' });

// 從帳戶看的收入（含轉入）與支出（含轉出）；沒指定帳戶回傳 null
function accFlows(txs, id) {
  if (!id) return null;
  let income = 0, expense = 0;
  for (const t of txs) { const v = L.flow(t, id); v > 0 ? (income += v) : (expense -= v); }
  return { income, expense, net: income - expense };
}

// ── 帳戶頁（仿 CWMoney）：餘額、當期進出與期初期末、可切上一期／下一期的期間、期間內的明細 ──
// 期間偏好每個帳戶各自記在 localStorage.accountRanges（這台裝置、不進備份）：
// {day} 是每月 day 號起的週期，依今天推算當期；{from,to} 是固定日期。沒設過就是整月
const loadRanges = () => { try { return JSON.parse(localStorage.accountRanges) || {}; } catch { return {}; } };
function savedRange(id) {
  const r = loadRanges()[id];
  return r?.from && r?.to ? { from: r.from, to: r.to } : { day: r?.day || 1, ...L.cycleRange(r?.day || 1, L.today()) };
}
views.account = {
  nav: 'accounts',
  enter(p) { ui.acct = { range: savedRange(+p.id), limit: 300 }; },
  render(p) {
    const id = +p.id, a = byId('accounts', id);
    if (!a) return `${topBar('帳戶')}<p class="empty">找不到這個帳戶</p>`;
    const all = state.transactions.filter(t => t.account_id === id || t.to_account_id === id);
    const bal = (a.initial_balance || 0) + accFlows(all, id).net;
    const R = ui.acct.range, txs = all.filter(t => L.inRange(t, R.from, R.to)).sort(byDateDesc);
    const period = accFlows(txs, id), net = period.net;
    // 期初＝初始資產＋期間開始前的所有進出；期末＝期初＋本期結餘
    const startBal = (a.initial_balance || 0) + all.reduce((v, t) => t.date < R.from ? v + L.flow(t, id) : v, 0), endBal = startBal + net;
    return `${topBar(a.name, { right: '✎', rightAct: 'editAccount' })}
      <div class="card"><div class="lbl">帳戶餘額</div><div class="big num ${bal < 0 ? 'exp' : ''}">${money(bal)}</div>
        <div class="split"><div><div class="lbl">本期收入</div><div class="v inc num">${money(period.income)}</div></div>
        <div><div class="lbl">本期支出</div><div class="v exp num">${money(period.expense)}</div></div></div>
        <div class="split"><div><div class="lbl">期初餘額</div><div class="v num ${startBal < 0 ? 'exp' : ''}">${money(startBal)}</div></div>
        <div><div class="lbl">期末餘額</div><div class="v num ${endBal < 0 ? 'exp' : ''}">${money(endBal)}</div></div></div>
        <p class="note" style="margin-top:8px">收支與期初期末都依下方期間、含轉入轉出；帳戶餘額是到目前為止全部（含初始資產 ${money(a.initial_balance || 0)}）</p></div>
      <div class="pager"><button class="ibtn" data-act="acctShift" data-n="-1" aria-label="上一期">‹</button>
        <button data-act="acctPeriod" aria-label="設定期間"><b class="num">${R.from.replaceAll('-', '/')} – ${R.to.replaceAll('-', '/')}</b></button>
        <button class="ibtn" data-act="acctShift" data-n="1" aria-label="下一期">›</button></div>
      <div class="day"><span>項目：<span class="num">${txs.length.toLocaleString()}</span> 筆</span><span>結餘：${signed(net)}</span></div>
      <a class="btn alt" style="margin-bottom:12px" href="${href('list', { account: id, from: R.from, to: R.to, open: 1 })}">⌕ 在這個帳戶裡搜尋</a>
      ${txDays(txs.slice(0, ui.acct.limit), id) || '<p class="empty">這段期間沒有紀錄</p>'}
      ${txs.length > ui.acct.limit ? `<button class="btn alt" data-act="acctMore">顯示更多（還有 ${(txs.length - ui.acct.limit).toLocaleString()} 筆）</button>` : ''}
      <button class="fab" data-act="add">＋ 記一筆</button>`;
  },
};
actions.acctShift = d => { ui.acct.range = L.shiftRange(ui.acct.range, +d.n); render(); };
actions.acctMore = () => { ui.acct.limit += 300; render(); };
// 點期間設定：每月 N 號起的週期（之後每次進來依今天推算當期），或固定日期；設定會記住
actions.acctPeriod = async () => {
  const R = ui.acct.range, id = route.params.id;
  const r = await ask({ title: '期間', text: '選每月週期，之後每次進來會自動換成當期；要固定日期就選「自訂」並填下面兩格。', fields: [
    { name: 'day', label: '期間', type: 'select', value: R.day || '', options: [['', '自訂（用下面日期）'],
      ...Array.from({ length: 31 }, (_, i) => [i + 1, i ? `每月 ${i + 1} 號到次月 ${i} 號` : '每月 1 號到月底'])] },
    { name: 'from', label: '開始', type: 'date', value: R.from }, { name: 'to', label: '結束', type: 'date', value: R.to }] });
  if (!r) return;
  const v = r.values, editedDates = v.from !== R.from || v.to !== R.to;
  // 週期沒換卻改了日期，視為改用自訂日期
  const day = v.day && !(String(R.day || '') === v.day && editedDates) ? +v.day : 0;
  if (!day && !(v.from && v.to && v.from <= v.to)) return toast('開始和結束日期要填，且開始不能晚於結束');
  ui.acct.range = day ? { day, ...L.cycleRange(day, L.today()) } : { from: v.from, to: v.to };
  try { localStorage.accountRanges = JSON.stringify({ ...loadRanges(), [id]: day ? { day } : { from: v.from, to: v.to } }); } catch {}
  render();
};

// ── 事件委派 ───────────────────────────────────────
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'FORM' || el.closest('dialog')) return;
  actions[el.dataset.act]?.(el.dataset, el);
});
document.addEventListener('submit', e => {
  const form = e.target.closest('form[data-act]');
  if (!form) return;
  e.preventDefault();
  actions[form.dataset.act](Object.fromEntries(new FormData(form)));
});
const onBind = e => {
  const el = e.target.closest?.('[data-bind]');
  if (!el) return;
  const v = el.type === 'checkbox' ? el.checked : el.value;
  setPath(el.dataset.bind, el.dataset.num != null ? (v === '' ? null : Number(v)) : v);
  if (e.type === 'change' && el.dataset.re != null) render();
};
document.addEventListener('input', onBind);
document.addEventListener('change', onBind);
window.addEventListener('hashchange', render);

// ── 版本與新版提示 ─────────────────────────────────
// sw.js 換版號時會在背景下載新版並接手；這頁還是舊程式，所以跳提示讓使用者自己按重新載入
ui.sw = { version: '', ready: false, reg: null };
const hasPopover = Object.hasOwn(HTMLElement.prototype, 'popover');
function showUpdate() {
  // 對話框開著時先不跳，關掉後再跳，免得被蓋住沒看到
  const open = document.querySelector('dialog[open]');
  if (open) return open.addEventListener('close', showUpdate, { once: true });
  const el = $('#update');
  el.hidden = false;
  if (hasPopover) { el.setAttribute('popover', 'manual'); el.showPopover(); }
  const msg = '已有新版本，可重新載入。有可用的操作';
  document.ariaNotify ? document.ariaNotify(msg) : ($('#announce').textContent = msg);
}
actions.closeUpdate = () => {
  const el = $('#update');
  if (hasPopover && el.matches(':popover-open')) el.hidePopover();
  el.hidden = true;
  $('#announce').textContent = '';
};
actions.reloadApp = () => location.reload();
actions.checkUpdate = async () => {
  const reg = ui.sw.reg;
  if (ui.sw.ready) return location.reload();
  if (!reg) return toast('這裡沒有啟用離線快取，重新整理就是最新版');
  toast('檢查中…');
  try { await reg.update(); } catch { return toast('檢查失敗，請確認網路連線'); }
  toast(reg.installing || reg.waiting ? '正在下載新版，好了會跳出提示' : '已是最新版本');
};
function setupUpdates() {
  // localStorage.noSW 是開發用開關，避免電腦上改檔後被快取擋住
  if (!('serviceWorker' in navigator && isSecureContext && !localStorage.noSW)) return;
  const sw = navigator.serviceWorker;
  let controlled = !!sw.controller;
  sw.addEventListener('message', e => {
    if (!e.data?.version) return;
    ui.sw.version = e.data.version;
    if (route.name === 'settings') render();
  });
  sw.addEventListener('controllerchange', () => {
    // 第一次安裝：這頁就是從網路載入的最新版，只要補問版號
    if (!controlled) { controlled = true; return sw.controller?.postMessage('version'); }
    ui.sw.ready = true;
    showUpdate();
    if (route.name === 'settings') render();
  });
  sw.controller?.postMessage('version');
  sw.register('sw.js').then(reg => {
    ui.sw.reg = reg;
    // App 一直開著不關時，切回來就檢查一次有沒有新版
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}

// ── 啟動 ───────────────────────────────────────────
try {
  applyTheme();
  await db.open();
  navigator.storage?.persist?.();
  // localStorage.noSW 是開發用開關，避免電腦上改檔後被快取擋住
  setupUpdates();
  render();
  // 網頁不能在背景跑，所以「定期」是開 App 時到期就下載一份；離開手機靠手機本身的雲端同步
  const every = state.settings.auto_backup_days, last = state.settings.last_backup_at;
  if (every && state.transactions.length && (!last || Date.now() - new Date(last) > every * 864e5)) actions.backup();
} catch (err) {
  $('#app').innerHTML = `<p class="empty">無法開啟資料庫：${esc(err?.message || err)}</p>`;
  throw err;
}
