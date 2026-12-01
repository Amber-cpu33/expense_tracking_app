// 編輯分類、帳戶、專案、設定（備份還原、匯出 CSV）
import * as db from './db.js';
import { state } from './db.js';
import * as L from './ledger.js';
import { views, actions, ui, route, render, esc, money, go, back, href, topBar, seg, cat, mainOf, mains, subsOf, mainId,
  bySort, byId, accName, ask, confirmBox, toast, download } from './ui.js';

// ── 編輯分類 ───────────────────────────────────────
const catIds = c => [c.id, ...subsOf(c.id).map(s => s.id)];
const catCount = c => { const ids = new Set(catIds(c)); return state.transactions.filter(t => ids.has(t.category_id)).length; };

views.categories = {
  enter(p) { ui.cats = { kind: p.kind === 'income' ? 'income' : 'expense', open: {} }; },
  render() {
    const { kind, open } = ui.cats;
    const row = (c, sub) => `<div class="cat ${sub ? 'sub' : ''} ${c.hidden ? 'off' : ''}" ${sub ? `data-drag="${c.id}"` : ''}>
      <span class="drag" aria-label="拖曳排序">≡</span>
      ${sub ? '' : `<span>${esc(c.icon || '📁')}</span>`}
      <button class="g" data-act="editCat" data-id="${c.id}">${esc(c.name)}${c.hidden ? '（已隱藏）' : ''}</button>
      ${sub ? '<span class="e">✎</span>' : `<button class="e" style="padding:8px" data-act="toggleCat" data-id="${c.id}">${subsOf(c.id).length} ${open[c.id] ? '⌄' : '›'}</button>`}</div>`;
    return `
      ${topBar('編輯分類', { right: '＋', rightAct: 'addCat' })}
      ${seg('cats.kind', [['expense', '支出'], ['income', '收入']], kind)}
      <div class="card list">${mains(kind).map(m => `<div class="grp" data-drag="${m.id}">${row(m)}${open[m.id]
        ? `<div>${subsOf(m.id).map(s => row(s, true)).join('')}</div><button class="add" data-act="addCat" data-parent="${m.id}">＋ 新增子分類</button>` : ''}</div>`).join('')}</div>
      <p class="note center">按住 ≡ 拖曳排序・點名稱可改名、隱藏、合併或刪除</p>`;
  },
};
actions.toggleCat = d => { ui.cats.open[d.id] = !ui.cats.open[d.id]; render(); };
// 拖曳排序：按住 ≡ 上下拖，被拖的那一項（主分類連同展開的子分類）只在同層之間換位置，放開才存。
// 分類與帳戶共用，≡ 上的 data-table 指定存到哪張表（帳戶只在同類型那一組裡換）
document.addEventListener('pointerdown', e => {
  const handle = e.target.closest?.('.drag');
  if (!handle) return;
  const item = handle.closest('[data-drag]');
  const sibs = () => [...item.parentElement.children].filter(el => el.matches('[data-drag]'));
  e.preventDefault();
  item.classList.add('dragging');
  const move = ev => {
    const over = sibs().find(el => { const r = el.getBoundingClientRect(); return el !== item && ev.clientY >= r.top && ev.clientY <= r.bottom; });
    if (!over) return;
    const r = over.getBoundingClientRect();
    over[ev.clientY > r.top + r.height / 2 ? 'after' : 'before'](item);
  };
  const drop = async () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', drop);
    document.removeEventListener('pointercancel', drop);
    const table = handle.dataset.table || 'categories';
    const ordered = sibs().map((el, i) => ({ ...byId(table, +el.dataset.drag), sort: i }));
    await db.saveMany(table, ordered);
    render();
  };
  // 掛在 document：被拖的節點在 DOM 裡換位置時，瀏覽器會放掉它身上的 pointer capture
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', drop);
  document.addEventListener('pointercancel', drop);
});
actions.addCat = async d => {
  const parent = d.parent ? +d.parent : null;
  const r = await ask({ title: parent ? `新增「${cat(parent).name}」的子分類` : '新增主分類',
    fields: [{ name: 'name', label: '名稱', required: true }, ...(parent ? [] : [{ name: 'icon', label: '圖示（表情符號）', value: '📁' }])] });
  if (!r) return;
  const sibs = parent ? subsOf(parent) : mains(ui.cats.kind);
  await db.save('categories', { kind: ui.cats.kind, parent_id: parent, name: r.values.name, icon: r.values.icon || '', sort: sibs.length, hidden: false });
  if (parent) ui.cats.open[parent] = true;
  render();
};
actions.editCat = async d => {
  const c = cat(+d.id), n = catCount(c);
  const r = await ask({
    title: '編輯分類', text: n ? `有 ${n.toLocaleString()} 筆紀錄使用這個分類，不能直接刪除，只能隱藏或合併。` : '',
    fields: [{ name: 'name', label: '名稱', value: c.name, required: true }, ...(c.parent_id ? [] : [{ name: 'icon', label: '圖示（表情符號）', value: c.icon }])],
    buttons: [{ id: 'ok', label: '儲存' }, { id: 'hide', label: c.hidden ? '取消隱藏' : '隱藏（舊紀錄保留，選單不再出現）', cls: 'alt', novalidate: true },
      { id: 'merge', label: '合併到其他分類…', cls: 'alt', novalidate: true }, ...(n ? [] : [{ id: 'del', label: '刪除', cls: 'danger', novalidate: true }])],
  });
  if (!r) return;
  if (r.button === 'ok') await db.save('categories', { ...c, name: r.values.name, icon: c.parent_id ? '' : r.values.icon });
  if (r.button === 'hide') await db.save('categories', { ...c, hidden: !c.hidden });
  if (r.button === 'del') await db.remove('categories', catIds(c));
  if (r.button === 'merge') await mergeCat(c, n);
  render();
};
async function mergeCat(c, n) {
  const own = new Set(catIds(c));
  const targets = mains(c.kind).flatMap(m => [m, ...subsOf(m.id)]).filter(t => !own.has(t.id))
    .map(t => [t.id, t.parent_id ? `${cat(t.parent_id).name}／${t.name}` : `${t.name}（主分類）`]);
  const subCount = subsOf(c.id).length;
  const r = await ask({ title: `合併「${c.name}」`,
    text: `「${c.name}」${subCount ? `和它的 ${subCount} 個子分類` : ''}共 ${n.toLocaleString()} 筆紀錄會全部改到下面選的分類，然後刪除「${c.name}」。這個動作無法復原。`,
    fields: [{ name: 'to', label: '合併到', type: 'select', options: targets }], buttons: [{ id: 'ok', label: '合併' }] });
  if (!r) return;
  const moved = state.transactions.filter(t => own.has(t.category_id)).map(t => ({ ...t, category_id: +r.values.to }));
  await db.saveMany('transactions', moved);
  await db.remove('categories', [...own]);
  toast(`已合併 ${moved.length.toLocaleString()} 筆`);
}

// ── 帳戶 ───────────────────────────────────────────
export const ACCOUNT_TYPES = { cash: ['現金', '💵'], bank: ['銀行', '🏦'], credit: ['信用卡', '💳'], ticket: ['電子票證', '🎫'] };

views.accounts = {
  nav: 'accounts',
  render() {
    const bal = L.balances(state.accounts, state.transactions), nw = L.netWorth(bal);
    // 帳戶明細的期間：每個帳戶各自記，{day} 是每月 day 號起的週期（依今天推算當期），{from,to} 是固定日期；
    // 沒設過就是整月週期。存在這台裝置，不進備份
    let ranges = {};
    try { ranges = JSON.parse(localStorage.accountRanges) || {}; } catch {}
    const link = a => {
      const r = ranges[a.id] || { day: 1 };
      return href('list', { account: a.id, cycle: r.day, ...(r.day ? L.cycleRange(r.day, L.today()) : r) });
    };
    const row = a => `<div class="tx" data-drag="${a.id}"><span class="drag" data-table="accounts" aria-label="拖曳排序">≡</span><a class="tx"style="flex:1;min-width:0;padding:0" href="${link(a)}"><div class="ico">${ACCOUNT_TYPES[a.type]?.[1] || '🏦'}</div>
      <div class="t"><div>${esc(a.name)}</div><div>初始資產 ${money(a.initial_balance || 0)}</div></div>
      <div class="a num ${bal.get(a.id) < 0 ? 'exp' : ''}">${money(bal.get(a.id))}</div></a>
      <button class="ibtn" style="background:var(--page)" data-act="editAccount" data-id="${a.id}" aria-label="編輯 ${esc(a.name)}">✎</button></div>`;
    const group = (title, list) => !list.length ? '' : `<div class="day"><span>${title}</span><span class="num">${money(list.reduce((s, a) => s + bal.get(a.id), 0))}</span></div>
      <div class="card list">${list.map(row).join('')}</div>`;
    const live = bySort(state.accounts.filter(a => !a.archived)), archived = bySort(state.accounts.filter(a => a.archived));
    return `
      <div class="top"><span class="ibtn ghost"></span><h1>帳戶</h1><button class="ibtn" data-act="addAccount" aria-label="新增帳戶">＋</button></div>
      <div class="card"><div class="lbl">淨資產</div><div class="big num" style="color:var(--hero)">${money(nw.net)}</div>
        <div class="split"><div><div class="lbl">資產</div><div class="v inc num">${money(nw.assets)}</div></div>
        <div><div class="lbl">負債</div><div class="v exp num">${money(nw.debts)}</div></div></div></div>
      ${Object.entries(ACCOUNT_TYPES).map(([type, [title]]) => group(title, live.filter(a => a.type === type))).join('')}
      ${archived.length ? `<details><summary style="padding:10px 4px">已封存的帳戶（${archived.length}）</summary>${group('已封存', archived)}</details>` : ''}
      <p class="note center">按住 ≡ 拖曳排序・點 ✎ 填初始資產、改名稱與類型・點帳戶看明細</p>`;
  },
};
async function accountDialog(a) {
  const used = a.id && state.transactions.some(t => t.account_id === a.id || t.to_account_id === a.id);
  const r = await ask({ title: a.id ? '編輯帳戶' : '新增帳戶',
    fields: [{ name: 'name', label: '名稱', value: a.name, required: true },
      { name: 'type', label: '類型', type: 'select', value: a.type, options: Object.entries(ACCOUNT_TYPES).map(([k, [t]]) => [k, t]) },
      { name: 'initial_balance', label: '初始資產', type: 'number', value: a.initial_balance || 0 },
      ...(a.id ? [{ name: 'archived', label: '封存（不再出現在選單）', type: 'checkbox', value: a.archived }] : [])],
    buttons: [{ id: 'ok', label: '儲存' }, ...(a.id && !used ? [{ id: 'del', label: '刪除', cls: 'danger', novalidate: true }] : [])] });
  if (!r) return;
  if (r.button === 'del') { await db.remove('accounts', a.id); return route.name === 'list' ? back() : render(); }
  await db.save('accounts', { ...a, name: r.values.name, type: r.values.type, initial_balance: Math.round(Number(r.values.initial_balance) || 0), archived: !!r.values.archived });
  render();
}
actions.addAccount = () => accountDialog({ name: '', type: 'bank', initial_balance: 0, archived: false, sort: state.accounts.length });
actions.editAccount = d => accountDialog(byId('accounts', +(d.id ?? route.params.account)));

// ── 專案 ───────────────────────────────────────────
const projectTxs = id => state.transactions.filter(t => (id ? t.project_id === id : !t.project_id));
views.projects = {
  render() {
    const row = (id, name, archived) => { const s = L.totals(projectTxs(id));
      return `<a class="tx" href="${href('project', { id: id || 'none' })}"><div class="ico">📌</div>
        <div class="t"><div>${esc(name)}${archived ? '（已封存）' : ''}</div><div class="num">支出 ${money(s.expense)}・收入 ${money(s.income)}</div></div><div class="a mute">›</div></a>`; };
    return `${topBar('專案', { right: '＋', rightAct: 'addProject' })}
      <div class="card list">${row(null, '無特別專案')}${state.projects.map(p => row(p.id, p.name, p.archived)).join('')}</div>`;
  },
};
views.project = {
  render(p) {
    const id = p.id === 'none' ? null : +p.id, proj = id && byId('projects', id);
    const txs = projectTxs(id), s = L.totals(txs);
    const rank = L.sumBy(txs.filter(t => t.type === 'expense'), mainId);
    return `${topBar(proj ? proj.name : '無特別專案', proj ? { right: '✎', rightAct: 'editProject' } : {})}
      <div class="card"><div class="lbl">支出</div><div class="big exp num">${money(s.expense)}</div>
        <div class="split"><div><div class="lbl">收入</div><div class="v inc num">${money(s.income)}</div></div>
        <div><div class="lbl">筆數</div><div class="v num">${txs.length.toLocaleString()}</div></div></div></div>
      ${rank.length ? `<div class="card"><div class="lbl">支出分類組成</div>${rankRows(rank, s.expense, r => href('list', { project: p.id, cat: r.key, title: cat(r.key)?.name }))}</div>` : ''}
      <a class="btn alt" href="${href('list', { project: p.id, title: proj ? proj.name : '無特別專案' })}">看全部明細</a>`;
  },
};
// 排名列：色點、名稱、占比條、金額、百分比；整列是連結
export const rankRows = (rows, total, hrefOf, nameOf = r => cat(r.key)?.name ?? '未分類') => rows.map((r, i) =>
  `<a class="rk" href="${hrefOf(r)}"><i style="background:var(--c${i % 11 + 1})"></i><span class="n">${esc(nameOf(r))}</span>
    <span class="p"><b style="width:${total ? r.amount / total * 100 : 0}%"></b></span><span class="m num">${Math.round(r.amount).toLocaleString()}</span>
    <span class="pc num">${total ? (r.amount / total * 100).toFixed(1) : '0.0'}%</span></a>`).join('');

async function projectDialog(p) {
  const used = p.id && state.transactions.some(t => t.project_id === p.id);
  const r = await ask({ title: p.id ? '編輯專案' : '新增專案',
    fields: [{ name: 'name', label: '名稱', value: p.name, required: true }, ...(p.id ? [{ name: 'archived', label: '封存（不再出現在選單）', type: 'checkbox', value: p.archived }] : [])],
    buttons: [{ id: 'ok', label: '儲存' }, ...(p.id && !used ? [{ id: 'del', label: '刪除', cls: 'danger', novalidate: true }] : [])] });
  if (!r) return;
  if (r.button === 'del') { await db.remove('projects', p.id); return back(); }
  await db.save('projects', { ...p, name: r.values.name, archived: !!r.values.archived });
  render();
}
actions.addProject = () => projectDialog({ name: '', archived: false });
actions.editProject = () => projectDialog(byId('projects', +route.params.id));

// ── 設定 ───────────────────────────────────────────
views.settings = {
  nav: 'settings',
  render() {
    const s = state.settings;
    const row = (label, right, attrs) => `<button class="row" ${attrs}><span>${label}</span><span class="e">${right}</span></button>`;
    return `<div class="top"><span class="ibtn ghost"></span><h1>設定</h1><span class="ibtn ghost"></span></div>
      <div class="card list">
        ${row('每月預算', `<span class="num">${s.monthly_budget ? money(s.monthly_budget) : '未設定'}</span> ›`, 'data-act="setBudget"')}
        ${row('編輯分類', '›', 'data-act="go" data-to="categories"')}
        ${row('專案', `${state.projects.length} ›`, 'data-act="go" data-to="projects"')}
      </div>
      <div class="card"><div class="lbl" style="margin-bottom:8px">外觀</div>${seg('', [['', '跟隨系統'], ['light', '淺色'], ['dark', '深色']], localStorage.theme || '', 'setTheme')}</div>
      <div class="day"><span>資料</span></div>
      <div class="card list">
        ${row('匯出備份', s.last_backup_at ? `上次 ${s.last_backup_at.slice(0, 10).replaceAll('-', '/')}` : '還沒備份過', 'data-act="backup"')}
        ${row('分享備份', '存到雲端硬碟等 ›', 'data-act="shareBackup"')}
        ${row('自動備份', s.auto_backup_days ? `每 ${s.auto_backup_days} 天 ›` : '關閉 ›', 'data-act="setAutoBackup"')}
        <label class="row"><span>從備份還原</span><span class="e">選擇檔案 ›</span><input type="file" accept=".json,application/json,.txt,text/plain" hidden data-file="restore"></label>
        ${row('匯入 CWMoney CSV', '›', 'data-act="go" data-to="import"')}
        ${row('匯入信用卡帳單 PDF', '›', 'data-act="go" data-to="statement"')}
        ${row('匯出 CSV', `${state.transactions.length.toLocaleString()} 筆 ›`, 'data-act="exportCsv"')}
      </div>
      <p class="note center">資料只存在這台裝置的瀏覽器裡，不會上傳。<br>清除瀏覽器資料或移除 App 前請先匯出備份。</p>`;
  },
};
// 外觀是這台裝置的偏好，放 localStorage 不進備份；index.html 開頭就套用，避免閃一下
export function applyTheme() {
  document.querySelector('meta[name="color-scheme"]').content = localStorage.theme || 'light dark';
  // 手機狀態列顏色跟著頁面底色走；--page 是 light-dark()，要讀 body 算好的顏色
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
}
actions.setTheme = d => { d.value ? localStorage.theme = d.value : localStorage.removeItem('theme'); applyTheme(); render(); };
window.addEventListener('storage', e => { if (e.key === 'theme') { applyTheme(); render(); } });
actions.setBudget = async () => {
  const r = await ask({ title: '每月預算', text: '填 0 表示不設預算。', fields: [{ name: 'v', label: '金額', type: 'number', value: state.settings.monthly_budget || 0 }] });
  if (!r) return;
  await db.setSetting('monthly_budget', Math.max(0, Math.round(Number(r.values.v) || 0)));
  render();
};
actions.setAutoBackup = async () => {
  const r = await ask({ title: '自動備份', text: '開啟 App 時若超過這個天數沒備份，會自動下載一份備份檔到手機的下載資料夾。請確認手機的雲端同步有包含下載資料夾。填 0 表示關閉。',
    fields: [{ name: 'v', label: '每幾天', type: 'number', value: state.settings.auto_backup_days || 0 }] });
  if (!r) return;
  await db.setSetting('auto_backup_days', Math.max(0, Math.round(Number(r.values.v) || 0)));
  render();
};
const stamp = () => L.today().replaceAll('-', '');
actions.backup = async () => {
  await db.setSetting('last_backup_at', new Date().toISOString());
  download(`bookkeeping-backup-${stamp()}.json`, JSON.stringify(db.exportAll()), 'application/json');
  toast('備份檔已下載，請存到雲端硬碟或其他裝置');
  render();
};
// 分享備份：用 Android 的分享選單直接存到雲端硬碟等。Chrome 只分享特定副檔名，不收 .json 時改用 .txt（內容一樣，還原也收）
actions.shareBackup = async () => {
  const text = JSON.stringify(db.exportAll()), name = `bookkeeping-backup-${stamp()}`;
  const file = [new File([text], `${name}.json`, { type: 'application/json' }), new File([text], `${name}.txt`, { type: 'text/plain' })]
    .find(f => navigator.canShare?.({ files: [f] }));
  if (!file) return toast('這個瀏覽器不能分享檔案，請改用「匯出備份」');
  try {
    await navigator.share({ files: [file], title: '記帳備份' });
    await db.setSetting('last_backup_at', new Date().toISOString());
    toast('備份已分享');
    render();
  } catch (err) { if (err.name !== 'AbortError') toast('分享失敗：' + (err.message || err)); }
};
actions.restore = async file => {
  if (!await confirmBox('從備份還原？', `目前這台裝置上的 ${state.transactions.length.toLocaleString()} 筆紀錄、帳戶、分類與設定會全部換成備份檔「${file.name}」的內容。這個動作無法復原。`, '還原', 'danger')) return;
  try {
    await db.replaceAll(JSON.parse(await file.text()));
    toast(`已還原 ${state.transactions.length.toLocaleString()} 筆紀錄`);
  } catch (err) { toast('還原失敗：' + (err.message || err)); }
  render();
};
const TYPE_LABEL = { expense: '支出', income: '收入', transfer: '轉帳' };
actions.exportCsv = () => {
  const q = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const lines = state.transactions.toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id)).map(t => {
    const c = cat(t.category_id), m = mainOf(c);
    return [t.date.replaceAll('-', '/'), TYPE_LABEL[t.type], m?.name, c?.parent_id ? c.name : '', accName(t.account_id),
      t.to_account_id ? accName(t.to_account_id) : '', byId('projects', t.project_id)?.name, t.amount, t.note, t.currency, t.original_amount].map(q).join(',');
  });
  // 開頭加 BOM，Excel 才會用 UTF-8 開
  download(`bookkeeping-${stamp()}.csv`, '﻿' + ['日期', '類型', '主分類', '子分類', '帳戶', '轉入帳戶', '專案', '金額', '備註', '幣別', '原幣金額'].map(q).join(',') + '\n' + lines.join('\n'), 'text/csv');
};
document.addEventListener('change', e => {
  const el = e.target.closest?.('[data-file]');
  if (el?.files[0]) { actions[el.dataset.file](el.files[0]); el.value = ''; }
});
