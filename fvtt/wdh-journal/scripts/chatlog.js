// 채팅 로그 내려받기: 이번 세션(또는 고른 범위) 채팅을 양피지 모양 HTML 한 장으로
// Mod 카드는 그대로, 굴림은 주사위 카드로, 잡담은 한 줄로, 귓속말은 고르면 넣어요.
const MID = 'wdh-journal';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const abs = (u) => { u = String(u || ''); if (!u || /^(data:|https?:)/.test(u)) return u; return location.origin + '/' + u.replace(/^\/+/, ''); };
const hhmm = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// 내용 속 상대 경로 그림을 절대 주소로, 스크립트·폼은 빼요
function cleanHtml(html) {
  const d = document.createElement('div'); d.innerHTML = String(html || '');
  d.querySelectorAll('script,style,button,input,select,textarea,form').forEach((x) => x.remove());
  d.querySelectorAll('img').forEach((i) => i.setAttribute('src', abs(i.getAttribute('src'))));
  d.querySelectorAll('a[href]').forEach((a) => { const h = a.getAttribute('href') || ''; if (h.startsWith('!')) { const s = document.createElement('span'); s.className = 'btn'; s.innerHTML = a.innerHTML; s.setAttribute('style', a.getAttribute('style') || ''); a.replaceWith(s); } });
  return d.innerHTML;
}
const plain = (html) => { const d = document.createElement('div'); d.innerHTML = String(html || ''); d.querySelectorAll('script,style').forEach((x) => x.remove()); return (d.textContent || '').replace(/\s+/g, ' ').trim(); };

function who(m) {
  const a = m.speaker?.actor ? game.actors.get(m.speaker.actor) : null;
  return { name: m.speaker?.alias || a?.name || m.author?.name || '', img: abs(a?.img || m.author?.avatar || ''), user: m.author?.name || '' };
}
function rollHtml(m) {
  const W = who(m), title = esc(String(m.flavor || '').replace(/<[^>]+>/g, '')) || '굴림';
  const rows = (m.rolls || []).map((r) => {
    const d20 = r.dice?.find((d) => d.faces === 20); const kept = d20?.results?.find((x) => x.active !== false);
    const cls = kept?.result === 20 ? 'crit' : kept?.result === 1 ? 'fumble' : '';
    const dice = (r.dice || []).map((d) => d.results.map((x) => `<span class="die${x.active === false ? ' drop' : ''}${d.faces === 20 && x.result === 20 ? ' crit' : ''}${d.faces === 20 && x.result === 1 ? ' fumble' : ''}">${x.result}</span>`).join('')).join(' ');
    const ty = r.options?.type ? ` <span class="dtype">${esc(r.options.type)}</span>` : '';
    return `<div class="roll ${cls}"><span class="total">${esc(r.total)}</span><span class="formula">${esc(r.formula)}${ty}</span><span class="dice">${dice}</span></div>`;
  }).join('');
  return `<div class="card rollc">${W.img ? `<img class="av" src="${esc(W.img)}">` : ''}<div class="hd"><b>${esc(W.name)}</b> · ${title}</div>${rows}</div>`;
}
function msgHtml(m, o) {
  const W = who(m), t = `<span class="tm">${hhmm(m.timestamp)}</span>`, wh = m.whisper || [];
  const whTag = wh.length ? `<div class="wh">귓속말 → ${esc(wh.map((id) => game.users.get(id)?.name).filter(Boolean).join(', '))}</div>` : '';
  const F = m.flags?.[MID] || {};
  if (F.ooc) { const uc = String(m.author?.color?.css || m.author?.color || ''); const st = /^#[0-9a-f]{3,8}$/i.test(uc) ? ` style="background:color-mix(in srgb, ${uc} 22%, transparent);border-left:3px solid ${uc};padding:1px 4px"` : ''; return `<div class="ooc"${st}>${t}<b>${esc(W.name)}</b> ${m.content}</div>`; }
  if (F.mod) return `<div class="row mod">${t}<div class="bd">${whTag}<div class="modc">${cleanHtml(m.content)}</div></div></div>`;
  if (m.rolls?.length && !String(m.content || '').trim().length || m.rolls?.length && /^(check|save|attack|damage|skill|ability|tool|initiative|death|hitDie|roll)$/.test(m.type)) return `<div class="row">${t}<div class="bd">${whTag}${rollHtml(m)}</div></div>`;
  const body = cleanHtml(m.content); const isCard = /<(div|section|header|table)/i.test(body);
  if (isCard) { const p = plain(body); return `<div class="row">${t}<div class="bd">${whTag}<div class="card">${W.img ? `<img class="av" src="${esc(W.img)}">` : ''}<div class="hd"><b>${esc(W.name)}</b>${m.flavor ? ' · ' + esc(plain(m.flavor)) : ''}</div><div class="txt">${esc(p.slice(0, 1200))}${p.length > 1200 ? '…' : ''}</div></div></div></div>`; }
  return `<div class="row say">${t}<div class="bd">${whTag}${W.img ? `<img class="av sm" src="${esc(W.img)}">` : ''}<b class="nm">${esc(W.name)}</b><span class="txt">${body}</span></div></div>`;
}

const CSS = `body{margin:0;background:#2a2118;font:15px/1.55 'Noto Serif KR','Nanum Myeongjo',Georgia,serif;color:#3a2410}
.page{max-width:820px;margin:24px auto;padding:28px 34px;background:#f6ecd2 linear-gradient(#fbf3dc,#efe0bc);border:1px solid #b08a4a;border-radius:10px;box-shadow:0 6px 30px #0008}
h1{margin:0 0 2px;font-size:26px;color:#7a3b12;letter-spacing:1px}.sub{color:#7a5a30;font-size:13px;margin-bottom:14px}
.att{font-size:13px;margin:0 0 16px;padding:6px 10px;border:1px dashed #b08a4a;border-radius:6px;background:#fff8e6}
.sep{margin:18px 0 8px;text-align:center;color:#8a6a3a;font-size:12px;letter-spacing:2px}.sep:before,.sep:after{content:'';display:inline-block;width:30%;border-top:1px solid #c9ab76;vertical-align:middle;margin:0 8px}
.row{margin:6px 0;display:flex;align-items:flex-start}.bd{flex:1;min-width:0}.tm{flex:none;width:40px;padding-top:3px;color:#a08560;font-size:11px;vertical-align:top;margin-right:6px}
.say .nm{color:#7a3b12;margin-right:6px}.say .av.sm{width:22px;height:22px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:5px;border:1px solid #b08a4a}
.ooc{margin:3px 0 3px 44px;font-size:13px;color:#6b5a45;opacity:.9}.ooc b{margin-right:5px;color:#5a4a35}.ooc .tm{margin-left:-44px}
.card{display:inline-block;vertical-align:top;max-width:100%;background:#fffaf0;border:1px solid #cfb27a;border-left:4px solid #9a6a2a;border-radius:6px;padding:6px 10px;overflow:hidden}
.card .av{float:left;width:36px;height:36px;border-radius:50%;object-fit:cover;margin:0 8px 4px 0;border:1px solid #b08a4a}.card .hd{font-size:13px;color:#5a3a18;margin-bottom:2px}.card .txt{font-size:13px;color:#4a3420;clear:both}
.rollc{border-left-color:#7a3b12}.roll{display:flex;gap:10px;align-items:center;margin:3px 0;clear:both}.roll .total{min-width:34px;text-align:center;font-weight:bold;font-size:18px;color:#fff;background:#7a3b12;border-radius:16px;padding:2px 8px}
.roll.crit .total{background:#2f7d32}.roll.fumble .total{background:#9a1c1c}.roll .formula{font-size:12px;color:#7a5a30}.roll .dtype{color:#9a6a2a}.die{display:inline-block;min-width:18px;text-align:center;font-size:11px;border:1px solid #c9ab76;border-radius:4px;margin:0 1px;background:#fff}.die.drop{opacity:.4;text-decoration:line-through}.die.crit{background:#d8f0d8}.die.fumble{background:#f6d6d6}
.mod .modc{display:inline-block;max-width:100%}.btn{pointer-events:none}
.wh{font-size:11px;color:#8a5a9a;margin:0 0 2px}.foot{margin-top:20px;text-align:center;font-size:11px;color:#a08560}
@media print{body{background:#fff}.page{box-shadow:none;border:none}}`;

export function buildLog({ from, to, whispers, gmOnly }) {
  const gms = new Set(game.users.filter((u) => u.isGM).map((u) => u.id));
  const L = game.messages.contents.filter((m) => m.timestamp >= from && m.timestamp <= to).filter((m) => {
    const wh = m.whisper || []; if (m.blind && !gmOnly) return false;
    if (!wh.length) return true; if (!whispers) return false;
    const toGmOnly = wh.every((id) => gms.has(id)) && gms.has(m.author?.id);   // GM이 GM에게만 (Mod GM 카드 등)
    return gmOnly || !toGmOnly;
  });
  const users = new Set(L.map((m) => m.author?.name).filter(Boolean));
  let html = '', lastT = 0;
  for (const m of L) { if (m.timestamp - lastT > 20 * 60000) html += `<div class="sep">${hhmm(m.timestamp)}</div>`; lastT = m.timestamp; try { html += msgHtml(m, {}); } catch (e) { console.warn('[wdh] 로그 한 줄', e); } }
  const title = `${game.world.title} — 세션 로그`;
  return { count: L.length, html: `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)} ${ymd(from)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>${CSS}</style></head><body><div class="page">
<h1>${esc(game.world.title)}</h1><div class="sub">세션 로그 · ${ymd(from)} ${hhmm(from)} – ${hhmm(Math.min(to, L.length ? L[L.length - 1].timestamp : to))} · 메시지 ${L.length}개</div>
<div class="att">참여: ${esc([...users].join(', '))}</div>${html}<div class="foot">Foundry VTT · 평일드하 저널 연동 모듈에서 내려받음</div></div></body></html>` };
}
export function download(name, text) {
  const b = new Blob([text], { type: 'text/html;charset=utf-8' }); const u = URL.createObjectURL(b);
  const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
export async function chatLogDialog(sessStart) {
  const st = sessStart(), now = Date.now(), day0 = new Date(); day0.setHours(0, 0, 0, 0);
  const content = `<div style="display:grid;gap:6px;font-size:13px">
    <label>범위 <select name="r"><option value="s">이번 세션 (${hhmm(st)}부터)</option><option value="d">오늘 전체</option><option value="a">채팅 전체</option></select></label>
    <label><input type="checkbox" name="w" checked> PL 귓속말 넣기</label>
    <label><input type="checkbox" name="g"> GM만 보던 것도 넣기 (GM용 Mod 카드·숨긴 굴림)</label></div>`;
  const D = foundry.applications?.api?.DialogV2;
  const pick = await D.wait({ window: { title: '채팅 로그 내려받기' }, content, buttons: [{ action: 'ok', label: '내려받기', default: true, callback: (ev, btn) => { const f = btn.form; return { r: f.elements.r.value, w: f.elements.w.checked, g: f.elements.g.checked }; } }, { action: 'no', label: '취소' }] }).catch(() => null);
  if (!pick || pick === 'no') return;
  const from = pick.r === 's' ? st : pick.r === 'd' ? day0.getTime() : 0;
  const R = buildLog({ from, to: now, whispers: pick.w, gmOnly: pick.g });
  if (!R.count) return ui.notifications.warn('그 범위에 채팅이 없어요.');
  download(`세션로그_${ymd(from || now)}${pick.g ? '_GM' : ''}.html`, R.html);
  ui.notifications.info(`채팅 ${R.count}개를 내려받았어요.`);
}
