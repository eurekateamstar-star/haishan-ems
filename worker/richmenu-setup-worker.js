// =====================================================================
// 一次性工具：設定「新北市救護義消」官方帳號的兩種圖文選單
//
//   入口選單（ems-entry-menu）：所有人預設看到，一顆大按鈕「新北市救護義消」
//                                → 點進去，沒綁定的人會看到「綁定分隊與姓名」
//   隊員選單（ems-system-menu）：首頁／排班／協勤／救護 四格
//                                → 綁定成功、或已綁定的人登入時，由 haishan-ems-auth 自動換上
//
// 使用方式：
//   1. Cloudflare 建一個 Worker，貼上這份程式，Deploy
//   2. 設定 → 變數和機密 → 新增「機密 (Secret)」LINE_TOKEN
//      = 新北市救護義消（Messaging API 頻道）的 Channel access token
//   3. 用瀏覽器打開  https://<worker 網址>/?confirm=yes
// =====================================================================

const LIFF = 'https://liff.line.me/2012765865-adJrZdwg';
const RAW = 'https://raw.githubusercontent.com/eurekateamstar-star/haishan-ems/main/assets/';

const MENUS = [
  {
    image: RAW + 'richmenu-entry.jpg', type: 'image/jpeg', isDefault: true,
    body: {
      size: { width: 2500, height: 843 }, selected: true, name: 'ems-entry-menu', chatBarText: '開啟系統',
      areas: [{ bounds: { x: 0, y: 0, width: 2500, height: 843 }, action: { type: 'uri', label: '新北市救護義消', uri: LIFF } }],
    },
  },
  {
    image: RAW + 'richmenu-member-illus.jpg', type: 'image/jpeg', isDefault: false,
    body: {
      size: { width: 2500, height: 1686 }, selected: true, name: 'ems-system-menu', chatBarText: '開啟系統',
      areas: [
        { bounds: { x: 0,    y: 0,   width: 2500, height: 400 },  action: { type: 'uri', label: '新北市救護義消', uri: LIFF } },
        { bounds: { x: 0,    y: 400, width: 625,  height: 1286 }, action: { type: 'uri', label: '首頁', uri: LIFF } },
        { bounds: { x: 625,  y: 400, width: 625,  height: 1286 }, action: { type: 'uri', label: '排班', uri: LIFF + '?page=schedule' } },
        { bounds: { x: 1250, y: 400, width: 625,  height: 1286 }, action: { type: 'uri', label: '協勤', uri: LIFF + '?page=assistance' } },
        { bounds: { x: 1875, y: 400, width: 625,  height: 1286 }, action: { type: 'uri', label: '救護', uri: LIFF + '?page=rescue' } },
      ],
    },
  },
];

const page = (title, lines, ok) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
   <title>${title}</title><body style="font-family:system-ui,sans-serif;padding:24px;line-height:1.7;max-width:640px;margin:auto">
   <h2 style="color:${ok ? '#059669' : '#b91c1c'}">${title}</h2><pre style="white-space:pre-wrap;background:#f1f5f9;padding:12px;border-radius:8px">${
     lines.map((l) => String(l).replace(/[<&]/g, (c) => ({ '<': '&lt;', '&': '&amp;' }[c]))).join('\n')}</pre></body>`,
  { status: ok ? 200 : 500, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.searchParams.get('confirm') !== 'yes') {
      return page('圖文選單設定工具', ['網址後面加上 ?confirm=yes 才會執行。'], true);
    }
    if (!env.LINE_TOKEN) return page('尚未設定 LINE_TOKEN', ['請先在 Worker 的「變數和機密」新增機密 LINE_TOKEN。'], false);

    const log = [];
    const auth = { Authorization: `Bearer ${env.LINE_TOKEN}` };
    const call = async (method, u, body, headers = {}) => {
      const res = await fetch(u, { method, headers: { ...auth, ...headers }, body });
      const text = await res.text();
      if (!res.ok) throw new Error(`${method} ${u.replace('https://', '')} → ${res.status} ${text.slice(0, 300)}`);
      return text ? JSON.parse(text) : {};
    };

    try {
      // ?only=member 只換四格選單；?only=entry 只換入口選單；不加就兩個都換
      const only = url.searchParams.get('only');
      const { richmenus = [] } = await call('GET', 'https://api.line.me/v2/bot/richmenu/list');

      // ?relink=<新選單 ID>：不建新選單，只把舊的同名四格選單上的隊員搬過去，再刪掉舊的
      //  （LINE 整批換選單一小時只能用幾次，被擋時之後再用這個補做）
      const relink = url.searchParams.get('relink');
      if (relink) {
        const target = richmenus.find((r) => r.richMenuId === relink);
        if (!target) throw new Error('找不到選單 ' + relink);
        for (const o of richmenus.filter((r) => r.name === target.name && r.richMenuId !== relink)) {
          const br = await fetch('https://api.line.me/v2/bot/richmenu/batch', {
            method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
            body: JSON.stringify({ operations: [{ type: 'link', from: o.richMenuId, to: relink }] }) });
          if (!br.ok) { log.push('整批換選單失敗：' + br.status + ' ' + (await br.text()).slice(0, 200)); continue; }
          const requestId = br.headers.get('x-line-request-id');
          let phase = 'ongoing';
          for (let i = 0; i < 15 && phase === 'ongoing'; i++) {
            await new Promise((r) => setTimeout(r, 1500));
            const pr = await call('GET', `https://api.line.me/v2/bot/richmenu/progress/batch?requestId=${requestId}`).catch(() => ({}));
            phase = pr.phase || 'ongoing';
          }
          log.push('隊員搬到新選單：' + (phase === 'succeeded' ? '完成' : phase));
          if (phase === 'succeeded') { await call('DELETE', `https://api.line.me/v2/bot/richmenu/${o.richMenuId}`); log.push('刪除舊選單 ' + o.richMenuId); }
        }
        return page('✅ 完成', [...log, '', '回到 LINE 聊天室，關掉再重開就會看到新選單。'], true);
      }

      for (const m of MENUS.filter((x) => !only || x.body.name === (only === 'member' ? 'ems-system-menu' : 'ems-entry-menu'))) {
        const olds = richmenus.filter((r) => r.name === m.body.name);
        // 1. 先建立新選單、上傳圖片
        const { richMenuId } = await call('POST', 'https://api.line.me/v2/bot/richmenu',
          JSON.stringify(m.body), { 'Content-Type': 'application/json' });
        const img = await fetch(m.image + '?t=' + Date.now());
        if (!img.ok) throw new Error('下載選單圖片失敗：' + m.image + ' ' + img.status);
        await call('POST', `https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`,
          await img.arrayBuffer(), { 'Content-Type': m.type });
        log.push('建立選單 ' + m.body.name + ' ' + richMenuId);

        let canDelete = true;
        if (m.isDefault) {
          // 2a. 入口選單：設為所有人的預設
          await call('POST', `https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`);
          log.push('已設為預設選單（所有人先看到入口）');
        } else {
          // 2b. 四格選單：原本已經換成四格的人，整批換到新選單（不用重新登入）
          for (const o of olds) {
            // 這個 API 的 requestId 放在回應的 header（X-Line-Request-Id）
            const br = await fetch('https://api.line.me/v2/bot/richmenu/batch', {
              method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
              body: JSON.stringify({ operations: [{ type: 'link', from: o.richMenuId, to: richMenuId }] }) });
            const requestId = br.ok ? br.headers.get('x-line-request-id') : null;
            if (!br.ok) log.push('整批換選單失敗：' + br.status + ' ' + (await br.text()).slice(0, 200));
            let phase = requestId ? 'ongoing' : 'failed';
            for (let i = 0; i < 15 && phase === 'ongoing'; i++) {
              await new Promise((r) => setTimeout(r, 1500));
              const pr = await call('GET', `https://api.line.me/v2/bot/richmenu/progress/batch?requestId=${requestId}`).catch(() => ({}));
              phase = pr.phase || 'ongoing';
            }
            log.push('已綁定隊員換到新選單：' + (phase === 'succeeded' ? '完成' : phase));
            if (phase !== 'succeeded') canDelete = false;
          }
        }
        // 3. 刪掉舊的同名選單
        for (const o of olds) {
          if (!canDelete) { log.push('舊選單先保留（換選單還沒完成）' + o.richMenuId); continue; }
          await call('DELETE', `https://api.line.me/v2/bot/richmenu/${o.richMenuId}`);
          log.push('刪除舊選單 ' + m.body.name);
        }
      }

      return page('✅ 完成', [...log, '', '回到 LINE 聊天室，關掉再重開就會看到新選單。'], true);
    } catch (e) {
      return page('❌ 設定失敗', [...log, '', e.message], false);
    }
  },
};
