/* 新手教學：遊戲式導覽（聚光燈＋小救說明＋箭頭）
   用法：EmsTour.start(steps, { onEnd })
   step = { sel: 'CSS 選擇器'（可省略＝畫面正中）, title, text, before: async () => {}（切換頁面用）, cap: 最高聚光高度比例 } */
(function () {
  var CSS = '' +
    '.tr-root{position:fixed;inset:0;z-index:100000;font-family:inherit;-webkit-tap-highlight-color:transparent}' +
    '.tr-block{position:absolute;inset:0}' +
    '.tr-hole{position:absolute;border-radius:18px;box-shadow:0 0 0 200vmax rgba(2,6,23,.74);transition:all .45s cubic-bezier(.2,.8,.2,1);pointer-events:none}' +
    '.tr-hole.none{left:50%!important;top:45%!important;width:0!important;height:0!important}' +
    '.tr-hole::after{content:"";position:absolute;inset:-6px;border-radius:22px;border:3px solid #fbbf24;box-shadow:0 0 18px rgba(251,191,36,.8);animation:trPulse 1.4s ease-in-out infinite}' +
    '.tr-hole.none::after{display:none}' +
    '@keyframes trPulse{50%{inset:-12px;opacity:.35}}' +
    '.tr-arrow{position:absolute;width:46px;height:46px;transition:left .45s,top .45s;pointer-events:none;filter:drop-shadow(0 4px 6px rgba(0,0,0,.45))}' +
    '.tr-arrow.down{animation:trBobD .8s ease-in-out infinite}.tr-arrow.up{animation:trBobU .8s ease-in-out infinite}' +
    '@keyframes trBobD{50%{transform:translateY(10px)}}@keyframes trBobU{50%{transform:translateY(-10px) rotate(180deg)}}.tr-arrow.up{transform:rotate(180deg)}' +
    '.tr-card{position:absolute;left:50%;width:min(420px,calc(100vw - 24px));transform:translateX(-50%);transition:top .45s cubic-bezier(.2,.8,.2,1);display:flex;align-items:flex-end;gap:2px}' +
    '.tr-mascot{flex:none;width:96px;height:115px;margin-bottom:-4px;animation:trMas 2.4s ease-in-out infinite;filter:drop-shadow(0 6px 10px rgba(0,0,0,.35))}' +
    '.tr-img{position:relative;z-index:0;width:140px;height:124px;object-fit:contain;margin:0 -16px -8px -10px;filter:drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 1px #fff) drop-shadow(0 8px 10px rgba(0,0,0,.45))}.tr-bub{z-index:1}' +
    '@keyframes trMas{50%{transform:translateY(-6px) rotate(-2deg)}}' +
    '.tr-bub{position:relative;flex:1;min-width:0;background:linear-gradient(180deg,#ffffff,#eef4ff);border:3px solid #1d4ed8;border-radius:20px;padding:12px 14px 10px;box-shadow:0 10px 30px rgba(0,0,0,.35),inset 0 -3px 0 rgba(29,78,216,.12)}' +
    '.tr-bub::before{content:"";position:absolute;left:-13px;bottom:22px;border:10px solid transparent;border-right:12px solid #1d4ed8}' +
    '.tr-bub::after{content:"";position:absolute;left:-7px;bottom:24px;border:8px solid transparent;border-right:9px solid #f3f7ff}' +
    '.tr-name{display:inline-block;font-size:11px;font-weight:900;color:#fff;background:#1d4ed8;border-radius:99px;padding:1px 9px;margin-bottom:4px;letter-spacing:.08em}' +
    '.tr-t{font-size:16px;font-weight:900;color:#0f172a;line-height:1.3}' +
    '.tr-x{font-size:14px;font-weight:700;color:#334155;line-height:1.55;margin-top:3px;min-height:44px;white-space:pre-line}' +
    '.tr-ft{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}' +
    '.tr-dots{display:flex;gap:4px;flex:1 0 100%;margin-bottom:2px}.tr-dots i{width:7px;height:7px;border-radius:9px;background:#cbd5e1}.tr-dots i.on{width:18px;background:#1d4ed8}' +
    '.tr-b{border:0;border-radius:12px;padding:8px 14px;font-size:14px;font-weight:900;cursor:pointer;white-space:nowrap}.tr-skip{margin-right:auto}' +
    '.tr-skip{background:transparent;color:#64748b;padding:8px 6px}.tr-prev{background:#e2e8f0;color:#334155}.tr-next{background:linear-gradient(180deg,#3b82f6,#1d4ed8);color:#fff;box-shadow:0 3px 0 #1e3a8a}' +
    '.tr-next:active{transform:translateY(2px);box-shadow:0 1px 0 #1e3a8a}' +
    '.tr-conf{position:absolute;top:-10px;width:9px;height:14px;border-radius:2px;animation:trFall linear forwards}' +
    '@keyframes trFall{to{transform:translateY(110vh) rotate(720deg)}}' +
    '@media (prefers-reduced-motion:reduce){.tr-root *{animation:none!important;transition:none!important}}';

  // 吉祥物（四款原創，可用 localStorage ems_tour_mascot = a/b/c/d 切換）
  var SVG0 = '<svg class="tr-mascot" viewBox="0 0 100 120" aria-hidden="true">';
  var MASCOTS = {
    // A 救護小隊員
    a: { name: '小救', svg: SVG0 +
      '<defs><radialGradient id="mA1" cx="40%" cy="35%"><stop offset="0" stop-color="#fff1e4"/><stop offset="1" stop-color="#ffd9bd"/></radialGradient><linearGradient id="mA2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dbe4f0"/></linearGradient><linearGradient id="mA3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fb923c"/><stop offset="1" stop-color="#ea580c"/></linearGradient></defs>' +
      '<ellipse cx="50" cy="115" rx="24" ry="4" fill="rgba(0,0,0,.22)"/>' +
      '<path d="M30 88c0-11 9-18 20-18s20 7 20 18v14c0 6-4 10-10 10H40c-6 0-10-4-10-10z" fill="url(#mA3)"/>' +
      '<rect x="30" y="94" width="40" height="5" fill="#fde047"/><path d="M44 72l6 7 6-7" fill="#fff"/>' +
      '<rect x="43" y="82" width="14" height="10" rx="3" fill="#fff"/><path d="M48.5 83.5h3v7h-3z M46 85.5h8v3h-8z" fill="#ef4444"/>' +
      '<path d="M31 84c-7 0-9 9-3 13" stroke="url(#mA3)" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="28" cy="97" r="4.5" fill="#ffe0c8"/>' +
      '<path d="M69 82c8-4 11-12 9-19" stroke="url(#mA3)" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="78" cy="61" r="5" fill="#ffe0c8"/>' +
      '<circle cx="50" cy="45" r="30" fill="url(#mA1)"/>' +
      '<path d="M21 46c2-9 9-14 18-14 4 6 13 9 22 8 8 0 13-3 16-6 2 3 3 7 3 12-4-6-10-8-18-8-12 0-19 2-26 6-6 1-11 1-15 2z" fill="#4a2c1d"/>' +
      '<path d="M18 40c0-18 14-30 32-30s32 12 32 30c-8-6-19-9-32-9s-24 3-32 9z" fill="url(#mA2)"/>' +
      '<path d="M18 40c8-6 19-9 32-9s24 3 32 9l-1 4c-8-5-18-7-31-7s-23 2-31 7z" fill="#ef4444"/>' +
      '<path d="M46 14h8v6h6v8h-6v6h-8v-6h-6v-8h6z" fill="#ef4444"/>' +
      '<ellipse cx="39" cy="53" rx="5.2" ry="6.4" fill="#1e293b"/><ellipse cx="61" cy="53" rx="5.2" ry="6.4" fill="#1e293b"/>' +
      '<circle cx="41" cy="50.5" r="2.2" fill="#fff"/><circle cx="63" cy="50.5" r="2.2" fill="#fff"/><circle cx="37.5" cy="55.5" r="1" fill="#fff"/><circle cx="59.5" cy="55.5" r="1" fill="#fff"/>' +
      '<ellipse cx="30" cy="62" rx="5" ry="3" fill="#fda4af" opacity=".75"/><ellipse cx="70" cy="62" rx="5" ry="3" fill="#fda4af" opacity=".75"/>' +
      '<path d="M44 63q6 6 12 0q-6 3-12 0z" fill="#be123c"/></svg>' },
    // B 救護柴犬
    b: { name: '阿柴', svg: SVG0 +
      '<ellipse cx="50" cy="115" rx="24" ry="4" fill="rgba(0,0,0,.22)"/>' +
      '<path d="M31 90c0-11 9-18 19-18s19 7 19 18v12c0 6-4 10-10 10H41c-6 0-10-4-10-10z" fill="#f59e42"/><path d="M40 82c3 3 17 3 20 0v24H40z" fill="#fff7ed"/>' +
      '<path d="M34 76h32l-3 9H37z" fill="#ef4444"/><circle cx="50" cy="82" r="4" fill="#fbbf24" stroke="#b45309" stroke-width="1.2"/>' +
      '<ellipse cx="34" cy="108" rx="6" ry="4" fill="#fff7ed"/><ellipse cx="66" cy="108" rx="6" ry="4" fill="#fff7ed"/>' +
      '<path d="M20 34 26 10l16 16z" fill="#f59e42"/><path d="M25 28 27 16l8 9z" fill="#fde2c4"/><path d="M80 34 74 10 58 26z" fill="#f59e42"/><path d="M75 28 73 16l-8 9z" fill="#fde2c4"/>' +
      '<ellipse cx="50" cy="46" rx="31" ry="28" fill="#f59e42"/>' +
      '<path d="M27 56c4 12 13 17 23 17s19-5 23-17c-5-5-13-6-23-6s-18 1-23 6z" fill="#fff7ed"/>' +
      '<ellipse cx="38" cy="45" rx="4.6" ry="5.6" fill="#1f1300"/><ellipse cx="62" cy="45" rx="4.6" ry="5.6" fill="#1f1300"/><circle cx="39.8" cy="43" r="1.8" fill="#fff"/><circle cx="63.8" cy="43" r="1.8" fill="#fff"/>' +
      '<ellipse cx="33" cy="37" rx="3" ry="1.8" fill="#fff7ed"/><ellipse cx="67" cy="37" rx="3" ry="1.8" fill="#fff7ed"/>' +
      '<ellipse cx="50" cy="56" rx="4.5" ry="3.2" fill="#1f1300"/><path d="M50 59v3m0 0q-4 4-7 0m7 0q4 4 7 0" stroke="#1f1300" stroke-width="1.8" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="29" cy="56" rx="4.5" ry="2.6" fill="#fda4af" opacity=".7"/><ellipse cx="71" cy="56" rx="4.5" ry="2.6" fill="#fda4af" opacity=".7"/>' +
      '<path d="M34 22q16-10 32 0l-2 8q-14-6-28 0z" fill="#fff" stroke="#e2e8f0"/><path d="M47.5 18.5h5v3h3v5h-3v3h-5v-3h-3v-5h3z" fill="#ef4444"/></svg>' },
    // C 救護車寶寶
    c: { name: '嘟嘟', svg: SVG0 +
      '<ellipse cx="50" cy="115" rx="34" ry="4" fill="rgba(0,0,0,.22)"/>' +
      '<rect x="36" y="20" width="28" height="9" rx="4.5" fill="#1e293b"/><rect x="38" y="16" width="11" height="8" rx="4" fill="#ef4444"/><rect x="51" y="16" width="11" height="8" rx="4" fill="#3b82f6"/>' +
      '<path d="M14 54c0-17 11-28 28-28h16c17 0 28 11 28 28v34c0 9-6 15-15 15H29c-9 0-15-6-15-15z" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>' +
      '<path d="M22 48c0-9 7-15 16-15h24c9 0 16 6 16 15v6H22z" fill="#bfdbfe"/><path d="M26 44c2-5 6-7 11-7h7l-10 17h-8z" fill="#fff" opacity=".6"/>' +
      '<ellipse cx="38" cy="47" rx="5" ry="6" fill="#1e293b"/><ellipse cx="62" cy="47" rx="5" ry="6" fill="#1e293b"/><circle cx="40" cy="44.5" r="2" fill="#fff"/><circle cx="64" cy="44.5" r="2" fill="#fff"/>' +
      '<rect x="14" y="66" width="72" height="9" fill="#ef4444"/><path d="M14 75h72v3H14z" fill="#fde047"/>' +
      '<path d="M44 63q6 6 12 0" stroke="#1e293b" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="28" cy="58" rx="5" ry="3" fill="#fda4af" opacity=".8"/><ellipse cx="72" cy="58" rx="5" ry="3" fill="#fda4af" opacity=".8"/>' +
      '<rect x="43" y="82" width="14" height="14" rx="3" fill="#ef4444"/><path d="M48.5 84h3v10h-3z M45 87.5h10v3H45z" fill="#fff"/>' +
      '<circle cx="30" cy="104" r="9" fill="#1e293b"/><circle cx="30" cy="104" r="3.5" fill="#cbd5e1"/><circle cx="70" cy="104" r="9" fill="#1e293b"/><circle cx="70" cy="104" r="3.5" fill="#cbd5e1"/></svg>' },
    // D 愛心小護士
    d: { name: '小愛', svg: SVG0 +
      '<defs><radialGradient id="mD1" cx="35%" cy="30%"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#e11d48"/></radialGradient></defs>' +
      '<ellipse cx="50" cy="115" rx="22" ry="4" fill="rgba(0,0,0,.22)"/>' +
      '<path d="M40 100v10M60 100v10" stroke="#e11d48" stroke-width="5" stroke-linecap="round"/><ellipse cx="38" cy="111" rx="6" ry="3.5" fill="#fff"/><ellipse cx="62" cy="111" rx="6" ry="3.5" fill="#fff"/>' +
      '<path d="M50 104C22 86 10 70 10 52c0-14 10-24 23-24 8 0 14 4 17 10 3-6 9-10 17-10 13 0 23 10 23 24 0 18-12 34-40 52z" fill="url(#mD1)"/>' +
      '<path d="M22 44c2-7 7-10 13-10" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".55" fill="none"/>' +
      '<path d="M12 62c-8 2-9 10-4 14" stroke="#e11d48" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M88 60c8-5 9-13 6-19" stroke="#e11d48" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="94" cy="40" r="5" fill="#fff"/>' +
      '<path d="M30 30q20-16 40 0l-3 8q-17-9-34 0z" fill="#fff" stroke="#fecdd3"/><path d="M47.5 22.5h5v4h4v5h-4v4h-5v-4h-4v-5h4z" fill="#e11d48"/>' +
      '<ellipse cx="39" cy="58" rx="5" ry="6.2" fill="#1f1300"/><ellipse cx="61" cy="58" rx="5" ry="6.2" fill="#1f1300"/><circle cx="41" cy="55.5" r="2" fill="#fff"/><circle cx="63" cy="55.5" r="2" fill="#fff"/>' +
      '<ellipse cx="30" cy="68" rx="5" ry="3" fill="#ffe4e6" opacity=".8"/><ellipse cx="70" cy="68" rx="5" ry="3" fill="#ffe4e6" opacity=".8"/>' +
      '<path d="M44 69q6 6 12 0q-6 3-12 0z" fill="#7f1d1d"/></svg>' },
  };
  // 海山分隊自己的圖（預設）
  MASCOTS.h = { name: '海山救護', svg: '<img class="tr-mascot tr-img" src="img/tour-mascot.webp?v=2" alt="">' };
  var pickMascot = function (k) { try { k = k || localStorage.getItem('ems_tour_mascot'); } catch (e) {} return MASCOTS[k] || MASCOTS.h; };
  var ARROW = '<svg viewBox="0 0 46 46"><path d="M23 44 4 22h12V2h14v20h12z" fill="#ef4444" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>';

  var root, hole, arrow, card, steps, idx, opts, typeT, M;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function ensureCss() { if (document.getElementById('tr-css')) return; var s = el('style'); s.id = 'tr-css'; s.textContent = CSS; document.head.appendChild(s); }

  function findTarget(sel) {
    if (!sel) return null;
    var list = [].concat(sel);
    for (var i = 0; i < list.length; i++) { var e = document.querySelector(list[i]); if (e && e.getClientRects().length) { var r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4) return e; } }
    return null;
  }

  function type(node, text) {
    clearTimeout(typeT); node.textContent = ''; var n = 0, chars = Array.from(text);
    var tick = function () { n += 2; node.textContent = chars.slice(0, n).join(''); if (n < chars.length) typeT = setTimeout(tick, 22); };
    tick();
  }

  async function show(i) {
    idx = i; var st = steps[i];
    root.style.pointerEvents = 'none';
    if (st.before) { try { await st.before(); } catch (e) {} await sleep(st.wait || 380); }
    var t = findTarget(st.sel);
    if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); await sleep(360); }
    var vw = window.innerWidth, vh = window.innerHeight;
    var r = t ? t.getBoundingClientRect() : null, pad = st.pad != null ? st.pad : 8;
    if (r) {
      var maxH = vh * (st.cap || 0.5), top = Math.max(6, r.top - pad), h = Math.min(r.height + pad * 2, maxH);
      var left = Math.max(6, r.left - pad), w = Math.min(r.width + pad * 2, vw - 12);
      hole.classList.remove('none'); Object.assign(hole.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px' });
      var below = top + h / 2 < vh * 0.5;   // 目標在上半部 → 說明框放下面
      var ax = Math.min(vw - 52, Math.max(6, left + w / 2 - 23));
      arrow.style.display = 'block'; arrow.className = 'tr-arrow ' + (below ? 'up' : 'down');
      arrow.style.left = ax + 'px'; arrow.style.top = (below ? top + h + 8 : top - 54) + 'px';
      card.style.top = below ? Math.min(vh - 210, top + h + 62) + 'px' : Math.max(10, top - 62 - 190) + 'px';
    } else {
      hole.classList.add('none'); arrow.style.display = 'none';
      card.style.top = Math.max(20, vh * 0.32) + 'px';
    }
    card.querySelector('.tr-t').textContent = (st.title || '').replace('{name}', M.name);
    type(card.querySelector('.tr-x'), st.text || '');
    card.querySelector('.tr-dots').innerHTML = steps.map(function (_, k) { return '<i class="' + (k === i ? 'on' : '') + '"></i>'; }).join('');
    var last = i === steps.length - 1;
    card.querySelector('.tr-prev').style.display = i > 0 && !last ? '' : 'none';
    card.querySelector('.tr-skip').style.display = last ? 'none' : '';
    card.querySelector('.tr-next').textContent = i === 0 ? (st.go || '開始導覽') : last ? '開始使用 🎉' : '下一步';
    if (last) confetti();
    root.style.pointerEvents = '';
  }

  function confetti() {
    var cs = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
    for (var k = 0; k < 60; k++) { var c = el('i', 'tr-conf'); c.style.left = Math.random() * 100 + '%'; c.style.background = cs[k % cs.length]; c.style.animationDuration = 1.6 + Math.random() * 1.8 + 's'; c.style.animationDelay = Math.random() * 0.6 + 's'; root.appendChild(c); }
  }

  function end(done) {
    clearTimeout(typeT); window.removeEventListener('resize', onResize);
    if (root) root.remove(); root = null;
    try { localStorage.setItem('ems_tour_v1', done ? 'done' : 'skip'); } catch (e) {}
    if (opts && opts.onEnd) try { opts.onEnd(done); } catch (e) {}
  }
  var rT; function onResize() { clearTimeout(rT); rT = setTimeout(function () { if (root) show(idx); }, 200); }

  window.EmsTour = {
    mascots: MASCOTS,
    seen: function () { try { return !!localStorage.getItem('ems_tour_v1'); } catch (e) { return true; } },
    start: function (s, o) {
      if (root) return; ensureCss(); steps = s; opts = o || {};
      root = el('div', 'tr-root'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '新手教學');
      root.appendChild(el('div', 'tr-block')); hole = el('div', 'tr-hole none'); root.appendChild(hole);
      arrow = el('div', 'tr-arrow', ARROW); arrow.style.display = 'none'; root.appendChild(arrow);
      M = pickMascot(opts.mascot);
      card = el('div', 'tr-card', M.svg + '<div class="tr-bub"><span class="tr-name">' + M.name + '</span><div class="tr-t"></div><div class="tr-x"></div><div class="tr-ft"><div class="tr-dots"></div><button class="tr-b tr-skip">跳過</button><button class="tr-b tr-prev">上一步</button><button class="tr-b tr-next">下一步</button></div></div>');
      root.appendChild(card); document.body.appendChild(root);
      card.querySelector('.tr-next').onclick = function () { if (idx >= steps.length - 1) end(true); else show(idx + 1); };
      card.querySelector('.tr-prev').onclick = function () { if (idx > 0) show(idx - 1); };
      card.querySelector('.tr-skip').onclick = function () { end(false); };
      window.addEventListener('resize', onResize);
      show(0);
    },
    end: function () { if (root) end(false); },
  };
})();
