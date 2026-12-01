// 五種報表：分類占比、收支長條圖、分類趨勢、同期比較、餘額走勢
import { state } from './db.js';
import * as L from './ledger.js';
import { views, actions, ui, render, $, esc, money, go, href, seg, cat, mains, subsOf, mainId, bySort, rangeLabel } from './ui.js';
import { rankRows } from './manage.js';

const TABS = [['pie', '分類占比'], ['bars', '收支'], ['trend', '分類趨勢'], ['compare', '同期比較'], ['balance', '餘額走勢']];
const KINDS = [['expense', '支出'], ['income', '收入']];
// 顏色變數是 light-dark()，直接讀只拿到原字串；套到元素的 color 上才會算出目前外觀的實際顏色
const css = n => {
  const probe = document.body.appendChild(document.createElement('i'));
  probe.style.color = `var(${n})`;
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
};
const palette = n => [...Array(n)].map((_, i) => css(`--c${i % 11 + 1}`));
let chart, pending; // render() 算好圖表設定放 pending，after() 再畫

function range() {
  const r = ui.rep;
  if (r.tab === 'bars') {
    if (r.gran === 'year') {
      const first = state.transactions.reduce((m, t) => (t.date < m ? t.date : m), L.today());
      return { from: L.yearStart(first), to: L.yearEnd(L.today()), mode: 'all', gran: 'year' };
    }
    const mode = r.gran === 'day' ? 'month' : 'year';
    return { ...L.periodRange(mode, r.anchor), mode, gran: r.gran };
  }
  if (r.mode === 'custom') return { from: r.from, to: r.to >= r.from ? r.to : r.from, mode: 'custom', gran: L.autoGran(r.from, r.to >= r.from ? r.to : r.from) };
  return { ...L.periodRange(r.mode, r.anchor), mode: r.mode, gran: r.mode === 'month' ? 'day' : 'month' };
}
const inRange = (from, to) => state.transactions.filter(t => L.inRange(t, from, to));

function periodBar(R) {
  const r = ui.rep;
  const pager = R.mode === 'all' ? `<div class="pager"><span></span><b>${R.from.slice(0, 4)} – ${R.to.slice(0, 4)} 年</b><span></span></div>`
    : R.mode === 'custom' ? `<div class="card list" style="padding:4px 20px">
        <label class="fld"><span>開始</span><input type="date" data-bind="rep.from" data-re value="${r.from}"></label>
        <label class="fld"><span>結束</span><input type="date" data-bind="rep.to" data-re value="${r.to}"></label></div>`
    : `<div class="pager"><button class="ibtn" data-act="repShift" data-n="-1" aria-label="上一期">‹</button><b>${rangeLabel(R.mode, R.from, R.to)}</b><button class="ibtn" data-act="repShift" data-n="1" aria-label="下一期">›</button></div>`;
  return (r.tab === 'bars' ? seg('rep.gran', [['day', '日'], ['month', '月'], ['year', '年']], r.gran)
    : seg('rep.mode', [['month', '月'], ['year', '年'], ['custom', '自訂']], r.mode)) + pager;
}

const tabs = {
  pie(R, p) {
    const drill = p.drill ? +p.drill : null, kind = ui.rep.kind;
    const txs = inRange(R.from, R.to).filter(t => t.type === kind);
    const rows = drill ? L.sumBy(txs.filter(t => mainId(t) === drill), t => t.category_id) : L.sumBy(txs, mainId);
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const q = { from: R.from, to: R.to };
    pending = { type: 'doughnut', data: { labels: rows.map(r => cat(r.key)?.name ?? '未分類'), datasets: [{ data: rows.map(r => r.amount), backgroundColor: palette(rows.length), borderWidth: 0 }] },
      options: { cutout: '64%', plugins: { legend: { display: false } } } };
    return `<div class="card">${drill ? `<div class="pager"><a class="lbl" href="#/reports">‹ 全部主分類</a><b>${esc(cat(drill)?.name)}</b><span></span></div>` : seg('rep.kind', KINDS, kind)}
      ${rows.length ? `<div class="chart pie"><canvas id="chart"></canvas><div style="position:absolute;inset:0;display:grid;place-content:center;text-align:center;pointer-events:none">
          <span class="lbl">${kind === 'expense' ? '總支出' : '總收入'}</span><span class="num" style="font-size:22px;font-weight:800">${money(total)}</span></div></div>
        ${rankRows(rows, total, r => drill || !subsOf(r.key).length ? href('list', { ...q, cat: r.key, type: kind, title: cat(r.key)?.name }) : href('reports', { drill: r.key }))}`
        : '<p class="empty">這段期間沒有紀錄</p>'}</div>`;
  },
  bars(R) {
    const bs = L.buckets(R.from, R.to, R.gran), today = L.today();
    // 還沒到的日子不畫，結餘線才不會在未來掉到 0
    const sums = bs.map(b => (b.from > today ? {} : L.totals(inRange(b.from, b.to))));
    const all = L.totals(inRange(R.from, R.to));
    pending = { data: { labels: bs.map(b => b.label), datasets: [
        { type: 'line', label: '結餘', data: sums.map(s => s.net), borderColor: css('--ink'), backgroundColor: css('--ink'), borderWidth: 2, pointRadius: 0, tension: .3 },
        { type: 'bar', label: '收入', data: sums.map(s => s.income), backgroundColor: css('--income'), borderRadius: 3 },
        { type: 'bar', label: '支出', data: sums.map(s => s.expense), backgroundColor: css('--expense'), borderRadius: 3 }] },
      onPick: i => go('list', { from: bs[i].from, to: bs[i].to, title: R.gran === 'day' ? bs[i].from.replaceAll('-', '/') : R.gran === 'month' ? `${bs[i].from.slice(0, 4)} 年 ${bs[i].label}` : `${bs[i].label} 年` }) };
    return `<div class="card"><div class="chart"><canvas id="chart"></canvas></div>
      <div class="split three"><div><div class="lbl">收入</div><div class="v inc num">${money(all.income)}</div></div>
        <div><div class="lbl">支出</div><div class="v exp num">${money(all.expense)}</div></div>
        <div><div class="lbl">結餘</div><div class="v num">${money(all.net)}</div></div></div>
      <p class="note center">點長條看那一${{ day: '天', month: '個月', year: '年' }[R.gran]}的明細</p></div>`;
  },
  trend(R) {
    const c = cat(ui.rep.trendCat) || mains('expense')[0];
    if (!c) return '<p class="empty">還沒有分類</p>';
    const ids = new Set([c.id, ...subsOf(c.id).map(s => s.id)]);
    const bs = L.buckets(R.from, R.to, R.gran);
    const vals = bs.map(b => inRange(b.from, b.to).filter(t => ids.has(t.category_id)).reduce((s, t) => s + t.amount, 0));
    const total = vals.reduce((a, b) => a + b, 0);
    const opts = KINDS.map(([k, label]) => `<optgroup label="${label}">${mains(k).map(m => [m, ...subsOf(m.id)].map(x =>
      `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${x.parent_id ? '　' : ''}${esc(x.name)}</option>`).join('')).join('')}</optgroup>`).join('');
    pending = { type: 'bar', data: { labels: bs.map(b => b.label), datasets: [{ label: c.name, data: vals, backgroundColor: css(c.kind === 'expense' ? '--expense' : '--income'), borderRadius: 3 }] },
      options: { plugins: { legend: { display: false } } },
      onPick: i => go('list', { from: bs[i].from, to: bs[i].to, cat: c.id, title: c.name }) };
    return `<div class="card"><label class="fld"><span>分類</span><select data-bind="rep.trendCat" data-num data-re>${opts}</select></label>
      <div class="chart"><canvas id="chart"></canvas></div>
      <div class="split"><div><div class="lbl">合計</div><div class="v num">${money(total)}</div></div>
        <div><div class="lbl">每${{ day: '日', month: '月', year: '年' }[R.gran]}平均</div><div class="v num">${money(total / (bs.length || 1))}</div></div></div></div>`;
  },
  compare(R) {
    // 月、年固定比去年同期；自訂時比較期間也讓使用者自己選，沒填就先帶去年同期
    const kind = ui.rep.kind, custom = R.mode === 'custom', name = custom ? '比較期間' : '去年同期';
    const pf = (custom && ui.rep.cfrom) || L.addMonths(R.from, -12), pt0 = (custom && ui.rep.cto) || L.addMonths(R.to, -12), pt = pt0 >= pf ? pt0 : pf;
    const sum = (from, to) => new Map(L.sumBy(inRange(from, to).filter(t => t.type === kind), mainId).map(r => [r.key, r.amount]));
    const cur = sum(R.from, R.to), prev = sum(pf, pt);
    const rows = [...new Set([...cur.keys(), ...prev.keys()])].map(k => ({ k, cur: cur.get(k) || 0, prev: prev.get(k) || 0 }))
      .sort((a, b) => Math.abs(b.cur - b.prev) - Math.abs(a.cur - a.prev));
    const tc = rows.reduce((s, r) => s + r.cur, 0), tp = rows.reduce((s, r) => s + r.prev, 0);
    const delta = (c, p) => { const d = c - p; return `<td class="num ${d > 0 === (kind === 'expense') && d ? 'exp' : d ? 'inc' : ''}">${d > 0 ? '+' : ''}${Math.round(d).toLocaleString()}${p ? `<br><span class="mute">${d > 0 ? '+' : ''}${(d / p * 100).toFixed(0)}%</span>` : ''}</td>`; };
    pending = null;
    return `${custom ? `<div class="card list" style="padding:4px 20px">
        <label class="fld"><span>比較開始</span><input type="date" data-bind="rep.cfrom" data-re value="${pf}"></label>
        <label class="fld"><span>比較結束</span><input type="date" data-bind="rep.cto" data-re value="${pt}"></label></div>` : ''}
      <div class="card">${seg('rep.kind', KINDS, kind)}
      ${rows.length ? `<table><tr><th>分類</th><th>本期</th><th>${name}</th><th>增減</th></tr>
        ${rows.map(r => `<tr><td><a href="${href('list', { from: R.from, to: R.to, cat: r.k, type: kind, title: cat(r.k)?.name })}">${esc(cat(r.k)?.name ?? '未分類')}</a></td>
          <td class="num">${Math.round(r.cur).toLocaleString()}</td><td class="num">${Math.round(r.prev).toLocaleString()}</td>${delta(r.cur, r.prev)}</tr>`).join('')}
        <tr style="font-weight:700"><td>合計</td><td class="num">${Math.round(tc).toLocaleString()}</td><td class="num">${Math.round(tp).toLocaleString()}</td>${delta(tc, tp)}</tr></table>
        <p class="note center">${name}：${pf.replaceAll('-', '/')} – ${pt.replaceAll('-', '/')}，依增減金額排序</p>` : `<p class="empty">這段期間和${name}都沒有紀錄</p>`}</div>`;
  },
  balance(R) {
    const target = ui.rep.target, today = L.today();
    const bs = L.buckets(R.from, R.to, R.gran).filter(b => b.from <= today);
    const valueAt = d => {
      const bal = L.balances(state.accounts, state.transactions, d);
      if (target === 'net' || target === 'assets') return L.netWorth(bal)[target];
      return bal.get(+target) ?? 0;
    };
    const vals = bs.map(b => valueAt(b.to));
    const color = css('--primary');
    pending = { type: 'line', data: { labels: bs.map(b => b.label), datasets: [{ data: vals, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: bs.length > 40 ? 0 : 2, tension: .2 }] },
      options: { plugins: { legend: { display: false } } } };
    const opt = (v, label) => `<option value="${v}" ${String(v) === String(target) ? 'selected' : ''}>${esc(label)}</option>`;
    return `<div class="card"><label class="fld"><span>對象</span><select data-bind="rep.target" data-re>${opt('net', '淨資產')}${opt('assets', '總資產')}${bySort(state.accounts).map(a => opt(a.id, a.name)).join('')}</select></label>
      ${bs.length ? `<div class="chart"><canvas id="chart"></canvas></div>
      <div class="split"><div><div class="lbl">期末（${bs.at(-1).to > today ? '今天' : bs.at(-1).to.replaceAll('-', '/')}）</div><div class="v num">${money(vals.at(-1))}</div></div>
        <div><div class="lbl">期間變化</div><div class="v num">${money(vals.at(-1) - valueAt(L.addDays(bs[0].from, -1)))}</div></div></div>` : '<p class="empty">這段期間還沒到</p>'}</div>`;
  },
};

views.reports = {
  nav: 'reports',
  enter() {
    const t = L.today();
    ui.rep ??= { tab: 'pie', mode: 'month', anchor: t, from: L.monthStart(t), to: t, kind: 'expense', gran: 'day', trendCat: null, target: 'net' };
  },
  render(p) {
    const R = range();
    pending = null;
    const body = tabs[ui.rep.tab](R, p);
    return `<div class="top"><span class="ibtn ghost"></span><h1>報表</h1><span class="ibtn ghost"></span></div>
      <div class="tabs">${TABS.map(([k, label]) => `<button class="chip ${k === ui.rep.tab ? 'on' : ''}" data-act="repTab" data-value="${k}">${label}</button>`).join('')}</div>
      ${periodBar(R)}${body}`;
  },
  after() {
    chart?.destroy();
    chart = null;
    const cv = $('#chart');
    if (!cv || !pending || !window.Chart) return;
    const { onPick, ...config } = pending;
    Chart.defaults.color = css('--mute');
    Chart.defaults.borderColor = css('--line');
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    const cartesian = config.type !== 'doughnut';
    chart = new Chart(cv, { ...config, options: {
      responsive: true, maintainAspectRatio: false, animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 200 },
      interaction: { mode: 'index', intersect: false },
      ...(cartesian ? { scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 8 } }, y: { ticks: { callback: v => Math.abs(v) >= 10000 ? v / 10000 + '萬' : v, maxTicksLimit: 6 } } } } : {}),
      onClick: (e, hit) => { const els = hit.length ? hit : chart.getElementsAtEventForMode(e, 'index', { intersect: false }, true); if (onPick && els.length) onPick(els[0].index); },
      ...config.options,
      plugins: { legend: { labels: { boxWidth: 10, boxHeight: 10 } }, ...config.options?.plugins },
    } });
  },
};
actions.repTab = d => { ui.rep.tab = d.value; location.hash === '#/reports' ? render() : go('reports'); };
actions.repShift = d => { ui.rep.anchor = L.shiftAnchor(range().mode, ui.rep.anchor, +d.n); render(); };
