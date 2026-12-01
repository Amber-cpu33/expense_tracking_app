// 匯入信用卡帳單 PDF：選檔 →（輸入密碼）→ 預覽、選帳戶與分類 → 寫入
import * as db from './db.js';
import { state } from './db.js';
import { parseStatement, isDuplicate, guessCategory } from './card-statement.js';
import { views, actions, ui, render, esc, money, go, topBar, byId, mains, subsOf, liveAccounts, ask, confirmBox, toast } from './ui.js';

// PDF 在手機上解析，檔案與密碼都不離開這台裝置；密碼不儲存
async function readItems(file) {
  const pdfjs = await import('../vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const data = new Uint8Array(await file.arrayBuffer());
  for (let password, wrong = false; ;) {
    try {
      // pdf.js 會把傳進去的緩衝區轉移給 worker，重試密碼時要用新的一份
      const pdf = await pdfjs.getDocument({ data: data.slice(), password }).promise, items = [];
      for (let n = 1; n <= pdf.numPages; n++)
        for (const it of (await (await pdf.getPage(n)).getTextContent()).items) items.push({ page: n, x: it.transform[4], y: it.transform[5], s: it.str });
      return items;
    } catch (err) {
      if (err?.name !== 'PasswordException') throw err;
      const r = await ask({ title: 'PDF 密碼', text: wrong ? '密碼不對，再試一次。' : '這份帳單有密碼保護。密碼只用來在這台裝置上開啟檔案，不會儲存。',
        fields: [{ name: 'p', label: '密碼', type: 'password', required: true }], buttons: [{ id: 'ok', label: '開啟' }] });
      if (!r) return null;
      password = r.values.p; wrong = true;
    }
  }
}

const sign = r => (r.amount > 0 ? 'expense' : 'income');
// 分類預填，都只是建議，每筆可改：
// 1. 以前匯入過同一個店名的消費，沿用最近一次的分類（改過一次，下次就記得）。
//    店名存在 merchant 欄位，備註讓使用者自由改寫，兩者互不影響
// 2. 一般消費用關鍵字猜；手續費、回饋、退貨依列的種類
// 3. 都沒有就放其他支出
const DEFAULT_CAT = { fee: '手續費', rebate: '回饋金', refund: '退款', spend: '其他支出' };
const named = (kind, name) => name && state.categories.find(c => c.kind === kind && c.name === name && !c.hidden);
function defaultCat(r) {
  const kind = sign(r);
  const past = r.kind === 'spend' && state.transactions.findLast(t => t.type === kind && t.merchant === r.desc && byId('categories', t.category_id));
  return (past ? past.category_id : (named(kind, r.kind === 'spend' && guessCategory(r.desc)) || named(kind, DEFAULT_CAT[r.kind]) || mains(kind)[0])?.id) ?? '';
}
const accountOf = ci => +ui.stmt.acct[ci] || 0;
const picked = (r, i) => ui.stmt.on[i] ?? !isDuplicate(r, accountOf(ui.stmt.cards.indexOf(r.card)), state.transactions);

views.statement = {
  render() {
    const s = ui.stmt;
    if (!s) return `${topBar('匯入信用卡帳單')}
      <div class="card"><p class="lbl">選擇銀行寄來的電子帳單 PDF（目前支援玉山、台新）。檔案只在這台裝置上讀取，會先顯示預覽，確認後才寫入。</p>
        <label class="btn" style="margin-top:16px">選擇 PDF 檔<input type="file" accept=".pdf,application/pdf" hidden data-file="stmtPick"></label></div>`;
    const { r } = s;
    const options = (kind, sel) => mains(kind).map(m => `<optgroup label="${esc(m.name)}"><option value="${m.id}">${esc(m.name)}（只選主分類）</option>${
      subsOf(m.id).map(c => `<option value="${c.id}">${esc(m.name)}／${esc(c.name)}</option>`).join('')}</optgroup>`).join('').replace(`value="${sel}"`, `value="${sel}" selected`);
    const row = (x, i) => {
      const dup = isDuplicate(x, accountOf(s.cards.indexOf(x.card)), state.transactions);
      return `<div class="row"><label class="pick"><input type="checkbox" data-bind="stmt.on.${i}" ${picked(x, i) ? 'checked' : ''}>
        <span><span class="num mute">${+x.date.slice(5, 7)}/${+x.date.slice(8)}</span>　${esc(x.desc)}${x.currency ? ` <span class="mute num">（原金額 ${esc(x.currency)} ${x.original.toLocaleString()}）</span>` : ''}${dup ? '<br><span class="note">可能已經記過（同帳戶同金額、日期相近）</span>' : ''}</span>
        <b class="num ${x.amount > 0 ? 'exp' : 'inc'}">${x.amount > 0 ? '-' : '+'}${money(Math.abs(x.amount))}</b></label>
        <select data-bind="stmt.cat.${i}">${options(sign(x), s.cat[i])}</select>
        <input type="text" data-bind="stmt.note.${i}" value="${esc(s.note[i])}" placeholder="備註" aria-label="備註" autocomplete="off"></div>`;
    };
    return `${topBar('帳單預覽')}
      <div class="card list" style="padding:8px 20px">
        <div class="per"><span>檔案</span><span>${esc(s.name)}</span></div>
        <div class="per"><span>銀行</span><span>${r.bank}</span></div>
        <div class="per"><span>明細</span><span class="num">${r.rows.length} 筆　合計 ${money(r.sum)}</span></div>
        <div class="per"><span>帳單本期金額</span><span class="num">${r.total == null ? '讀不到' : money(r.total)}</span></div>
      </div>
      ${r.total !== r.sum ? '<div class="card"><div class="lbl exp">明細合計和帳單金額對不上，可能有漏讀的列，請對照帳單檢查。</div></div>' : ''}
      ${s.cards.map((card, ci) => `<div class="day"><span>${esc(card)}</span></div>
        <div class="card list" style="padding:4px 20px"><label class="fld"><span>記到帳戶</span>
          <select data-bind="stmt.acct.${ci}" data-re><option value="">請選擇</option>${liveAccounts().map(a => `<option value="${a.id}" ${a.id === accountOf(ci) ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>
          ${r.rows.some(x => x.card === card && x.kind === 'spend') ? `<label class="fld"><span>消費整批設分類</span><select data-bulk="${ci}"><option value="">請選擇</option>${options('expense', '')}</select></label>` : ''}</div>
        <div class="card list map">${r.rows.map((x, i) => (x.card === card ? row(x, i) : '')).join('')}</div>`).join('')}
      <p class="note" style="margin:0 4px 12px">國外交易服務費照帳單另記一筆。退貨與回饋記成收入。繳卡費不匯入，請自己記轉帳。</p>
      <button class="btn" data-act="stmtRun">匯入勾選的紀錄</button>`;
  },
};

// 整批設分類：只動這張卡的一般消費，手續費、退貨、回饋維持各自的預設；之後仍可逐筆改
document.addEventListener('change', e => {
  const el = e.target.closest?.('[data-bulk]');
  if (!el?.value) return;
  const s = ui.stmt, card = s.cards[+el.dataset.bulk];
  s.r.rows.forEach((x, i) => { if (x.card === card && x.kind === 'spend') s.cat[i] = el.value; });
  render();
});

actions.stmtPick = async file => {
  try {
    const items = await readItems(file);
    if (!items) return;
    const r = parseStatement(items);
    if (!r.rows.length) throw new Error('讀不到消費明細，可能不是玉山或台新的帳單');
    const cards = [...new Set(r.rows.map(x => x.card))], saved = state.settings.statement_accounts || {};
    const credit = liveAccounts().filter(a => a.type === 'credit');
    ui.stmt = { r, name: file.name, cards, on: [], cat: r.rows.map(defaultCat), note: r.rows.map(x => x.desc),
      // 上次這張卡記到哪個帳戶優先；只有一個信用卡帳戶就直接帶入
      acct: cards.map(c => (byId('accounts', saved[`${r.bank}|${c}`]) ? saved[`${r.bank}|${c}`] : credit.length === 1 ? credit[0].id : '')) };
  } catch (err) { toast(err.message || String(err)); }
  render();
};

actions.stmtRun = async () => {
  const s = ui.stmt, rows = s.r.rows.map((x, i) => ({ x, i })).filter(({ x, i }) => picked(x, i));
  if (!rows.length) return toast('沒有勾選任何紀錄');
  if (rows.some(({ x }) => !accountOf(s.cards.indexOf(x.card)))) return toast('還有卡片沒選要記到哪個帳戶');
  if (!await confirmBox('開始匯入？', `會新增 ${rows.length} 筆紀錄。同一份帳單匯入兩次，第二次會被標成可能已經記過。`, '匯入')) return;
  const now = new Date().toISOString();
  await db.saveMany('transactions', rows.map(({ x, i }) => ({
    date: x.date, type: sign(x), amount: Math.abs(x.amount), account_id: accountOf(s.cards.indexOf(x.card)), to_account_id: null,
    category_id: +s.cat[i] || null, project_id: null, note: s.note[i].trim(), merchant: x.desc, currency: x.currency || '', original_amount: x.original ?? null, created_at: now, updated_at: now,
  })));
  await db.setSetting('statement_accounts', { ...(state.settings.statement_accounts || {}), ...Object.fromEntries(s.cards.map((c, ci) => [`${s.r.bank}|${c}`, accountOf(ci)])) });
  ui.stmt = null;
  toast(`已匯入 ${rows.length} 筆`);
  go('home');
};
