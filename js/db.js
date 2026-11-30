// IndexedDB 存取。開啟時把整本帳讀進記憶體（state），之後所有查詢都在記憶體做；
// 寫入同時更新 IndexedDB 與 state。
// ponytail: 全量載入，十萬筆以內沒問題；再大就改成依月份分頁讀取。
import { DEFAULT_CATEGORIES } from './default-categories.js';

const TABLES = ['accounts', 'categories', 'projects', 'transactions'];
export const BACKUP_VERSION = 1;

export const state = { accounts: [], categories: [], projects: [], transactions: [], settings: {} };
let db;

const done = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
const txDone = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error); });

export async function open() {
  const req = indexedDB.open('bookkeeping', 1);
  req.onupgradeneeded = () => {
    for (const t of TABLES) req.result.createObjectStore(t, { keyPath: 'id', autoIncrement: true });
    req.result.createObjectStore('settings', { keyPath: 'key' });
  };
  db = await done(req);
  await load();
  if (!state.settings.seeded) await seed();
}

async function load() {
  const tx = db.transaction([...TABLES, 'settings']);
  for (const t of TABLES) state[t] = await done(tx.objectStore(t).getAll());
  state.settings = Object.fromEntries((await done(tx.objectStore('settings').getAll())).map(r => [r.key, r.value]));
}

async function seed() {
  if (!state.categories.length) await seedCategories();
  if (!state.accounts.length) await save('accounts', { name: '現金', type: 'cash', initial_balance: 0, archived: false, sort: 0 });
  await setSetting('seeded', true);
}

async function seedCategories() {
  let sort = 0;
  for (const [kind, name, icon, subs] of DEFAULT_CATEGORIES) {
    const main = await save('categories', { kind, parent_id: null, name, icon, sort: sort++, hidden: false });
    await saveMany('categories', subs.map((s, i) => ({ kind, parent_id: main.id, name: s, icon: '', sort: i, hidden: false })));
  }
}

function remember(table, obj) {
  const i = state[table].findIndex(x => x.id === obj.id);
  i < 0 ? state[table].push(obj) : (state[table][i] = obj);
}

export async function save(table, obj) {
  if (obj.id == null) delete obj.id;
  obj.id = await done(db.transaction(table, 'readwrite').objectStore(table).put(obj));
  remember(table, obj);
  return obj;
}

// 同一個 IndexedDB 交易寫入多筆，匯入一萬筆也只要一次提交
export async function saveMany(table, objs) {
  const tx = db.transaction(table, 'readwrite');
  const store = tx.objectStore(table);
  for (const o of objs) {
    if (o.id == null) delete o.id;
    store.put(o).onsuccess = e => { o.id = e.target.result; };
  }
  await txDone(tx);
  objs.forEach(o => remember(table, o));
  return objs;
}

export async function remove(table, ids) {
  ids = [].concat(ids);
  const tx = db.transaction(table, 'readwrite');
  ids.forEach(id => tx.objectStore(table).delete(id));
  await txDone(tx);
  const gone = new Set(ids);
  state[table] = state[table].filter(x => !gone.has(x.id));
}

export async function setSetting(key, value) {
  await done(db.transaction('settings', 'readwrite').objectStore('settings').put({ key, value }));
  state.settings[key] = value;
}

export function exportAll() {
  const out = { app: 'bookkeeping', version: BACKUP_VERSION, exported_at: new Date().toISOString(), settings: state.settings };
  for (const t of TABLES) out[t] = state[t];
  return out;
}

// 還原備份：整本帳換掉。格式不對就丟例外，不動現有資料
export async function replaceAll(data) {
  if (data?.app !== 'bookkeeping' || !TABLES.every(t => Array.isArray(data[t]))) throw new Error('這不是本 App 的備份檔');
  if (data.version > BACKUP_VERSION) throw new Error('備份檔版本比 App 新，請先更新 App');
  const tx = db.transaction([...TABLES, 'settings'], 'readwrite');
  for (const t of TABLES) {
    tx.objectStore(t).clear();
    data[t].forEach(o => tx.objectStore(t).put(o));
  }
  tx.objectStore('settings').clear();
  Object.entries({ ...data.settings, seeded: true }).forEach(([key, value]) => tx.objectStore('settings').put({ key, value }));
  await txDone(tx);
  await load();
}

// 清空紀錄（覆蓋匯入用）：交易、帳戶、專案清掉，分類與設定留著
export async function clearLedger() {
  const tx = db.transaction(['transactions', 'accounts', 'projects'], 'readwrite');
  ['transactions', 'accounts', 'projects'].forEach(t => tx.objectStore(t).clear());
  await txDone(tx);
  state.transactions = []; state.accounts = []; state.projects = [];
}
