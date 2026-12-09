// =====================================================================
// 海山救護系統：衛福部 EMT 受訓紀錄自動同步（Cloudflare Worker，排程執行）
//
// 每次排程執行（建議每天一次）：先查新加入、或生日身分證剛改過的隊員，
// 再查超過 30 天沒更新的人，每次最多 BATCH 人，結果寫進 Supabase 的 mohw_records。
//
// Cloudflare Worker 的「設定 → 變數和機密」：
//   SUPABASE_URL          （一般變數）https://xxxx.supabase.co
//   SUPABASE_SERVICE_KEY  （機密 Secret）Supabase service_role 金鑰
//   RUN_KEY               （機密 Secret）自己設一串亂碼，手動執行時用
// 「設定 → 觸發事件 → Cron 觸發」：0 19 * * *（每天台灣時間凌晨 3 點）
//
// 手動執行一次：開 https://<worker 網址>/run?key=<RUN_KEY>
// 記錄只會出現人數與結果，不會出現姓名、身分證、生日。
// =====================================================================

const MOHW_PAGE = 'https://ems.mohw.gov.tw/';
const MOHW_QUERY_URL = 'https://ems.mohw.gov.tw/EMTHome/QueryEMTTrainInfo';
const BATCH = 8;               // 每次最多查幾人（免費方案每次最多 50 個對外請求）
const MIN_AGE_HOURS = 24 * 30; // 30 天內查過的人先跳過（每人約一個月更新一次）
const DELAY_MS = [3000, 6000]; // 每個人之間隨機停幾毫秒，避免造成衛福部網站負擔
const DROP_FIELDS = new Set(['R_NNI_ID', 'R_NNI_NAME', 'R_NNI_BIRTHDAY', 'R_TRAIN_COURSE_PARAM']);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = ([a, b]) => a + Math.floor(Math.random() * (b - a));

function sb(env) {
  const base = env.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/';
  const key = env.SUPABASE_SERVICE_KEY;
  const h = { apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('eyJ') ? { Authorization: 'Bearer ' + key } : {}) };
  return {
    async get(path) {
      const r = await fetch(base + path, { headers: h });
      if (!r.ok) throw new Error('Supabase 讀取失敗 ' + r.status + '：' + (await r.text()).slice(0, 200));
      return r.json();
    },
    async upsert(rows) {
      if (!rows.length) return;
      const r = await fetch(base + 'mohw_records?on_conflict=member_id', {
        method: 'POST', headers: { ...h, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows),
      });
      if (!r.ok) throw new Error('Supabase 寫入失敗 ' + r.status + '：' + (await r.text()).slice(0, 200));
    },
  };
}

// 衛福部會在首頁發一組防偽驗證碼（cookie + 頁面上的隱藏欄位），查詢時要一起帶回去
// 在 <input ...> 裡找 __RequestVerificationToken 的值（屬性順序、單雙引號都可以）
function findToken(html) {
  for (const tag of html.match(/<input[^>]*__RequestVerificationToken[^>]*>/gi) || []) {
    const v = tag.match(/value\s*=\s*["']([^"']+)["']/i);
    if (v) return v[1];
  }
  // 衛福部是寫在 JS 裡：xhr.setRequestHeader('RequestVerificationToken', '…')
  const js = html.match(/RequestVerificationToken["']?\s*[:=,]\s*["']([A-Za-z0-9_\-:]{20,})["']/);
  return js ? js[1] : '';
}

function candidatePaths(html) {
  const s = new Set();
  for (const m of html.matchAll(/["'(](\/?EMTHome\/[A-Za-z0-9_]+)/g)) { const u = '/' + m[1].replace(/^\//, ''); if (!/QueryEMTTrainInfo/i.test(u)) s.add(u); }
  return [...s].sort((a, b) => (/train|emt/i.test(b) ? 1 : 0) - (/train|emt/i.test(a) ? 1 : 0));
}

async function openSession() {
  const r = await fetch(MOHW_PAGE, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
  if (!r.ok) throw new Error('衛福部首頁回應 ' + r.status);
  const html = await r.text();
  const jar = new Map();
  const eat = (res) => (res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''])
    .map((c) => c.split(';')[0]).filter((c) => c.includes('=')).forEach((c) => jar.set(c.split('=')[0], c));
  eat(r);
  let token = findToken(html);
  // 首頁沒有的話，驗證碼可能在查詢視窗的子頁面裡：試首頁引用到的 /EMTHome/… 網址
  const tried = [];
  for (const path of candidatePaths(html)) {
    if (token || tried.length >= 6) break;
    tried.push(path);
    const p = await fetch(new URL(path, MOHW_PAGE), { headers: { 'User-Agent': UA, Referer: MOHW_PAGE, 'X-Requested-With': 'XMLHttpRequest', Cookie: [...jar.values()].join('; ') } });
    eat(p);
    if (p.ok) token = findToken(await p.text());
  }
  if (!token) throw new Error('找不到 __RequestVerificationToken（首頁 ' + r.status + '、' + html.length + ' 字；試過 ' + (tried.join('、') || '無') + '）');
  // 首頁的驗證碼是「cookie 驗證碼:表單驗證碼」組在一起；查詢（POST）要把前半放 cookie、後半放表單
  let formToken = token;
  if (token.includes(':') && !jar.has('__RequestVerificationToken')) {
    const [c, f] = token.split(':');
    jar.set('__RequestVerificationToken', '__RequestVerificationToken=' + c);
    formToken = f;
  }
  const cookies = [...jar.values()].join('; ');
  return { token: formToken, header: token, cookies };
}

async function queryMohw(sess, idNumber, birthday) {
  const body = new URLSearchParams({ ID: idNumber.toUpperCase(), BIRTHDAY: birthday, __RequestVerificationToken: sess.token });
  const r = await fetch(MOHW_QUERY_URL, {
    method: 'POST', body,
    headers: {
      'User-Agent': UA, Cookie: sess.cookies, Referer: MOHW_PAGE, RequestVerificationToken: sess.header, Origin: MOHW_PAGE.replace(/\/$/, ''),
      'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01',
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
  });
  const txt = await r.text();
  if (!r.ok) throw new Error('衛福部查詢回應 ' + r.status + '：' + txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120));
  let j;
  try { j = JSON.parse(txt); } catch { throw new Error('回應不是 JSON（驗證碼可能過期）：' + txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120)); }
  if (!j.Success) return null;
  const s = (k) => (typeof j[k] === 'string' ? j[k].trim() : j[k] ?? '');
  const clean = (rows) => (rows || []).map((x) => Object.fromEntries(Object.entries(x || {}).filter(([k, v]) => !DROP_FIELDS.has(k) && v !== null)));
  return {
    basic_info: {
      '姓名': s('EMT_NAME'), '資格': s('EMT_TYPE'), '服務狀態': s('EMT_SERVICE_TYPE'), '服務單位': s('EMT_SERVICE_DEPT'),
      '累計時數': s('EMT_NNI_SUM_HOUR'), '必修時數': s('EMT_NNI_REQUIRED_HOUR'),
      '系統有效期間': s('EMT_NNI_EDATE') ? `${s('EMT_NNI_SDATE')} 至 ${s('EMT_NNI_EDATE')}` : '',
      '證書有效期間': s('NEW_NNI_EDATE') ? `${s('NEW_NNI_SDATE')} 至 ${s('NEW_NNI_EDATE')}` : '',
      '說明': s('EMT_NNI_SUM_HOUR_TXT'),
    },
    training_data: clean(j.EMT_TRAIN_HISTORY),
    extend_data: clean(j.EMT_NURSE_EXTEND),
  };
}

async function runSync(env, { force = false } = {}) {
  const db = sb(env);
  const people = await db.get('members?select=id,squad_id,birthday,id_number,updated_at&is_suspended=eq.false&id_number=not.is.null&birthday=not.is.null');
  const done = await db.get('mohw_records?select=member_id,fetched_at');
  const last = new Map(done.map((d) => [d.member_id, Date.parse(d.fetched_at) || 0]));
  const cutoff = Date.now() - MIN_AGE_HOURS * 3600e3;
  const todo = people
    // 要查的人：還沒查過的新隊員、生日或身分證剛改過的人、超過 30 天沒更新的人
    .filter((p) => force || !last.has(p.id) || (Date.parse(p.updated_at) || 0) > last.get(p.id) || last.get(p.id) < cutoff)
    .sort((a, b) => (last.has(a.id) ? 1 : 0) - (last.has(b.id) ? 1 : 0) || (last.get(a.id) || 0) - (last.get(b.id) || 0))
    .slice(0, BATCH);
  const stat = { total: people.length, picked: todo.length, ok: 0, not_found: 0, error: 0, errors: [] };
  if (!todo.length) return stat;

  let sess = await openSession();
  const rows = [];
  for (let i = 0; i < todo.length; i++) {
    const p = todo[i];
    const row = { member_id: p.id, squad_id: p.squad_id, fetched_at: new Date().toISOString() };
    try {
      let res;
      try { res = await queryMohw(sess, p.id_number, p.birthday); }
      catch (e) { if (!/JSON/.test(e.message)) throw e; sess = await openSession(); res = await queryMohw(sess, p.id_number, p.birthday); }
      if (res) { Object.assign(row, res, { status: 'ok', message: null }); stat.ok++; }
      else { Object.assign(row, { status: 'not_found', message: '衛福部查無資料' }); stat.not_found++; }
    } catch (e) {
      Object.assign(row, { status: 'error', message: String(e.message || e).slice(0, 300) }); stat.error++;
      if (!stat.errors.includes(row.message)) stat.errors.push(row.message);
    }
    rows.push(row);
    if (i < todo.length - 1) await sleep(rand(DELAY_MS));
  }
  // 一次寫回，減少對外請求數（同一批的欄位要一樣）
  const full = rows.map((r) => ({ basic_info: {}, training_data: [], extend_data: [], ...r }));
  const okRows = full.filter((r) => r.status === 'ok');
  const badRows = rows.filter((r) => r.status !== 'ok'); // 失敗的不要蓋掉之前成功的資料
  await db.upsert(okRows);
  await db.upsert(badRows.map(({ member_id, squad_id, fetched_at, status, message }) => ({ member_id, squad_id, fetched_at, status, message })));
  return stat;
}

export default {
  // 每天執行一次（排程 0 19 * * * = 台灣時間凌晨 3 點）
  //  1. 叫醒資料庫：Supabase 免費方案一週沒活動會被暫停，每天讀一下就不會
  //  2. 同步衛福部訓練紀錄（只查新隊員、資料有改、或超過 30 天沒更新的人）
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      try { const r = await sb(env).get('mohw_records?select=member_id&limit=1'); console.log('叫醒資料庫 OK', r.length); }
      catch (e) { console.log('叫醒資料庫失敗', e.message); }
      try { console.log('同步結果', JSON.stringify(await runSync(env))); }
      catch (e) { console.log('同步失敗', e.message); }
    })());
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    // 診斷：看 Worker 打開衛福部首頁拿到什麼（公開網頁，沒有個人資料）
    if (url.pathname === '/debug' && env.RUN_KEY && url.searchParams.get('key') === env.RUN_KEY) {
      const r = await fetch(MOHW_PAGE, { headers: { 'User-Agent': UA, Accept: 'text/html' } });
      const html = await r.text();
      const at = html.indexOf('RequestVerificationToken');
      const mask = (s) => s.replace(/(['"])[A-Za-z0-9_\-:]{24,}\1/g, '$1…$1');
      const all = [...html.matchAll(/RequestVerificationToken/g)].map((m) => mask(html.slice(Math.max(0, m.index - 260), m.index + 140)));
      const cookieNames = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie') || '']).map((c) => c.split('=')[0]);
      const qi = html.indexOf('QueryEMTTrainInfo');
      return new Response(JSON.stringify({
        status: r.status, length: html.length, colo: req.cf?.colo, title: (html.match(/<title>([^<]*)/i) || [])[1] || '',
        cookieNames, occurrences: all, queryScript: qi >= 0 ? mask(html.slice(Math.max(0, qi - 500), qi + 900)) : '',
        hasToken: !!findToken(html), paths: candidatePaths(html), tokenMentions: (html.match(/.{0,60}Token.{0,40}/g) || []).slice(0, 6), tokenContext: at >= 0 ? html.slice(Math.max(0, at - 120), at + 60).replace(/value="[^"]{20,}"/g, 'value="…"') : '',
      }, null, 2), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    // 叫醒資料庫（不用密碼、不回傳資料）：給外部監控或手動測試用
    if (url.pathname === '/ping') {
      try { await sb(env).get('mohw_records?select=member_id&limit=1'); return new Response('ok', { headers: { 'Cache-Control': 'no-store' } }); }
      catch (e) { return new Response('db error', { status: 500 }); }
    }
    if (url.pathname !== '/run' || !env.RUN_KEY || url.searchParams.get('key') !== env.RUN_KEY) {
      return new Response('Not found', { status: 404 });
    }
    try {
      const s = await runSync(env, { force: url.searchParams.get('force') === '1' });
      return new Response(JSON.stringify({ ok: true, 結果: s }), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    } catch (e) {
      return new Response(JSON.stringify({ ok: false, error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }
  },
};
