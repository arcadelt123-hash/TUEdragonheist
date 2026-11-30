/* ===== 폰 화면 (오프라인 저널 · 온라인 저널 공용) =====
   - 폭 760px 이하에서: 위쪽 메뉴를 숨기고 아래쪽 탭바 + '더보기' 판을 보여 줘요.
     탭바 버튼은 원래 위쪽 메뉴 버튼을 그대로 눌러요(기능은 원래 것 그대로).
   - 길게 누르기 = 우클릭 메뉴, 두 번 톡톡 = 더블클릭, 메뉴가 없으면 버튼 설명(title)을 말풍선으로.
   다른 스크립트에서 버튼 더하기: mobBar.add({ id, label, icon, onClick, main: true|false, gm: true|false, order })
*/
(function () {
  'use strict';
  var MQ = window.matchMedia('(max-width: 760px)');
  var $ = function (id) { return document.getElementById(id); };
  var isGM = function () { try { return !!(AUTH_S.gm && !(typeof plView === 'function' && plView())); } catch (e) { return false; } };
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // 아래쪽 탭바의 기본 칸: 위쪽 메뉴 버튼 id와 이름
  var MAIN = [
    { src: 'tab-active', label: '퀘스트', order: 20 },
    { src: 'tab-npcs', label: '도감', order: 30 },
    { src: 'tab-journal', label: '기록실', order: 40 },
    { src: 'tab-shop', label: '상점', order: 50 }
  ];
  var EXTRA = [];   // mobBar.add 로 더한 것
  var NAMES = {   // 더보기 판에서 보일 짧은 이름 (없으면 title/aria-label)
    'tab-board': '퀘스트 보드', 'tab-map': '지도', 'lg-chip': '세션 로그', 'tab-timeline': '타임라인',
    'top-add-btn': '퀘스트 추가', 'plv-btn': 'PL 화면', 'gmb-btn': 'GM 보드', 'gmcast-btn': 'GM 메세지', 'shoplive-btn': '상점 현황',
    'qtrash-btn': '휴지통', 'sellreq-btn': '판매 요청', 'presence-btn': '접속 중', 'cal-chip': '일정'
  };

  var EMOJI = {};   // 그림 글자(이모지)는 쓰지 않아요: 아이콘이 없으면 이름 첫 글자
  function shown(el) { if (!el) return false; if (el.style.display === 'none') return false; var cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; }
  function iconOf(el) { if (!el) return ''; var im = el.querySelector('img'), src = im && im.getAttribute('src'); return src || EMOJI[el.id] || ''; }
  function badgeOf(el) { if (!el) return ''; var b = el.querySelector('span[id$="-n"]'); var t = b && b.textContent.trim(); return t && t !== '0' ? t : ''; }
  function labelOf(el) { if (!el) return ''; return NAMES[el.id] || el.getAttribute('aria-label') || el.title || el.textContent.trim().slice(0, 10); }
  function icHtml(ic, txt) { return ic ? (/^(data:|https?:|\.?\/|[\w-]+\/)/.test(ic) ? '<img src="' + esc(ic) + '" alt="">' : '<span class="mb-ic">' + ic + '</span>') : '<span class="mb-ic">' + esc((txt || '·').slice(0, 1)) + '</span>'; }

  function mainItems() {
    var gm = isGM();
    var L = MAIN.map(function (m) { var el = $(m.src); return el && el.style.display !== 'none' ? { key: m.src, label: m.label, icon: iconOf(el), on: el.classList.contains('active'), click: function () { el.click(); }, order: m.order } : null; }).filter(Boolean);
    EXTRA.filter(function (x) { return x.main && (!x.gm || gm) && (!x.show || x.show()); }).forEach(function (x) { L.push({ key: x.id, label: x.label, icon: x.icon || "", on: !!(x.active && x.active()), click: x.onClick, order: x.order || 10, badge: x.badge ? x.badge() : '' }); });
    L.sort(function (a, b) { return a.order - b.order; });
    if (L.some(function (x) { return x.on && EXTRA.some(function (e) { return e.id === x.key; }); })) L.forEach(function (x) { if (!EXTRA.some(function (e) { return e.id === x.key; })) x.on = false; });
    return L.slice(0, 5);
  }
  function moreItems() {
    var used = {}; MAIN.forEach(function (m) { used[m.src] = 1; });
    var out = { go: [], tool: [], gm: [] };
    // 위쪽 메뉴의 나머지 칸
    document.querySelectorAll('.top-bar .tab-group > button, .top-bar .action-group > button, .top-bar > .cal-chip').forEach(function (el) {
      if (!el.id && !el.getAttribute('aria-label') && !el.title) return;
      if (used[el.id] || el.classList.contains('nav-hide-btn') || !shown(el)) return;
      var it = { key: el.id || labelOf(el), label: labelOf(el), icon: iconOf(el), badge: badgeOf(el), click: function () { el.click(); } };
      if (el.closest('.tab-group')) out.go.push(it);
      else if (/^(plv|gmb|gmcast|shoplive|qtrash|sellreq)-btn$/.test(el.id)) out.gm.push(it);
      else out.tool.push(it);
    });
    var gm = isGM();
    EXTRA.filter(function (x) { return !x.main && (!x.gm || gm) && (!x.show || x.show()); }).forEach(function (x) { (x.gm ? out.gm : out.tool).unshift({ key: x.id, label: x.label, icon: x.icon || "", click: x.onClick, badge: x.badge ? x.badge() : '' }); });
    return out;
  }

  var lastSig = '';
  function drawBar() {
    var on = MQ.matches; document.body.classList.toggle('mob', on);
    var bar = $('mob-bar'); if (!on) { if (bar) bar.innerHTML = ''; lastSig = ''; return; }
    if (!bar) { bar = document.createElement('nav'); bar.id = 'mob-bar'; bar.setAttribute('aria-label', '아래쪽 메뉴'); document.body.appendChild(bar); }
    try { var tp = $('tut-panel'), bt = bar.getBoundingClientRect().top; if (tp && bt > 0) { var tr = tp.getBoundingClientRect(); if (tr.height && tr.bottom > bt - 4) { tp.style.top = 'auto'; tp.style.bottom = (innerHeight - bt + 8) + 'px'; } } } catch (e) {}   // 안내 창이 탭바를 덮지 않게
    var L = mainItems(), more = moreItems(), moreBadge = more.gm.concat(more.tool).some(function (x) { return x.badge; });
    var sig = JSON.stringify(L.map(function (x) { return [x.key, x.label, x.icon.length, x.on, x.badge]; })) + moreBadge;
    if (sig === lastSig) return; lastSig = sig;
    bar.innerHTML = L.map(function (x, i) { return '<button type="button" data-i="' + i + '" class="' + (x.on ? 'on' : '') + '">' + icHtml(x.icon, x.label) + '<span class="mb-t">' + esc(x.label) + '</span>' + (x.badge ? '<i class="mb-dot">' + esc(x.badge) + '</i>' : '') + '</button>'; }).join('')
      + '<button type="button" data-more="1">' + icHtml('☰') + '<span class="mb-t">더보기</span>' + (moreBadge ? '<i class="mb-dot">!</i>' : '') + '</button>';
    bar.querySelectorAll('button[data-i]').forEach(function (b) { b.onclick = function () { closeMore(); try { L[+b.dataset.i].click(); } catch (e) { console.error(e); } setTimeout(drawBar, 60); try { window.scrollTo({ top: 0 }); } catch (e) {} }; });
    bar.querySelector('[data-more]').onclick = openMore;
  }
  function closeMore() { var m = $('mob-more'); if (m) m.classList.remove('open'); }
  function openMore() {
    var m = $('mob-more'); if (!m) { m = document.createElement('div'); m.id = 'mob-more'; document.body.appendChild(m); m.addEventListener('click', function (e) { if (e.target === m) closeMore(); }); }
    var more = moreItems(), acts = [];
    var grid = function (title, L) { if (!L.length) return ''; return '<h4>' + esc(title) + '</h4><div class="mm-grid">' + L.map(function (x) { acts.push(x.click); return '<button type="button" data-a="' + (acts.length - 1) + '">' + icHtml(x.icon, x.label) + '<span>' + esc(x.label) + '</span>' + (x.badge ? '<i class="mb-dot">' + esc(x.badge) + '</i>' : '') + '</button>'; }).join('') + '</div>'; };
    var st = ''; try { var s = $('sync-text'); st = s ? s.textContent.trim() : ''; } catch (e) {}
    m.innerHTML = '<div class="mm-sheet"><div class="mm-grab"></div>' + grid('화면', more.go) + grid('도구', more.tool) + (more.gm.length ? grid('GM', more.gm) : '') + '<h4>메뉴</h4><div class="mm-grid"><button type="button" data-top="1">' + icHtml('▤') + '<span>위쪽 메뉴 ' + (document.body.classList.contains('mob-top') ? '숨기기' : '보기') + '</span></button></div>' + (st ? '<div class="mm-st">' + esc(st) + '</div>' : '') + '</div>';
    m.querySelectorAll('[data-a]').forEach(function (b) { b.onclick = function () { closeMore(); try { acts[+b.dataset.a](); } catch (e) { console.error(e); } setTimeout(drawBar, 60); }; });
    m.querySelector('[data-top]').onclick = function () { document.body.classList.toggle('mob-top'); closeMore(); try { window.scrollTo({ top: 0 }); } catch (e) {} };
    m.classList.add('open');
  }

  // ---- 길게 누르기 → 우클릭(contextmenu), 두 번 톡톡 → 더블클릭 (폰에서) ----
  var LP = { t: null, x: 0, y: 0, el: null, fired: false }, lastTap = { t: 0, x: 0, y: 0, el: null }, synthDbl = 0;
  function tip(el, x, y) {
    var t = el && el.closest && el.closest('[title]'); var s = t && t.getAttribute('title'); if (!s) return;
    var d = $('mob-tip'); if (!d) { d = document.createElement('div'); d.id = 'mob-tip'; document.body.appendChild(d); }
    d.textContent = s; d.style.display = 'block'; var w = d.offsetWidth, h = d.offsetHeight;
    d.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px'; d.style.top = Math.max(8, y - h - 18) + 'px';
    clearTimeout(tip._t); tip._t = setTimeout(function () { d.style.display = 'none'; }, 2200);
  }
  // 안드로이드는 길게 누르면 브라우저가 스스로 contextmenu를 보내고, 아이폰은 안 보내요. 둘 중 먼저 온 한 번만 써요.
  document.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) { clearTimeout(LP.t); return; }
    var t = e.touches[0]; LP.x = t.clientX; LP.y = t.clientY; LP.el = e.target; LP.fired = false; LP.synth = false; clearTimeout(LP.t);
    if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    LP.t = setTimeout(function () {
      if (LP.fired) return; LP.fired = true; LP.synth = true; LP.at = Date.now();
      LP.el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: LP.x, clientY: LP.y, screenX: LP.x, screenY: LP.y, button: 2, view: window }));
      try { navigator.vibrate && navigator.vibrate(15); } catch (x) {}
    }, 520);
  }, { passive: true });
  document.addEventListener('touchmove', function (e) { var t = e.touches[0]; if (t && (Math.abs(t.clientX - LP.x) > 10 || Math.abs(t.clientY - LP.y) > 10)) clearTimeout(LP.t); }, { passive: true });
  document.addEventListener('touchend', function (e) {
    clearTimeout(LP.t);
    if (LP.fired) { if (e.cancelable) e.preventDefault(); LP.fired = false; return; }   // 길게 누른 뒤 손을 뗄 때 클릭이 또 눌리지 않게
    var t = e.changedTouches[0], now = Date.now();
    if (now - lastTap.t < 320 && Math.abs(t.clientX - lastTap.x) < 24 && Math.abs(t.clientY - lastTap.y) < 24 && lastTap.el === e.target) {
      lastTap.t = 0; synthDbl = now;
      e.target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY, view: window }));
      return;
    }
    lastTap = { t: now, x: t.clientX, y: t.clientY, el: e.target };
  });
  document.addEventListener('touchcancel', function () { clearTimeout(LP.t); }, { passive: true });
  // 브라우저가 스스로 만든 더블클릭이 겹치면 한 번만
  document.addEventListener('dblclick', function (e) { if (e.isTrusted && synthDbl && Date.now() - synthDbl < 500) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  // 브라우저가 보낸 길게 누르기(contextmenu): 우리가 이미 보냈으면 버리고, 아니면 우리 것으로 쳐요
  window.addEventListener('contextmenu', function (e) {
    if (!e.isTrusted || !('ontouchstart' in window)) return;
    if (e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]')) return;
    if (LP.fired && Date.now() - (LP.at || 0) < 1500 && LP.el === e.target && LP.synth) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    LP.fired = true; clearTimeout(LP.t);
  }, true);
  // 아무도 메뉴를 안 열었으면: 버튼 설명(title)을 말풍선으로 보여 주고, 브라우저 기본 메뉴(이미지 저장 등)는 막아요
  window.addEventListener('contextmenu', function (e) {
    if (!MQ.matches || (e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]'))) return;
    if (!e.defaultPrevented) tip(e.target, e.clientX, e.clientY);
    e.preventDefault();
  });

  // ---- 퀘스트 보드: 두 손가락으로 확대·축소 ----
  var PZ = null;
  document.addEventListener('touchstart', function (e) {
    var b = e.target.closest && e.target.closest('#qboard'); if (!b || e.touches.length !== 2 || typeof setBoardZoom !== 'function' || typeof bz !== 'function') return;
    var a = e.touches[0], c = e.touches[1], r = b.getBoundingClientRect();
    PZ = { d: Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY) || 1, z: bz(), cx: (a.clientX + c.clientX) / 2 - r.left, cy: (a.clientY + c.clientY) / 2 - r.top };
    clearTimeout(LP.t);
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!PZ || e.touches.length !== 2) return; e.preventDefault();
    var a = e.touches[0], c = e.touches[1], d = Math.hypot(a.clientX - c.clientX, a.clientY - c.clientY);
    try { setBoardZoom(PZ.z * d / PZ.d, PZ.cx, PZ.cy); } catch (x) {}
  }, { passive: false });
  document.addEventListener('touchend', function (e) { if (PZ && e.touches.length < 2) PZ = null; });

  window.mobBar = {
    add: function (o) { EXTRA = EXTRA.filter(function (x) { return x.id !== o.id; }); EXTRA.push(o); lastSig = ''; drawBar(); },
    refresh: function () { lastSig = ''; drawBar(); },
    openMore: openMore, closeMore: closeMore
  };
  if (MQ.addEventListener) MQ.addEventListener('change', drawBar); else if (MQ.addListener) MQ.addListener(drawBar);
  document.addEventListener('click', function () { setTimeout(drawBar, 80); }, true);
  function boot() { drawBar(); setInterval(drawBar, 1200); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
