// 저널 그림 드라이브 연결 (journal-img 스레드). img/drive-map.js 다음에 불러요.
(function () {
  var M = window.IMG_DRIVE || {}, GONE = window.IMG_DRIVE_GONE || [];
  var base = location.pathname.replace(/[^/]*$/, '');
  function relOf(src) { try { var u = new URL(src, location.href); if (u.origin !== location.origin || u.pathname.indexOf(base) !== 0) return ''; return decodeURIComponent(u.pathname.slice(base.length)); } catch (e) { return ''; } }
  window.drvImg = function (p) { var id = M[relOf(p) || p]; return id ? 'https://lh3.googleusercontent.com/d/' + id : p; };
  // 서비스 워커가 없을 때(첫 방문, 막힌 iframe 등) 깨진 <img>는 드라이브 주소로 바꿔요.
  document.addEventListener('error', function (e) {
    var t = e.target; if (!t || t.tagName !== 'IMG' || t.getAttribute('data-drv')) return;
    var id = M[relOf(t.currentSrc || t.src)]; if (!id) return;
    t.setAttribute('data-drv', '1'); t.src = 'https://lh3.googleusercontent.com/d/' + id;
  }, true);
  if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
  var had = !!navigator.serviceWorker.controller;
  try {
    navigator.serviceWorker.register('sw-img.js', { updateViaCache: 'none' }).catch(function (e) { console.warn('[drive-img] 서비스 워커 등록 실패', e); });
  } catch (e) { return; }
  // GitHub에서 이미 뺀 그림이 있으면, 처음 한 번만 서비스 워커가 켜진 뒤 새로고침해서 배경 그림까지 맞춰요.
  if (!had && GONE.length) navigator.serviceWorker.addEventListener('controllerchange', function () {
    try { if (sessionStorage.getItem('drvimg_rl')) return; sessionStorage.setItem('drvimg_rl', '1'); } catch (e) { return; }
    location.reload();
  });
})();
