// 제작 재료·레시피 (GM) — 2026-12-03
// GM이 저널에서 재료·레시피·특성·레시피 책을 그림과 함께 만들어요. state.boardTex.craft 에 저장되고,
// Roll20 도우미 확장이 '자 연결' 캐릭터 craft_data 속성으로 옮기면 Roll20 Mod 제작(!제작)이 GM 핸드아웃 줄과 합쳐 읽어요.
// 줄 형식은 Mod 핸드아웃과 같아요: 재료 | 레시피 | 특성 | 책.
(function () {
  'use strict';
  var KINDS = ['단단한 나무', '가지', '깃털', '큰 새 깃털', '촉 재료', '뼈나 조개껍데기', '끈', '거미줄 실', '가죽', '기름·송진', '치유 약초', '쓴 약초', '소금·보존', '장신구 재료', '고기', '천', '빈 병', '소리 나는 것', '버섯 포자 가루나 이탄', '버섯 포자 가루', '마른 짚', '약초·음식', '진주층 조개', '상어 이빨', '엄니', '뿔', '수정 조각', '독 있는 두꺼비 피부',
    '화살', '그리폰 깃털', '그리폰·히포그리프 깃털', '등불버섯', '파이어 라이컨', '에테르 섞인 수정', '얼음 속 수정', '검은 연꽃 꽃잎', '유황 가루', '흰 사슴 뿔', '바다 진주'];
  var TOOLS = ['목공 도구', '약초상 도구', '요리 도구', '가죽 도구', '직조 도구', '보석공 도구', '연금술 도구', '독 제조 도구', '대장 도구', '서예가 도구'];
  var TIMES = ['저녁 1', '저녁 2', '저녁 3', '하루', '2일', '3일', '5일'];
  var TABS = [['mats', '재료'], ['recipes', '레시피'], ['traits', '특성'], ['books', '레시피 책']];
  var CR = { tab: 'mats', open: {}, q: '' };
  var $ = function (i) { return document.getElementById(i); };
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var isGm = function () { try { return !!(AUTH_S && AUTH_S.gm) && !(typeof plView === 'function' && plView()); } catch (e) { return false; } };
  var nid = function (p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  var clean = function (s, n) { return String(s == null ? '' : s).replace(/[|\n\r<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 80); };
  function D() { if (!state.boardTex) state.boardTex = {}; var c = state.boardTex.craft; if (!c || typeof c !== 'object') c = state.boardTex.craft = {}; TABS.forEach(function (t) { if (!Array.isArray(c[t[0]])) c[t[0]] = []; }); return c; }
  function save() { var c = D(); c.t = Date.now(); try { persistState(); } catch (e) {} }
  // Mod 핸드아웃과 같은 줄 (미리보기 · Mod가 그대로 읽음)
  function lineOf(k, x) {
    if (k === 'mats') return ['재료', clean(x.names, 120), clean(x.kind, 30), clean(x.tr, 60)].concat(x.sp ? ['특별'] : []).join(' | ');
    if (k === 'traits') return ['특성', clean(x.name, 30), clean(x.eff, 100)].concat(x.only ? [clean(x.only, 30)] : []).join(' | ');
    if (k === 'books') return ['책', clean(x.name, 60), clean(x.recipes, 300)].join(' | ');
    var f = ['레시피', clean(x.name, 60), clean(x.need, 160) || '없음'];
    if (x.tool) f.push(clean(x.tool, 20) + (x.dc ? ' DC ' + (+x.dc || 10) : ''));
    if (x.time) f.push(clean(x.time, 10)); if (x.tr) f.push(clean(x.tr, 200)); if (x.btl) f.push('용기: 빈 병'); if (x.book) f.push('책: ' + clean(x.book, 60));
    if (x.out) f.push('→ ' + clean(x.out, 60)); if (+x.gp > 0) f.push((+x.gp | 0) + ' gp'); if (x.town) f.push('판달린');
    return f.join(' | ');
  }
  window.craftLines = function () { var c = D(), L = []; ['mats', 'traits', 'books', 'recipes'].forEach(function (k) { c[k].forEach(function (x) { if (!x.off) L.push(lineOf(k, x)); }); }); return L; };
  // 그림: 정사각 128px로 줄여 드라이브에 올리고 https 주소를 써요 (Roll20 채팅은 https 그림만 보여요). 실패하면 줄인 그림을 그대로 저장
  function shrink(f) { return new Promise(function (ok, no) { var rd = new FileReader(); rd.onerror = no; rd.onload = function () { var im = new Image(); im.onerror = no; im.onload = function () {
    var S = 128, k = Math.min(S / im.width, S / im.height, 1), w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k)), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h); ok(c.toDataURL('image/png')); }; im.src = rd.result; }; rd.readAsDataURL(f); }); }
  async function upload(du) {
    try { var m = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]*)$/i.exec(du); if (!m || typeof fetchT !== 'function' || typeof execUrl !== 'function') return du;
      var res = await fetchT(execUrl(), { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ __img: 1, data: m[2], name: 'craft_' + Date.now().toString(36) + '.png', type: m[1] }) }, 90000);
      return res && res.status === 'OK' && res.id ? 'https://lh3.googleusercontent.com/d/' + res.id : du; } catch (e) { return du; } }
  window.craftImgPick = function (k, id, inp) { var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return; var x = D()[k].find(function (y) { return y.id === id; }); if (!x) return;
    shrink(f).then(function (du) { x.img = du; draw(); try { showToast('그림을 올리는 중이에요…'); } catch (e) {} return upload(du); }).then(function (u) { x.img = u; save(); draw(); try { showToast(/^https:/.test(u) ? '그림을 올렸어요.' : '그림은 저널에만 보여요 (드라이브 업로드 실패, Roll20에는 안 보여요).'); } catch (e) {} }, function () { try { showToast('그림을 못 읽었어요.'); } catch (e) {} }); };
  window.craftImgUrl = function (k, id) { var x = D()[k].find(function (y) { return y.id === id; }); if (!x) return; var u = prompt('그림 주소 (https://…, 비우면 그림 없음)', /^https:/.test(x.img || '') ? x.img : ''); if (u == null) return; u = u.trim(); if (u && !/^https:\/\//.test(u)) return showToast('https:// 주소만 돼요.'); x.img = u; save(); draw(); };
  window.craftSet = function (k, id, f, el) { var x = D()[k].find(function (y) { return y.id === id; }); if (!x) return; x[f] = el.type === 'checkbox' ? (el.checked ? 1 : 0) : el.value; clearTimeout(CR.st); CR.st = setTimeout(save, 600);
    var pv = document.querySelector('[data-crpv="' + id + '"]'); if (pv) pv.textContent = lineOf(k, x); };
  window.craftAdd = function (k) { var c = D(), x = { id: nid(k.charAt(0)) }; if (k === 'recipes') { x.time = '저녁 1'; x.tool = ''; } c[k].unshift(x); CR.open[x.id] = 1; save(); draw(); setTimeout(function () { var i = document.querySelector('[data-crfirst="' + x.id + '"]'); if (i) i.focus(); }, 30); };
  window.craftDel = async function (k, id) { var c = D(), x = c[k].find(function (y) { return y.id === id; }); if (!x) return; var ok = typeof jConfirm === 'function' ? await jConfirm((x.name || x.names || '이 줄') + '을(를) 지울까요?') : confirm('지울까요?'); if (!ok) return; c[k] = c[k].filter(function (y) { return y.id !== id; }); save(); draw(); };
  window.craftTog = function (id) { CR.open[id] = !CR.open[id]; draw(); };
  window.craftTab = function (k) { CR.tab = k; draw(); };
  window.craftQ = function (el) { CR.q = el.value; draw(true); };
  function inp(k, x, f, ph, w, first) { return '<input type="text" value="' + E(x[f] || '') + '" placeholder="' + E(ph) + '" style="width:' + (w || '100%') + ';padding:4px 6px;border:1px solid #c9b88f;border-radius:5px;background:#fffdf6" oninput="craftSet(\'' + k + '\',\'' + x.id + '\',\'' + f + '\',this)"' + (first ? ' data-crfirst="' + x.id + '"' : '') + (f === 'kind' ? ' list="cr-kinds"' : f === 'book' ? ' list="cr-books"' : '') + '>'; }
  function chk(k, x, f, lab) { return '<label style="white-space:nowrap;font-size:.82rem"><input type="checkbox"' + (x[f] ? ' checked' : '') + ' onchange="craftSet(\'' + k + '\',\'' + x.id + '\',\'' + f + '\',this)"> ' + E(lab) + '</label>'; }
  function sel(k, x, f, opts, none) { return '<select style="padding:4px;border:1px solid #c9b88f;border-radius:5px;background:#fffdf6" onchange="craftSet(\'' + k + '\',\'' + x.id + '\',\'' + f + '\',this)">' + (none != null ? '<option value="">' + E(none) + '</option>' : '') + opts.map(function (o) { return '<option' + (o === x[f] ? ' selected' : '') + '>' + E(o) + '</option>'; }).join('') + '</select>'; }
  function lab(t, h) { return '<label style="display:flex;flex-direction:column;gap:2px;font-size:.75rem;color:#6b5a3a;flex:1;min-width:130px">' + E(t) + h + '</label>'; }
  function imgBox(k, x) { var u = x.img || ''; return '<div style="flex:none;display:flex;flex-direction:column;align-items:center;gap:3px">' +
    (u ? '<img src="' + E(u) + '" alt="" style="width:56px;height:56px;object-fit:contain;border:1px solid #c9b88f;border-radius:8px;background:#fff">' : '<div style="width:56px;height:56px;border:1px dashed #c9b88f;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:.7rem;color:#a08a5a">그림 없음</div>') +
    '<span style="display:flex;gap:3px"><label class="btn btn-secondary" style="padding:1px 6px;font-size:.7rem;cursor:pointer">올리기<input type="file" accept="image/*" hidden onchange="craftImgPick(\'' + k + '\',\'' + x.id + '\',this)"></label><button class="btn btn-secondary" style="padding:1px 6px;font-size:.7rem" onclick="craftImgUrl(\'' + k + '\',\'' + x.id + '\')">주소</button></span>' +
    (u && !/^https:/.test(u) ? '<span style="font-size:.65rem;color:#a33">Roll20엔 안 보여요</span>' : '') + '</div>'; }
  function form(k, x) {
    if (k === 'mats') return lab('가방 이름 (쉼표로 여러 개)', inp(k, x, 'names', '예: 올빼미 깃털, 부엉이 깃털', '', 1)) + lab('종류 (새 이름이면 새 종류)', inp(k, x, 'kind', '예: 깃털')) + lab('특성 (쉼표로 여러 개)', inp(k, x, 'tr', '예: 조용함')) +
      '<div style="flex-basis:100%;display:flex;gap:12px;align-items:center">' + chk(k, x, 'sp', '특별 재료 (이 종류를 콕 집은 레시피에만)') + chk(k, x, 'off', '잠시 끄기') + '</div>' + lab('설명 (저널에만)', inp(k, x, 'note', '어디서 나는지, 생김새…'));
    if (k === 'traits') return lab('특성 이름', inp(k, x, 'name', '예: 조용함', '', 1)) + lab('효과', inp(k, x, 'eff', '예: 쏴도 숨은 상태 판정 불리 없음')) + lab('이 말이 든 레시피에만 (비우면 모두)', inp(k, x, 'only', '예: 화살')) + '<div style="flex-basis:100%">' + chk(k, x, 'off', '잠시 끄기') + '</div>';
    if (k === 'books') return lab('책 이름 (가방·시트에 이 이름이 있으면 열려요)', inp(k, x, 'name', '예: 사냥꾼의 화살 공책', '', 1)) + lab('여는 레시피 (쉼표로)', inp(k, x, 'recipes', '예: 장거리 화살 10 (사거리 +20 ft), 별빛 화살 5')) + lab('설명 (저널에만)', inp(k, x, 'note', '어디서 구하는지…')) + '<div style="flex-basis:100%">' + chk(k, x, 'off', '잠시 끄기') + '</div>';
    return lab('레시피 이름 (기본 제작표와 같으면 그 줄을 바꿔요)', inp(k, x, 'name', '예: 별빛 화살 5', '', 1)) + lab('재료 (종류 개수 + 종류 개수)', inp(k, x, 'need', '예: 가지 1 + 별 조각 1 + 깃털 2')) +
      '<div style="flex-basis:100%;display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">' + lab('도구', sel(k, x, 'tool', TOOLS, '도구 없이')) + lab('DC (도구 있을 때, 10 이하는 판정 없음)', '<input type="number" min="5" max="30" value="' + E(x.dc || '') + '" placeholder="10" style="width:80px;padding:4px;border:1px solid #c9b88f;border-radius:5px" oninput="craftSet(\'recipes\',\'' + x.id + '\',\'dc\',this)">') +
      lab('시간', sel(k, x, 'time', TIMES)) + lab('재료비 gp', '<input type="number" min="0" value="' + E(x.gp || '') + '" placeholder="0" style="width:80px;padding:4px;border:1px solid #c9b88f;border-radius:5px" oninput="craftSet(\'recipes\',\'' + x.id + '\',\'gp\',this)">') + '</div>' +
      lab('결과 (비우면 이름 그대로, 예: 별빛 화살 5)', inp(k, x, 'out', '결과 이름 개수')) + lab('특성 효과 (특성: 효과 · 특성: 효과)', inp(k, x, 'tr', '예: 빛: 맞으면 1라운드 희미한 빛')) + lab('레시피 책', inp(k, x, 'book', '비우면 누구나')) +
      '<div style="flex-basis:100%;display:flex;gap:12px;align-items:center;flex-wrap:wrap">' + chk(k, x, 'btl', '다 쓰면 빈 병이 돌아와요') + chk(k, x, 'town', '마을에서 하루') + chk(k, x, 'off', '잠시 끄기') + '</div>' + lab('설명 (저널에만)', inp(k, x, 'note', '맛, 생김새, 쓰는 법…'));
  }
  function row(k, x) { var nm = x.name || x.names || '(이름 없음)', op = !!CR.open[x.id];
    return '<div style="border:1px solid #d8c9a3;border-radius:10px;background:#fbf6e9;margin:6px 0;' + (x.off ? 'opacity:.55;' : '') + '">' +
      '<div style="display:flex;align-items:center;gap:8px;padding:6px 8px;cursor:pointer" onclick="craftTog(\'' + x.id + '\')">' + (x.img ? '<img src="' + E(x.img) + '" alt="" style="width:30px;height:30px;object-fit:contain;border-radius:6px;background:#fff">' : '<span style="width:30px;height:30px;border-radius:6px;background:#efe4c8;display:inline-block"></span>') +
      '<b style="flex:none">' + E(nm) + '</b><code data-crpv="' + x.id + '" style="flex:1;min-width:0;font-size:.72rem;color:#7a6a48;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + E(lineOf(k, x)) + '</code>' +
      '<button class="btn btn-danger" style="padding:1px 8px;font-size:.72rem" onclick="event.stopPropagation();craftDel(\'' + k + '\',\'' + x.id + '\')">지우기</button><span style="opacity:.6">' + (op ? '▲' : '▼') + '</span></div>' +
      (op ? '<div style="display:flex;gap:10px;padding:4px 10px 10px;align-items:flex-start">' + (k !== 'traits' ? imgBox(k, x) : '') + '<div style="flex:1;display:flex;flex-wrap:wrap;gap:6px 10px">' + form(k, x) + '</div></div>' : '') + '</div>'; }
  var HELP = { mats: '가방에 들어오는 재료 이름을 제작 재료 종류로 셈해요. 이미 있는 종류(예: 깃털)에 이름을 더하거나, 새 종류를 만들 수 있어요. 특성을 붙이면 그 재료로 만든 결과에 효과가 붙어요.',
    recipes: '재료는 종류 이름과 개수로 적어요(예: 가지 2 + 깃털 2 + 촉 재료 1). 기본 제작표와 같은 이름이면 그 레시피를 바꿔요. 그림은 Roll20 제작 카드 버튼 옆에 나와요.',
    traits: '재료에 붙인 특성의 기본 효과예요. 레시피 쪽에 효과를 적으면 그게 먼저예요.',
    books: '책을 가방이나 시트에 가진 PC에게만 레시피가 보여요. 레시피 줄의 "레시피 책" 칸으로도 정할 수 있어요.' };
  function draw(keepFocus) { var ov = $('cr-ov'); if (!ov || ov.style.display === 'none') return; var c = D(), k = CR.tab, q = String(CR.q || '').replace(/\s+/g, '').toLowerCase();
    var L = c[k].filter(function (x) { return !q || JSON.stringify(x).replace(/\s+/g, '').toLowerCase().indexOf(q) >= 0; });
    var newKinds = []; c.mats.forEach(function (m) { var v = String(m.kind || '').trim(); if (v && KINDS.indexOf(v) < 0 && newKinds.indexOf(v) < 0) newKinds.push(v); });
    $('cr-tabs').innerHTML = TABS.map(function (t) { return '<button class="btn ' + (t[0] === k ? '' : 'btn-secondary') + '" style="padding:3px 12px" onclick="craftTab(\'' + t[0] + '\')">' + t[1] + ' <small style="opacity:.7">' + c[t[0]].length + '</small></button>'; }).join('');
    $('cr-dl').innerHTML = '<datalist id="cr-kinds">' + KINDS.concat(newKinds).map(function (v) { return '<option value="' + E(v) + '">'; }).join('') + '</datalist><datalist id="cr-books">' + c.books.map(function (b) { return '<option value="' + E(b.name || '') + '">'; }).join('') + '</datalist>';
    $('cr-help').textContent = HELP[k];
    $('cr-list').innerHTML = L.length ? L.map(function (x) { return row(k, x); }).join('') : '<div style="padding:18px;text-align:center;opacity:.6">아직 없어요. 위의 ＋로 만들어요.</div>';
    var sy = c.t ? new Date(c.t) : null; $('cr-st').textContent = sy ? '마지막 저장 ' + ('0' + sy.getHours()).slice(-2) + ':' + ('0' + sy.getMinutes()).slice(-2) + ' · Roll20에는 확장이 10분 안에 옮겨요' : 'Roll20에는 확장이 10분 안에 옮겨요';
    if (!keepFocus) { var qi = $('cr-q'); if (qi && qi.value !== CR.q) qi.value = CR.q; } }
  window.craftOpen = function () { if (!isGm()) return; var ov = $('cr-ov');
    if (!ov) { ov = document.createElement('div'); ov.id = 'cr-ov'; ov.style.cssText = 'position:fixed;inset:0;z-index:8850;background:rgba(30,20,8,.45);display:flex;align-items:center;justify-content:center';
      ov.onclick = function (e) { if (e.target === ov) craftClose(); };
      ov.innerHTML = '<div style="width:min(860px,96vw);max-height:92vh;display:flex;flex-direction:column;background:#f4ecd8;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.4);overflow:hidden">' +
        '<div style="display:flex;align-items:center;gap:8px;padding:8px 12px;background:#2e1f0e;color:#f6ecd6"><b>제작 재료·레시피</b><span style="font-size:.75rem;opacity:.7">GM에게만 보여요 · Roll20 !제작에 들어가요</span><span style="flex:1"></span><button class="btn btn-secondary" style="padding:2px 10px" onclick="craftClose()">닫기</button></div>' +
        '<div style="display:flex;gap:6px;align-items:center;padding:8px 12px;flex-wrap:wrap"><span id="cr-tabs" style="display:flex;gap:4px;flex-wrap:wrap"></span><span style="flex:1"></span><input id="cr-q" type="search" placeholder="찾기" oninput="craftQ(this)" style="padding:4px 8px;border:1px solid #c9b88f;border-radius:6px;width:140px"><button class="btn btn-secondary" style="padding:3px 10px" onclick="craftPacks()" title="미리 만든 재료·레시피 묶음을 더해요">묶음</button><button class="btn" style="padding:3px 12px" onclick="craftAdd(CR_TAB())">＋ 새로</button></div>' +
        '<div id="cr-help" style="padding:0 12px 4px;font-size:.78rem;color:#6b5a3a"></div><div id="cr-dl"></div>' +
        '<div id="cr-list" style="flex:1;overflow:auto;padding:0 12px 8px"></div><div id="cr-st" style="padding:6px 12px;font-size:.72rem;color:#7a6a48;border-top:1px solid #d8c9a3"></div></div>';
      document.body.appendChild(ov); }
    ov.style.display = 'flex'; draw(); };
  // 미리 만든 묶음: craft-packs/*.json 을 id 기준으로 더해요 (이미 있는 id는 건너뛰어요, 지운 줄은 다시 안 생겨요)
  var PACKS = [['potions-1204', '물약·괴물 재료 묶음', '지역별 치유 물약·해독제, 몬스터 부산물 물약(등반·독·미끄러움 기름·수중 호흡·상급 치유), 기본 독·산 · 재료 9 · 레시피 10 · 책 3'],
    ['drinks-1205', '술·음료 묶음', '양조 술 7가지(싼 술은 벌칙만, 좋은 술은 한 능력 유리·다른 능력 불리, 1시간), 꿀 사과즙·보리차(HP 회복) · 재료 곡물·과일 · 책 1']];
  window.craftPacks = function () { var c = D(); c.packs = c.packs || [];
    var h = PACKS.map(function (p) { var done = c.packs.indexOf(p[0]) >= 0; return '<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #e3d6b4"><div style="flex:1"><b>' + E(p[1]) + '</b><div style="font-size:.75rem;color:#6b5a3a">' + E(p[2]) + '</div></div>' +
      (done ? '<span style="font-size:.78rem;color:#6b8a4a">더했어요</span>' : '<button class="btn" style="padding:2px 10px" onclick="craftPackAdd(\'' + p[0] + '\')">더하기</button>') + '</div>'; }).join('');
    $('cr-list').innerHTML = '<div style="padding:6px 0"><div style="font-size:.8rem;color:#6b5a3a;margin-bottom:4px">묶음을 더하면 재료·레시피·책이 목록에 들어가요. 더한 뒤 마음대로 고치거나 지워도 돼요.</div>' + h + '<div style="margin-top:8px"><button class="btn btn-secondary" style="padding:2px 10px" onclick="craftTab(CR_TAB())">목록으로</button></div></div>'; };
  window.craftPackAdd = async function (id) { var c = D(); c.packs = c.packs || []; if (c.packs.indexOf(id) >= 0) return craftPacks();
    try { var r = await fetch('craft-packs/' + id + '.json?v=' + Date.now()); if (!r.ok) throw 0; var P = await r.json(), n = 0;
      TABS.forEach(function (t) { (P[t[0]] || []).forEach(function (x) { if (x && x.id && !c[t[0]].some(function (y) { return y.id === x.id; })) { c[t[0]].push(x); n++; } }); });
      c.packs.push(id); save(); try { showToast(n + '줄을 더했어요.'); } catch (e) {} craftPacks(); } catch (e) { try { showToast('묶음을 못 불러왔어요.'); } catch (e2) {} } };
  window.CR_TAB = function () { return CR.tab; };
  window.craftClose = function () { var ov = $('cr-ov'); if (ov) ov.style.display = 'none'; clearTimeout(CR.st); if (CR.st) save(); CR.st = 0; };
  // 머리 줄 버튼 (GM 보드 옆, GM에게만)
  setInterval(function () { try { var g = isGm(), b = $('craft-btn');
    if (!b) { var ref = $('gmb-btn'); if (!ref || !ref.parentNode) return; b = document.createElement('button'); b.id = 'craft-btn'; b.className = 'btn btn-secondary'; b.textContent = '제작'; b.title = '제작 재료·레시피 (GM에게만 보여요)'; b.setAttribute('aria-label', '제작 재료·레시피'); b.style.cssText = 'display:none;padding:2px 8px;font-size:.78rem;white-space:nowrap'; b.onclick = craftOpen; ref.parentNode.insertBefore(b, ref.nextSibling); }
    b.style.display = g ? 'inline-flex' : 'none'; } catch (e) {} }, 1500);
})();
