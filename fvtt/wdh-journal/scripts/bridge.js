// 평일드하 저널 연동 (wdh-journal) — Foundry 13/14 · dnd5e
// 하는 일은 모두 GM(활성 GM 한 명) 화면에서만 해요. PL 화면에서는 아무것도 돌지 않아요.
// 저널과는 Roll20 확장과 같은 메시지 형식({src:'r20jh-ext', type:...})을 써요. 저널 창은 이 모듈이 열어요.
import { makeShim } from './r20shim.js';
import * as D5 from './dnd5e.js';
import { isModCmd } from './cmds.js';
import { chatLogDialog } from './chatlog.js';
const MID = 'wdh-journal';
const DEF_URL = 'https://arcadelt123-hash.github.io/TUEdragonheist/';
const PHYS = new Set(['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container', 'backpack']);
const LS = { q: 'wdhj_q', att: 'wdhj_att', music: 'wdhj_music', npcs: 'wdhj_npcs' };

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
// 저널 상점 거래 → Mod가 돈을 맞추고 아이템 할 일을 만들면, 할 일은 이 모듈이 Foundry 시트에 바로 넣어요 (Roll20에서는 GM이 손으로 넣던 것)
function shopIn(cmd) {
  const P = SHIM?.box?.state?.ParchmentCards; const n0 = P && Array.isArray(P.shopTodo) ? P.shopTodo.length : 0;
  B.mute = Date.now() + 12000; modSend(cmd);
  setTimeout(async () => {
    const L = P && Array.isArray(P.shopTodo) ? P.shopTodo.slice(n0) : [], done = [], left = [];
    for (const t of L) {
      const a = bagActor(t.who), n = Math.max(1, +t.n || 1); if (!a) { left.push(t); continue; }
      try {
        const nm = String(t.item || ''), it = a.items.find((i) => i.name === nm) || (t.en && a.items.find((i) => i.name.toLowerCase() === String(t.en).toLowerCase()));
        if (t.act === '삭제') { if (!it) { left.push(t); continue; } const q = (+it.system.quantity || 0) - n; if (q > 0) await it.update({ 'system.quantity': q }); else await it.delete(); }
        else if (it) await it.update({ 'system.quantity': (+it.system.quantity || 0) + n });
        else { const d = (t.en && await bagFindItem(String(t.en))) || (await bagFindItem(nm)) || { name: nm, type: 'loot', img: 'icons/svg/item-bag.svg' }; delete d._id; d.name = nm || d.name; d.system = Object.assign({}, d.system, { quantity: n }); await a.createEmbeddedDocuments('Item', [d]); }
        done.push(`${a.name} ${t.act === '삭제' ? '−' : '+'}${n} ${nm}`);
      } catch (e) { console.error('[wdh] 상점 반영', t, e); left.push(t); }
    }
    if (P && L.length) P.shopTodo = P.shopTodo.slice(0, n0).concat(left);
    setTimeout(() => { B.mute = 0; bagSeed(); }, 3000);
    if (done.length || left.length) ChatMessage.create({ content: `<div class="wdhj-card"><b>저널 상점 → 시트</b><br>${done.map(esc).join('<br>')}${left.length ? `<br><span style="font-size:11px">직접 넣어야 해요: ${left.map((t) => esc(`${t.who} ${t.act} ${t.item}`)).join(', ')}</span>` : ''}</div>`, whisper: ChatMessage.getWhisperRecipients('GM').map((u) => u.id), speaker: { alias: '저널' } });
  }, 4500);
}
// 저널 → Foundry: Roll20에서는 확장이 하던 일 (저널 상점 반영·장면·이름 공개 명령, Mod 백업 복원, 약속·질문 목록)
window.addEventListener('message', (e) => {
  if (e.origin !== jOrigin() || !isMain()) return; const d = e.data; if (!d || d.src !== 'r20jh-journal') return;
  if (typeof d.cmd === 'string') { if (/^!상점반영 /.test(d.cmd)) return void shopIn(d.cmd.slice(0, 100000)); if (/^!(장면|몬스터|이름공개|여행) [^\n]{1,80}$/.test(d.cmd)) modSend(d.cmd); return; }
  if (d.type === 'gmNpcs' && Array.isArray(d.list)) { NPC.list = d.list.filter((x) => x && x.id && x.n).slice(0, 400).map((x) => ({ id: String(x.id).slice(0, 60), n: String(x.n).slice(0, 80) })); lsSet(LS.npcs, NPC.list); return; }
  const G = SHIM && SHIM.G; if (!G) return; const c = G.findObjs({ type: 'character', name: EXT_NM })[0]; if (!c) return;
  if (d.type === 'modRestore' && d.v && d.v.s) { const v = d.v; extAttr(G, c, 'jl_restore', '').set('current', JSON.stringify({ id: String(v.id || '').slice(0, 24), at: +v.at || Date.now(), why: String(v.why || '').slice(0, 40), s: String(v.s) })); return; }
  if (d.type === 'fvInfo') { const at = extAttr(G, c, 'jl_info', ''); let y = {}; try { y = JSON.parse(at.get('current') || '{}') || {}; } catch (x) {}
    const nx = Object.assign({}, y, { next: d.next || null, wander: d.wander || null }); if (JSON.stringify({ n: nx.next, w: nx.wander }) !== JSON.stringify({ n: y.next || null, w: y.wander || null })) at.set('current', JSON.stringify(Object.assign(nx, { t: Date.now() })));
    const qd = extAttr(G, c, 'quest_due', ''), q = (d.quests || []).slice(0, 60); let old = ''; try { old = JSON.stringify(JSON.parse(qd.get('current') || '{}').q || []); } catch (x) {} if (old !== JSON.stringify(q)) qd.set('current', JSON.stringify({ t: Date.now(), q })); return; }
  if (d.type === 'sellReq' && d.s && d.s.rid) { const s = d.s, at = extAttr(G, c, 'jl_sell', '[]'); let L = []; try { L = JSON.parse(at.get('current') || '[]'); } catch (x) {} if (!Array.isArray(L)) L = [];
    if (L.some((x) => x && x.rid === s.rid)) return; L = L.filter((x) => x && Date.now() - (x.at || 0) < 3600000).concat([{ rid: String(s.rid).slice(0, 40), n: String(s.n || '').slice(0, 40), t: String(s.t || '').slice(0, 200), at: Date.now() }]).slice(-8); at.set('current', JSON.stringify(L)); return; }
  if (d.type === 'asks' && Array.isArray(d.list)) { const at = extAttr(G, c, 'jl_info', ''); let y = {}; try { y = JSON.parse(at.get('current') || '{}') || {}; } catch (x) {}
    at.set('current', JSON.stringify(Object.assign({}, y, { t: Date.now(), asks: d.list.slice(0, 30), pend: Array.isArray(d.pend) ? d.pend.slice(0, 40) : (y.pend || null) }))); }
});
setInterval(() => { if (!isMain()) return; if (J.win && J.win.closed) { J.win = null; J.ready = false; barDraw(); } else if (J.win && !J.ready) { try { J.win.postMessage({ src: 'r20jh-ext', type: 'ping' }, jOrigin()); } catch (e) {} } }, 3000);

// ---------- GM 단추 줄 ----------
function barDraw() {
  if (!isMain() || !document.body) return;
  let el = document.getElementById('wdhj-bar');
  if (!el) {
    el = document.createElement('div'); el.id = 'wdhj-bar';
    el.innerHTML = '<span class="dot" title="저널 연결"></span><button data-a="open">저널</button><button data-a="log">세션 로그</button><button data-a="clog">채팅 로그</button><button data-a="sw" title="play ↔ test 서버 바꾸기 (전환 페이지, 아이디 gm)">서버 전환</button><span class="q"></span>';
    el.addEventListener('click', (e) => { const a = e.target?.dataset?.a; if (a === 'open') jOpen(); if (a === 'log') logSend(); if (a === 'clog') chatLogDialog(sessStart); if (a === 'sw') window.open('https://play.thedragonheist.com/switch', 'wdh-switch'); });
    document.body.appendChild(el);
  }
  const on = !!(J.win && !J.win.closed && J.ready);
  el.querySelector('.dot').classList.toggle('on', on);
  el.querySelector('.dot').title = on ? '저널과 연결됨' : '저널 창이 닫혀 있어요. [저널]을 누르면 열려요.';
  const q = el.querySelector('.q'); q.textContent = J.q.length ? J.q.length : ''; q.style.display = J.q.length ? '' : 'none';
  q.title = '저널을 열면 보낼 것 ' + J.q.length + '건';
}

// ---------- ① 가방: 아이템 수량 · 돈 ----------
// 변신(폴리모프·야수 형상 등)으로 생긴 임시 액터는 빼요
const isTf = (a) => !!(a?.isPolymorphed || a?.flags?.dnd5e?.isPolymorphed || a?.flags?.dnd5e?.originalActor);
const isPc = (a) => a && !isTf(a) && ((a.type === 'character' && a.hasPlayerOwner) || a.type === 'group');
// Foundry 이름 → 저널 PC 이름 (설정 'PC 이름 짝'). 그룹 액터는 저널 공용 가방으로 보내요.
function jn(a) {
  if (a && typeof a === 'object') { if (a.type === 'group') return '공용 가방'; a = a.name; }
  const nm = String(a || '').trim(); const M = {};
  String(S('pcNames') || '').split(/[,;\n]/).forEach((x) => { const i = x.indexOf('='); if (i > 0) M[x.slice(0, i).trim().toLowerCase()] = x.slice(i + 1).trim(); });
  return M[nm.toLowerCase()] || nm;
}
const B = { qty: new Map(), cur: new Map(), lv: new Map(), pend: new Map(), t: null };
const curOf = (a) => { const c = a.system?.currency || {}; return { pp: +c.pp || 0, gp: +c.gp || 0, ep: +c.ep || 0, sp: +c.sp || 0, cp: +c.cp || 0 }; };
function bagSeed() {
  B.qty.clear(); B.cur.clear(); B.lv.clear();
  for (const a of game.actors) {
    if (!isPc(a)) continue;
    B.cur.set(a.id, curOf(a)); B.lv.set(a.id, +a.system?.details?.level || 0);
    for (const it of a.items) if (PHYS.has(it.type)) B.qty.set(it.uuid, { q: +it.system?.quantity || 0, n: it.name, u: it.system?.identified === false });
  }
}
function bagAdd(pc, item, n) {
  if (!n || Date.now() < (B.mute || 0)) return;   // 저널에서 온 변화(상점 반영)를 시트에 넣는 동안은 저널로 되돌려 보내지 않아요 const k = pc + '\u0001' + item;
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
  for (const k of ['gp', 'sp', 'cp']) if (d[k]) bagAdd(jn(a), Math.abs(d[k]) + ' ' + k, d[k] > 0 ? 1 : -1);
}
// 미확인 아이템: dnd5e '미확인'(identified 끔)으로 받으면 저널에도 미확인으로, 식별하면 저널 GM 식별 확인으로
function unidSend(a, it) {
  const sy = it.system || {}, un = sy.unidentified || {};
  jSend({ type: 'bag', data: { id: 'fu' + it.id + Date.now().toString(36), ev: [{ pc: jn(a), unid: { k: 'fv_' + it.id, real: { name: it._source?.name || it.name, note: txt(sy.description?.value).slice(0, 2000) }, vague: { name: un.name || '미확인 물건', note: txt(un.description).slice(0, 400) } } }] } });
}
function identSend(a, it) { jSend({ type: 'bag', data: { id: 'fi' + it.id + Date.now().toString(36), ev: [{ pc: jn(a), ident: { k: 'fv_' + it.id, how: 'Foundry 식별' } }] } }); }
function hookBag() {
  Hooks.on('createItem', (it) => {
    if (!isMain() || !S('bag')) return; const a = it.parent; if (!isPc(a) || !PHYS.has(it.type)) return;
    const q = +it.system?.quantity || 0, u = it.system?.identified === false; B.qty.set(it.uuid, { q, n: it.name, u });
    if (u && a.type !== 'group') unidSend(a, it); else bagAdd(jn(a), it.name, q);
  });
  Hooks.on('updateItem', (it, ch) => {
    if (!isMain()) return; const a = it.parent; if (!isPc(a)) return;
    if (it.type === 'class' || foundry.utils.hasProperty(ch, 'system.levels')) growLater(a);
    if (!PHYS.has(it.type)) return;
    const o = B.qty.get(it.uuid), q = +it.system?.quantity || 0, u = it.system?.identified === false; B.qty.set(it.uuid, { q, n: it.name, u });
    if (!S('bag') || !o) return;
    if (o.u && !u && foundry.utils.hasProperty(ch, 'system.identified')) identSend(a, it);
    else if (!o.u && u && foundry.utils.hasProperty(ch, 'system.identified')) unidSend(a, it);
    if (u || !foundry.utils.hasProperty(ch, 'system.quantity')) return;
    bagAdd(jn(a), it.name, q - o.q);
  });
  Hooks.on('deleteItem', (it) => {
    if (!isMain()) return; const a = it.parent; if (!isPc(a)) return;
    const o = B.qty.get(it.uuid); B.qty.delete(it.uuid);
    if (it.type === 'class') growLater(a);
    if (S('bag') && o && !o.u && PHYS.has(it.type)) bagAdd(jn(a), o.n, -o.q);
  });
  Hooks.on('createItem', (it) => { if (isMain() && it.type === 'class' && isPc(it.parent)) growLater(it.parent); });
  Hooks.on('updateActor', (a, ch) => {
    if (!isMain() || !isPc(a)) return;
    if (foundry.utils.hasProperty(ch, 'system.currency')) { if (S('bag')) moneyDiff(a); else B.cur.set(a.id, curOf(a)); }
    if (foundry.utils.hasProperty(ch, 'system.details')) growLater(a);
    if (foundry.utils.hasProperty(ch, 'system.attributes.inspiration')) stLater();
  });
  Hooks.on('createActor', (a) => { if (isMain() && isPc(a)) { B.cur.set(a.id, curOf(a)); B.lv.set(a.id, +a.system?.details?.level || 0); for (const it of a.items) if (PHYS.has(it.type)) B.qty.set(it.uuid, { q: +it.system?.quantity || 0, n: it.name, u: it.system?.identified === false }); } });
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
  const content = `<div class="wdhj-card"><h3>${esc(jn(a))} 성장</h3><div class="lv">레벨 ${old} → <b>${lv}</b></div><table>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table></div>`;
  await ChatMessage.create({ content, speaker: { alias: '성장' } });
  jSend({ type: 'grow', pc: jn(a), from: old, to: lv });
}

// ---------- 영감 → 저널 캐릭터 시트 · 장착 확인 ----------
let stT = null;
function stLater() { clearTimeout(stT); stT = setTimeout(stSend, 2000); }
function stSend() {
  if (!S('state')) return; const pcs = {};
  for (const a of game.actors) if (isPc(a) && a.type === 'character') pcs[jn(a)] = { inj: [], insp: a.system?.attributes?.inspiration ? 1 : 0, ride: [] };
  jSend({ type: 'jr', t: 'st', d: { pcs, party: {} } });
}
function eqSend() {
  const pcs = {};
  for (const a of game.actors) if (isPc(a) && a.type === 'character') pcs[jn(a)] = a.items.filter((i) => PHYS.has(i.type) && i.system?.equipped).map((i) => i.name);
  jSend({ type: 'jr', t: 'eq', d: { pcs } });
  if (!(J.win && !J.win.closed)) jOpen();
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
  const by = jn(m.alias || m.speaker?.alias || m.author?.name || m.user?.name || '');
  const actor = m.speaker?.actor ? game.actors.get(m.speaker.actor) : null;
  if (by && actor?.img && !av[by]) { try { av[by] = new URL(actor.img, location.origin).href; } catch (e) {} }
  const rolls = m.rolls || [];
  if (rolls.length) {
    const title = txt(m.flavor) || '굴림';
    return ['c', by, title.slice(0, 120), rolls.map((r) => r.total).join(', '), rolls.map((r) => r.formula + ' = ' + r.total).join('\n'), actor ? jn(actor) : ''];
  }
  const html = String(m.content || '');
  if (/chat-card|dnd5e2|item-card/.test(html)) {
    const d = document.createElement('div'); d.innerHTML = html;
    const h = d.querySelector('.title, .item-name, h3, header'); const t = txt(h ? h.innerHTML : html).split('\n')[0];
    return t ? ['c', by, t.slice(0, 120), '', '', actor ? jn(actor) : ''] : null;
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
    if (!m.speaker?.actor && /Welcome to|changelog|Patreon|Discord|Ko-fi/i.test(String(m.content || ''))) continue;   // 모듈 업데이트 안내
    if (m.flags?.[MID]) continue;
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

// ---------- ⑤ 공개 전 인물 토큰 → 저널 공개 묻기 (Roll20에서는 확장이 하던 일) ----------
// 저널(GM)이 공개 전 인물 이름 목록을 보내 두면, 같은 이름 토큰이 맵에 올라올 때 [공개]를 물어요. 공개하면 저널 인물 도감으로 옮기고 이름표도 보이게 해요.
const NPC = { list: lsGet(LS.npcs, []), asked: new Set() };
const npcKey = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
function hookNpcReveal() {
  Hooks.on('createToken', (tok, o, uid) => {
    if (!isMain() || uid !== game.user.id && !game.users.get(uid)?.isGM) return;
    const ks = [npcKey(tok.name), npcKey(tok.actor?.name)].filter(Boolean); if (!ks.length) return;
    const n = (NPC.list || []).find((x) => ks.includes(npcKey(x.n))); if (!n || NPC.asked.has(n.id)) return;
    NPC.asked.add(n.id); setTimeout(() => npcAsk(n), 400);
  });
}
async function npcAsk(n) {
  const content = `<p>「${esc(n.n)}」 토큰이 맵에 올라왔어요. 저널 인물 도감에 공개할까요?</p><p style="font-size:12px;opacity:.75">공개하면 PL에게 보이고, 맵의 같은 이름 토큰 이름표도 보이게 돼요. 저널 창이 닫혀 있으면 열 때 반영해요.</p>`;
  let ok = false;
  try {
    const DV = foundry.applications?.api?.DialogV2;
    ok = DV ? await DV.confirm({ window: { title: '인물 공개' }, content, yes: { label: '공개' }, no: { label: '나중에' }, rejectClose: false }) : await Dialog.confirm({ title: '인물 공개', content });
  } catch (e) { ok = false; }
  if (!ok) return;
  jSend({ type: 'npcReveal', id: n.id }); NPC.list = NPC.list.filter((x) => x.id !== n.id); lsSet(LS.npcs, NPC.list);
  ui.notifications.info(`「${n.n}」 공개를 저널로 보냈어요.`);
}

// ---------- ⑥ 최대 HP 감소 → 시트 '임시 최대 HP' (Roll20판 !최대HP·곪는/썩는 상처·몸이 약해짐) ----------
// 모듈이 넣은 만큼만 flag(mhp)에 적어 두고 그 차이만 고쳐요. GM이 임시 최대 HP에 따로 넣은 값(예: Aid +5)은 그대로 둬요.
const mhpMap = () => Object.assign({}, game.settings.get(MID, 'mhp') || {});
const mhpSave = (m) => game.settings.set(MID, 'mhp', m);
function mhpWant(a) {
  let gm = +(mhpMap()[a.id] || 0), lost = 0, weak = 0;
  try { const f = SHIM?.box?.__fvInjDn, r = f ? f(a.id) : null;   // Mod 안의 globalThis는 SHIM.box예요 if (r) { lost = +r.lost || 0; weak = r.weak ? (+a.system?.details?.level || 0) : 0; } } catch (e) {}
  return { n: gm + lost + weak, gm, lost, weak };
}
async function mhpSync(a) {
  if (!a || a.type !== 'character' || !isMain()) return;
  const hp = a.system?.attributes?.hp; if (!hp) return;
  const w = mhpWant(a), had = +(a.getFlag(MID, 'mhp') || 0), cur = +(hp.tempmax || 0), next = cur - (-had) + (-w.n);
  if (had === w.n) return;
  await a.update({ 'system.attributes.hp.tempmax': next, [`flags.${MID}.mhp`]: w.n });
}
const mhpAll = () => { if (!isMain()) return; for (const a of game.actors) if (a.type === 'character' && a.hasPlayerOwner) mhpSync(a).catch((e) => console.warn('[wdh] 최대HP', e)); };
function mhpCmd(arg) {
  arg = String(arg || '').trim(); const m = mhpMap();
  const show = () => { const rows = game.actors.filter((a) => a.type === 'character' && (a.hasPlayerOwner || m[a.id])).map((a) => ({ a, w: mhpWant(a) })).filter((x) => x.w.n);
    return ChatMessage.create({ content: `<div class="wdhj-card"><b>최대 HP 감소</b><br>${rows.length ? rows.map((x) => `${esc(x.a.name)} −${x.w.n} <span style="font-size:11px">(${[x.w.gm && '!최대HP ' + x.w.gm, x.w.lost && '곪는·썩는 상처 ' + x.w.lost, x.w.weak && '몸이 약해짐 ' + x.w.weak].filter(Boolean).join(' · ')})</span>`).join('<br>') : '없어요.'}<br><span style="font-size:11px">!최대HP 5 (선택 토큰) · !최대HP 이름|5 · |0 해제 · 긴 휴식에 !최대HP 몫은 풀려요</span></div>`, whisper: ChatMessage.getWhisperRecipients('GM').map((u) => u.id), speaker: { alias: '최대 HP' } }); };
  if (!arg) return show();
  let who = [], n;
  const pm = arg.match(/^(.+?)\s*\|\s*(\d+)$/);
  if (pm) { const k = pm[1].replace(/\s+/g, ''); const L = game.actors.filter((a) => a.type === 'character' && a.name.replace(/\s+/g, '') === k); who = L.length ? L : game.actors.filter((a) => a.type === 'character' && a.name.replace(/\s+/g, '').includes(k)); n = +pm[2]; }
  else if (/^\d+$/.test(arg)) { who = canvas.tokens.controlled.map((t) => t.actor).filter((a) => a && a.type === 'character'); n = +arg; }
  if (!who.length || !(n >= 0)) return ui.notifications.warn('!최대HP 5 (토큰 선택) 또는 !최대HP 이름|5 처럼 써 주세요.');
  who.slice(0, 6).forEach((a) => { if (n) m[a.id] = n; else delete m[a.id]; });
  mhpSave(m).then(() => who.slice(0, 6).forEach((a) => mhpSync(a)));
  ChatMessage.create({ content: `<div class="wdhj-card"><b>최대 HP</b> ${who.slice(0, 6).map((a) => esc(a.name)).join(', ')}: ${n ? '−' + n + ' (긴 휴식에 풀려요)' : '되돌림'}</div>`, whisper: ChatMessage.getWhisperRecipients('GM').map((u) => u.id), speaker: { alias: '최대 HP' } });
}
function hookMhp() {
  Hooks.on('dnd5e.restCompleted', async (a, r) => { if (!isMain() || !r?.longRest) return; const m = mhpMap();
    if (m[a.id]) { delete m[a.id]; await mhpSave(m); ChatMessage.create({ content: `<div class="wdhj-card"><b>${esc(a.name)}</b> 긴 휴식: !최대HP로 줄인 최대 HP가 돌아왔어요.</div>`, whisper: ChatMessage.getWhisperRecipients('GM').map((u) => u.id), speaker: { alias: '최대 HP' } }); }
    // 긴 휴식이 임시 최대 HP를 0으로 되돌렸으면 모듈 몫도 0에서 다시 계산해요
    if (!(+(a.system?.attributes?.hp?.tempmax || 0))) await a.update({ [`flags.${MID}.mhp`]: 0 });
    setTimeout(() => mhpSync(a), 500); });
  setInterval(mhpAll, 30000); setTimeout(mhpAll, 8000);
}

// ---------- 채팅 명령 (GM) ----------
function hookAsk() {
  Hooks.on('createChatMessage', (m) => { const a = m.flags?.[MID]?.ask; if (!isMain() || !a) return; jSend({ type: 'jr', t: 'ask', d: { id: m.id, k: a.k, t: a.t, who: a.who } }); });
}
function hookChat() {
  Hooks.on('chatMessage', (log, text) => {
    const t = String(text || '').trim(); if (!t.startsWith('!')) return true;
    const am = t.match(/^!(약속|질문)\s+([\s\S]+)$/);
    if (am) {   // PL도 쓸 수 있어요: GM에게 귓속말로 남기고, GM 화면이 저널 GM 보드로 넘겨요
      const k = am[1] === '약속' ? 'p' : 'q', who = game.user.character ? jn(game.user.character) : game.user.name;
      ChatMessage.create({ content: `<b>${am[1]}</b>: ${esc(am[2])}`, whisper: game.users.filter((u) => u.isGM).map((u) => u.id).concat(game.user.isGM ? [] : [game.user.id]), flags: { [MID]: { ask: { k, t: am[2].slice(0, 200), who } } } });
      return false;
    }
    if (game.user.isGM && t === '!장착확인') { eqSend(); return false; }
    if (game.user.isGM && /^!최대HP(\s|$)/i.test(t)) { mhpCmd(t.replace(/^!최대HP\s*/i, '')); return false; }
    if (game.user.isGM && ['!저널', '!세션시작', '!세션로그', '!세션정리', '!채팅로그'].includes(t)) return modCmdGm(t);
    if (S('mod') && isModCmd(t)) { modSend(t); return false; }
    if (S('ooc') && t.length > 1 && !/^!\s*$/.test(t)) { oocSend(t.slice(1).trim()); return false; }
    return true;
  });
  // 다른 모듈(잡담 채팅 등)보다 먼저 보게 맨 앞으로 옮겨요
  try { const L = Hooks.events?.chatMessage; if (Array.isArray(L) && L.length > 1) { const i = L.findIndex((h) => String(h.fn).includes('isModCmd')); if (i > 0) L.unshift(L.splice(i, 1)[0]); } } catch (e) {}
  // 채팅 입력이 chatMessage 훅을 건너뛰는 경우(다른 모듈·버전 차이)에도 !명령이 채팅에 그냥 올라가지 않게, 만들어지기 직전에 한 번 더 잡아요
  Hooks.on('preCreateChatMessage', (doc, data, o, uid) => {
    if (uid !== game.user.id || doc.flags?.[MID]) return true;
    if (doc.rolls?.length) return true;
    const t = String(doc.content || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim(); if (!t.startsWith('!')) return true;
    if (/^!(약속|질문)\s/.test(t) || (game.user.isGM && ['!저널', '!세션시작', '!세션로그', '!세션정리', '!장착확인', '!채팅로그'].includes(t))) return true;
    if (!isModCmd(t) || !S('mod')) {   // 잡담: chatMessage 훅을 못 거친 경우에도 여기서 PL 이름 잡담으로 바꿔요
      if (!S('ooc') || /^!(약속|질문)\s/.test(t) || /^!\s*$/.test(t)) return true;
      const ST = CONST.CHAT_MESSAGE_STYLES || {};
      doc.updateSource({ content: esc(t.slice(1).trim()), speaker: { alias: game.user.name, scene: game.user.viewedScene, actor: null, token: null }, style: ST.OOC ?? 1, flags: { [MID]: { ooc: 1 } } });
      return true;
    }
    modSend(t); return false;
  });
}
// 잡담: !로 시작하는 글 중 Mod 명령이 아닌 것 → PL 이름으로 잡담(OOC) 메시지
function oocSend(text) {
  if (!text) return;
  const ST = CONST.CHAT_MESSAGE_STYLES || {};
  ChatMessage.create({ content: esc(text).replace(/\n/g, '<br>'), speaker: { alias: game.user.name, scene: game.user.viewedScene }, style: ST.OOC ?? 1, flags: { [MID]: { ooc: 1 } } });
}
// 잡담 메시지는 한 줄로: 머리줄·포트레잇을 숨기고 'PL이름 내용'만
Hooks.on('renderChatMessageHTML', (m, el) => {
  if (!m.flags?.[MID]?.ooc || !el) return;
  el.classList.add('wdhj-ooc');
  // PL이 정한 사용자 색을 옅게 바탕으로, 진하게 왼쪽 줄로 (12/15)
  const uc = String(m.author?.color?.css || m.author?.color || '');
  if (/^#[0-9a-f]{3,8}$/i.test(uc)) { el.style.setProperty('background', `color-mix(in srgb, ${uc} 22%, transparent)`, 'important'); el.style.setProperty('border-left', `3px solid ${uc}`, 'important'); }
  if (el.querySelector('.wdhj-ooc-line')) return;
  const d = document.createElement('div'); d.className = 'wdhj-ooc-line';
  d.innerHTML = `<b>${esc(m.speaker?.alias || m.author?.name || '')}</b>${m.content || ''}`;
  el.appendChild(d);
});
// Mod의 '저널에 반영'(#r20bag=…) → Foundry에서는 PC 시트에 바로 넣어요. 시트가 바뀌면 가방 동기화가 저널로 보내요.
// 미확인·식별·다운타임 기록은 시트로 표현이 안 돼서 저널로 바로 보내요.
const CUR_RE = /^\s*(\d+)\s*(pp|gp|ep|sp|cp)\s*$/i;
function bagActor(pc) {
  const nm = String(pc || '').trim(); if (!nm) return null;
  if (/^(공용 가방|공용)$/.test(nm)) return game.actors.find((a) => a.type === 'group') || game.actors.find((a) => (a.ownership?.default ?? 0) >= 3 && a.type === 'character') || null;
  return game.actors.getName(nm) || game.actors.find((a) => jn(a) === nm) || null;
}
async function bagFindItem(name) {
  const lo = name.toLowerCase(); const w = game.items.find((i) => i.name.toLowerCase() === lo); if (w) return w.toObject();
  for (const pk of game.packs.filter((p) => p.documentName === 'Item')) { try { const ix = await pk.getIndex(); const e = ix.find((x) => String(x.name).toLowerCase() === lo); if (e) return (await pk.getDocument(e._id)).toObject(); } catch (e) {} }
  return null;
}
async function modBag(o, msg) {
  const done = [], direct = [];
  for (const e of o.ev || []) {
    if (e.unid || e.ident) { direct.push(e); continue; }
    const a = bagActor(e.pc), n = +e.n || 0; if (!n) continue;
    if (!a) { direct.push(e); continue; }
    const cm = CUR_RE.exec(String(e.item));
    try {
      if (cm) { const k = cm[2].toLowerCase(), cur = +a.system.currency?.[k] || 0; await a.update({ [`system.currency.${k}`]: Math.max(0, cur + n * (+cm[1])) }); }
      else {
        const it = a.items.find((i) => i.name === e.item) || a.items.find((i) => i.name.toLowerCase() === String(e.item).toLowerCase());
        if (it) { const q = Math.max(0, (+it.system.quantity || 0) + n); if (q > 0) await it.update({ 'system.quantity': q }); else await it.delete(); }
        else if (n > 0) { const d = (await bagFindItem(String(e.item))) || { name: String(e.item), type: 'loot', img: 'icons/svg/item-bag.svg' }; delete d._id; d.system = Object.assign({}, d.system, { quantity: n }); await a.createEmbeddedDocuments('Item', [d]); }
      }
      done.push(`${a.name} ${n > 0 ? '+' : '−'}${Math.abs(n)} ${e.item}`);
    } catch (err) { console.error('[wdh] 가방 반영', e, err); direct.push(e); }
  }
  if (direct.length || (o.dt && o.dt.length)) jSend({ type: 'bag', data: Object.assign({}, o, { ev: direct }) });
  try { await msg.update({ content: `<div class="wdhj-card"><b>가방 반영</b><br>${done.map(esc).join('<br>') || ''}${direct.length || o.dt?.length ? `<br><span style="font-size:11px">저널로 바로 보냄: ${direct.length + (o.dt?.length || 0)}건</span>` : ''}</div>` }); } catch (e) {}
}
Hooks.on('createChatMessage', (m) => {
  if (!isMain() || !m.flags?.[MID]?.mod) return; const c = String(m.content || ''); const mm = /#r20bag=([^"'<\s]+)/.exec(c); if (!mm) return;
  let o = null; try { o = JSON.parse(decodeURIComponent(mm[1].replace(/&amp;/g, '&'))); } catch (e) { return; }
  modBag(o, m);
});
function modCmdGm(t) {
  {
    if (t === '!저널') { jOpen(); return false; }
    if (t === '!세션시작') { game.settings.set(MID, 'sessStart', Date.now()); lsSet(LS.att, { t: Date.now(), s: Date.now(), m: {} }); ui.notifications.info('세션 시작을 표시했어요. 이 뒤 채팅이 세션 로그가 돼요.'); if (S('mod')) modSend(t); return false; }
    if (t === '!세션로그') { logSend(); return false; }
    if (t === '!채팅로그') { chatLogDialog(sessStart); return false; }
    if (t === '!세션정리') { logSend(); game.settings.set(MID, 'sessStart', 0); if (S('mod')) modSend(t); return false; }
    return true;
  }
}

// ---------- Roll20 Mod 돌리기 (GM 화면 한 곳) ----------
// PL·GM 누구든 !명령을 치거나 카드의 [단추](!명령)를 누르면 활성 GM 화면으로 보내고, 거기서 Mod가 처리해요.
let SHIM = null;
// Roll20 @{target|설명|token_id} → 내가 지정한(T) 토큰, @{selected|…} → 고른 토큰. 모자라면 null (명령을 보내지 않아요)
function modTargets(cmd) {
  const tg = [...(game.user.targets || [])].map((t) => t.document), sel = (canvas?.tokens?.controlled || []).map((t) => t.document);
  const rid = (d) => d?.getFlag?.(MID, 'r20id') || d?.id;
  const need = [...String(cmd).matchAll(/@\{target\|([^|}]*)(?:\|[^}]*)?\}/g)].map((m) => m[1]);
  if (need.length > tg.length) { ui.notifications.warn(`대상 ${need.length}개가 필요해요: ${need.join(' → ')}. 토큰에 마우스를 올리고 T를 눌러 순서대로 지정한 뒤 다시 눌러 주세요.`); return null; }
  let i = 0, bad = false;
  const out = String(cmd).replace(/@\{target\|[^}]*\}/g, () => rid(tg[i++]) || '')
    .replace(/@\{selected\|([^}]*)\}/g, (all, f) => { const d = sel[0]; if (!d) { bad = true; return ''; } return /token_id/.test(f) ? rid(d) : /token_name/.test(f) ? d.name : /character_id/.test(f) ? (d.actorId || '') : /character_name/.test(f) ? (d.actor?.name || '') : rid(d); });
  if (bad) { ui.notifications.warn('먼저 토큰을 골라(클릭) 주세요.'); return null; }
  return out;
}
function modQuery(cmd) {   // Roll20 ?{질문|기본값} · ?{질문|가|나|다} → 물어보기
  return String(cmd).replace(/\?\{([^}]*)\}/g, (all, body) => {
    const p = body.split('|'), q = p[0];
    if (p.length <= 2) { const v = window.prompt(q, p[1] ?? ''); return v == null ? '' : v; }
    const opts = p.slice(1).map((x) => x.split(',')); const v = window.prompt(q + '\n' + opts.map((o, i) => (i + 1) + '. ' + o[0]).join('\n'), '1');
    const o = opts[(parseInt(v, 10) || 1) - 1] || opts[0]; return o.length > 1 ? o.slice(1).join(',') : o[0];
  });
}
function modSend(cmd) {
  if (!S('mod')) return; const tcmd = modTargets(cmd); if (tcmd == null) return; const content = modQuery(tcmd); if (!content.trim()) return;
  const sel = (canvas?.tokens?.controlled || []).map((t) => t.document?.getFlag?.(MID, 'r20id') || t.id);
  const m = { t: 'cmd', uid: game.user.id, content, sel };
  if (isMain() && SHIM) SHIM.apiMsg(m); else game.socket.emit('module.' + MID, m);
}
function hookModLinks() {
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href]'); if (!a) return; const h = a.getAttribute('href') || '';
    if (!h.startsWith('!')) return; e.preventDefault(); e.stopPropagation();
    let cmd = h; try { cmd = decodeURIComponent(h); } catch (x) {}
    cmd = cmd.replace(/&#13;|\r/g, '\n'); cmd.split('\n').filter((x) => x.trim()).forEach(modSend);
  }, true);
  game.socket.on('module.' + MID, (m) => { if (m?.t === 'cmd' && isMain() && SHIM) SHIM.apiMsg(m); if (m?.t === 'roll' && m.uid === game.user.id) modRollHere(m); });
}
async function modRollHere(m) {   // GM 화면이 PL에게 '이 굴림 해 주세요'를 보내면, PL 화면에서 자기 시트로 굴려요
  const a = game.actors.get(m.cid); if (!a) return; const k = String(m.action || '');
  try {
    if (k === 'init') return a.rollInitiativeDialog ? a.rollInitiativeDialog() : a.rollInitiative({ createCombatants: true });
    if (k === 'death_save') return a.rollDeathSave();
    if (/_save$/.test(k)) return a.rollSavingThrow({ ability: k.replace(/_save$/, '') });
    if (/^(str|dex|con|int|wis|cha)$/.test(k)) return a.rollAbilityCheck({ ability: k });
    if (k === 'repeating_attack') { const it = a.items.get((m.args || [])[0]); if (it) return it.use ? it.use() : it.roll(); return; }
    const sk = D5.SK_R[k] || Object.keys(CONFIG.DND5E.skills).find((id) => id === k);
    if (sk) return a.rollSkill({ skill: sk });
  } catch (e) { console.error('[wdh] 굴림', e); }
}
async function modLoad() {
  if (!S('mod') || !isMain() || SHIM) return;
  const t0 = performance.now();
  SHIM = makeShim({ MID, isMain, perform: modPerform, journalUrl: jUrl(), storeOf: D5.storeOf, computed: D5.computed, sheetGet: D5.sheetGet, sheetSet: D5.sheetSet, attrOf: D5.attrOf, rollMsg: D5.rollMsg, isPc: D5.isPc, isModCmd, summary: D5.SUMMARY });
  const src = await fetch(`modules/${MID}/mod/parchment_dh.js`).then((r) => r.text());
  const G = SHIM.G, names = Object.keys(G);
  // Mod 안의 globalThis는 이 상자를 가리켜요 (Foundry 전역을 더럽히지 않게)
  const box = Object.assign(Object.create(null), G); box.globalThis = box;
  try { new Function('globalThis', ...names, src)(box, ...names.map((n) => G[n])); } catch (e) { console.error('[wdh] Mod 불러오기 실패', e); ui.notifications.error('Roll20 Mod를 불러오지 못했어요: ' + e.message); return; }
  G.on = box.on || G.on;
  SHIM.box = box; extInit(G); SHIM.start();
  globalThis.wdhMod = SHIM;
  console.log(`[wdh] Roll20 Mod 준비 (${Math.round(performance.now() - t0)}ms)`);
}
// Roll20에서는 Mod가 '자 연결' 캐릭터의 ext_q에 적으면 브라우저 확장이 저널·시트로 옮겼어요. Foundry에서는 이 모듈이 그 일을 해요.
const EXT_NM = 'ParchmentCards 자 연결';
function extInit(G) {
  if (!G.findObjs({ type: 'character', name: EXT_NM })[0]) G.createObj('character', { name: EXT_NM });
  setInterval(() => { try { extTick(G); } catch (e) { console.warn('[wdh] ext_q', e); } }, 2000);
}
function extAttr(G, c, nm, v0) { return G.findObjs({ type: 'attribute', characterid: c.id, name: nm })[0] || G.createObj('attribute', { characterid: c.id, name: nm, current: v0 }); }
async function extTick(G) {
  const c = G.findObjs({ type: 'character', name: EXT_NM })[0]; if (!c) return;
  const qa = G.findObjs({ type: 'attribute', characterid: c.id, name: 'ext_q' })[0]; if (!qa) return;
  let q = []; try { q = JSON.parse(qa.get('current') || '[]'); } catch (e) { return; }
  const aa = extAttr(G, c, 'ext_ack', '{}'); let ack = {}; try { ack = JSON.parse(aa.get('current') || '{}'); } catch (e) {}
  const last = +ack.last || 0, todo = (Array.isArray(q) ? q : []).filter((x) => x && +x.n > last).sort((a, b) => a.n - b.n); if (!todo.length) return;
  ack.res = ack.res || {};
  for (const o of todo) { let r = 'ok'; try { r = await extDo(o) || 'ok'; } catch (e) { r = 'fail:' + (e.message || e); } ack.res[o.n] = r; ack.last = o.n; }
  const keys = Object.keys(ack.res).map(Number).sort((a, b) => b - a); keys.slice(30).forEach((k) => delete ack.res[k]);
  aa.set('current', JSON.stringify(ack));
}
async function extDo(o) {
  const a = o.cid ? game.actors.get(o.cid) : null;
  switch (o.op) {
    case 'jr': jSend({ type: 'jr', t: o.t, d: o.d || {} }); return 'ok:저널';
    case 'date': if (o.key) jSend({ type: 'date', key: String(o.key) }); return 'ok:저널';
    case 'death': if (!a) return 'fail:캐릭터 없음'; await a.update({ 'system.attributes.death.success': Math.max(0, Math.min(3, +o.ok || 0)), 'system.attributes.death.failure': Math.max(0, Math.min(3, +o.fail || 0)) }); return `ok:성공 ${+o.ok || 0} · 실패 ${+o.fail || 0}`;
    case 'stab': if (!a) return 'fail:캐릭터 없음'; await a.update({ 'system.attributes.death.success': 0, 'system.attributes.death.failure': 0 }); return 'ok:안정';
    case 'rest': if (!a) return 'fail:캐릭터 없음'; if (o.kind === 'long') await a.longRest({ dialog: false, chat: false }); else await a.shortRest({ dialog: false, chat: false }); return 'ok:휴식';
    default: return 'ok:건너뜀(Foundry)';
  }
}
function modPerform(o) {   // performAction: 그 캐릭터를 조종하는 PL 화면(접속해 있으면)에서 굴려요. 없으면 GM이 굴려요.
  const a = game.actors.get(o.characterId); if (!a) return;
  const u = game.users.get(o.playerId); const pl = (u && u.active && !u.isGM) ? u : game.users.find((x) => x.active && !x.isGM && a.testUserPermission(x, 'OWNER'));
  const m = { t: 'roll', uid: pl ? pl.id : game.user.id, cid: a.id, action: o.action, args: o.args || [] };
  if (pl) game.socket.emit('module.' + MID, m); else modRollHere(m);
  return { ok: true };
}

// ---------- 설정 (하우스룰 스위치처럼 켬·끔) ----------
Hooks.once('init', () => {
  const reg = (k, name, hint, def, type = Boolean, scope = 'world') => game.settings.register(MID, k, { name, hint, scope, config: true, type, default: def });
  reg('journalUrl', '저널 주소', '평일드하 어드벤처 저널 주소예요.', DEF_URL, String, 'client');
  reg('bag', '가방 보내기', 'PC 아이템 수량과 돈이 바뀌면 저널 가방에 반영해요.', true);
  reg('log', '세션 로그·음악 기록', '[세션 로그] 단추로 이번 세션 채팅·출석·음악을 저널로 보내요.', true);
  reg('page', '파티 위치', '플레이어 장면을 바꾸면 저널 지도의 파티 토큰을 짝지은 자리로 옮겨요.', true);
  reg('grow', 'PC 성장 카드', 'PC 레벨이 오르면 채팅에 성장 카드를 띄워요.', true);
  reg('state', '영감 → 저널 시트', 'PC 영감이 바뀌면 저널 캐릭터 시트에 표시해요.', true);
  reg('pcNames', 'PC 이름 짝', 'Foundry 이름=저널 이름, 쉼표로 나눠요. 이름이 같으면 안 적어도 돼요.', 'Jack=잭, Ren=렌, Briar Alderstar=브라이어 알더스타', String);
  game.settings.register(MID, 'sessStart', { scope: 'world', config: false, type: Number, default: 0 });
  reg('ooc', '잡담 (!글)', '!로 시작하는 글(Mod 명령이 아닌 것)을 PL 이름으로 잡담(OOC)으로 띄워요.', true);
  reg('mod', 'Roll20 Mod 기능 (시험)', 'Roll20 Mod(여가·도박·제작·다운타임 등)를 GM 화면에서 돌려요. 바꾸면 다시 불러오기가 필요해요.', false);
  game.settings.register(MID, 'r20state', { scope: 'world', config: false, type: Object, default: {} });
  game.settings.register(MID, 'mhp', { scope: 'world', config: false, type: Object, default: {} });
});
Hooks.once('ready', () => {
  hookBag(); hookMusic(); hookScene(); hookChat(); hookAsk(); hookModLinks(); hookNpcReveal(); hookMhp();
  modLoad();
  if (!game.user.isGM) return;
  bagSeed(); barDraw(); attTick(); setInterval(attTick, 60000);
  if (J.q.length && isMain()) ui.notifications.info('저널로 보낼 것이 ' + J.q.length + '건 남아 있어요. [저널]을 누르면 보내요.');
  globalThis.wdhJournal = { chatLog: () => chatLogDialog(sessStart), open: jOpen, send: jSend, logSend, bagSeed, eqSend, stSend, jn, state: () => ({ ready: J.ready, queued: J.q.length, items: B.qty.size }) };
});
