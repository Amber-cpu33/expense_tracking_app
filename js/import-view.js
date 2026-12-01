// 匯入 CWMoney CSV：選檔 → 預覽 → 分類對應表 → 確認後寫入
import * as db from './db.js';
import { state } from './db.js';
import { parseCsv, convert, suggestCategory, guessAccountType } from './cwmoney-import.js';
import { views, actions, ui, render, esc, money, go, topBar, cat, mains, subsOf, confirmBox, toast } from './ui.js';
import { ACCOUNT_TYPES } from './manage.js';

const NEW = 'new'; // 對應表的選項：照 CSV 的名稱新增分類

views.import = {
  enter() { ui.imp = { parsed: null, choice: [], accType: [], wipe: false, name: '' }; },
  render() {
    const { parsed: r, choice } = ui.imp;
    if (!r) return `${topBar('匯入 CWMoney CSV')}
      <div class="card"><p class="lbl">在 CWMoney 匯出 CSV 後選那個檔案。會先顯示預覽和分類對應表，確認後才寫入。</p>
        <label class="btn" style="margin-top:16px">選擇 CSV 檔<input type="file" accept=".csv,text/csv" hidden data-file="importPick"></label></div>`;
    const s = r.stats;
    const options = kind => mains(kind).map(m => `<optgroup label="${esc(m.name)}"><option value="${m.id}">${esc(m.name)}（只選主分類）</option>${
      subsOf(m.id).map(c => `<option value="${c.id}">${esc(m.name)}／${esc(c.name)}</option>`).join('')}</optgroup>`).join('');
    const mapRow = (c, i) => `<label class="row"><span>${c.kind === 'expense' ? '支出' : '收入'}　${esc(c.main || '（轉帳未配對）')}${c.sub ? '／' + esc(c.sub) : ''}　<span class="mute num">${c.count.toLocaleString()} 筆</span></span>
      <select data-bind="imp.choice.${i}">${options(c.kind).replace(`value="${choice[i]}"`, `value="${choice[i]}" selected`)}
        ${c.main ? `<option value="${NEW}" ${choice[i] === NEW ? 'selected' : ''}>＋ 新增「${esc(c.main)}${c.sub ? '／' + esc(c.sub) : ''}」</option>` : ''}</select></label>`;
    return `${topBar('匯入預覽')}
      <div class="card list" style="padding:8px 20px">
        <div class="per"><span>檔案</span><span>${esc(ui.imp.name)}</span></div>
        <div class="per"><span>期間</span><span class="num">${s.from.replaceAll('-', '/')} – ${s.to.replaceAll('-', '/')}</span></div>
        <div class="per"><span>CSV 列數</span><span class="num">${s.rows.toLocaleString()}</span></div>
        <div class="per"><span>匯入後筆數</span><span class="num">${s.count.toLocaleString()}</span></div>
        <div class="per"><span>轉帳（已配對合併）</span><span class="num">${s.transfers.toLocaleString()} 組</span></div>
        <div class="per"><span>轉帳配對失敗</span><span class="num">${s.unpaired.length} 列</span></div>
        <div class="per"><span>略過（金額 0 的手續費）</span><span class="num">${s.dropped.toLocaleString()} 列</span></div>
        <div class="per"><span>手續費連到轉帳</span><span class="num">${s.feeLinked.toLocaleString()} 筆</span></div>
        <div class="per"><span>帳戶</span><span>${r.accounts.length} 個</span></div>
        <div class="per"><span>專案</span><span>${r.projects.length} 個</span></div>
      </div>
      ${s.unpaired.length ? `<div class="card"><div class="lbl">配對失敗的轉帳列會當成一般收支匯入：</div>${s.unpaired.slice(0, 20).map(u =>
        `<div class="per"><span class="num">第 ${u.row} 列　${u.date.replaceAll('-', '/')}　${esc(u.account)}</span><span class="num">${money(u.amount)}</span></div>`).join('')}
        ${s.unpaired.length > 20 ? `<p class="note">…還有 ${s.unpaired.length - 20} 列</p>` : ''}</div>` : ''}
      ${s.suspectFees.length ? `<div class="card"><div class="lbl">這些轉帳的手續費和轉帳金額一樣，可能是填錯，匯入後到那筆轉帳改手續費：</div>${s.suspectFees.map(f =>
        `<div class="per"><span class="num">${f.date.replaceAll('-', '/')}　${esc(f.account)}</span><span class="num">${money(f.amount)}</span></div>`).join('')}</div>` : ''}
      <div class="day"><span>帳戶類型（${r.accounts.length} 個）</span></div>
      <div class="card list" style="padding:4px 20px">${r.accounts.map((n, i) => `<label class="fld"><span>${esc(n)}</span>
        <select data-bind="imp.accType.${i}">${Object.entries(ACCOUNT_TYPES).map(([k, [t]]) => `<option value="${k}" ${ui.imp.accType[i] === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}</div>
      <p class="note" style="margin:0 4px 12px">類型是依名稱猜的，請檢查；已經存在的同名帳戶不會被改。名稱含「已註銷」的會設為封存。CSV 沒有初始資產，匯入後請到帳戶頁逐一填入。</p>
      <div class="day"><span>分類對應表（${r.cats.length} 組）</span></div>
      <div class="card list map">${r.cats.map(mapRow).join('')}</div>
      <div class="card list" style="padding:4px 20px"><label class="fld"><span>匯入前清空現有紀錄與帳戶（覆蓋匯入）</span><input type="checkbox" data-bind="imp.wipe" ${ui.imp.wipe ? 'checked' : ''}></label></div>
      <button class="btn" data-act="importRun">匯入 ${s.count.toLocaleString()} 筆</button>`;
  },
};

actions.importPick = async file => {
  try {
    const parsed = convert(parseCsv(await file.text()));
    const saved = state.settings.import_map || {};
    // 上次確認過的對應優先；分類已不存在就重新建議
    const choice = parsed.cats.map(c => String((cat(saved[c.key]) && saved[c.key]) || suggestCategory(c, state.categories) || (c.main ? NEW : mains(c.kind)[0]?.id)));
    const accType = parsed.accounts.map(n => state.accounts.find(a => a.name === n)?.type || guessAccountType(n));
    ui.imp = { parsed, choice, accType, wipe: false, name: file.name };
  } catch (err) { toast(err.message || String(err)); }
  render();
};

actions.importRun = async () => {
  const { parsed: r, choice, accType, wipe } = ui.imp, existing = state.transactions.length;
  const text = wipe ? `會先刪除現有的 ${existing.toLocaleString()} 筆紀錄、所有帳戶（含初始資產）與專案，再匯入 ${r.stats.count.toLocaleString()} 筆。分類與設定會保留。這個動作無法復原，建議先匯出備份。`
    : existing ? `會在現有的 ${existing.toLocaleString()} 筆紀錄之外再加入 ${r.stats.count.toLocaleString()} 筆。同一個檔案匯入兩次會產生重複紀錄。` : `會匯入 ${r.stats.count.toLocaleString()} 筆紀錄。`;
  if (!await confirmBox('開始匯入？', text, '匯入', wipe ? 'danger' : '')) return;
  if (wipe) await db.clearLedger();

  const accountId = new Map(state.accounts.map(a => [a.name, a.id]));
  for (const name of r.accounts.filter(n => !accountId.has(n))) {
    const a = await db.save('accounts', { name, type: accType[r.accounts.indexOf(name)], initial_balance: 0, archived: name.includes('已註銷'), sort: state.accounts.length });
    accountId.set(name, a.id);
  }
  const projectId = new Map(state.projects.map(p => [p.name, p.id]));
  for (const name of r.projects.filter(n => !projectId.has(n))) projectId.set(name, (await db.save('projects', { name, archived: false })).id);

  // 把「新增」的選項落實成分類，並記下這次的對應表
  const findOrAdd = async (kind, parent_id, name) => (state.categories.find(c => c.kind === kind && c.parent_id === parent_id && c.name === name)
    || await db.save('categories', { kind, parent_id, name, icon: parent_id ? '' : '📁', hidden: false, sort: state.categories.filter(c => c.kind === kind && c.parent_id === parent_id).length })).id;
  const map = { ...(state.settings.import_map || {}) }, categoryId = new Map();
  for (const [i, c] of r.cats.entries()) {
    let id = +choice[i];
    if (choice[i] === NEW) {
      const main = await findOrAdd(c.kind, null, c.main);
      id = c.sub ? await findOrAdd(c.kind, main, c.sub) : main;
    }
    categoryId.set(c.key, id);
    map[c.key] = id;
  }
  await db.setSetting('import_map', map);

  const now = new Date().toISOString();
  const records = await db.saveMany('transactions', r.txs.map(t => ({
    date: t.date, type: t.type, amount: t.amount, account_id: accountId.get(t.account),
    to_account_id: t.type === 'transfer' ? accountId.get(t.to_account) : null,
    category_id: t.type === 'transfer' ? null : categoryId.get(`${t.kind}|${t.main}|${t.sub}`),
    project_id: projectId.get(t.project) || null, note: t.note, currency: '', original_amount: t.original_amount,
    created_at: now, updated_at: now,
  })));
  // 轉帳與它的手續費互相連結（轉帳記 fee_id、手續費記 fee_of）
  const rec = new Map(r.txs.map((t, i) => [t, records[i]]));
  const pairs = r.txs.filter(t => t.fee).flatMap(t => {
    const tr = rec.get(t), fee = rec.get(t.fee);
    tr.fee_id = fee.id; fee.fee_of = tr.id;
    return [tr, fee];
  });
  if (pairs.length) await db.saveMany('transactions', pairs);
  toast(`已匯入 ${r.stats.count.toLocaleString()} 筆，請到帳戶頁填初始資產`);
  go('accounts');
};
