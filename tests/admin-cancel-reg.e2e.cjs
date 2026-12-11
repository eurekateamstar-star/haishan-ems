const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const { SignJWT, importJWK } = await import('jose');
  const key = await importJWK(JSON.parse(fs.readFileSync('priv.json')), 'ES256');
  const vue = fs.readFileSync('node_modules/vue/dist/vue.global.prod.js', 'utf8');
  const sbjs = fs.readFileSync('supabase.esm.js', 'utf8');
  const tw = fs.readFileSync('node_modules/@tailwindcss/browser/dist/index.global.js', 'utf8');
  const pdfjs = fs.readFileSync('node_modules/pdfjs-dist/build/pdf.min.js', 'utf8');
  const pdfw = fs.readFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.js', 'utf8');
  const medpdf = fs.readFileSync('med_test.pdf');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 }, hasTouch: true });
  const page = await ctx.newPage(); const errors = []; const hits = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.includes('cdn.tailwindcss.com')) return route.fulfill({ body: tw, contentType: 'application/javascript' });
    if (url.includes('unpkg.com/vue')) return route.fulfill({ body: vue, contentType: 'application/javascript' });
    if (url.includes('cdn.jsdelivr.net/npm/@supabase')) return route.fulfill({ body: sbjs, contentType: 'application/javascript' });
    if (url.includes('pdf.worker.min.js')) return route.fulfill({ body: pdfw, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } });
    if (url.includes('pdf.min.js')) return route.fulfill({ body: pdfjs, contentType: 'application/javascript' });
    if (url.includes('firebasestorage.googleapis.com')) { hits.push(url); return route.fulfill({ body: medpdf, contentType: 'application/pdf', headers: { 'access-control-allow-origin': '*' } }); }
    if (url.includes('ebook.nfa.gov.tw')) { hits.push(url); return route.fulfill({ status: 200, body: '' }); }
    if (url.includes('static.line-scdn.net/liff')) return route.fulfill({ contentType: 'application/javascript', body:
      `window.liff={init:async()=>{},isLoggedIn:()=>true,getIDToken:()=>'id-U_admin_haishan',getProfile:async()=>({displayName:'LINE使用者',pictureUrl:''}),login(){},logout(){}};` });
    if (url.endsWith('/auth/line')) {
      const t = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'ES256', kid: 'k1' }).setSubject('U_admin_haishan').setAudience('authenticated').setIssuedAt().setExpirationTime('1h').sign(key);
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, access_token: t, expires_at: Math.floor(Date.now()/1000)+3600, profile: { name: 'LINE使用者', picture: '' } }) });
    }
    if (url.startsWith('https://avyexuqgddrpvcwaddaa.supabase.co/')) {
      const r = await route.fetch({ url: url.replace('https://avyexuqgddrpvcwaddaa.supabase.co', 'http://localhost:3002') });
      return route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } });
    }
    if (url.startsWith('http://localhost:8088/')) return route.continue();
    return route.fulfill({ status: 200, body: '' });
  });
  const R = (c, m) => console.log((c ? '✅ ' : '❌ ') + m);
  const db = (q) => require('child_process').execSync(`psql -h /tmp -p 5433 -U postgres -d ems -Atc "${q}"`).toString().trim();
  await page.goto('http://localhost:8088/index.html');
  await page.waitForTimeout(8000); await page.screenshot({ path: '/tmp/c0.png' }); console.log('ERR', errors.slice(0,6)); console.log((await page.innerText('body')).slice(0,300));
  await page.waitForTimeout(1500);
  { const k = page.locator('button', { hasText: '我知道了' }); if (await k.count()) { await k.first().click(); await page.waitForTimeout(800); } }
  const openSheet = (type) => page.evaluate((type) => { const a = document.querySelector('#app').__vue_app__; const vm = a._container._vnode.component.proxy; const m = vm.members.find(x => x.姓名 === '王佩瑾'); vm.openAdminAddReg(m, type); }, type);
  await openSheet('duty'); await page.waitForTimeout(700);
  const sheet = page.locator('.bottom-sheet.active').first();
  const row = sheet.locator('.list-card', { hasText: '耶誕城演唱會勤務' });
  R((await row.innerText()).includes('已登記') && (await row.innerText()).includes('點此取消'), '已登記的公差顯示「已登記／點此取消」');
  await page.screenshot({ path: '/tmp/c1.png' });
  await row.click(); await page.waitForTimeout(600);
  const conf = page.locator('.bottom-sheet.active', { hasText: '取消公差登記' });
  R(await conf.isVisible() && (await conf.innerText()).includes('王佩瑾'), '點了先跳確認視窗（顯示人名、日期、任務）');
  await page.screenshot({ path: '/tmp/c2.png' });
  await conf.locator('button', { hasText: /確定|確認/ }).first().click();
  await page.waitForTimeout(2500);
  R(db("select count(*) from registrations r join members m on m.id=r.member_id join tasks t on t.id=r.task_id where m.name='王佩瑾' and t.kind='duty'") === '0', '資料庫裡的公差登記已刪除');
  R(db("select duty_count from members where name='王佩瑾'") === '2', '公差次數 3 → 2');
  await page.screenshot({ path: '/tmp/c3.png' });
  const close = page.locator('.bottom-sheet.active button', { hasText: /確定|好|知道/ }).first(); if (await close.count()) await close.click();
  await page.waitForTimeout(500);
  R(!(await row.innerText()).includes('已登記'), '畫面上該列變回「＋」可再登記');
  await row.click(); await page.waitForTimeout(2000);
  R(db("select count(*) from registrations r join members m on m.id=r.member_id join tasks t on t.id=r.task_id where m.name='王佩瑾' and t.kind='duty'") === '1' && db("select duty_count from members where name='王佩瑾'") === '3', '再點一次可以重新登記（次數回到 3）');
  await openSheet('meeting'); await page.waitForTimeout(700);
  await page.locator('.bottom-sheet.active .list-card', { hasText: '月會' }).click(); await page.waitForTimeout(500);
  const cbtn = page.locator('.bottom-sheet.active button', { hasText: '取消這筆登記' });
  R(await cbtn.isVisible(), '代為會議：已登記時出現「取消這筆登記」');
  await page.screenshot({ path: '/tmp/c4.png' });
  await cbtn.click(); await page.waitForTimeout(500);
  await page.locator('.bottom-sheet.active', { hasText: '取消會議登記' }).locator('button', { hasText: /確定|確認/ }).first().click();
  await page.waitForTimeout(2500);
  R(db("select count(*) from registrations r join members m on m.id=r.member_id join tasks t on t.id=r.task_id where m.name='王佩瑾' and t.kind='meeting'") === '0', '會議登記已刪除');
  R(errors.filter(e => !/404|Failed to load resource/.test(e)).length === 0, '沒有程式錯誤' + (errors.length ? '：' + errors.slice(0, 4).join(' | ') : ''));
  await browser.close();
})().catch(e => { console.log('TEST CRASH', e); process.exit(1); });
