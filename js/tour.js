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
    '.tr-mascot{flex:none;width:92px;height:112px;margin-bottom:-4px;animation:trMas 2.4s ease-in-out infinite;filter:drop-shadow(0 6px 10px rgba(0,0,0,.35))}' +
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

  // 小救：原創救護義消吉祥物
  var MASCOT = '<svg class="tr-mascot" viewBox="0 0 92 112" aria-hidden="true">' +
    '<ellipse cx="46" cy="108" rx="26" ry="4" fill="rgba(0,0,0,.25)"/>' +
    '<path d="M24 74c0-12 10-20 22-20s22 8 22 20v20c0 6-5 10-11 10H35c-6 0-11-4-11-10z" fill="#f97316"/>' +
    '<path d="M24 84h44v7H24z" fill="#fde047"/><path d="M41 60h10v44H41z" fill="#fb923c" opacity=".6"/>' +
    '<rect x="38" y="66" width="16" height="16" rx="3" fill="#fff"/><path d="M44 68h4v12h-4z M40 72h12v4H40z" fill="#dc2626"/>' +
    '<path d="M18 76c-6 2-8 8-4 12l6 2" stroke="#f97316" stroke-width="8" stroke-linecap="round" fill="none"/>' +
    '<path d="M74 74c8-6 10-14 8-20" stroke="#f97316" stroke-width="8" stroke-linecap="round" fill="none"/><circle cx="82" cy="52" r="6" fill="#ffe0c2"/>' +
    '<circle cx="46" cy="36" r="25" fill="#ffe0c2"/>' +
    '<path d="M22 32c0-16 11-25 24-25s24 9 24 25c-6-5-14-7-24-7s-18 2-24 7z" fill="#fff"/>' +
    '<path d="M21 33c6-6 15-8 25-8s19 2 25 8l-2 4c-6-4-14-6-23-6s-17 2-23 6z" fill="#e2e8f0"/>' +
    '<rect x="41" y="9" width="10" height="14" rx="2" fill="#dc2626"/><rect x="39" y="12" width="14" height="8" rx="2" fill="#dc2626"/>' +
    '<ellipse cx="37" cy="42" rx="4" ry="5" fill="#1e293b"/><ellipse cx="55" cy="42" rx="4" ry="5" fill="#1e293b"/>' +
    '<circle cx="38.5" cy="40" r="1.5" fill="#fff"/><circle cx="56.5" cy="40" r="1.5" fill="#fff"/>' +
    '<ellipse cx="31" cy="50" rx="4" ry="2.5" fill="#fca5a5" opacity=".8"/><ellipse cx="61" cy="50" rx="4" ry="2.5" fill="#fca5a5" opacity=".8"/>' +
    '<path d="M41 51q5 5 10 0" stroke="#1e293b" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';
  var ARROW = '<svg viewBox="0 0 46 46"><path d="M23 44 4 22h12V2h14v20h12z" fill="#ef4444" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>';

  var root, hole, arrow, card, steps, idx, opts, typeT;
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
    card.querySelector('.tr-t').textContent = st.title || '';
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
    seen: function () { try { return !!localStorage.getItem('ems_tour_v1'); } catch (e) { return true; } },
    start: function (s, o) {
      if (root) return; ensureCss(); steps = s; opts = o || {};
      root = el('div', 'tr-root'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '新手教學');
      root.appendChild(el('div', 'tr-block')); hole = el('div', 'tr-hole none'); root.appendChild(hole);
      arrow = el('div', 'tr-arrow', ARROW); arrow.style.display = 'none'; root.appendChild(arrow);
      card = el('div', 'tr-card', MASCOT + '<div class="tr-bub"><span class="tr-name">小救</span><div class="tr-t"></div><div class="tr-x"></div><div class="tr-ft"><div class="tr-dots"></div><button class="tr-b tr-skip">跳過</button><button class="tr-b tr-prev">上一步</button><button class="tr-b tr-next">下一步</button></div></div>');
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
