// Roll20 Mod 호환층 (Foundry 13/14 · dnd5e)
// Roll20 Mod(ParchmentCards) 파일을 고치지 않고 GM 화면 한 곳에서 돌리려고, Mod가 쓰는 Roll20 함수(on, sendChat, findObjs, getObj,
// createObj, state, Campaign, getComputed, performAction …)를 Foundry 문서 위에 흉내 내요.
// PL 화면에서는 이 파일이 돌지 않아요. PL 쪽은 bridge.js의 '명령 보내기'와 '굴림 요청 받기'만 해요.
export function makeShim(opts) {
  const { MID, isMain, emit } = opts;
  const H = {};                       // 이벤트 이름 → 처리기 목록
  const fire = (ev, ...a) => { for (const fn of (H[ev] || [])) { try { const r = fn(...a); if (r && r.catch) r.catch((e) => console.error('[Mod]', ev, e)); } catch (e) { console.error('[Mod]', ev, e); } } };
  const on = (ev, fn) => { (H[ev] = H[ev] || []).push(fn); if (ev === 'ready' && SH.ready) setTimeout(() => { try { fn(); } catch (e) { console.error('[Mod] ready', e); } }, 0); };
  const log = (...a) => { if (SH.debug) console.log('[Mod]', ...a); };
  const SH = { ready: false, debug: false, H, fire };

  // ---------- 저장소: state · 가짜 객체(속성·핸드아웃 id 짝 등) ----------
  const ST = game.settings.get(MID, 'r20state') || {};
  const state = (ST.state && typeof ST.state === 'object') ? ST.state : {};
  const MEM = (ST.mem && typeof ST.mem === 'object') ? ST.mem : {};
  MEM.attr = MEM.attr || {}; MEM.char = MEM.char || {}; MEM.ability = MEM.ability || {}; MEM.macro = MEM.macro || {}; MEM.tbl = MEM.tbl || {};
  // 평일드하: Mod는 저널 주소로 게임(드하/판델버)을 가려요. 처음엔 평일 저널 주소를 넣어 둬요.
  state.ParchmentCards = state.ParchmentCards || {};
  if (!state.ParchmentCards.journalUrl && opts.journalUrl) state.ParchmentCards.journalUrl = opts.journalUrl;
  // Foundry에서는 GM이 모든 귓속말을 이미 봐요 → Mod의 'GM에게 사본' 귓속말은 겹치니까 처음엔 꺼 둬요 (!pc set modspy on 으로 켜기)
  const PCS = state.ParchmentCards; if ((PCS.fvSeed || 0) < 1) { PCS.modspy = false; PCS.spy = false; } if ((PCS.fvSeed || 0) < 2) { PCS.psOn = false; } if ((PCS.fvSeed || 0) < 3) { PCS.ammo = false; } PCS.fvSeed = 3;   // 탄약은 dnd5e가 시트에서 직접 줄여요   // 행동판(미니 시트 핸드아웃)은 Foundry 시트가 있어서 끔
  let lastSaved = JSON.stringify({ state, mem: MEM });
  const save = async (force) => { if (!isMain()) return; const s = JSON.stringify({ state, mem: MEM }); if (!force && s === lastSaved) return; lastSaved = s; try { await game.settings.set(MID, 'r20state', JSON.parse(s)); } catch (e) { console.error('[Mod] 저장 실패', e); } };
  setInterval(save, 8000); window.addEventListener('beforeunload', () => save(true));
  const nid = () => '-' + foundry.utils.randomID(19);

  // ---------- 감싸개 ----------
  const W = new Map();   // key → wrapper (같은 객체는 같은 감싸개)
  function wrap(type, id, getter, setter, remover) {
    const k = type + ':' + id; let w = W.get(k);
    if (!w) { w = { id, _type: type, get: (p, cb) => { const v = getter(p); if (typeof cb === 'function') { Promise.resolve(v).then((x) => cb(x ?? '')); return; } return v; }, set: (p, v) => { if (typeof p === 'object') { for (const [a, b] of Object.entries(p)) setter(a, b); } else setter(p, v); return w; }, remove: () => { W.delete(k); remover && remover(); } }; W.set(k, w); }
    return w;
  }
  const own = (doc) => { const L = []; const d = doc.ownership || {}; if ((d.default ?? 0) >= 3) return 'all'; for (const [uid, lv] of Object.entries(d)) if (uid !== 'default' && lv >= 3) { const u = game.users.get(uid); if (u && !u.isGM) L.push(uid); } return L.join(','); };
  const seen = (doc) => { const d = doc.ownership || {}; if ((d.default ?? 0) >= 2) return 'all'; return Object.entries(d).filter(([u, lv]) => u !== 'default' && lv >= 2 && !game.users.get(u)?.isGM).map(([u]) => u).join(','); };
  const ownSet = (doc, v) => { const o = { default: 0 }; const s = String(v || ''); if (s.includes('all')) o.default = 2; else s.split(',').map((x) => x.trim()).filter(Boolean).forEach((u) => { o[u] = 2; }); for (const u of game.users) if (u.isGM) o[u.id] = 3; return doc.update({ ownership: o }); };

  // player ← User
  const player = (u) => wrap('player', u.id, (p) => ({ _id: u.id, id: u.id, _displayname: u.name, displayname: u.name, _online: u.active, _lastpage: u.viewedScene || '', color: u.color?.css || String(u.color || ''), speakingas: '', _d20userid: u.id, showmacrobar: false })[p], () => {});

  // character ← Actor (+ Mod가 만든 가짜 캐릭터)
  const charA = (a) => { const w = charA0(a); w.sheetEnvironment = opts.isPc ? (opts.isPc(a) ? 'beacon' : 'legacy') : (a.type === 'character' ? 'beacon' : 'legacy'); return w; };
  const charA0 = (a) => wrap('character', a.id, (p) => {
    switch (p) {
      case '_id': case 'id': return a.id; case 'name': return a.name; case 'avatar': return a.img || '';
      case 'controlledby': return own(a); case 'inplayerjournals': return seen(a); case 'archived': return false;
      case 'bio': return a.system?.details?.biography?.value || ''; case 'gmnotes': return a.getFlag(MID, 'gmnotes') || '';
      case '_defaulttokenid': return ''; case 'tags': return '';
      default: return a.getFlag(MID, 'c_' + p) ?? '';
    }
  }, (p, v) => {
    if (p === 'name') a.update({ name: v }); else if (p === 'controlledby' || p === 'inplayerjournals') ownSet(a, v);
    else if (p === 'avatar') a.update({ img: v }); else a.setFlag(MID, p === 'gmnotes' ? 'gmnotes' : 'c_' + p, v);
  }, () => {});
  const charF = (c) => wrap('character', c.id, (p) => (p === '_id' || p === 'id') ? c.id : (c[p] ?? ''), (p, v) => { c[p] = v; }, () => { delete MEM.char[c.id]; });
  const getChar = (id) => { const a = game.actors.get(id); if (a) return charA(a); const c = MEM.char[id]; return c ? charF(c) : null; };
  const allChars = () => [...game.actors].map(charA).concat(Object.values(MEM.char).map(charF));

  // attribute: Mod가 만든 속성은 MEM.attr, 'store'는 dnd5e 액터에서 만든 값(읽기 전용), 그 밖 이름은 시트 값
  const attrW = (o) => wrap('attribute', o.id, (p) => ({ _id: o.id, id: o.id, characterid: o.characterid, name: o.name, current: o.current ?? '', max: o.max ?? '' })[p], (p, v) => { if (p === 'current' || p === 'max' || p === 'name') o[p] = v; }, () => { delete MEM.attr[o.id]; });
  const storeW = (a) => wrap('attribute', 'store_' + a.id, (p) => ({ _id: 'store_' + a.id, id: 'store_' + a.id, characterid: a.id, name: 'store', current: opts.storeOf ? JSON.stringify(opts.storeOf(a)) : '{}', max: '' })[p], () => {}, () => {});
  const sheetAttr = (a, name) => opts.attrOf ? opts.attrOf(a, name) : undefined;
  function attrs(f) {
    const out = Object.values(MEM.attr).map(attrW);
    if (f && f.characterid && (f.name === 'store')) { const a = game.actors.get(f.characterid); if (a) out.push(storeW(a)); }
    else if (f && f.characterid && f.name && !out.some((x) => x.get('characterid') === f.characterid && x.get('name') === f.name)) {
      const a = game.actors.get(f.characterid); const v = a ? sheetAttr(a, f.name) : undefined;
      if (v !== undefined) out.push(wrap('attribute', 'sh_' + a.id + '_' + f.name, (p) => ({ _id: 'sh_' + a.id + '_' + f.name, characterid: a.id, name: f.name, current: v, max: '' })[p], () => {}, () => {}));
    }
    return out;
  }

  // handout ← JournalEntry ('Mod 카드' 폴더)
  const HO_FOLDER = 'Mod 카드';
  const hoFolder = async () => game.folders.find((f) => f.type === 'JournalEntry' && f.name === HO_FOLDER) || Folder.create({ name: HO_FOLDER, type: 'JournalEntry' });
  const hoPage = (j) => j.pages?.contents?.[0];
  const hoMem = {};   // 아직 만들어지는 중인 핸드아웃 (Roll20은 바로 만들어지지만 Foundry는 기다려야 해서)
  const hoW = (j) => wrap('handout', j.id, (p) => {
    switch (p) {
      case '_id': case 'id': return j.id; case 'name': return j.name; case 'notes': return hoPage(j)?.text?.content || '';
      case 'gmnotes': return j.getFlag(MID, 'gmnotes') || ''; case 'inplayerjournals': return seen(j); case 'controlledby': return '';
      case 'archived': return !!j.getFlag(MID, 'archived'); case 'avatar': return j.getFlag(MID, 'avatar') || '';
      default: return j.getFlag(MID, 'h_' + p) ?? '';
    }
  }, (p, v) => {
    if (p === 'notes') { const pg = hoPage(j); if (pg) pg.update({ 'text.content': hoHtml(v) }); else j.createEmbeddedDocuments('JournalEntryPage', [{ name: j.name, type: 'text', text: { content: hoHtml(v) } }]); }
    else if (p === 'name') j.update({ name: v }); else if (p === 'inplayerjournals') ownSet(j, v);
    else if (p === 'gmnotes') j.setFlag(MID, 'gmnotes', v); else if (p === 'archived') j.setFlag(MID, 'archived', !!v); else if (p === 'avatar') j.setFlag(MID, 'avatar', v); else j.setFlag(MID, 'h_' + p, v);
  }, () => j.delete());
  const hoHtml = (v) => String(v ?? '');
  function hoCreate(props) {
    const tmp = { id: nid(), props: Object.assign({ name: '핸드아웃', notes: '' }, props), doc: null, q: [] };
    const w = wrap('handout', tmp.id, (p) => tmp.doc ? hoW(tmp.doc).get(p) : (p === '_id' || p === 'id' ? tmp.id : (tmp.props[p] ?? '')), (p, v) => { if (tmp.doc) hoW(tmp.doc).set(p, v); else tmp.props[p] = v; }, () => { if (tmp.doc) tmp.doc.delete(); });
    hoMem[tmp.id] = tmp;
    (async () => {
      const f = await hoFolder(); const P = tmp.props; const o = { default: 0 };
      if (String(P.inplayerjournals || '').includes('all')) o.default = 2; else String(P.inplayerjournals || '').split(',').filter(Boolean).forEach((u) => { o[u] = 2; });
      const j = await JournalEntry.create({ name: P.name, folder: f.id, ownership: o, flags: { [MID]: { r20: tmp.id, gmnotes: P.gmnotes || '', avatar: P.avatar || '' } }, pages: [{ name: P.name, type: 'text', text: { content: hoHtml(P.notes) } }] });
      tmp.doc = j; MEM.hoId = MEM.hoId || {}; MEM.hoId[tmp.id] = j.id;
    })().catch((e) => console.error('[Mod] 핸드아웃 만들기 실패', e));
    return w;
  }
  const hoById = (id) => { const j = game.journal.get(id) || game.journal.get((MEM.hoId || {})[id]) || game.journal.find((x) => x.getFlag(MID, 'r20') === id); if (j) return hoW(j); const t = hoMem[id]; return t ? W.get('handout:' + t.id) : null; };
  const allHo = () => game.journal.contents.map(hoW);

  // graphic ← Token (+ Mod가 만든 표시용 그림은 메모리에만)
  const GRID = (sc) => sc?.grid?.size || 100;
  // 상태 아이콘(statusmarkers) ↔ Foundry 상태 효과: 규칙 상태는 진짜 상태 효과로, 나머지 Mod 표식은 토큰 깃발에
  const MK2ST = { 'bleeding-eye': 'blinded', 'chained-heart': 'charmed', 'edge-crack': 'deafened', 'back-pain': 'exhaustion', screaming: 'frightened', grab: 'grappled',
    interdiction: 'incapacitated', 'ninja-mask': 'invisible', 'lightning-helix': 'paralyzed', 'white-tower': 'petrified', 'chemical-bolt': 'poisoned', tread: 'prone',
    'fishing-net': 'restrained', pummeled: 'stunned', sleepy: 'unconscious', stopwatch: 'concentrating', dead: 'dead', 'angel-outfit': 'fly' };
  const ST2MK = Object.fromEntries(Object.entries(MK2ST).map(([k, v]) => [v, k]));
  const mkBase = (x) => String(x).split('@')[0];
  const smGet = (t) => {
    const own = String(t.getFlag(MID, 'sm') || '').split(',').filter((x) => x && !MK2ST[mkBase(x)]);
    const a = t.actor, L = [];
    if (a) for (const id of a.statuses || []) { const m = ST2MK[id]; if (!m) continue; if (id === 'exhaustion') { const n = +a.system?.attributes?.exhaustion || 0; if (n > 0) L.push(m + '@' + n); } else L.push(m); }
    if (a && !L.some((x) => mkBase(x) === 'back-pain') && (+a.system?.attributes?.exhaustion || 0) > 0) L.push('back-pain@' + a.system.attributes.exhaustion);
    return L.concat(own).join(',');
  };
  // 빛·시야: Roll20 토큰 빛 속성 ↔ Foundry light·sight (여러 칸을 한 번에 고쳐요)
  const LT = (t) => { const L = t.light || {}, f = t.getFlag(MID, 'lt') || {}; return { eb: f.eb ?? (L.bright > 0), lbd: f.lbd ?? (L.bright || 0), el: f.el ?? (L.dim > (L.bright || 0)), lld: f.lld ?? (L.dim || 0), col: L.color ? String(L.color) : '' }; };
  const LT_Q = new Map();
  function ltSet(t, k, v) {
    const cur = LT_Q.get(t.id) || Object.assign(LT(t), { _t: t }); LT_Q.set(t.id, cur);
    if (k === 'emits_bright_light') cur.eb = !!v && v !== 'false'; else if (k === 'bright_light_distance') cur.lbd = +v || 0;
    else if (k === 'emits_low_light') cur.el = !!v && v !== 'false'; else if (k === 'low_light_distance') cur.lld = +v || 0; else if (k === 'lightColor') cur.col = (v && v !== 'transparent') ? v : '';
    if (cur._p) return; cur._p = true;
    queueMicrotask(() => { LT_Q.delete(t.id); const b = cur.eb ? cur.lbd : 0, d = Math.max(b, cur.el ? cur.lld : 0);
      t.update({ 'light.bright': b, 'light.dim': d, 'light.color': cur.col || null, [`flags.${MID}.lt`]: { eb: cur.eb, lbd: cur.lbd, el: cur.el, lld: cur.lld } }).catch((e) => console.warn('[Mod] 빛', e)); });
  }
  const SM_LAST = new Map(); const smNorm = (v) => String(v || '').split(',').filter(Boolean).sort().join(',');   // 토큰별 마지막 값 (Foundry 쪽 변화가 Mod가 바꾼 것의 메아리인지 가리기)
  async function smSet(t, v) {
    const want = String(v || '').split(',').filter(Boolean); SM_LAST.set(t.id, smNorm(want.join(',')));
    const own = want.filter((x) => !MK2ST[mkBase(x)]); await t.setFlag(MID, 'sm', own.join(','));
    const a = t.actor; if (!a) return;
    const on = new Map(); for (const x of want) { const id = MK2ST[mkBase(x)]; if (id) on.set(id, x.split('@')[1]); }
    for (const id of new Set(Object.values(MK2ST))) {
      if (id === 'exhaustion') { const n = on.has(id) ? Math.max(1, +on.get(id) || 1) : 0; if ((+a.system?.attributes?.exhaustion || 0) !== n) await a.update({ 'system.attributes.exhaustion': n }); continue; }
      const has = a.statuses?.has(id); if (on.has(id) !== !!has && CONFIG.statusEffects.some((e) => e.id === id)) { try { await a.toggleStatusEffect(id, { active: on.has(id) }); } catch (e) { console.warn('[Mod] 상태', id, e); } }
    }
  }
  const tid = (t) => t.getFlag?.(MID, 'r20id') || t.id;
  const tokW = (t) => wrap('graphic', tid(t), (p) => {
    const sc = t.parent, g = GRID(sc), w = (t.width || 1) * g, h = (t.height || 1) * g, a = t.actor;
    const hp = a?.system?.attributes?.hp, ac = a?.system?.attributes?.ac;
    switch (p) {
      case '_id': case 'id': return tid(t); case '_type': return 'graphic'; case '_subtype': case 'subtype': return 'token'; case '_pageid': case 'pageid': return sc?.id || '';
      case 'name': return t.name; case 'represents': return t.actorId || ''; case 'left': return (t.x + w / 2) * 70 / g; case 'top': return (t.y + h / 2) * 70 / g;   // Mod는 한 칸 = 70px로 계산해요
      case 'width': return (t.width || 1) * 70; case 'height': return (t.height || 1) * 70; case 'rotation': return t.rotation || 0; case 'layer': return t.hidden ? 'gmlayer' : 'objects';
      case 'imgsrc': return t.texture?.src || ''; case 'isdrawing': return false; case 'showname': return t.displayName >= 30;
      case 'controlledby': return a ? own(a) : ''; case 'bar1_value': return hp?.value ?? ''; case 'bar1_max': return hp?.max ?? '';
      case 'bar2_value': return ac?.value ?? ''; case 'bar2_max': return ''; case 'bar1_link': case 'bar2_link': return '';
      case 'statusmarkers': return smGet(t);
      case 'emits_bright_light': return LT(t).eb; case 'bright_light_distance': return LT(t).lbd; case 'emits_low_light': return LT(t).el; case 'low_light_distance': return LT(t).lld;
      case 'lightColor': return LT(t).col || 'transparent'; case 'has_directional_bright_light': case 'has_directional_dim_light': return false;
      case 'has_night_vision': return (t.sight?.visionMode === 'darkvision') || (+t.sight?.range > 0 && t.sight?.visionMode !== 'basic'); case 'night_vision_distance': return +t.sight?.range || 0; case 'light_hassight': case 'has_bright_light_vision': return !!t.sight?.enabled;
      case 'tint_color': return t.getFlag(MID, 'tint') || 'transparent'; case 'fliph': return false; case 'flipv': return false;
      default: { const v = t.getFlag(MID, 'g_' + p); return v ?? ''; }
    }
  }, (p, v) => {
    const sc = t.parent, g = GRID(sc), w = (t.width || 1) * g, h = (t.height || 1) * g, a = t.actor;
    if (p === 'left') t.update({ x: +v * g / 70 - w / 2 }); else if (p === 'top') t.update({ y: +v * g / 70 - h / 2 });
    else if (p === 'width') t.update({ width: (+v || 70) / 70 }); else if (p === 'height') t.update({ height: (+v || 70) / 70 });
    else if (p === 'rotation') t.update({ rotation: +v || 0 }); else if (p === 'layer') t.update({ hidden: v === 'gmlayer' });
    else if (p === 'name') t.update({ name: v }); else if (p === 'showname') t.update({ displayName: v ? 30 : 0 });
    else if (p === 'bar1_value' && a) a.update({ 'system.attributes.hp.value': +v || 0 });
    else if (p === 'statusmarkers') smSet(t, v);
    else if (['emits_bright_light', 'bright_light_distance', 'emits_low_light', 'low_light_distance', 'lightColor'].includes(p)) ltSet(t, p, v);
    else if (p === 'has_night_vision') t.update({ 'sight.enabled': true, 'sight.visionMode': v ? 'darkvision' : 'basic' }); else if (p === 'night_vision_distance') t.update({ 'sight.range': +v || 0 }); else if (p === 'tint_color') t.setFlag(MID, 'tint', v);
    else if (p === 'imgsrc') t.update({ 'texture.src': v }); else t.setFlag(MID, 'g_' + p, v);
  }, () => t.delete());
  // Mod가 만든 그림(graphic)·선(path)·글자(text) → Foundry 타일·그림(Drawing). 토큰(subtype token)은 진짜 토큰으로.
  // Roll20 좌표(가운데 기준, 70px 칸)를 그 장면 칸 크기에 맞춰 바꿔요. 다시 불러와도 이어지게 문서 깃발에 Roll20 값과 id를 남겨요.
  const FAKE = {};
  const fakeW = (o) => wrap(o._type, o.id, (p) => (p === '_id' || p === 'id') ? o.id : (p === '_pageid' ? (o._pageid || o.pageid || '') : (o[p] ?? '')), (p, v) => { o[p] = v; fkSync(o); }, () => { delete FAKE[o.id]; fkDel(o); });
  const fkScene = (o) => game.scenes.get(o._pageid || o.pageid) || game.scenes.viewed || game.scenes.active;
  const fkK = (sc) => GRID(sc) / 70;
  const fkPts = (o) => { let P = []; try { P = JSON.parse(o.path || '[]'); } catch (e) {} const pts = []; for (const seg of P) { const n = seg.slice(1).map(Number); for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]); } return { pts, curve: P.some((x) => /[QC]/i.test(x[0])) }; };
  function fkData(o) {
    const sc = fkScene(o), k = fkK(sc), w = (+o.width || 70) * k, h = (+o.height || 70) * k, x = (+o.left || 0) * k - w / 2, y = (+o.top || 0) * k - h / 2;
    const hidden = o.layer === 'gmlayer', flags = { [MID]: { r20: Object.assign({}, o, { _doc: undefined }) } };
    if (o._type === 'graphic') return { kind: 'Tile', d: { texture: { src: o.imgsrc || '' }, x, y, width: w, height: h, rotation: +o.rotation || 0, hidden, sort: o.layer === 'map' ? -1000 : 1000, flags } };
    if (o._type === 'text') { const fs = Math.round((+o.font_size || 16) * k), tw = Math.max(40, String(o.text || '').length * fs * 0.62), th = fs * 1.4;
      return { kind: 'Drawing', d: { x: (+o.left || 0) * k - tw / 2, y: (+o.top || 0) * k - th / 2, shape: { type: 'r', width: tw, height: th }, text: String(o.text || ''), fontSize: fs, textColor: o.color || '#ffffff', fillAlpha: 0, strokeAlpha: 0, strokeWidth: 0, hidden, flags } }; }
    const { pts, curve } = fkPts(o); const col = o.stroke && o.stroke !== 'transparent' ? o.stroke : '#000000', fill = o.fill && o.fill !== 'transparent' ? o.fill : null;
    const style = { strokeColor: col, strokeWidth: Math.max(1, Math.round((+o.stroke_width || 3) * k)), strokeAlpha: 1, fillType: fill ? 1 : 0, fillColor: fill || '#000000', fillAlpha: fill ? 0.35 : 0, hidden, flags };
    if (curve && Math.abs(w - h) < 2) return { kind: 'Drawing', d: Object.assign({ x, y, shape: { type: 'e', width: w, height: h } }, style) };
    if (!pts.length) return { kind: 'Drawing', d: Object.assign({ x, y, shape: { type: 'r', width: w, height: h } }, style) };
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), mx = Math.min(...xs), my = Math.min(...ys), bw = (Math.max(...xs) - mx) || 1, bh = (Math.max(...ys) - my) || 1;
    const sx = (+o.width ? w / bw : k), sy = (+o.height ? h / bh : k); const W = bw * sx, Hh = bh * sy;
    return { kind: 'Drawing', d: Object.assign({ x: (+o.left || 0) * k - W / 2, y: (+o.top || 0) * k - Hh / 2, shape: { type: 'p', width: W, height: Hh, points: pts.flatMap((p) => [(p[0] - mx) * sx, (p[1] - my) * sy]) } }, style) };
  }
  async function fkMake(o) {
    if (!isMain()) return; const sc = fkScene(o); if (!sc) return;
    try {
      if (o._type === 'graphic' && (o.subtype === 'token' || o.represents)) {   // 진짜 토큰
        const k = fkK(sc), w = (+o.width || 70) * k, h = (+o.height || 70) * k, a = game.actors.get(o.represents);
        let td = a ? (await a.getTokenDocument({ x: (+o.left || 0) * k - w / 2, y: (+o.top || 0) * k - h / 2, hidden: o.layer === 'gmlayer' })).toObject() : { name: o.name || '토큰', texture: { src: o.imgsrc || '' }, x: (+o.left || 0) * k - w / 2, y: (+o.top || 0) * k - h / 2, hidden: o.layer === 'gmlayer' };
        if (o.name) td.name = o.name; if (o.imgsrc && !a) td.texture = { src: o.imgsrc }; td.width = w / GRID(sc); td.height = h / GRID(sc); td.displayName = o.showname ? 30 : 0;
        td.flags = Object.assign({}, td.flags, { [MID]: { r20id: o.id } });
        const [t] = await sc.createEmbeddedDocuments('Token', [td]); if (t) { MEM.tokId = MEM.tokId || {}; MEM.tokId[o.id] = t.id; o._doc = t; delete FAKE[o.id]; W.delete('graphic:' + o.id); if (o._q) { const q = o._q; delete o._q; tokW(t).set(q); } }
        return;
      }
      const { kind, d } = fkData(o); const [doc] = await sc.createEmbeddedDocuments(kind, [d]); o._doc = doc; if (o._dirty) { o._dirty = false; fkSync(o); }
    } catch (e) { console.warn('[Mod] 맵 그림 만들기', o._type, e); }
  }
  const FK_T = new Map();
  function fkSync(o) {
    if (o._doc?.documentName === 'Token') return;   // 토큰은 tokW가 맡아요
    if (!o._doc) { o._dirty = true; return; }
    clearTimeout(FK_T.get(o.id)); FK_T.set(o.id, setTimeout(() => { FK_T.delete(o.id); const { d } = fkData(o); o._doc.update(d).catch((e) => console.warn('[Mod] 맵 그림 고치기', e)); }, 30));
  }
  function fkDel(o) { const d = o._doc; if (d && d.parent) d.delete().catch(() => {}); }
  // 다시 불러왔을 때: 깃발이 남은 타일·그림을 Mod 객체로 되살려요
  for (const sc of game.scenes) for (const coll of [sc.tiles, sc.drawings]) for (const d of coll) { const r = d.getFlag(MID, 'r20'); if (r && r.id && !FAKE[r.id]) FAKE[r.id] = Object.assign({}, r, { _doc: d }); }
  // 만들어지는 중인 토큰: 만들어지기 전 set은 모아 뒀다가 넘겨요
  const fkTokW = (o) => { if (!(o._type === 'graphic' && (o.subtype === 'token' || o.represents))) return fakeW(o);
    return wrap('graphic', o.id, (p) => o._doc ? tokW(o._doc).get(p) : ((p === '_id' || p === 'id') ? o.id : (o[p] ?? '')), (p, v) => { if (o._doc) tokW(o._doc).set(p, v); else { o[p] = v; (o._q = o._q || {})[p] = v; } }, () => { if (o._doc) o._doc.delete().catch(() => {}); delete FAKE[o.id]; }); };
  const allToks = () => { const L = []; for (const sc of game.scenes) for (const t of sc.tokens) L.push(tokW(t)); return L; };
  const getTok = (id) => { for (const sc of game.scenes) { const t = sc.tokens.get(id) || sc.tokens.find((x) => x.getFlag(MID, 'r20id') === id); if (t) return tokW(t); } return null; };

  // page ← Scene
  const pageW = (sc) => wrap('page', sc.id, (p) => ({ _id: sc.id, id: sc.id, name: sc.navName || sc.name, width: sc.dimensions ? sc.dimensions.sceneWidth / GRID(sc) : 0, height: sc.dimensions ? sc.dimensions.sceneHeight / GRID(sc) : 0, scale_number: sc.grid?.distance || 5, scale_units: sc.grid?.units || 'ft', snapping_increment: 1, archived: false, showgrid: true })[p], (p, v) => { if (p === 'name') sc.update({ name: v }); }, () => {});

  // jukeboxtrack ← PlaylistSound
  const sndW = (s) => wrap('jukeboxtrack', s.id, (p) => ({ _id: s.id, id: s.id, title: s.name, playing: !!s.playing, softstop: false, loop: !!s.repeat, volume: Math.round((s.volume ?? 0.5) * 100) })[p], (p, v) => { if (p === 'playing') s.update({ playing: !!v }); else if (p === 'volume') s.update({ volume: (+v || 0) / 100 }); }, () => {});
  const allSnd = () => { const L = []; for (const pl of game.playlists) for (const s of pl.sounds) L.push(sndW(s)); return L; };

  // ---------- Campaign ----------
  let TURN_CUSTOM = null;
  const turnorder = () => { const c = game.combat; if (!c) return TURN_CUSTOM || '[]'; const L = c.turns.map((x) => ({ id: x.token ? tid(x.token) : (x.tokenId || ''), pr: x.initiative ?? '', custom: x.tokenId ? '' : x.name, _pageid: c.scene?.id || '' })); return JSON.stringify(L.slice(c.turn || 0).concat(L.slice(0, c.turn || 0))); };
  const campaign = wrap('campaign', 'root', (p) => {
    switch (p) {
      case 'playerpageid': return game.scenes.active?.id || ''; case 'turnorder': return turnorder();
      case 'initiativepage': return game.combat?.started ? (game.combat.scene?.id || true) : false; case 'playerspecificpages': return false;
      case 'jukeboxfolder': case '_jukeboxfolder': return JSON.stringify(game.playlists.contents.map((pl) => ({ id: pl.id, n: pl.name, s: 'a', i: pl.sounds.contents.map((x) => x.id) }))); case 'journalfolder': case '_journalfolder': return '[]';
      default: return MEM['camp_' + p] ?? '';
    }
  }, (p, v) => {
    if (p === 'playerpageid') { const sc = game.scenes.get(v); if (sc) sc.activate(); }
    else if (p === 'turnorder') { TURN_CUSTOM = v; turnSet(v); }
    else if (p === 'initiativepage') { if (!v && game.combat) game.combat.endCombat?.(); }
    else MEM['camp_' + p] = v;
  }, () => {});
  async function turnSet(v) {   // Mod가 턴 순서를 바꾸면 같은 맨 앞 토큰으로 차례를 옮겨요 (순서 자체는 Foundry 선제권을 따라요)
    try { const L = JSON.parse(v || '[]'), c = game.combat; if (!c || !L.length) return; const first = L[0]; const i = c.turns.findIndex((x) => x.tokenId === first.id); if (i >= 0 && i !== c.turn) await c.update({ turn: i }); } catch (e) {}
  }
  // 문: Foundry 벽 중 문(door 1 = 문, 2 = 비밀문). 좌표는 Roll20처럼 한 칸 70, y는 음수
  const doorW = (wl) => { const sc = wl.parent, g = GRID(sc), c = wl.c || [0, 0, 0, 0];
    return wrap('door', wl.id, (p) => { switch (p) { case '_id': case 'id': return wl.id; case '_type': return 'door'; case '_pageid': case 'pageid': return sc?.id || '';
      case 'x': return (c[0] + c[2]) / 2 * 70 / g; case 'y': return -(c[1] + c[3]) / 2 * 70 / g; case 'isOpen': return wl.ds === 1; case 'isLocked': return wl.ds === 2;
      case 'isSecret': return wl.door === 2; default: return ''; } },
    (p, v) => { const t = v === true || v === 'true'; if (p === 'isSecret') return wl.update({ door: t ? 2 : 1 }); if (p === 'isOpen') return wl.update({ ds: t ? 1 : 0 }); if (p === 'isLocked') return wl.update({ ds: t ? 2 : 0 }); }); };
  const allDoors = () => game.scenes.contents.flatMap((sc) => sc.walls.contents.filter((wl) => wl.door > 0).map(doorW));
  // 굴림 표: Mod가 만드는 Roll20 굴림 표는 메모리(MEM)에 두고 r20state와 같이 저장해요
  MEM.rt = MEM.rt || {}; MEM.ti = MEM.ti || {};
  const memW = (type, bag, o) => wrap(type, o.id, (p) => (p === '_id' || p === 'id') ? o.id : (p === '_type' ? type : (o[p.replace(/^_(?=rollabletableid)/, '')] ?? '')), (p, v) => { o[p.replace(/^_/, '')] = v; }, () => { delete bag[o.id]; W.delete(type + ':' + o.id); });
  const rtAll = () => Object.values(MEM.rt).map((o) => memW('rollabletable', MEM.rt, o));
  const tiAll = () => Object.values(MEM.ti).map((o) => memW('tableitem', MEM.ti, o));
  campaign.computedSummary = opts.summary || {};
  const Campaign = () => campaign;

  // ---------- 찾기 · 만들기 ----------
  function byType(type, f) {
    switch (type) {
      case 'player': return game.users.contents.map(player);
      case 'character': return allChars();
      case 'attribute': return attrs(f);
      case 'ability': return Object.values(MEM.ability).map((o) => wrap('ability', o.id, (p) => (p === '_id' || p === 'id') ? o.id : (o[p] ?? ''), (p, v) => { o[p] = v; }, () => { delete MEM.ability[o.id]; }));
      case 'macro': return Object.values(MEM.macro).map((o) => wrap('macro', o.id, (p) => (p === '_id' || p === 'id') ? o.id : (o[p] ?? ''), (p, v) => { o[p] = v; }, () => { delete MEM.macro[o.id]; }));
      case 'handout': return allHo().concat(Object.values(hoMem).filter((t) => !t.doc).map((t) => W.get('handout:' + t.id)).filter(Boolean));
      case 'graphic': return allToks().concat(Object.values(FAKE).filter((o) => o._type === 'graphic').map(fakeW));
      case 'path': case 'pathv2': case 'text': return Object.values(FAKE).filter((o) => o._type === type).map(fakeW);
      case 'page': return game.scenes.contents.map(pageW);
      case 'jukeboxtrack': return allSnd();
      case 'door': return allDoors();
      case 'campaign': return [campaign];
      case 'rollabletable': return rtAll();
      case 'tableitem': return f && (f.rollabletableid || f._rollabletableid) ? tiAll().filter((x) => x.get('rollabletableid') === (f.rollabletableid || f._rollabletableid)) : tiAll();
      case 'deck': case 'card': case 'playlist': return [];
      default: return [];
    }
  }
  const match = (o, f) => { for (const [k, v] of Object.entries(f || {})) { if (k === 'type' || k === '_type') continue; const kk = k.replace(/^_(?=pageid|type|id)/, ''); let x = o.get(k); if (x === '' || x === undefined) x = o.get(kk); if (String(x) !== String(v) && !(typeof v === 'boolean' && !!x === v)) return false; } return true; };
  const findObjs = (f, o2) => { const t = f._type || f.type; const L = t ? byType(t, f) : ['character', 'handout', 'graphic', 'player'].flatMap((x) => byType(x, f)); const ci = o2 && o2.caseInsensitive; return L.filter((o) => ci ? Object.entries(f).every(([k, v]) => k === 'type' || k === '_type' || String(o.get(k)).toLowerCase() === String(v).toLowerCase()) : match(o, f)); };
  const filterObjs = (fn) => ['character', 'handout', 'graphic', 'player', 'attribute', 'page'].flatMap((t) => byType(t, {})).filter((o) => { try { return fn(o); } catch (e) { return false; } });
  const getAllObjs = () => filterObjs(() => true);
  function getObj(type, id) {
    if (!id) return null;
    switch (type) {
      case 'player': { const u = game.users.get(id); return u ? player(u) : null; }
      case 'character': return getChar(id);
      case 'attribute': { const o = MEM.attr[id]; if (o) return attrW(o); if (String(id).startsWith('store_')) { const a = game.actors.get(String(id).slice(6)); return a ? storeW(a) : null; } return W.get('attribute:' + id) || null; }
      case 'handout': return hoById(id);
      case 'graphic': { const real = (MEM.tokId || {})[id]; const o = FAKE[id]; return getTok(id) || (real && getTok(real)) || (o ? (o._doc?.documentName === 'Token' ? tokW(o._doc) : fakeW(o)) : null); }
      case 'path': case 'pathv2': case 'text': return FAKE[id] ? fakeW(FAKE[id]) : null;
      case 'page': { const sc = game.scenes.get(id); return sc ? pageW(sc) : null; }
      case 'jukeboxtrack': return allSnd().find((x) => x.id === id) || null;
      case 'door': return allDoors().find((x) => x.id === id) || null;
      case 'rollabletable': return MEM.rt[id] ? memW('rollabletable', MEM.rt, MEM.rt[id]) : null;
      case 'tableitem': return MEM.ti[id] ? memW('tableitem', MEM.ti, MEM.ti[id]) : null;
      case 'ability': case 'macro': return byType(type).find((x) => x.id === id) || null;
      case 'campaign': return campaign;
      default: return null;
    }
  }
  function createObj(type, props) {
    props = Object.assign({}, props || {});
    switch (type) {
      case 'rollabletable': { const o = Object.assign({ id: nid(), name: '', showplayers: true }, props); MEM.rt[o.id] = o; return memW('rollabletable', MEM.rt, o); }
      case 'tableitem': { const o = { id: nid(), rollabletableid: props.rollabletableid || props._rollabletableid || '', name: props.name || '', weight: props.weight ?? 1, avatar: props.avatar || '' }; MEM.ti[o.id] = o; return memW('tableitem', MEM.ti, o); }
      case 'attribute': { const o = { id: nid(), characterid: props.characterid, name: props.name, current: props.current ?? '', max: props.max ?? '' }; MEM.attr[o.id] = o; return attrW(o); }
      case 'character': { const o = Object.assign({ id: nid(), name: '캐릭터', controlledby: '', inplayerjournals: '', archived: false, avatar: '' }, props); MEM.char[o.id] = o; return charF(o); }
      case 'handout': return hoCreate(props);
      case 'ability': { const o = Object.assign({ id: nid() }, props); MEM.ability[o.id] = o; return byType('ability').find((x) => x.id === o.id); }
      case 'macro': { const o = Object.assign({ id: nid() }, props); MEM.macro[o.id] = o; return byType('macro').find((x) => x.id === o.id); }
      case 'graphic': case 'path': case 'pathv2': case 'text': { const o = Object.assign({ id: nid(), _type: type === 'pathv2' ? 'path' : type }, props); FAKE[o.id] = o; fkMake(o); return fkTokW(o); }
      default: { const o = Object.assign({ id: nid(), _type: type }, props); FAKE[o.id] = o; return fakeW(o); }
    }
  }
  const getAttrByName = (cid, name, which) => { const a = attrs({ characterid: cid, name }).find((x) => x.get('characterid') === cid && x.get('name') === name); return a ? a.get(which === 'max' ? 'max' : 'current') : ''; };

  // ---------- 채팅 ----------
  const userByName = (n) => { n = String(n || '').trim().toLowerCase(); return game.users.find((u) => u.name.toLowerCase() === n) || null; };
  const usersForName = (n) => {   // Roll20 /w "이름": 플레이어 이름 또는 캐릭터 이름(그 캐릭터를 조종하는 사람)
    const u = userByName(n); if (u) return [u.id];
    const a = game.actors.find((x) => x.name.toLowerCase() === String(n).trim().toLowerCase());
    if (a) { const ids = game.users.filter((x) => !x.isGM && a.testUserPermission(x, 'OWNER')).map((x) => x.id); return ids; }
    return [];
  };
  const speaker = (who) => {
    const m = /^character\|(.+)$/.exec(String(who || '')); if (m) { const a = game.actors.get(m[1]); return a ? { alias: a.name, actor: a.id } : { alias: '캐릭터' }; }
    const p = /^player\|(.+)$/.exec(String(who || '')); if (p) { const u = game.users.get(p[1]); return { alias: u?.name || '플레이어' }; }
    return { alias: String(who || 'Mod') };
  };
  async function inline(text) {   // [[1d20+3]] → 굴림 결과
    const parts = []; const re = /\[\[([\s\S]+?)\]\]/g; let m, last = 0, rolls = [];
    while ((m = re.exec(text))) { parts.push(text.slice(last, m.index)); last = re.lastIndex; let f = m[1].replace(/\bkh1\b/g, 'kh').replace(/\bkl1\b/g, 'kl'); try { const r = await new Roll(f).evaluate(); rolls.push(r); parts.push(`<span class="wdhj-ir" title="${foundry.utils.escapeHTML(f)} = ${r.result}">${r.total}</span>`); } catch (e) { parts.push(m[0]); } }
    parts.push(text.slice(last)); return { html: parts.join(''), rolls };
  }
  function tmpl(s) {   // &{template:default} {{name=…}} {{키=값}}
    const name = (/\{\{name=([\s\S]*?)\}\}/.exec(s) || [])[1] || ''; const rows = [...s.matchAll(/\{\{(?!name=)([^=}]+)=([\s\S]*?)\}\}/g)].map((x) => `<tr><td style="font-weight:bold;padding:2px 4px">${x[1]}</td><td style="padding:2px 4px">${x[2]}</td></tr>`).join('');
    return `<div style="border:1px solid #b89b6a;background:#f8efd8;border-radius:4px"><div style="background:#7a3b12;color:#fff;padding:3px 6px;font-weight:bold">${name}</div><table style="width:100%;border:none;background:transparent">${rows}</table></div>`;
  }
  async function sendChat(who, text, cb, o) {
    try {
      let s = String(text ?? ''), whisper = null, flags = { [MID]: { mod: 1 } };
      let m;
      if ((m = /^\/w\s+gm\s+([\s\S]*)$/i.exec(s))) { whisper = game.users.filter((u) => u.isGM).map((u) => u.id); s = m[1]; }
      else if ((m = /^\/w\s+"([^"]+)"\s+([\s\S]*)$/i.exec(s)) || (m = /^\/w\s+(\S+)\s+([\s\S]*)$/i.exec(s))) { whisper = usersForName(m[1]).concat(game.users.filter((u) => u.isGM).map((u) => u.id)); s = m[2]; if (whisper.length === game.users.filter((u) => u.isGM).length) whisper = game.users.filter((u) => u.isGM).map((u) => u.id); }
      if ((m = /^\/(direct|desc|emas|as)\s+([\s\S]*)$/i.exec(s))) s = m[2]; else if ((m = /^\/(em|me)\s+([\s\S]*)$/i.exec(s))) s = `<i>${speaker(who).alias} ${m[2]}</i>`;
      if (/&\{template:/.test(s)) s = tmpl(s);
      const r = /\[\[/.test(s) ? await inline(s) : { html: s, rolls: [] };
      const data = { content: r.html, speaker: speaker(who), flags };
      if (whisper) data.whisper = [...new Set(whisper)];
      if (r.rolls.length) data.rolls = r.rolls;
      const msg = await ChatMessage.create(data);
      if (typeof cb === 'function') cb([{ who, content: r.html, inlinerolls: r.rolls.map((x) => ({ expression: x.formula, results: { total: x.total } })) }]);
      return msg;
    } catch (e) { console.error('[Mod] sendChat', e); }
  }

  // ---------- Foundry → Mod 이벤트 ----------
  // 명령(!…)은 어느 화면에서 쳐도 bridge.js가 GM 화면으로 보내고, 여기서 Roll20 메시지 모양으로 바꿔요.
  async function apiRolls(text) {   // [[1d6+2]] → $[[0]] + inlinerolls (Roll20 API 메시지와 같은 모양)
    const ir = []; const parts = []; const re = /\[\[([\s\S]+?)\]\]/g; let m, last = 0;
    while ((m = re.exec(text))) { parts.push(text.slice(last, m.index)); last = re.lastIndex; const f = m[1].trim().replace(/\bkh1\b/g, 'kh').replace(/\bkl1\b/g, 'kl');
      try { const r = await new Roll(f).evaluate(); ir.push({ expression: f, results: { total: r.total, rolls: r.dice.map((d) => ({ type: 'R', dice: d.number, sides: d.faces, results: d.results.map((x) => ({ v: x.result, d: x.active === false })) })) } }); parts.push('$[[' + (ir.length - 1) + ']]'); }
      catch (e) { parts.push(m[0]); } }
    parts.push(text.slice(last)); return { content: parts.join(''), inlinerolls: ir };
  }
  async function apiMsg({ uid, content, sel }) {
    const u = game.users.get(uid) || game.user;
    const R = /\[\[/.test(String(content || '')) ? await apiRolls(String(content)) : { content: String(content || ''), inlinerolls: [] }; content = R.content;
    const selected = (sel || []).map((id) => ({ _id: id, _type: 'graphic' }));
    const who = u.isGM ? u.name + ' (GM)' : (u.character?.name || u.name);
    fire('chat:message', { type: 'api', who, playerid: u.id, content: String(content || ''), selected: selected.length ? selected : undefined, inlinerolls: R.inlinerolls });
  }
  Hooks.on('createChatMessage', (m) => {
    if (!isMain() || m.flags?.[MID]?.mod) return;
    const bang = String(m.content || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    if (bang.startsWith('!')) {   // PL 화면이 !명령을 잡지 못하고 채팅으로 올렸으면: GM 화면이 대신 Mod에 넘기고 그 글은 지워요
      if (!(m.rolls && m.rolls.length) && opts.isModCmd && opts.isModCmd(bang) && !/^!(약속|질문)\s/.test(bang) && !m.flags?.[MID]) { apiMsg({ uid: (m.author || m.user)?.id, content: bang, sel: [] }); m.delete().catch(() => {}); }
      return;
    }
    const u = m.author || m.user; const who = m.speaker?.alias || u?.name || '';
    const type = (m.whisper && m.whisper.length) ? 'whisper' : (m.rolls && m.rolls.length ? 'general' : 'general');
    const ir = (m.rolls || []).map((r) => ({ expression: r.formula, results: { total: r.total, rolls: r.dice.map((d) => ({ type: 'R', dice: d.number, sides: d.faces, results: d.results.map((x) => ({ v: x.result })) })) } }));
    const msg = { type, who, playerid: u?.id || '', content: m.content || '', inlinerolls: ir, rolltemplate: opts.rollTemplate ? opts.rollTemplate(m) : undefined, _fv: m };
    if (opts.rollMsg) Object.assign(msg, opts.rollMsg(m) || {});
    fire('chat:message', msg);
  });
  const prevTok = new Map();
  const snap = (t) => { const w = tokW(t), o = {}; for (const k of ['left', 'top', 'width', 'height', 'rotation', 'layer', 'name', 'bar1_value', 'bar1_max', 'bar2_value', 'statusmarkers', 'represents']) o[k] = w.get(k); return o; };
  Hooks.on('preUpdateToken', (t) => { if (isMain()) prevTok.set(t.id, snap(t)); });
  Hooks.on('updateToken', (t, ch) => {
    if (!isMain()) return; const prev = prevTok.get(t.id) || snap(t); prevTok.delete(t.id); const w = tokW(t);
    fire('change:graphic', w, prev); if ('rotation' in ch) fire('change:graphic:rotation', w, prev);
    if (foundry.utils.hasProperty(ch, `flags.${MID}.sm`)) fire('change:graphic:statusmarkers', w, prev);
  });
  Hooks.on('updateActor', (a, ch) => {   // HP가 바뀌면 그 액터 토큰들에 change:graphic(bar1), 시트가 바뀌면 store 속성 변경
    if (!isMain()) return;
    if (foundry.utils.hasProperty(ch, 'system.attributes.hp')) for (const t of a.getActiveTokens(false, true)) { const w = tokW(t); const prev = snap(t); fire('change:graphic', w, prev); }
    storeLater(a);
  });
  for (const k of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(k, (it) => { if (isMain() && it.parent?.documentName === 'Actor') storeLater(it.parent); });
  const SL = {}; function storeLater(a) { clearTimeout(SL[a.id]); SL[a.id] = setTimeout(() => fire('change:attribute', storeW(a), {}), 800); }
  Hooks.on('createToken', (t) => { if (isMain()) fire('add:graphic', tokW(t)); });
  // Foundry에서 상태 효과를 직접 켜고 끄면 Mod에도 알려요 (Mod가 바꾼 것의 메아리는 빼고)
  const smFire = (a) => { if (!isMain() || !a) return; setTimeout(() => { for (const t of a.getActiveTokens(false, true)) { const now = smNorm(smGet(t)), was = SM_LAST.has(t.id) ? SM_LAST.get(t.id) : ''; SM_LAST.set(t.id, now); if (was === now) continue; const w = tokW(t), prev = Object.assign(snap(t), { statusmarkers: was }); fire('change:graphic', w, prev); fire('change:graphic:statusmarkers', w, prev); } }, 50); };
  for (const k of ['createActiveEffect', 'deleteActiveEffect', 'updateActiveEffect']) Hooks.on(k, (e) => { const a = e.parent?.documentName === 'Actor' ? e.parent : e.parent?.parent; if (a?.documentName === 'Actor') smFire(a); });
  Hooks.on('updateActor', (a, ch) => { if (foundry.utils.hasProperty(ch, 'system.attributes.exhaustion')) smFire(a); });
  for (const sc of game.scenes) for (const t of sc.tokens) { try { SM_LAST.set(t.id, smNorm(smGet(t))); } catch (e) {} }
  Hooks.on('deleteToken', (t) => { if (isMain()) fire('destroy:graphic', tokW(t)); });
  // 라운드는 Foundry 전투가 세요: Mod의 라운드 표시(S.tmk)를 Foundry 값에 맞춘 뒤 알려요
  let lastOrder = '';
  const turnFire = () => { if (!isMain()) return;
    try { const c = game.combat, P = state.ParchmentCards; if (c && P) { P.tmk = P.tmk || {}; const T = c.turns || [], key = (x) => (x ? (x.token ? tid(x.token) : (x.tokenId || '')) + '|' + (x.tokenId ? '' : x.name) : '');
      P.tmk.first = key(T[0]); P.tmk.last = key(T[c.turn || 0]); P.tmk.round = Math.max(1, c.round || 1);
      if (c.round > 0 && T[0]) { const top = T[0].token ? tid(T[0].token) : (T[0].tokenId || ''); P.combat = Object.assign(P.combat || {}, { top, rounds: Math.max(1, c.round - ((c.turn || 0) === 0 ? 1 : 0)) }); } } } catch (e) {}
    const prev = lastOrder; lastOrder = turnorder(); fire('change:campaign:turnorder', campaign, { turnorder: prev });
    try { const c = game.combat, P = state.ParchmentCards; if (c && c.round > 0 && P && P.combat) P.combat.rounds = c.round; } catch (e) {} };
  for (const k of ['updateCombat', 'createCombatant', 'deleteCombatant', 'updateCombatant', 'deleteCombat', 'createCombat']) Hooks.on(k, turnFire);
  Hooks.on('updateScene', (sc, ch) => { if (isMain() && ch.active) fire('change:campaign:playerpageid', campaign, {}); });
  Hooks.on('userConnected', (u) => { if (isMain()) fire('change:player:_online', player(u), {}); });
  Hooks.on('updateUser', (u, ch) => { if (isMain() && 'viewedScene' in ch) fire('change:player:_lastpage', player(u), {}); });
  // 문 열고 닫기 · 비밀문 드러남 · 잠금 풀림 → change:door (Mod 효과음)
  const DOOR_PREV = {};
  Hooks.on('preUpdateWall', (wl, ch) => { if ('ds' in ch || 'door' in ch) DOOR_PREV[wl.id] = { isOpen: wl.ds === 1, isLocked: wl.ds === 2, isSecret: wl.door === 2 }; });
  Hooks.on('updateWall', (wl, ch) => { if (!isMain() || !(wl.door > 0) || !('ds' in ch || 'door' in ch)) return; const prev = DOOR_PREV[wl.id]; delete DOOR_PREV[wl.id]; if (prev) fire('change:door', doorW(wl), prev); });
  Hooks.on('updatePlaylistSound', (s, ch) => { if (isMain() && 'playing' in ch) fire('change:jukeboxtrack:playing', sndW(s), {}); });
  // 2026-12-03: 내용(페이지)만 바뀐 건 '보여 줌'이 아니에요. prev에 지금 공개 상태를 넣어서, 공개 대상이 실제로 늘었을 때만 Mod가 알아채게 해요.
  Hooks.on('updateJournalEntryPage', (pg) => { if (isMain() && pg.parent?.folder?.name === HO_FOLDER) fire('change:handout', hoW(pg.parent), { inplayerjournals: seen(pg.parent) }); });
  const HO_PREV = {};
  Hooks.on('preUpdateJournalEntry', (j, ch) => { if (j.folder?.name === HO_FOLDER && 'ownership' in ch) HO_PREV[j.id] = seen(j); });
  Hooks.on('updateJournalEntry', (j, ch) => { if (!isMain() || j.folder?.name !== HO_FOLDER || !('ownership' in ch)) return; const p = HO_PREV[j.id]; delete HO_PREV[j.id]; if (p === undefined || p === seen(j)) return; fire('change:handout', hoW(j), { inplayerjournals: p }); });

  // ---------- Beacon(2024 시트) 함수 → dnd5e ----------
  const getComputed = async (o) => opts.computed ? opts.computed(o) : undefined;
  const setComputed = async () => undefined;
  const getSheetItem = async (cid, k) => { const a = game.actors.get(cid); return a && opts.sheetGet ? opts.sheetGet(a, k) : undefined; };
  const setSheetItem = async (cid, k, v) => { const a = game.actors.get(cid); return a && opts.sheetSet ? opts.sheetSet(a, k, v) : undefined; };
  const performAction = async (o) => opts.perform ? opts.perform(o) : undefined;

  const G = {
    on, log, state, sendChat, findObjs, filterObjs, getAllObjs, getObj, createObj, getAttrByName, Campaign,
    playerIsGM: (id) => !!game.users.get(id)?.isGM, randomInteger: (n) => Math.floor(Math.random() * n) + 1,
    toFront: () => {}, toBack: () => {}, spawnFx: () => {}, spawnFxBetweenPoints: () => {}, sendPing: () => {},
    playJukeboxPlaylist: () => {}, stopJukeboxPlaylist: () => {}, setDefaultTokenForCharacter: () => {},
    getComputed, setComputed, getSheetItem, setSheetItem, performAction,
  };
  SH.G = G; SH.save = save; SH.reset = async () => { lastSaved = ''; await game.settings.set(MID, 'r20state', {}); }; SH.apiMsg = apiMsg; SH.start = () => { SH.ready = true; fire('ready'); };
  return SH;
}
