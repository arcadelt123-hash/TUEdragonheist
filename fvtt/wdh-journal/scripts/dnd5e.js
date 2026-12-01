// dnd5e 액터 → Roll20 2024 시트(Beacon) 모양
// Mod는 2024 시트의 store(JSON), getComputed('hp'·'ac'·'lvl1_slots_total'…), setSheetItem, 굴림 템플릿을 읽어요.
// 여기서 dnd5e 값을 그 모양으로 만들어 줘요. 값은 매번 액터에서 새로 읽어요(따로 저장 안 함).
const SLV = ['FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH', 'NINTH'];
const AB = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };
const AB_R = Object.fromEntries(Object.entries(AB).map(([k, v]) => [v, k]));
export const SK = { acr: 'acrobatics', ani: 'animal_handling', arc: 'arcana', ath: 'athletics', dec: 'deception', his: 'history', ins: 'insight', itm: 'intimidation', inv: 'investigation', med: 'medicine', nat: 'nature', prc: 'perception', prf: 'performance', per: 'persuasion', rel: 'religion', slt: 'sleight_of_hand', ste: 'stealth', sur: 'survival' };
export const SK_R = Object.fromEntries(Object.entries(SK).map(([k, v]) => [v, k]));
const CUR = ['pp', 'gp', 'ep', 'sp', 'cp'];
const latin = (s) => /[a-z]/i.test(String(s || ''));
const idName = (it) => { const n = it.name || ''; if (latin(n)) return n; const id = it.system?.identifier || ''; return id ? id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') : n; };
const num = (v) => { if (v && typeof v === 'object') v = v.value; const n = Number(v); return isNaN(n) ? 0 : n; };
const isInv = (it) => ['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container', 'backpack'].includes(it.type);
const sortItems = (a, t) => a.items.filter(t).sort((x, y) => (x.sort || 0) - (y.sort || 0) || String(x.name).localeCompare(String(y.name)));
const usesLeft = (u) => u ? (u.value != null ? num(u.value) : Math.max(0, num(u.max) - num(u.spent))) : 0;

function hdInfo(a) {
  const hd = a.system.attributes?.hd;
  if (hd && hd.max != null) return { current: num(hd.value), max: num(hd.max) };
  let cur = 0, mx = 0; for (const c of a.items.filter((i) => i.type === 'class')) { const lv = num(c.system.levels); mx += lv; cur += lv - num(c.system.hd?.spent ?? c.system.hitDiceUsed); }
  return { current: cur, max: mx };
}
const slotsOf = (a) => { const sp = a.system.spells || {}, L = []; for (let l = 1; l <= 9; l++) { const s = sp['spell' + l]; if (s && num(s.max) > 0) L.push({ l, t: num(s.max), left: num(s.value) }); } const p = sp.pact; if (p && num(p.max) > 0) L.push({ l: num(p.level) || 1, t: num(p.max), left: num(p.value), pact: true }); return L; };

export function storeOf(a) {
  const s = a.system, I = {}, put = (x) => { x._enabled = x._enabled !== false; I[x._id] = x; };
  for (const c of a.items.filter((i) => i.type === 'class')) {
    const nm = idName(c); put({ _id: c.id, type: 'Class', name: nm, shortID: c.id });
    put({ _id: c.id + '_lv', type: 'Class Level', name: nm, level: num(c.system.levels), classID: c.id, totalLevel: num(s.details?.level) });
    const hd = c.system.hd?.denomination || c.system.hitDice; if (hd) put({ _id: c.id + '_hd', type: 'Hit Dice', name: 'Hit Dice', classID: c.id, dieSize: parseInt(String(hd).replace(/\D/g, ''), 10) || 0, dieCount: num(c.system.levels) });
  }
  for (const c of a.items.filter((i) => i.type === 'subclass')) put({ _id: c.id, type: 'Subclass', name: idName(c), shortID: c.id });
  for (const it of a.items) {
    if (it.type === 'feat' || it.type === 'race' || it.type === 'background') put({ _id: it.id, type: 'Features', name: idName(it), shortID: it.id, description: it.system.description?.value || '' });
    const u = it.system.uses; if (u && num(u.max) > 0 && it.type !== 'spell') put({ _id: it.id + '_res', type: 'Resource', name: idName(it), recordName: it.name, shortID: it.id, parentID: it.id, value: usesLeft(u), maxValueFormula: { flatValue: num(u.max) } });
    if (isInv(it)) {
      const eq = 'equipped' in (it.system || {});
      put({ _id: it.id, type: 'Item', name: it.name, shortID: it.id, quantity: num(it.system.quantity) || 1, equipData: { equippable: eq, equipped: !!it.system.equipped }, rarity: it.system.rarity || '', childIDs: '[]' });
    }
    if (it.type === 'weapon' || (it.type === 'spell' && it.system.activities?.some?.((x) => x.type === 'attack' || x.type === 'save'))) {
      const acts = it.system.activities?.filter?.((x) => x.type === 'attack' || x.type === 'save') || [];
      const act = acts[0]; const ty = !act ? 'Melee' : act.type === 'save' ? 'Saving Throw' : it.type === 'spell' ? 'Spell Attack' : (act.attack?.type?.value === 'ranged' || /r/.test(it.system.actionType || '') ? 'Ranged' : 'Melee');
      const dm = act?.damage?.parts?.[0] || it.system.damage?.base;
      put({ _id: it.id + '_atk', type: 'Attack', name: it.name, shortID: it.id, parentID: it.type === 'spell' ? it.id : '', source: it.type === 'spell' ? 'Spell' : 'Item', sourceID: it.id, attack: { type: ty, abilityBonus: AB[act?.attack?.ability || it.system.ability || (it.system.properties?.has?.('fin') ? 'dex' : 'str')] || 'Strength' }, save: act?.type === 'save' ? { saveAbility: AB[[...(act.save?.ability || [])][0]] || '' } : undefined, range: it.system.range?.value ? `${it.system.range.value}${it.system.range.long ? '/' + it.system.range.long : ''} ft` : '' });
      if (dm) put({ _id: it.id + '_dmg', type: 'Damage', parentID: it.id + '_atk', name: it.name + ' Damage', _diceCount: num(dm.number), diceSize: dm.denomination ? 'd' + dm.denomination : '', damageType: [...(dm.types || [])][0] || '', ability: 'auto', _bonus: dm.bonus || '' });
    }
    if (it.type === 'spell') {
      const p = it.system.properties; const conc = p?.has ? p.has('concentration') : !!it.system.components?.concentration;
      put({ _id: it.id, type: 'Spell', name: it.name, shortID: it.id, level: num(it.system.level), castingTime: { bonus: 'Bonus Action', reaction: 'Reaction' }[it.system.activation?.type] || 'Action', concentration: conc, _prepared: !!(it.system.prepared ?? it.system.preparation?.prepared), description: it.system.description?.value || '' });
    }
  }
  for (const e of a.appliedEffects || a.effects || []) put({ _id: 'fx_' + e.id, type: 'Effect', name: e.name, _active: !e.disabled, _enabled: true });
  for (const l of s.traits?.languages?.value || []) put({ _id: 'lang_' + l, type: 'Language', name: CONFIG.DND5E.languages?.[l]?.label || CONFIG.DND5E.languages?.[l] || l });
  for (const ci of s.traits?.ci?.value || []) put({ _id: 'ci_' + ci, type: 'Defense', defense: 'Immunity', condition: ci[0].toUpperCase() + ci.slice(1), name: ci });
  if (s.traits?.ci?.custom && /sleep|수면|잠/i.test(s.traits.ci.custom)) put({ _id: 'ci_sleep', type: 'Defense', defense: 'Immunity', condition: 'Sleep', name: 'sleep' });
  const mv = s.attributes?.movement || {}; for (const k of ['walk', 'fly', 'swim', 'climb', 'burrow']) if (num(mv[k]) > 0) put({ _id: 'spd_' + k, type: 'Speed', name: k, speed: k[0].toUpperCase() + k.slice(1), calculation: 'Set Base', valueFormula: { flatValue: num(mv[k]) } });
  for (const [k, v] of Object.entries(s.attributes?.senses?.ranges || s.attributes?.senses || {})) if (num(v) > 0) put({ _id: 'sense_' + k, type: 'Sense', name: k[0].toUpperCase() + k.slice(1), valueFormula: { flatValue: num(v) } });
  const sl = s.spells || {}, cu = {}, cp = {};
  for (let l = 1; l <= 9; l++) { const x = sl['spell' + l]; if (x && num(x.max) > 0) { put({ _id: 'slot_' + l, type: 'Spell Slot', spellLevel: l, _slotType: 'full', valueFormula: { flatValue: num(x.max) } }); cu[SLV[l - 1]] = num(x.value); } }
  if (sl.pact && num(sl.pact.max) > 0) { const l = num(sl.pact.level) || 1; put({ _id: 'slot_pact', type: 'Spell Slot', spellLevel: l, _slotType: 'pact', valueFormula: { flatValue: num(sl.pact.max) } }); cp[SLV[l - 1]] = num(sl.pact.value); }
  const hp = s.attributes?.hp || {}, dth = s.attributes?.death || {};
  const used = {}; for (const c of a.items.filter((i) => i.type === 'class')) { const d = c.system.hd?.denomination || c.system.hitDice || ''; used[idName(c) + d] = { usedHitDice: num(c.system.hd?.spent ?? c.system.hitDiceUsed) }; }
  const stable = a.statuses?.has?.('stable');
  return {
    hitpoints: { currentHP: num(hp.value), tempHP: num(hp.temp), deathSaves: { open: a.type === 'character' && num(hp.value) <= 0 && !stable && num(dth.failure) < 3, successes: num(dth.success), failures: num(dth.failure) } },
    spellSlots: { currentByLevel: cu, currentPactByLevel: cp },
    rest: { usedHitDiceData: used },
    inspiration: !!s.attributes?.inspiration,
    currencies: Object.fromEntries(CUR.map((k) => [k, num(s.currency?.[k])])),
    integrants: { integrants: I },
  };
}

// Mod가 'PC'로 볼 액터: 캐릭터 시트 · 변신(폴리모프 등) 아님 · 모두가 주인인 팀 액터 아님
export const isPc = (a) => a.type === 'character' && !a.isPolymorphed && !a.getFlag?.('dnd5e', 'isPolymorphed') && (a.ownership?.default ?? 0) < 3;

// 반복 목록: repeating_inventory · repeating_resource · repeating_spells · repeating_attack
function rows(a, kind) {
  if (kind === 'repeating_inventory') return sortItems(a, isInv).map((it) => ({ id: it.id, name: it.name, itemname: it.name, itemcount: num(it.system.quantity) || 1, equipped: it.system.equipped ? 1 : 0, description: it.system.description?.value || '' }));
  if (kind === 'repeating_resource') return sortItems(a, (it) => it.type !== 'spell' && num(it.system.uses?.max) > 0).map((it) => ({ id: it.id, name: it.name, resource_name: it.name, current: usesLeft(it.system.uses), max: num(it.system.uses.max), reset: it.system.uses.recovery?.[0]?.period || '' }));
  if (/^repeating_spell/.test(kind)) return sortItems(a, (it) => it.type === 'spell').map((it) => ({ id: it.id, name: it.name, spellname: it.name, spelllevel: num(it.system.level), description: it.system.description?.value || '' }));
  if (kind === 'repeating_attack') return sortItems(a, (it) => it.type === 'weapon').map((it) => ({ id: it.id, name: it.name, atkname: it.name, description: it.system.description?.value || '' }));
  return null;
}
export const SUMMARY = Object.fromEntries(['hp', 'hp_current', 'hp_max', 'hp_temp', 'ac', 'pb', 'level', 'speed', 'initiative_bonus', 'passive_wisdom', 'spell_save_dc', 'spell_attack_bonus', 'hit_dice', 'inspiration', ...CUR,
  ...Object.values(AB), ...Object.values(AB).map((x) => x + '_mod'), ...Object.values(AB).map((x) => x + '_save_bonus'), ...Object.values(SK).map((x) => x + '_bonus'),
  'repeating_inventory', 'repeating_resource', 'repeating_spells', 'repeating_attack'].map((k) => [k, 1]));

export function computed(o) {
  const a = game.actors.get(o.characterId); if (!a) return undefined;
  const s = a.system, at = s.attributes || {}, p = String(o.property || '');
  if (/^repeating_/.test(p)) {
    const L = rows(a, p); if (!L) return undefined; if (!o.args || !o.args.length) return L;
    const [row, f] = o.args; const i = /^\$\d+$/.test(row) ? +row.slice(1) : L.findIndex((r) => r.id === row); const r = L[i]; return r ? (f ? r[f] : r) : undefined;
  }
  let m;
  switch (p) {
    case 'hp': case 'hp_current': return num(at.hp?.value); case 'hp_max': return num(at.hp?.max); case 'hp_temp': return num(at.hp?.temp);
    case 'ac': return num(at.ac?.value); case 'pb': return num(at.prof); case 'level': case 'character_level': return num(s.details?.level || s.details?.cr);
    case 'speed': return num(at.movement?.walk); case 'initiative_bonus': return num(at.init?.total ?? at.init?.mod);
    case 'passive_wisdom': case 'passive_perception': return num(s.skills?.prc?.passive);
    case 'spell_save_dc': return num(at.spell?.dc); case 'spell_attack_bonus': return num(at.spell?.attack ?? (num(at.prof) + num(at.spell?.mod)));
    case 'hit_dice': return hdInfo(a); case 'inspiration': return at.inspiration ? 1 : 0;
    case 'class_display': case 'class': return a.items.filter((i) => i.type === 'class').map((c) => `${idName(c)} ${num(c.system.levels)}`).join(' / ');
  }
  if (CUR.includes(p)) return num(s.currency?.[p]);
  if ((m = /^lvl(\d)_slots_(total|expended)$/.exec(p))) { const x = s.spells?.['spell' + m[1]]; const pc = s.spells?.pact; let t = num(x?.max), left = num(x?.value); if (pc && num(pc.level) === +m[1] && num(pc.max) > 0) { t += num(pc.max); left += num(pc.value); } return m[2] === 'total' ? t : Math.max(0, t - left); }
  if (AB_R[p]) return num(s.abilities?.[AB_R[p]]?.value);
  if ((m = /^(\w+)_mod$/.exec(p)) && AB_R[m[1]]) return num(s.abilities?.[AB_R[m[1]]]?.mod);
  if ((m = /^(\w+)_save_bonus$/.exec(p)) && AB_R[m[1]]) { const sv = s.abilities?.[AB_R[m[1]]]?.save; return num(sv); }
  if ((m = /^(\w+)_bonus$/.exec(p)) && SK_R[m[1]]) return num(s.skills?.[SK_R[m[1]]]?.total);
  return undefined;
}
export const sheetGet = (a, k) => computed({ characterId: a.id, property: k });
export async function sheetSet(a, k, v) {
  const s = a.system; let m;
  if (k === 'hp' || k === 'hp_current') return a.update({ 'system.attributes.hp.value': Math.max(0, num(v)) });
  if (k === 'hp_temp') return a.update({ 'system.attributes.hp.temp': Math.max(0, num(v)) });
  if (CUR.includes(k)) return a.update({ [`system.currency.${k}`]: Math.max(0, Math.trunc(num(v))) });
  if (k === 'inspiration') return a.update({ 'system.attributes.inspiration': !!num(v) });
  if ((m = /^lvl(\d)_slots_expended$/.exec(k))) { const x = s.spells?.['spell' + m[1]]; if (x && num(x.max) > 0) return a.update({ [`system.spells.spell${m[1]}.value`]: Math.max(0, num(x.max) - num(v)) }); const pc = s.spells?.pact; if (pc && num(pc.level) === +m[1]) return a.update({ 'system.spells.pact.value': Math.max(0, num(pc.max) - num(v)) }); return; }
  if ((m = /^repeating_inventory_([^_]+)_itemcount$/.exec(k))) { const it = a.items.get(m[1]); if (it) return it.update({ 'system.quantity': Math.max(0, num(v)) }); }
  if ((m = /^repeating_resource_([^_]+)_current$/.exec(k))) { const it = a.items.get(m[1]); if (it) return it.update({ 'system.uses.spent': Math.max(0, num(it.system.uses.max) - num(v)) }); }
  console.warn('[wdh] setSheetItem: 모르는 칸', k);
}
// 예전 속성 이름으로 읽을 때 (getAttrByName) — NPC 시트도 같이
export function attrOf(a, name) {
  const s = a.system, at = s.attributes || {};
  const map = { hp: num(at.hp?.value), npc_ac: num(at.ac?.value), npc_name: a.name, npc_cr: s.details?.cr ?? '', npc: a.type === 'npc' ? 1 : 0, passive_wisdom: num(s.skills?.prc?.passive), character_name: a.name };
  if (name in map) return map[name];
  const v = computed({ characterId: a.id, property: name }); return (v === undefined || typeof v === 'object') ? undefined : v;
}

// dnd5e 굴림 채팅 → Roll20 클래식 템플릿 메시지 (Mod의 parseClassic이 읽어요)
const irOf = (r) => ({ expression: r.formula, results: { total: r.total, rolls: r.dice.map((d) => ({ type: 'R', dice: d.number, sides: d.faces, results: d.results.map((x) => ({ v: x.result, d: x.active === false || !!x.discarded })) })) } });
export function rollMsg(m) {
  const t = m.type; const R = m.rolls || []; if (!R.length) return null;
  const kinds = { check: 'simple', skill: 'simple', tool: 'simple', save: 'simple', ability: 'simple', attack: 'atk', damage: 'dmg', initiative: 'simple', death: 'simple', hitDie: 'simple' };
  const D20 = R[0].constructor?.name === 'D20Roll' || /d20/.test(R[0].formula);
  const tpl = kinds[t] || (R[0].constructor?.name === 'DamageRoll' ? 'dmg' : D20 ? 'simple' : null); if (!tpl) return null;
  const a = game.actors.get(m.speaker?.actor); const who = a?.name || m.speaker?.alias || '';
  let title = String(m.flavor || m.system?.item?.name || '').replace(/<[^>]+>/g, '').trim();
  title = title.replace(/\s*\((Advantage|Disadvantage)\)\s*$/i, '').replace(/\s+-\s+(Attack|Damage|Healing) Roll$/i, '');
  const ir = R.map(irOf); const f = [`{{rname=${title}}}`, `{{charname=${who}}}`];
  if (tpl === 'dmg') R.forEach((r, i) => { if (i < 2) f.push(`{{dmg${i + 1}=$[[${i}]]}}`, `{{dmg${i + 1}type=${r.options?.type || ''}}}`); });
  else { f.push('{{r1=$[[0]]}}'); if (tpl === 'atk') f.push('{{attack=1}}'); }
  const wh = m.whisper || []; const toGm = wh.length && wh.every((id) => game.users.get(id)?.isGM || id === m.author?.id);
  const out = { rolltemplate: tpl, content: f.join(' '), inlinerolls: ir };
  if (wh.length) { out.type = 'whisper'; if (toGm) out.target = 'gm'; }
  return out;
}
