// =====================================================================
// LINE LIFF 登入 → Worker 換成 Supabase 憑證 → 建立 Supabase client
// =====================================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

let cfg = null;
let token = null;       // { access_token, expires_at }
let profile = null;     // { name, picture }
let refreshing = null;

// 登入後要回到哪個網址：預設是目前網址；預覽頁會指定回正式首頁（LINE 只接受登記過的網址）
const loginRedirect = () => (cfg && cfg.loginRedirect ? new URL(cfg.loginRedirect, location.href).href : location.href);

const SKEW = 120; // 到期前 2 分鐘就換新
const now = () => Math.floor(Date.now() / 1000);

function loadCached() {
  try {
    const t = JSON.parse(sessionStorage.getItem('ems_token') || 'null');
    if (t && t.expires_at - SKEW > now()) token = t;
    profile = JSON.parse(sessionStorage.getItem('ems_profile') || 'null');
  } catch (_) { /* 無痕模式等情況讀不到就算了 */ }
}
function saveCached() {
  try {
    sessionStorage.setItem('ems_token', JSON.stringify(token));
    sessionStorage.setItem('ems_profile', JSON.stringify(profile));
  } catch (_) {}
}

// 連驗證伺服器：先直接連 workers.dev；連不到（例如內網 DNS 擋 *.workers.dev）就改走本站的 /auth 轉送
let viaRelay = false;
try { viaRelay = sessionStorage.getItem('ems_auth_relay') === '1'; } catch (_) {}
async function workerFetch(path, init) {
  const relayUrl = location.origin + path;
  const canRelay = /\.pages\.dev$/.test(location.hostname) || location.hostname === "localhost";
  if (viaRelay && canRelay) return fetch(relayUrl, init);
  try {
    return await fetch(cfg.workerUrl.replace(/\/$/, '') + path, init);
  } catch (e) {
    if (!canRelay) throw e;
    viaRelay = true;
    try { sessionStorage.setItem('ems_auth_relay', '1'); } catch (_) {}
    return fetch(relayUrl, init);
  }
}

// ---- 防止「登入 → 回來 → 又跳登入」無限循環：短時間內第 2 次要跳就停下來顯示原因 ----
const LOOP_KEY = 'ems_login_try';
function stGet() {
  for (const st of [sessionStorage, localStorage]) { try { const v = st.getItem(LOOP_KEY); if (v) return JSON.parse(v); } catch (_) {} }
  return null;
}
function stSet(v) {
  let ok = false;
  for (const st of [sessionStorage, localStorage]) { try { if (v) st.setItem(LOOP_KEY, JSON.stringify(v)); else st.removeItem(LOOP_KEY); ok = true; } catch (_) {} }
  return ok;
}
export function resetLoginGuard() { stSet(null); }
let lastDetail = '';
let diag = '', hadCode = false, initErr = '';
let clockSkew = null; // 這台電腦時間 − 伺服器時間（秒）
function noteClock(res) {
  const d = res && res.headers && res.headers.get('date');
  if (d) { const t = Date.parse(d); if (!isNaN(t)) clockSkew = Math.round((Date.now() - t) / 1000); }
}
async function checkClock() {
  if (clockSkew !== null) return;
  try { noteClock(await fetch(location.origin + '/?clock=' + Date.now(), { method: 'HEAD', cache: 'no-store' })); } catch (_) {}
}
function storageWorks() {
  try { localStorage.setItem('ems_t', '1'); localStorage.removeItem('ems_t'); return true; } catch (_) { return false; }
}
const REASON = {
  'not-logged-in': 'LINE 登入完成回到平台後，瀏覽器沒有留住登入狀態。',
  'no-idtoken': 'LINE 沒有給登入憑證。',
  'rejected': '驗證伺服器不接受 LINE 的登入憑證。',
};
async function goLogin(reason) {
  const prev = stGet();
  const t = Date.now();
  const recent = prev && t - prev.t < 3 * 60 * 1000 ? prev.n : 0;
  if (recent >= 1) {
    await checkClock();
    const tips = [];
    if (clockSkew !== null && Math.abs(clockSkew) > 300) {
      const m = Math.round(Math.abs(clockSkew) / 60);
      tips.push('這台電腦的時間' + (clockSkew > 0 ? '快了' : '慢了') + '約 ' + (m >= 120 ? Math.round(m / 60) + ' 小時' : m + ' 分鐘') + '，請把電腦時間改成自動校正後再試。');
    }
    if (reason === 'not-logged-in') {
      let api = '?';
      try { const r = await fetch('https://api.line.me/oauth2/v2.1/verify?access_token=x', { cache: 'no-store' }); api = 'ok' + r.status; } catch (_) { api = 'blocked'; }
      diag = ' / 回傳碼 ' + (hadCode ? '有' : '無') + ' / LINE API ' + api + (initErr ? ' / init ' + initErr : '');
      if (api === 'blocked') tips.push('這個網路連不到 LINE 的登入伺服器（api.line.me），請換網路（例如手機熱點）再試。');
    }
    if (!storageWorks()) tips.push('這個瀏覽器封鎖了網站資料（Cookie／網站儲存空間），請允許 ntpc-ems.pages.dev 儲存資料，或換 Chrome／Edge 的一般視窗。');
    else if (reason === 'not-logged-in') tips.push('請確認不是無痕視窗，並允許 ntpc-ems.pages.dev 和 line.me 的 Cookie；或在 LINE 裡打開平台。');
    stSet(null);
    throw new Error((REASON[reason] || '登入一直被退回。') + (lastDetail ? '（' + lastDetail + '）' : '') + (tips.length ? ' ' + tips.join(' ') : '') + ' 代碼：' + reason + (clockSkew !== null ? ' / 時差 ' + clockSkew + ' 秒' : '') + diag);
  }
  stSet({ n: recent + 1, t, reason });
  if (reason === 'rejected') { try { window.liff.logout(); } catch (_) {} } // 清掉瀏覽器裡過期的 LINE 憑證再重登
  window.liff.login({ redirectUri: loginRedirect() });
  await new Promise(() => {}); // 等待跳轉
}

async function exchange() {
  const idToken = window.liff.getIDToken();
  if (!idToken) throw Object.assign(new Error('LINE 登入憑證不存在'), { needLogin: 'no-idtoken' });
  const res = await workerFetch('/auth/line', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
  });
  noteClock(res);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { lastDetail = data.detail || data.message || ''; throw Object.assign(new Error(data.message || 'LINE 登入已過期'), { needLogin: 'rejected' }); }
  if (!res.ok || !data.ok) throw new Error(data.message || '登入失敗（' + res.status + '）');
  token = { access_token: data.access_token, expires_at: data.expires_at };
  profile = data.profile || profile;
  saveCached();
  stSet(null); // 登入成功，循環計數歸零
}

// 給 supabase-js 用：每次請求前取得有效的憑證
export async function getAccessToken() {
  if (token && token.expires_at - SKEW > now()) return token.access_token;
  if (!refreshing) refreshing = exchange().finally(() => { refreshing = null; });
  try { await refreshing; }
  catch (e) {
    if (e.needLogin) await goLogin(e.needLogin);
    throw e;
  }
  return token.access_token;
}

// 啟動：回傳 { sb, profile }；若需要跳轉到 LINE 登入，會直接跳轉
export async function startAuth(config) {
  cfg = config;
  if (!window.liff) throw new Error('LIFF SDK 載入失敗，請確認網路後重新整理');
  hadCode = /[?&]code=/.test(location.search) || /[?&]code%3D/.test(location.search);
  try { await window.liff.init({ liffId: cfg.liffId }); }
  catch (e) { initErr = (e && (e.code || e.message)) || 'error'; if (!hadCode) throw e; }
  // 沒有被 LIFF 再跳轉一次的話，現在才開始播登入動畫
  const root = document.documentElement;
  if (root.classList.contains('liff-hop')) {
    root.classList.remove('liff-hop');
    window.__splashT0 = performance.now();
    if (window.__splashGo) window.__splashGo();
  }
  if (!window.liff.isLoggedIn()) await goLogin('not-logged-in');
  loadCached();
  await getAccessToken();
  if (!profile?.name) {
    try { const p = await window.liff.getProfile(); profile = { name: p.displayName, picture: p.pictureUrl || '' }; saveCached(); } catch (_) {}
  }
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseKey, { accessToken: getAccessToken });
  return { sb, profile };
}

export function logout() {
  try { sessionStorage.removeItem('ems_token'); sessionStorage.removeItem('ems_profile'); } catch (_) {}
  token = null;
  if (window.liff?.isLoggedIn?.()) window.liff.logout();
}

export const lineProfile = () => profile;

// 綁定成功後呼叫：請 Worker 把 LINE 下方選單換成四格（失敗不影響使用）
export async function syncRichMenu() {
  try {
    const t = await getAccessToken();
    await workerFetch('/richmenu/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + t } });
  } catch (_) {}
}
