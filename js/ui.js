// 各畫面共用：路由、查表、交易列、對話框。畫面模組把自己掛到 views／actions。
import { state } from './db.js';
import * as L from './ledger.js';

export const views = {};    // name -> { render(params), enter?(params), after?(params), nav? }
export const actions = {};  // data-act 名稱 -> fn(dataset, element)
export const ui = {};       // 各畫面的暫存狀態（草稿、目前選的分頁）
export const route = { name: 'home', params: {}, hash: null };

export const $ = (s, el = document) => el.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = L.money;

export const byId = (table, id) => state[table].find(x => x.id === id);
export const cat = id => byId('categories', id);
export const mainOf = c => (c && c.parent_id ? cat(c.parent_id) : c);
export const bySort = arr => arr.toSorted((a, b) => a.sort - b.sort || a.id - b.id);
export const mains = kind => bySort(state.categories.filter(c => c.kind === kind && !c.parent_id));
export const subsOf = id => bySort(state.categories.filter(c => c.parent_id === id));
export const mainId = t => mainOf(cat(t.category_id))?.id ?? 0;
export const catName = id => cat(id)?.name ?? '未分類';
export const accName = id => byId('accounts', id)?.name ?? '（已刪除的帳戶）';
export const liveAccounts = keep => bySort(state.accounts.filter(a => !a.archived || a.id === keep));

const WD = '日一二三四五六';
export const dayLabel = s => `${+s.slice(5, 7)}/${+s.slice(8)}（${WD[L.weekday(s)]}）`;
export const monthLabel = s => `${s.slice(0, 4)} 年 ${+s.slice(5, 7)} 月`;
export const rangeLabel = (mode, from, to) => mode === 'month' ? monthLabel(from) : mode === 'year' ? `${from.slice(0, 4)} 年` : `${from.replaceAll('-', '/')} – ${to.replaceAll('-', '/')}`;

export function href(name, params = {}) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  return `#/${name}${q ? '?' + q : ''}`;
}
export const go = (name, params) => { location.hash = href(name, params); };
export const back = () => (history.length > 1 ? history.back() : go('home'));

const NAV = [['home', '⌂', '首頁'], ['reports', '◔', '報表'], ['accounts', '▤', '帳戶'], ['projects', '⚑', '專案'], ['settings', '⚙', '設定']];

export function render() {
  const hash = location.hash || '#/home';
  const [name, q] = hash.slice(2).split('?');
  const view = views[name] || views.home;
  const entering = hash !== route.hash;
  Object.assign(route, { name: views[name] ? name : 'home', params: Object.fromEntries(new URLSearchParams(q || '')), hash });
  if (entering) view.enter?.(route.params);
  const app = $('#app');
  app.className = view.nav ? '' : 'no-nav';
  app.innerHTML = view.render(route.params) + (view.nav
    ? `<nav class="nav">${NAV.map(([n, i, t]) => `<a href="#/${n}" class="${view.nav === n ? 'on' : ''}" ${view.nav === n ? 'aria-current="page"' : ''}><b aria-hidden="true">${i}</b>${t}</a>`).join('')}</nav>` : '');
  // 單頁 App 換畫面時同步分頁標題，螢幕報讀會念
  document.title = `${$('.top h1', app)?.textContent || '記帳'}｜記帳`;
  if (entering) scrollTo(0, 0);
  view.after?.(route.params);
}

export const topBar = (title, { left = '‹', leftAct = 'back', right = '', rightAct = '' } = {}) =>
  `<div class="top"><button class="ibtn" data-act="${leftAct}" aria-label="返回">${left}</button><h1>${esc(title)}</h1>${right
    ? `<button class="ibtn" data-act="${rightAct}" ${ICON_LABEL[right] ? `aria-label="${ICON_LABEL[right]}"` : ''}>${right}</button>` : '<span class="ibtn ghost"></span>'}</div>`;
const ICON_LABEL = { '✎': '編輯', '🗑': '刪除', '＋': '新增' };

export const seg = (path, options, value, act = 'set') =>
  `<div class="seg">${options.map(([v, label]) => `<button class="${v === value ? 'on' : ''}" aria-pressed="${v === value}" data-act="${act}" data-path="${path}" data-value="${v}">${label}</button>`).join('')}</div>`;

// ── 交易列 ─────────────────────────────────────────
export const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id);

// 帶正負號的金額：正數藍、負數紅
export const signed = v => `<span class="num ${v < 0 ? 'exp' : v > 0 ? 'inc' : ''}">${v > 0 ? '+' : ''}${money(v)}</span>`;

// accId 有給時（帳戶頁）從那個帳戶看：轉入是 +、轉出是 -
export function txRow(t, accId) {
  const c = cat(t.category_id), m = mainOf(c);
  const transfer = t.type === 'transfer';
  const title = transfer ? '轉帳' : c ? c.name : '未分類';
  const where = transfer ? `${accName(t.account_id)} → ${accName(t.to_account_id)}` : accName(t.account_id);
  const amount = accId ? signed(L.flow(t, accId))
    : transfer ? money(t.amount) : (t.type === 'expense' ? '-' : '+') + money(t.amount);
  return `<button class="tx" data-act="edit" data-id="${t.id}"><div class="ico">${transfer ? '⇄' : esc(m?.icon || '📁')}</div>
    <div class="t"><div>${esc(title)}</div><div>${esc(where)}${t.note ? '・' + esc(t.note) : ''}</div></div>
    <div class="a num ${accId || transfer ? '' : t.type === 'expense' ? 'exp' : 'inc'}">${amount}</div></button>`;
}

// 依日分組，每天一張卡片，標題列顯示當日小計（帳戶頁顯示那個帳戶當天的進出合計）
export function txDays(txs, accId) {
  if (!txs.length) return '';
  const days = new Map();
  for (const t of txs) (days.get(t.date) || days.set(t.date, []).get(t.date)).push(t);
  return [...days].map(([d, list]) => {
    const s = L.totals(list);
    const sub = accId ? signed(list.reduce((v, t) => v + L.flow(t, accId), 0))
      : `${s.expense ? `<span class="exp">-${money(s.expense)}</span>` : ''}${s.income ? ` <span class="inc">+${money(s.income)}</span>` : ''}`;
    return `<div class="day"><span>${d.slice(0, 4)}/${dayLabel(d)}</span><span class="num">${sub}</span></div>
      <div class="card list">${list.map(t => txRow(t, accId)).join('')}</div>`;
  }).join('');
}

// ── 對話框 ─────────────────────────────────────────
// fields: [{name, label, type: text|number|select|checkbox, value, options: [[value, label]], required}]
// buttons: [{id, label, cls, novalidate}]；回傳 {button, values}，取消回傳 null
let dialogSeq = 0; // 每個對話框的標題 id 不重複，疊開兩個也不會對錯
export function ask({ title, text = '', fields = [], buttons = [{ id: 'ok', label: '儲存' }] }) {
  const d = document.createElement('dialog'), titleId = `dlg-title-${++dialogSeq}`;
  d.setAttribute('aria-labelledby', titleId);
  // 沒有輸入欄的確認框點外面就關；有輸入欄的不行，免得誤觸丟掉打好的字
  if (!fields.length) d.setAttribute('closedby', 'any');
  const field = f => {
    const a = `name="${f.name}" ${f.required ? 'required' : ''}`;
    const input = f.type === 'select'
      ? `<select ${a}>${f.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(f.value ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : f.type === 'checkbox' ? `<input type="checkbox" ${a} ${f.value ? 'checked' : ''}>`
      : `<input type="${f.type || 'text'}" ${a} value="${esc(f.value ?? '')}" ${f.type === 'number' ? 'inputmode="numeric" step="1"' : 'autocomplete="off"'}>`;
    return `<label class="fld"><span>${esc(f.label)}</span>${input}</label>`;
  };
  // 危險操作（刪除）讓「取消」先拿到焦點，按 Enter 不會直接刪
  const danger = buttons.some(b => b.cls === 'danger');
  d.innerHTML = `<form method="dialog"><h1 id="${titleId}">${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}${fields.map(field).join('')}
    <div style="margin-top:16px">${buttons.map(b => `<button class="btn ${b.cls || ''}" value="${b.id}" ${b.novalidate ? 'formnovalidate' : ''}>${esc(b.label)}</button>`).join('')}
    <button class="btn alt" value="" formnovalidate ${danger ? 'autofocus' : ''}>取消</button></div></form>`;
  document.body.append(d);
  d.showModal();
  return new Promise(resolve => d.addEventListener('close', () => {
    const form = $('form', d), values = {};
    for (const f of fields) values[f.name] = f.type === 'checkbox' ? form.elements[f.name].checked : form.elements[f.name].value.trim();
    d.remove();
    resolve(d.returnValue ? { button: d.returnValue, values } : null);
  }));
}

export const confirmBox = async (title, text, label, cls = '') => !!(await ask({ title, text, buttons: [{ id: 'ok', label, cls }] }));

// 提示訊息共用 index.html 裡常駐的 #toast（role=status）：區塊要先存在，換內容時螢幕報讀才會念
let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; t.textContent = ''; }, 2500);
}

export function download(filename, text, type) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
