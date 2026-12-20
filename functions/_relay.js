// 同網域轉送：有些單位（例如消防局內網）的 DNS 查不到 *.workers.dev，
// 網頁連不到登入驗證伺服器時，改連 ntpc-ems.pages.dev/auth/...，由 Cloudflare 這邊轉給驗證伺服器。
const AUTH_WORKER = 'https://haishan-ems-auth.eurekateamstar.workers.dev';

export async function relay(request) {
  const u = new URL(request.url);
  const headers = new Headers();
  for (const k of ['content-type', 'authorization', 'origin']) {
    const v = request.headers.get(k);
    if (v) headers.set(k, v);
  }
  // 同網域請求有時不帶 Origin，補上本站網址，驗證伺服器才會接受
  if (!headers.get('origin')) headers.set('origin', u.origin);
  const init = { method: request.method, headers };
  if (!['GET', 'HEAD'].includes(request.method)) init.body = await request.arrayBuffer();
  const res = await fetch(AUTH_WORKER + u.pathname + u.search, init);
  const out = new Response(res.body, res);
  out.headers.set('Cache-Control', 'no-store');
  out.headers.set('X-EMS-Relay', '1');
  return out;
}
