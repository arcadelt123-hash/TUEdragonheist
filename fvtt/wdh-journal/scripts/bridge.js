// 평일드하 저널 연동 (wdh-journal) — Foundry 13/14 · dnd5e
// 하는 일은 모두 GM(활성 GM 한 명) 화면에서만 해요. PL 화면에서는 아무것도 돌지 않아요.
// 저널과는 Roll20 확장과 같은 메시지 형식({src:'r20jh-ext', type:...})을 써요. 저널 창은 이 모듈이 열어요.
const MID = 'wdh-journal';
const DEF_URL = 'https://arcadelt123-hash.github.io/TUEdragonheist/';
const PHYS = new Set(['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container', 'backpack']);
const LS = { q: 'wdhj_q', att: 'wdhj_att', music: 'wdhj_music' };

const S = (k) => game.settings.get(MID, k);
const isMain = () => game.user?.isGM && (!game.users.activeGM || game.users.activeGM.id === game.user.id);
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const ymd = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- 저널 창 ----------
const J = { win: null, ready: false, q: lsGet(LS.q, []) };
const jUrl = () => (S('journalUrl') || DEF_URL).trim();
const jOrigin = () => { try { return new URL(jUrl()).origin; } catch (e) { return 'https://arcadelt123-hash.github.io'; } };
function jOpen() {
  J.ready = false;
  J.win = window.open(jUrl(), 'wdhJournal');
  if (!J.win) ui.notifications.warn('저널 창이 막혔어요. 브라우저 주소창 오른쪽에서 팝업을 허용해 주세요.');
  barDraw();
}
function jSend(msg) {
  J.q.push(Object.assign({ src: 'r20jh-ext', from: 'fvtt' }, msg));
  J.q = J.q.slice(-200); lsSet(LS.q, J.q); jFlush();
}
function jFlush() {
  if (J.win && !J.win.closed && J.ready) {
    while (J.q.length) { const m = J.q.shift(); try { J.win.postMessage(m, jOrigin()); } catch (e) { J.q.unshift(m); break; } }
    lsSet(LS.q, J.q);
  }
  barDraw();
}
window.addEventListener('message', (e) => {
  if (e.origin !== jOrigin()) return; const d = e.data;
  if (!d || d.src !== 'wdh-journal') return;
  if (d.type === 'hello') { if (e.source && !J.win) J.win = e.source; J.ready = !!d.ready; jFlush(); }
});
setInterval(() => { if (!isMain()) return; if (J.win && J.win.closed) { J.win = null; J.ready = false; barDraw(); } else if (J.win && !J.ready) { try { J.win.postMessage({ src: 'r20jh-ext', type: 'ping' }, jOrigin()); } catch (e) {} } }, 3000);

// ---------- GM 단추 줄 ----------
function barDraw() {
  if (!isMain() || !document.body) return;
  let el = document.getElementById('wdhj-bar');
  if (!el) {
    el = document.createElement('div'); el.id = 'wdhj-bar';
    el.innerHTML = '<span class="dot" title="저널 연결"></span><button data-a="open">저널</button><button data-a="log">세션 로그</button><span class="q"></span>';
    el.addEventListener('click', (e) => { const a = e.target?.dataset?.a; if (a === 'open') jOpen(); if (a === 'log') logSend(); });
    document.body.appendChild(el);
  }
  const on = !!(J.win && !J.win.closed && J.ready);
  el.querySelector('.dot').classList.toggle('on', on);
  el.querySelector('.dot').title = on ? '저널과 연결됨' : '저널 창이 닫혀 있어요. [저널]을 누르면 열려요.';
  const q = el.querySelector('.q'); q.textContent = J.q.length ? J.q.length : ''; q.style.display = J.q.length ? '' : 'none';
  q.title = '저널을 열면 보낼 것 ' + J.q.length + '건';
}

// ---------- ① 가방: 아이템 수량 · 돈 ----------
const isPc = (a) => a && a.type === 'character' && a.hasPlayerOwner;
const B = { qty: new Map(), cur: new Map(), lv: new Map(), pend: new Map(), t: null };
const curOf = (a) => { const c = a.system?.currency || {}; return { pp: +c.pp || 0, gp: +c.gp || 0, ep: +c.ep || 0, sp: +c.sp || 0, cp: +c.cp || 0 }; };
function bagSeed() {
  B.qty.clear(); B.cur.clear(); B.lv.clear();
  for (const a of game.actors) {
    if (!isPc(a)) continue;
    B.cur.set(a.id, curOf(a)); B.lv.set(a.id, +a.system?.details?.level || 0);
    for (const it of a.items) if (PHYS.has(it.type)) B.qty.set(it.uuid, { q: +it.system?.quantity || 0, n: it.name });
  }
}
function bagAdd(pc, item, n) {
  if (!n) return; const k = pc + '\u0001' + item;
  B.pend.set(k, (B.pend.get(k) || 0) + n);
  clearTimeout(B.t); B.t = setTimeout(bagFlush, 3000);
}
function bagFlush() {
  const ev = [];
  for (const [k, n] of B.pend) { if (!n) continue; const [pc, item] = k.split('\u0001'); ev.push({ pc, item, n, why: 'Foundry' }); }
  B.pend.clear(); if (!ev.length) return;
  jSend({ type: 'bag', data: { id: 'fv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ev } });
}
function moneyDiff(a) {
  const o = B.cur.get(a.id), n = curOf(a); B.cur.set(a.id, n); if (!o) return;
  // 저널은 gp·sp·cp만 써요: pp는 10 gp, ep는 5 sp로 바꿔서 보내요
  const d = { gp: (n.gp - o.gp) + 10 * (n.pp - o.pp), sp: (n.sp - o.sp) + 5 * (n.ep - o.ep), cp: n.cp - o.cp };
  for (const k of ['gp', 'sp', 'cp']) if (d[k]) bagAdd(a.name, Math.abs(d[k]) + ' ' + k, d[k] > 0 ? 1 : -1);
}
function hookBag() {
  Hooks.on('createItem', (it) => {
    if (!isMain() || !S('bag')) return; const a = it.parent; if (!isPc(a) || !PHYS.has(it.type)) return;
    const q = +it.system?.quantity || 0; B.qty.set(it.uuid, { q, n: it.name }); bagAdd(a.name, it.name, q);
  });
  Hooks.on('updateItem', (it, ch) => {
    if (!isMain()) return; const a = it.parent; if (!isPc(a)) return;
    if (it.type === 'class' || foundry.utils.hasProperty(ch, 'system.levels')) growLater(a);
    if (!PHYS.has(it.type)) return;
    const o = B.qty.get(it.uuid), q = +it.system?.quantity || 0; B.qty.set(it.uuid, { q, n: it.name });
    if (!S('bag') || !o || !foundry.utils.hasProperty(ch, 'system.quantity')) return;
    bagAdd(a.name, it.name, q - o.q);
  });
  Hooks.on('deleteItem', (it) => {
    if (!isMain()) return; const a = it.parent; if (!isPc(a)) return;
    const o = B.qty.get(it.uuid); B.qty.delete(it.uuid);
    if (it.type === 'class') growLater(a);
    if (S('bag') && o && PHYS.has(it.type)) bagAdd(a.name, o.n, -o.q);
  });
  Hooks.on('createItem', (it) => { if (isMain() && it.type === 'class' && isPc(it.parent)) growLater(it.parent); });
  Hooks.on('updateActor', (a, ch) => {
    if (!isMain() || !isPc(a)) return;
    if (foundry.utils.hasProperty(ch, 'system.currency')) { if (S('bag')) moneyDiff(a); else B.cur.set(a.id, curOf(a)); }
    if (foundry.utils.hasProperty(ch, 'system.details')) growLater(a);
  });
  Hooks.on('createActor', (a) => { if (isMain() && isPc(a)) { B.cur.set(a.id, curOf(a)); B.lv.set(a.id, +a.system?.details?.level || 0); for (const it of a.items) if (PHYS.has(it.type)) B.qty.set(it.uuid, { q: +it.system?.quantity || 0, n: it.name }); } });
  Hooks.on('updateActor', (a, ch) => { if (isMain() && 'ownership' in ch) setTimeout(() => { if (isPc(a) && !B.cur.has(a.id)) bagSeed(); }, 500); });
}

// ---------- ② PC 성장 카드 ----------
const G = new Map();
function growLater(a) { clearTimeout(G.get(a.id)); G.set(a.id, setTimeout(() => growCheck(a), 4000)); }
async function growCheck(a) {
  const lv = +a.system?.details?.level || 0, old = B.lv.get(a.id) || 0; B.lv.set(a.id, lv);
  if (!S('grow') || !old || lv <= old) return;
  const sys = a.system || {}, rows = [];
  rows.push(['최대 HP', sys.attributes?.hp?.max ?? '?']);
  rows.push(['숙련 보너스', '+' + (sys.attributes?.prof ?? '?')]);
  const cls = a.items.filter((i) => i.type === 'class').map((c) => c.name + ' ' + (c.system?.levels ?? '')).join(', ');
  if (cls) rows.push(['클래스', cls]);
  const sl = []; for (let i = 1; i <= 9; i++) { const s = sys.spells?.['spell' + i]; if (s && +s.max) sl.push(i + '레벨 ' + s.max); }
  if (sys.spells?.pact && +sys.spells.pact.max) sl.push('계약 ' + sys.spells.pact.max + '칸(' + sys.spells.pact.level + '레벨)');
  if (sl.length) rows.push(['주문 슬롯', sl.join(' · ')]);
  const content = `<div class="wdhj-card"><h3>${esc(a.name)} 성장</h3><div class="lv">레벨 ${old} → <b>${lv}</b></div><table>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table></div>`;
  await ChatMessage.create({ content, speaker: { alias: '성장' } });
  jSend({ type: 'grow', pc: a.name, from: old, to: lv });
}

// ---------- ③ 세션 로그 · 출석 · 음악 ----------
function attTick() {
  if (!isMain()) return; const A = lsGet(LS.att, { t: 0, m: {} });
  if (Date.now() - (A.t || 0) > 6 * 3600000) { A.m = {}; A.s = Date.now(); }
  A.t = Date.now();
  for (const u of game.users) { if (!u.active || u.isGM) continue; const k = u.name; A.m[k] = A.m[k] || { n: 0, pcs: '' }; A.m[k].n++; if (u.character) A.m[k].pcs = u.character.name; }
  lsSet(LS.att, A);
}
function hookMusic() {
  Hooks.on('updatePlaylistSound', (snd, ch) => {
    if (!isMain() || !S('log') || ch.playing !== true) return;
    const L = lsGet(LS.music, []).filter((x) => Date.now() - x.t < 3 * 86400000); L.push({ t: Date.now(), n: snd.name }); lsSet(LS.music, L.slice(-400));
  });
}
function sessStart() {
  const st = +S('sessStart') || 0; if (st) return st;
  // 시작 표시가 없으면: 마지막 메시지에서 거슬러 올라가 6시간 넘게 빈 곳까지
  const M = game.messages.contents; let t = M.length ? M[M.length - 1].timestamp : Date.now();
  for (let i = M.length - 1; i >= 0; i--) { if (t - M[i].timestamp > 6 * 3600000) break; t = M[i].timestamp; }
  return t;
}
const txt = (html) => { const d = document.createElement('div'); d.innerHTML = String(html || ''); d.querySelectorAll('script,style').forEach((x) => x.remove()); return (d.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim(); };
function msgRow(m, av) {
  const by = m.alias || m.speaker?.alias || m.author?.name || m.user?.name || '';
  const actor = m.speaker?.actor ? game.actors.get(m.speaker.actor) : null;
  if (by && actor?.img && !av[by]) { try { av[by] = new URL(actor.img, location.origin).href; } catch (e) {} }
  const rolls = m.rolls || [];
  if (rolls.length) {
    const title = txt(m.flavor) || '굴림';
    return ['c', by, title.slice(0, 120), rolls.map((r) => r.total).join(', '), rolls.map((r) => r.formula + ' = ' + r.total).join('\n'), actor?.name || ''];
  }
  const html = String(m.content || '');
  if (/chat-card|dnd5e2|item-card/.test(html)) {
    const d = document.createElement('div'); d.innerHTML = html;
    const h = d.querySelector('.title, .item-name, h3, header'); const t = txt(h ? h.innerHTML : html).split('\n')[0];
    return t ? ['c', by, t.slice(0, 120), '', '', actor?.name || ''] : null;
  }
  const t = txt(html); return t ? ['m', by, t, 0] : null;
}
async function logSend() {
  if (!isMain()) return;
  const st = sessStart(), av = {}, msgs = [];
  for (const m of game.messages.contents) {
    if (m.timestamp < st) continue;
    if ((m.whisper && m.whisper.length) || m.blind) continue;   // 귓속말·숨긴 굴림은 안 보내요
    if (/^\s*!/.test(String(m.content || ''))) continue;
    const r = msgRow(m, av); if (r) msgs.push(r);
  }
  if (!msgs.length) { ui.notifications.warn('보낼 채팅이 없어요. (세션 시작: ' + new Date(st).toLocaleString() + ')'); return; }
  const A = lsGet(LS.att, { m: {} }), att = Object.entries(A.m || {}).filter(([, v]) => v.n >= 2).map(([n, v]) => ({ n, pcs: v.pcs ? [v.pcs] : [] }));
  if (att.length) msgs.unshift(['d', '', '출석 (' + att.length + '명): ' + att.map((x) => x.n + (x.pcs.length ? ' (' + x.pcs.join(', ') + ')' : '')).join(', '), '']);
  const music = [...new Set(lsGet(LS.music, []).filter((x) => x.t >= st).map((x) => x.n))];
  jSend({ type: 'log', msgs, av, att, music, date: ymd(st) });
  if (!(J.win && !J.win.closed)) jOpen();
  ui.notifications.info('세션 로그 ' + msgs.length + '줄을 저널로 보내요. 저널 창에서 회차 이름을 정해 주세요.');
}

// ---------- ④ 파티 위치 (활성 장면) ----------
function pageSend(sc) { if (!sc || !S('page')) return; jSend({ type: 'r20page', id: sc.id, name: sc.navName || sc.name }); }
function hookScene() { Hooks.on('updateScene', (sc, ch) => { if (isMain() && ch.active === true) pageSend(sc); }); }

// ---------- 채팅 명령 (GM) ----------
function hookChat() {
  Hooks.on('chatMessage', (log, text) => {
    const t = String(text || '').trim(); if (!t.startsWith('!') || !game.user.isGM) return true;
    if (t === '!저널') { jOpen(); return false; }
    if (t === '!세션시작') { game.settings.set(MID, 'sessStart', Date.now()); lsSet(LS.att, { t: Date.now(), s: Date.now(), m: {} }); ui.notifications.info('세션 시작을 표시했어요. 이 뒤 채팅이 세션 로그가 돼요.'); return false; }
    if (t === '!세션로그') { logSend(); return false; }
    if (t === '!세션정리') { logSend(); game.settings.set(MID, 'sessStart', 0); return false; }
    return true;
  });
}

// ---------- 설정 (하우스룰 스위치처럼 켬·끔) ----------
Hooks.once('init', () => {
  const reg = (k, name, hint, def, type = Boolean, scope = 'world') => game.settings.register(MID, k, { name, hint, scope, config: true, type, default: def });
  reg('journalUrl', '저널 주소', '평일드하 어드벤처 저널 주소예요.', DEF_URL, String, 'client');
  reg('bag', '가방 보내기', 'PC 아이템 수량과 돈이 바뀌면 저널 가방에 반영해요.', true);
  reg('log', '세션 로그·음악 기록', '[세션 로그] 단추로 이번 세션 채팅·출석·음악을 저널로 보내요.', true);
  reg('page', '파티 위치', '플레이어 장면을 바꾸면 저널 지도의 파티 토큰을 짝지은 자리로 옮겨요.', true);
  reg('grow', 'PC 성장 카드', 'PC 레벨이 오르면 채팅에 성장 카드를 띄워요.', true);
  game.settings.register(MID, 'sessStart', { scope: 'world', config: false, type: Number, default: 0 });
});
Hooks.once('ready', () => {
  hookBag(); hookMusic(); hookScene(); hookChat();
  if (!game.user.isGM) return;
  bagSeed(); barDraw(); attTick(); setInterval(attTick, 60000);
  if (J.q.length && isMain()) ui.notifications.info('저널로 보낼 것이 ' + J.q.length + '건 남아 있어요. [저널]을 누르면 보내요.');
  globalThis.wdhJournal = { open: jOpen, send: jSend, logSend, bagSeed, state: () => ({ ready: J.ready, queued: J.q.length, items: B.qty.size }) };
});
