// 信用卡帳單 PDF 的文字 → 消費列。純函式，不碰 DOM 與 pdf.js。
// 輸入 items：[{ page, x, y, s }]，就是 pdf.js getTextContent 每個字塊的座標與字串。
// 要加新銀行：在 BANKS 加一筆，填日期格式與「消費明細」「金額」兩欄的 x 範圍；有原幣欄的再填 cur（幣別）、orig（原金額）。

const num = s => Number(s.replace(/,/g, ''));
const pad = n => String(n).padStart(2, '0');

const BANKS = [
  {
    name: '玉山', date: /^(\d\d)\/(\d\d)$/, desc: [100, 225], amount: [500, 600], cur: [370, 405], orig: [405, 460],
    card: /^卡號：/, total: /^本期合計/, period: /^(\d{4})年(\d{1,2})月$/,
    // 帳單只印月日。年份取帳單月份那一年，跨年的那幾筆往前或往後推一年
    toDate([, m, d], [py, pm]) { return `${py + (m - pm > 6 ? -1 : pm - m > 6 ? 1 : 0)}-${m}-${d}`; },
  },
  {
    name: '台新', date: /^(\d{3})\/(\d\d)\/(\d\d)$/, desc: [150, 320], amount: [320, 365], cur: [445, 475], orig: [475, 560],
    card: /卡號末四碼/, total: /^\+本期新增款項/,
    toDate: ([, y, m, d]) => `${+y + 1911}-${m}-${d}`,
  },
];

// 同一列的字 y 會差一點，3pt 內算同一行（兩家的列距都在 12pt 以上）
export function toLines(items) {
  const sorted = items.filter(i => i.s.trim()).sort((a, b) => a.page - b.page || b.y - a.y);
  const lines = [];
  let cur;
  for (const it of sorted) {
    if (!cur || cur.page !== it.page || cur.y - it.y > 3) lines.push(cur = { page: it.page, y: it.y, cells: [] });
    cur.cells.push({ x: it.x, s: it.s.trim() });
  }
  return lines.map(l => l.cells.sort((a, b) => a.x - b.x));
}

const kindOf = (desc, amount) => /手續費|服務費/.test(desc) ? 'fee' : amount > 0 ? 'spend' : /回饋|折抵/.test(desc) ? 'rebate' : 'refund';

function parseWith(bank, lines) {
  const now = new Date();
  let card = '', total = null, period = [now.getFullYear(), now.getMonth() + 1];
  const rows = [];
  for (const [i, cells] of lines.entries()) {
    const first = cells[0].s;
    const p = bank.period && cells.map(c => c.s.match(bank.period)).find(Boolean);
    if (p) period = [+p[1], +p[2]];
    if (bank.total.test(first)) { total = num(cells.at(-1).s); continue; }
    if (bank.card.test(first)) { card = first.replace(/^卡號：/, ''); continue; }
    const d = first.match(bank.date);
    // 要有消費日與入帳日兩個日期才是明細列；只有一個日期的是繳款紀錄
    if (!d || !bank.date.test(cells[1]?.s)) continue;
    const within = ([lo, hi]) => cells.filter(c => c.x >= lo && c.x < hi).map(c => c.s);
    const amount = within(bank.amount).filter(s => /^-?[\d,]+$/.test(s)).at(-1);
    // 台新的長說明（分期、商店全名）印在日期那行的上下兩行，日期那行本身沒有說明
    const near = [lines[i - 1], lines[i + 1]].filter(l => l && !bank.date.test(l[0].s));
    const desc = within(bank.desc).join(' ') || near.flatMap(l => l.filter(c => c.x >= bank.desc[0] && c.x < bank.desc[1]).map(c => c.s)).join(' ');
    // 沒金額的是說明列；沒說明或寫繳款的是繳卡費，不算消費
    if (amount == null || !desc || /繳款|扣繳/.test(desc)) continue;
    const row = { date: bank.toDate(d, period), desc, amount: num(amount), kind: kindOf(desc, num(amount)), card: card || '回饋與費用' };
    // 原幣欄（海外消費才有）：外幣計價才記原金額，台幣計價（TWD）不記
    const cur = bank.cur && within(bank.cur).find(s => /^[A-Z]{3}$/.test(s) && s !== 'TWD');
    const orig = cur && within(bank.orig).filter(s => /^-?[\d,]+(\.\d+)?$/.test(s)).at(-1);
    if (orig != null) Object.assign(row, { currency: cur, original: num(orig) });
    // 手續費跟在它的消費後面（中間可能夾一列折抵）。記下兩筆的合計，用來認出以前「消費＋手續費記成一筆」的紀錄
    const prev = row.kind === 'fee' && rows.findLast(r => r.kind === 'spend' && r.date === row.date && r.card === row.card && !r.merged);
    if (prev) prev.merged = row.merged = prev.amount + row.amount;
    rows.push(row);
  }
  return { bank: bank.name, rows, total, sum: rows.reduce((s, r) => s + r.amount, 0) };
}

// 兩家的日期格式不同，哪一家解出的列多就是哪一家
export const parseStatement = items => {
  const lines = toLines(items);
  return BANKS.map(b => parseWith(b, lines)).sort((a, b) => b.rows.length - a.rows.length)[0];
};

// 手動記過的：同帳戶、同金額、同方向，日期差 3 天內。
// 金額也比「消費＋手續費」的合計；手續費那一列只比合計，免得幾塊錢的手續費撞到不相干的小額紀錄
export function isDuplicate(row, accountId, txs) {
  const type = row.amount > 0 ? 'expense' : 'income', t0 = Date.parse(row.date);
  const amounts = row.merged ? (row.kind === 'fee' ? [row.merged] : [row.amount, row.merged]) : [Math.abs(row.amount)];
  return txs.some(t => t.account_id === accountId && t.type === type && amounts.includes(t.amount) && Math.abs(Date.parse(t.date) - t0) <= 3 * 864e5);
}

// 一般消費的分類預填：[關鍵字, 分類名稱]，由上往下第一個符合的為準。
// 比對前先轉半形大寫。只是預填，猜不到就回傳 null，由畫面放到其他支出
const KEYWORDS = [
  [/高鐵|台鐵|臺鐵|捷運/, '大眾運輸'],
  [/車隊|計程車|TAXI/, '計程車'],
  [/優步|優食|UBER|FOODPANDA/, '餐飲'],
  [/全家便利|統一超商|7-ELEVEN|萊爾富/, '餐飲'],
  [/GOOGLE ?CLOUD/, null],
  [/XSOLLA|GOOGLE|巴哈|STEAM|NINTENDO/, '休閒玩樂'],
  [/航空|旅宿|飯店|旅店|HOTEL/, '出差費用'],
  [/MOMO|蝦皮|PCHOME/, '網購'],
  [/QB ?HOUSE/, '日常費用'],
];
export const guessCategory = desc => KEYWORDS.find(([re]) => re.test(desc.normalize('NFKC').toUpperCase()))?.[1] ?? null;
