// Fisico: foto giornaliere, peso, giro vita, sport e obiettivi.
// Tutto resta sul telefono (IndexedDB); il backup va nella cartella Drive "backup Fisico Personale".
const $ = id => document.getElementById(id);
const DEMO = new URLSearchParams(location.search).has('demo');
const CARTELLA = 'backup Fisico Personale';
const POSE = [{ id: 'fronte', nome: 'Fronte' }, { id: 'profilo', nome: 'Profilo' }];
const TIPI = { corsa: { nome: 'Corsa', ico: '🏃' }, tennis: { nome: 'Tennis', ico: '🎾' }, altro: { nome: 'Altro', ico: '💪' } };
const RITMI = [{ v: 0.5, n: 'Tranquillo' }, { v: 0.75, n: 'Deciso' }, { v: 1, n: 'Massimo' }];
const DEF = { altezza: null, nascita: null, sesso: null, dataInizio: null, pesoIniziale: null, pesoObiettivo: null, vitaIniziale: null, vitaObiettivo: null, ritmo: 0.5, sessSett: 3, minSett: 150, fotoSett: 6, pesateSett: 5 };
const SYNC0 = { folder: null, fotoFolder: null, datiId: null, files: {}, cestino: [], ultimo: null, sporco: false, email: null };

/* ---------- date e numeri ---------- */
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MESIB = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const GSETT = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const fmtD = s => { const d = parse(s); return `${d.getDate()} ${MESIB[d.getMonth()]}`; };
const fmtDY = s => { const d = parse(s); return `${d.getDate()} ${MESIB[d.getMonth()]} ${d.getFullYear()}`; };
const fmtLungo = s => { const d = parse(s); return `${GSETT[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]} ${d.getFullYear()}`; };
const f1 = v => v == null ? '—' : v.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const f0 = v => v == null ? '—' : Math.round(v).toLocaleString('it-IT');
const segno = v => v == null ? '—' : (v > 0.04 ? '+' : v < -0.04 ? '−' : '±') + f1(Math.abs(v));
const num = s => { if (s == null) return null; const v = parseFloat(String(s).replace(',', '.').trim()); return isFinite(v) ? v : null; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- archivio sul telefono ---------- */
let dbp;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DEMO ? 'fisico-prova' : 'fisico', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('giorni', { keyPath: 'd' });
      d.createObjectStore('foto', { keyPath: 'id' });
      d.createObjectStore('attivita', { keyPath: 'id' });
      d.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode); let out;
    const r = fn(t.objectStore(store));
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
const idb = {
  all: s => tx(s, 'readonly', st => st.getAll()),
  get: (s, k) => tx(s, 'readonly', st => st.get(k)),
  put: (s, v, k) => tx(s, 'readwrite', st => st.put(v, k)),
  del: (s, k) => tx(s, 'readwrite', st => st.delete(k)),
};

const S = { giorni: {}, foto: {}, att: {}, set: { ...DEF }, sync: { ...SYNC0 } };
async function leggiTutto() {
  const [g, f, a, set, sync] = await Promise.all([idb.all('giorni'), idb.all('foto'), idb.all('attivita'), idb.get('kv', 'set'), idb.get('kv', 'sync')]);
  S.giorni = Object.fromEntries(g.map(x => [x.d, x]));
  S.foto = Object.fromEntries(f.map(x => [x.id, x]));
  S.att = Object.fromEntries(a.map(x => [x.id, x]));
  S.set = { ...DEF, ...(set || {}) };
  S.sync = { ...SYNC0, ...(sync || {}) };
}
const salvaSync = () => idb.put('kv', S.sync, 'sync');
async function sporca() { S.sync.sporco = true; await salvaSync(); aggiornaStatoSync(); pianificaBackup(); }

const urls = new Map();
function fotoUrl(id) {
  const f = S.foto[id]; if (!f) return null;
  let u = urls.get(id);
  if (!u || u.ts !== f.ts) { if (u) URL.revokeObjectURL(u.url); u = { url: URL.createObjectURL(f.blob), ts: f.ts }; urls.set(id, u); }
  return u.url;
}

/* ---------- calcoli ---------- */
const giorniOrd = () => Object.keys(S.giorni).sort();
const pesi = () => giorniOrd().filter(d => S.giorni[d].peso != null).map(d => ({ d, v: S.giorni[d].peso }));
function media7(d) { let s = 0, n = 0; for (let i = 0; i < 7; i++) { const g = S.giorni[addDays(d, -i)]; if (g?.peso != null) { s += g.peso; n++; } } return n ? s / n : null; }
function mediaFinoA(d) { const p = pesi().filter(x => x.d <= d); if (!p.length) return null; const u = p[p.length - 1].d; return { d: u, v: media7(u) }; }
function inizio() { const p = pesi(); return { d: S.set.dataInizio || p[0]?.d || today(), peso: S.set.pesoIniziale ?? p[0]?.v ?? null }; }
const ritmoKg = () => { const i = inizio(); return i.peso ? i.peso * S.set.ritmo / 100 : null; };
function pianoAl(d) {
  const i = inizio(), r = ritmoKg(), o = S.set.pesoObiettivo;
  if (i.peso == null || !r || o == null || o >= i.peso) return null;
  return Math.max(o, i.peso - Math.max(0, diffDays(i.d, d)) / 7 * r);
}
function dataPrevista() {
  const i = inizio(), r = ritmoKg(), o = S.set.pesoObiettivo;
  if (i.peso == null || !r || o == null || o >= i.peso) return null;
  return addDays(i.d, Math.ceil((i.peso - o) / r * 7));
}
function vitaFinoA(d) { let b = null; for (const k of giorniOrd()) { if (k > d) break; if (S.giorni[k].vita != null) b = { d: k, v: S.giorni[k].vita }; } return b; }
const vitaIni = () => S.set.vitaIniziale ?? (giorniOrd().map(k => S.giorni[k]).find(g => g.vita != null)?.vita ?? null);
const haFoto = d => POSE.some(p => S.foto[d + '_' + p.id]);
const attDel = d => Object.values(S.att).filter(a => a.d === d).sort((a, b) => a.ts - b.ts);
function tappe() {
  const i = inizio(), o = S.set.pesoObiettivo;
  if (i.peso == null || o == null || o >= i.peso) return [];
  const out = [];
  for (let k = 1; k < 20; k++) { const v = Math.round(i.peso * (1 - 0.05 * k) * 10) / 10; if (v <= o + 0.4) break; out.push({ v, nome: `Meno ${5 * k}%` }); }
  out.push({ v: o, nome: 'Obiettivo' });
  const p = pesi().filter(x => x.d >= i.d);
  for (const t of out) { t.quando = null; for (const x of p) { const m = media7(x.d); if (m != null && m <= t.v + 0.05) { t.quando = x.d; break; } } }
  return out;
}
function ritmoReale() { const u = mediaFinoA(today()); if (!u) return null; const p = media7(addDays(u.d, -28)); return p == null ? null : (p - u.v) / 4; }
function eta(d = today()) {
  if (!S.set.nascita) return null;
  const n = parse(S.set.nascita), x = parse(d); let a = x.getFullYear() - n.getFullYear();
  if (x.getMonth() < n.getMonth() || (x.getMonth() === n.getMonth() && x.getDate() < n.getDate())) a--;
  return a;
}
// Metabolismo a riposo (Mifflin-St Jeor)
function bmr(peso, d) { const a = eta(d), h = S.set.altezza, sx = S.set.sesso; if (a == null || !h || !sx || !peso) return null; return 10 * peso + 6.25 * h - 5 * a + (sx === 'm' ? 5 : -161); }
// Calorie dello sport: corsa ≈ 1 kcal per kg per km; tennis e altro con i MET
const MET = { tennis: 7.3, altro: 5, corsa: 9.8 };
const kcalAtt = (a, peso) => !peso ? 0 : a.tipo === 'corsa' && a.km ? a.km * peso : (MET[a.tipo] || 5) * peso * (a.min || 0) / 60;
function pesoRif(d) { return mediaFinoA(d)?.v ?? inizio().peso ?? null; }
function bilancio(d) {
  const peso = pesoRif(d), base = bmr(peso, d); if (base == null) return null;
  const vita = base * 0.2, sport = attDel(d).reduce((q, a) => q + kcalAtt(a, peso), 0), consumo = base + vita + sport;
  const rk = S.set.pesoObiettivo != null && peso > S.set.pesoObiettivo ? ritmoKg() : null;
  const deficit = rk ? Math.min(1000, rk * 7700 / 7) : 0;
  const minimo = Math.max(base, S.set.sesso === 'm' ? 1500 : 1200);
  return { peso, base, vita, sport, consumo, deficit, mangia: Math.max(minimo, consumo - deficit), limitato: consumo - deficit < minimo };
}
const grassoStimato = (bmi, a) => S.set.sesso && a != null ? 1.2 * bmi + 0.23 * a - 10.8 * (S.set.sesso === 'm' ? 1 : 0) - 5.4 : null;
const kc = v => v == null ? '—' : Math.round(v / 10) * 10 > 0 ? (Math.round(v / 10) * 10).toLocaleString('it-IT') : '0';
function serieFoto() { let n = 0, k = haFoto(today()) ? today() : addDays(today(), -1); while (haFoto(k)) { n++; k = addDays(k, -1); } return n; }
function settimanaDi(d) { const wd = (parse(d).getDay() + 6) % 7; const lun = addDays(d, -wd); return [...Array(7)].map((_, i) => addDays(lun, i)); }

/* ---------- navigazione ---------- */
let tab = 'oggi', giornoSel = today();
function vai(t) {
  if (tab === 'confronto' && t !== 'confronto') fermaTL();
  tab = t;
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== 'v-' + t);
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  scrollTo(0, 0); render();
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => vai(b.dataset.tab));
function render() {
  aggiornaStatoSync();
  ({ oggi: renderOggi, confronto: renderConfronto, andamento: renderAndamento, diario: renderDiario, obiettivi: renderObiettivi })[tab]();
}
let rsz; addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => { if (tab === 'andamento') renderAndamento(); }, 150); });

// Gesti per i periodi: pizzico / Ctrl+rotella per zoom, scorrimento laterale per cambiare periodo.
function gesti(el, { fuori, dentro, prima, dopo, salta }) {
  const pts = new Map(); let d0 = 0, fatto = false, sx = null, sy = null, blocca = 0, ultimaRuota = 0;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  el.addEventListener('pointerdown', e => {
    if (salta && e.target.closest(salta)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { sx = e.clientX; sy = e.clientY; fatto = false; }
    if (pts.size === 2) d0 = dist();
  });
  el.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && d0 && !fatto) { const r = dist() / d0; if (r < 0.72) { fatto = true; blocca = Date.now() + 400; fuori(); } else if (r > 1.38) { fatto = true; blocca = Date.now() + 400; dentro(); } }
  });
  const su = e => {
    const p = pts.get(e.pointerId);
    if (p && pts.size === 1 && !fatto && sx != null) {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { fatto = true; blocca = Date.now() + 400; dx < 0 ? dopo() : prima(); }
    }
    pts.delete(e.pointerId); if (pts.size < 2) d0 = 0;
  };
  el.addEventListener('pointerup', su); el.addEventListener('pointercancel', e => { pts.delete(e.pointerId); d0 = 0; });
  el.addEventListener('click', e => { if (Date.now() < blocca) { e.stopPropagation(); e.preventDefault(); } }, true);
  el.addEventListener('wheel', e => {
    if (!e.ctrlKey) return; e.preventDefault();
    if (Date.now() - ultimaRuota < 350) return; ultimaRuota = Date.now();
    e.deltaY > 0 ? fuori() : dentro();
  }, { passive: false });
}

/* ---------- OGGI ---------- */
function heroPeso(d) {
  const m = mediaFinoA(d), i = inizio(), o = S.set.pesoObiettivo;
  if (!m) return `<h3>Peso medio 7 giorni</h3><div class="big">— <small>kg</small></div><div class="sub">Pesati domattina appena sveglio, dopo il bagno: da lì parte tutto.</div>`;
  const perso = i.peso != null ? i.peso - m.v : null;
  let h = `<h3>Peso medio 7 giorni</h3><div class="big num">${f1(m.v)} <small>kg</small></div>`;
  h += `<div class="sub">${perso != null ? `<b>${segno(-perso)} kg</b> dall'inizio` : ''}${o != null ? ` · obiettivo <b>${f1(o)} kg</b>` : ''}</div>`;
  if (o != null && i.peso != null && i.peso > o) {
    const pct = clamp(perso / (i.peso - o) * 100, 0, 100);
    const pi = pianoAl(m.d); let st = '';
    if (pi != null) { const s = m.v - pi; st = s <= -0.3 ? `<span class="stato su">Avanti di ${f1(-s)} kg sul piano</span>` : s <= 0.3 ? `<span class="stato su">In linea col piano</span>` : `<span class="stato giu">Indietro di ${f1(s)} kg sul piano</span>`; }
    h += `<div class="prog"><i style="width:${pct}%"></i></div><div class="row"><span>Persi <b>${f1(Math.max(0, perso))}</b> di ${f1(i.peso - o)} kg</span>${st}</div>`;
  } else h += `<button class="lnk" data-go="obiettivi">Imposta il tuo obiettivo</button>`;
  if (S.set.altezza) { const bmi = m.v / (S.set.altezza / 100) ** 2; h += `<div class="row" style="margin-top:8px"><span>Indice di massa corporea <b>${f1(bmi)}</b></span><span>${bmi < 18.5 ? 'sotto la norma' : bmi < 25 ? 'nella norma' : bmi < 30 ? 'sovrappeso' : 'obesità'}</span></div>`; }
  return h;
}
function renderOggi() {
  const d = giornoSel, g = S.giorni[d] || {};
  $('demoBanner').hidden = !DEMO;
  $('dayTitle').textContent = d === today() ? 'Oggi' : d === addDays(today(), -1) ? 'Ieri' : cap(GSETT[parse(d).getDay()]);
  $('daySub').textContent = fmtLungo(d);
  $('dayNext').disabled = d >= today();
  renderSetup();
  $('hero').innerHTML = heroPeso(d);
  renderStravaBar();
  const sf = serieFoto();
  $('fotoMeta').textContent = sf > 1 ? `${sf} giorni di fila` : '';
  $('fotoGrid').innerHTML = POSE.map(p => {
    const id = d + '_' + p.id, u = fotoUrl(id);
    return u ? `<div class="ph"><img src="${u}" alt="${p.nome}, ${fmtD(d)}" data-zoom="${id}"><span class="tag">${p.nome}</span><div class="ph-b"><button data-cam="${p.id}">Rifai</button><button data-delfoto="${id}">Elimina</button></div></div>`
      : `<button class="ph vuota" data-cam="${p.id}"><span class="plus">+</span>${p.nome}<small>Scatta la foto</small></button>`;
  }).join('');
  const setIn = (el, v) => { if (document.activeElement !== el) el.value = v == null ? '' : String(v).replace('.', ','); };
  setIn($('inPeso'), g.peso); setIn($('inVita'), g.vita);
  if (document.activeElement !== $('inNota')) $('inNota').value = g.nota || '';
  $('energia').innerHTML = [1, 2, 3, 4, 5].map(n => `<button class="chip${g.energia === n ? ' on' : ''}" data-en="${n}" aria-pressed="${g.energia === n}">${n}</button>`).join('');
  const att = attDel(d);
  $('attList').innerHTML = att.length ? att.map(a => `<div class="att" data-att="${a.id}"><span class="ico" aria-hidden="true">${TIPI[a.tipo].ico}</span><div style="min-width:0"><div class="t">${TIPI[a.tipo].nome}${a.fonte === 'strava' ? '<span class="badge">STRAVA</span>' : ''}</div><div class="d">${[a.km ? `${f1(a.km)} km` : '', a.km && a.min ? `${passo(a)} /km` : '', a.fc ? `♥ ${Math.round(a.fc)}` : '', esc(a.nota)].filter(Boolean).join(' · ') || 'Tocca per modificare'}</div></div><span class="min num">${a.min || 0}′</span></div>`).join('')
    : `<div class="empty">Niente sport ${d === today() ? 'oggi' : 'questo giorno'}.</div>`;
  renderBilancio(d);
  renderSettimana($('settOggi'), $('settMeta'), d);
  $('salvato').textContent = '';
}
let setupSx = null;
function renderSetup() {
  const manca = S.set.altezza == null || !S.set.nascita || !S.set.sesso;
  $('setupCard').hidden = !manca || DEMO; if (!manca) return;
  if (document.activeElement !== $('setupAltezza') && S.set.altezza) $('setupAltezza').value = S.set.altezza;
  if (document.activeElement !== $('setupNascita') && S.set.nascita) $('setupNascita').value = S.set.nascita;
  setupSx = setupSx || S.set.sesso;
  [...$('setupSesso').children].forEach(b => b.classList.toggle('on', b.dataset.sx === setupSx));
}
$('setupSesso').onclick = e => { const b = e.target.closest('[data-sx]'); if (b) { setupSx = b.dataset.sx; renderSetup(); } };
$('setupOk').onclick = async () => {
  const v = num($('setupAltezza').value), n = $('setupNascita').value, err = t => { $('setupErr').hidden = false; $('setupErr').textContent = t; };
  if (v == null || v < 100 || v > 230) return err('Scrivi l\'altezza in centimetri, per esempio 180.');
  if (!n || n > addDays(today(), -365 * 10) || n < '1920-01-01') return err('Metti la tua data di nascita.');
  if (!setupSx) return err('Scegli Uomo o Donna: cambia il calcolo del metabolismo.');
  $('setupErr').hidden = true; Object.assign(S.set, { altezza: Math.round(v), nascita: n, sesso: setupSx });
  await idb.put('kv', S.set, 'set'); await sporca(); renderOggi();
};
function renderBilancio(d) {
  const b = bilancio(d), box = $('bilOggi');
  if (!b) { box.innerHTML = `<p class="hint" style="margin:0">${S.set.altezza && S.set.nascita && S.set.sesso ? 'Pesati almeno una volta per vedere il bilancio.' : 'Inserisci altezza, data di nascita e sesso (qui sopra o in Obiettivi) per vedere quanto consumi.'}</p>`; return; }
  const sp = attDel(d);
  box.innerHTML = `<div class="r"><span>Metabolismo a riposo</span><span>${kc(b.base)}</span></div>
    <div class="r"><span>Vita di tutti i giorni</span><span>+${kc(b.vita)}</span></div>
    <div class="r"><span>Sport${sp.length ? ` <small>(${sp.map(a => TIPI[a.tipo].nome.toLowerCase()).join(', ')})</small>` : ''}</span><span>+${kc(b.sport)}</span></div>
    <div class="r tot"><span>Consumo stimato</span><span>${kc(b.consumo)} kcal</span></div>
    ${b.deficit ? `<div class="r"><span>Deficit per il tuo ritmo <small>(${f1(ritmoKg())} kg/sett)</small></span><span>−${kc(b.deficit)}</span></div>
    <div class="r ev"><span>Da mangiare circa</span><span>${kc(b.mangia)} kcal</span></div>` : ''}
    <p class="nota">${b.limitato ? 'Non scendere sotto questa cifra: meglio un ritmo più lento. ' : ''}Stime da formule (Mifflin-St Jeor e MET): usale come ordine di grandezza, la bilancia dice la verità.</p>`;
}
const passo = a => { const s = a.min * 60 / a.km; return `${Math.floor(s / 60)}:${pad(Math.round(s % 60))}`; };
function renderSettimana(box, meta, d) {
  const gg = settimanaDi(d), st = S.set;
  const fotoN = gg.filter(haFoto).length, pesN = gg.filter(k => S.giorni[k]?.peso != null).length;
  const att = Object.values(S.att).filter(a => a.d >= gg[0] && a.d <= gg[6]);
  const minN = att.reduce((s, a) => s + (a.min || 0), 0);
  const km = att.filter(a => a.tipo === 'corsa').reduce((s, a) => s + (a.km || 0), 0);
  meta.textContent = `${fmtD(gg[0])} – ${fmtD(gg[6])}`;
  const riga = (n, v, t, u = '') => { const fatto = v >= t; return `<div class="goal${fatto ? ' fatto' : ''}"><span class="n">${n}</span><span>${fatto ? '<span class="ok">Fatto ✓</span>' : ''}</span><span class="v num">${f0(v)}${u} / ${f0(t)}${u}</span><div class="bar"><i style="width:${clamp(v / (t || 1) * 100, 0, 100)}%"></i></div></div>`; };
  box.innerHTML = riga('Allenamenti', att.length, st.sessSett) + riga('Minuti di sport', minN, st.minSett) + riga('Giorni con foto', fotoN, st.fotoSett) + riga('Mattine sulla bilancia', pesN, st.pesateSett)
    + `<p class="hint">${att.filter(a => a.tipo === 'corsa').length} corse${km ? ` (${f1(km)} km)` : ''} · ${att.filter(a => a.tipo === 'tennis').length} tennis · ${att.filter(a => a.tipo === 'altro').length} altro</p>`;
}

function cambiaGiorno(n) { salvaMisureOra(); const d = addDays(giornoSel, n); if (d > today()) return; giornoSel = d; renderOggi(); }
$('dayPrev').onclick = () => cambiaGiorno(-1);
$('dayNext').onclick = () => cambiaGiorno(1);
$('dayTitleBtn').onclick = () => { salvaMisureOra(); const d = parse(giornoSel); cal = { liv: 'mese', y: d.getFullYear(), m: d.getMonth() }; vai('diario'); };
gesti($('v-oggi'), { fuori: () => $('dayTitleBtn').click(), dentro: () => {}, prima: () => cambiaGiorno(-1), dopo: () => cambiaGiorno(1), salta: '.fgrid,input,textarea,.chips' });
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) vai(b.dataset.go); });

// misure: salvataggio automatico
let tMis = null;
function misureCambiate() { clearTimeout(tMis); $('salvato').textContent = '…'; tMis = setTimeout(salvaMisureOra, 600); }
async function salvaMisureOra() {
  if (tMis == null) return; clearTimeout(tMis); tMis = null;
  const d = giornoSel, g = { ...(S.giorni[d] || { d }) };
  const p = num($('inPeso').value), v = num($('inVita').value);
  g.peso = p != null && p > 25 && p < 300 ? Math.round(p * 10) / 10 : null;
  g.vita = v != null && v > 40 && v < 200 ? Math.round(v * 10) / 10 : null;
  g.nota = $('inNota').value.trim() || null;
  await salvaGiorno(g);
  if (giornoSel === d && tab === 'oggi') { $('hero').innerHTML = heroPeso(d); renderBilancio(d); renderSettimana($('settOggi'), $('settMeta'), d); $('salvato').textContent = 'Salvato ✓'; }
}
async function salvaGiorno(g) {
  const vuoto = g.peso == null && g.vita == null && !g.nota && g.energia == null;
  if (vuoto) { delete S.giorni[g.d]; await idb.del('giorni', g.d); }
  else { S.giorni[g.d] = g; await idb.put('giorni', g); }
  await sporca();
}
['inPeso', 'inVita', 'inNota'].forEach(id => { $(id).addEventListener('input', misureCambiate); $(id).addEventListener('blur', salvaMisureOra); });
$('energia').onclick = async e => {
  const b = e.target.closest('[data-en]'); if (!b) return;
  await salvaMisureOra();
  const g = { ...(S.giorni[giornoSel] || { d: giornoSel }) }, n = +b.dataset.en;
  g.energia = g.energia === n ? null : n;
  await salvaGiorno(g); renderOggi();
};
addEventListener('pagehide', () => salvaMisureOra());
document.addEventListener('visibilitychange', () => { if (document.hidden) salvaMisureOra(); else if (giornoSel > today()) { giornoSel = today(); render(); } });

$('fotoGrid').onclick = async e => {
  const c = e.target.closest('[data-cam]'); if (c) return apriCamera(c.dataset.cam);
  const z = e.target.closest('[data-zoom]'); if (z) return zoomFoto(z.dataset.zoom);
  const x = e.target.closest('[data-delfoto]');
  if (x && confirm('Eliminare questa foto? Viene tolta anche dal backup su Drive.')) { await eliminaFoto(x.dataset.delfoto); renderOggi(); }
};
function zoomFoto(id) { const f = S.foto[id]; if (!f) return; $('zoomImg').src = fotoUrl(id); $('zoomCap').textContent = `${POSE.find(p => p.id === f.posa).nome} · ${fmtLungo(f.d)}`; $('dlgZoom').showModal(); }
$('zoomClose').onclick = () => $('dlgZoom').close();
$('zoomBox').onclick = e => { if (e.target === $('zoomBox')) $('dlgZoom').close(); };

/* ---------- foto ---------- */
async function salvaFoto(d, posa, blob) {
  const id = d + '_' + posa, rec = { id, d, posa, blob, ts: Date.now() };
  await idb.put('foto', rec); S.foto[id] = rec;
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  await sporca();
}
async function eliminaFoto(id) {
  const r = S.sync.files[id];
  if (r) { S.sync.cestino.push(r.fileId); delete S.sync.files[id]; }
  delete S.foto[id]; await idb.del('foto', id);
  const u = urls.get(id); if (u) { URL.revokeObjectURL(u.url); urls.delete(id); }
  await sporca();
}
function fotoPrecedente(posa, d) {
  const ids = Object.values(S.foto).filter(f => f.posa === posa && f.d !== d).sort((a, b) => a.d < b.d ? -1 : 1);
  const prima = ids.filter(f => f.d < d); return (prima.length ? prima[prima.length - 1] : ids[ids.length - 1]) || null;
}

const cam = { stream: null, facing: localStorage.getItem('fisico-cam') || 'user', posa: null, d: null, timer: +(localStorage.getItem('fisico-timer') || 0), blob: null, conta: null };
async function apriCamera(posa) {
  await salvaMisureOra();
  Object.assign(cam, { posa, d: giornoSel, blob: null });
  const p = POSE.find(x => x.id === posa);
  $('camTitle').textContent = `${p.nome} · ${giornoSel === today() ? 'oggi' : fmtD(giornoSel)}`;
  const prev = fotoPrecedente(posa, giornoSel);
  $('camGhost').hidden = !prev; $('ghostCtl').hidden = !prev;
  if (prev) $('camGhost').src = fotoUrl(prev.id);
  $('camGhost').style.opacity = $('camOpa').value / 100;
  $('camTimer').textContent = cam.timer ? `⏱ ${cam.timer}s` : '⏱ No';
  modoRevisione(false);
  $('dlgCam').showModal();
  await avviaStream();
}
async function avviaStream() {
  fermaStream();
  const v = $('camVideo');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('no');
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: cam.facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false });
    v.srcObject = cam.stream; v.classList.toggle('mirror', cam.facing === 'user');
    await v.play().catch(() => {});
    $('camErr').hidden = true; $('camShoot').disabled = false;
  } catch (e) { $('camErr').hidden = false; $('camShoot').disabled = true; }
}
function fermaStream() { if (cam.stream) cam.stream.getTracks().forEach(t => t.stop()); cam.stream = null; }
function chiudiCamera() { clearInterval(cam.conta); cam.conta = null; $('camCount').hidden = true; fermaStream(); if ($('dlgCam').open) $('dlgCam').close(); }
$('dlgCam').addEventListener('close', () => { clearInterval(cam.conta); fermaStream(); });
$('camClose').onclick = chiudiCamera;
$('camFlip').onclick = () => { cam.facing = cam.facing === 'user' ? 'environment' : 'user'; localStorage.setItem('fisico-cam', cam.facing); avviaStream(); };
$('camOpa').oninput = () => { $('camGhost').style.opacity = $('camOpa').value / 100; };
$('camTimer').onclick = () => { cam.timer = cam.timer === 0 ? 3 : cam.timer === 3 ? 10 : 0; localStorage.setItem('fisico-timer', cam.timer); $('camTimer').textContent = cam.timer ? `⏱ ${cam.timer}s` : '⏱ No'; };
$('camShoot').onclick = () => {
  if (cam.conta) return;
  if (!cam.timer) return scatta();
  let n = cam.timer; $('camCount').hidden = false; $('camCount').textContent = n;
  cam.conta = setInterval(() => { n--; if (n <= 0) { clearInterval(cam.conta); cam.conta = null; $('camCount').hidden = true; scatta(); } else $('camCount').textContent = n; }, 1000);
};
const W_FOTO = 900, H_FOTO = 1200;
function ritaglia(src, sw, sh, specchio) {
  const c = document.createElement('canvas'); c.width = W_FOTO; c.height = H_FOTO;
  const x = c.getContext('2d'); const s = Math.max(W_FOTO / sw, H_FOTO / sh), dw = sw * s, dh = sh * s;
  if (specchio) { x.translate(W_FOTO, 0); x.scale(-1, 1); }
  x.drawImage(src, (W_FOTO - dw) / 2, (H_FOTO - dh) / 2, dw, dh);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
}
async function scatta() {
  const v = $('camVideo'); if (!v.videoWidth) return;
  const fl = $('camFlash'); fl.classList.add('go'); requestAnimationFrame(() => requestAnimationFrame(() => fl.classList.remove('go')));
  const b = await ritaglia(v, v.videoWidth, v.videoHeight, cam.facing === 'user');
  mostraScatto(b);
}
function mostraScatto(b) { cam.blob = b; const s = $('camShot'); if (s.src) URL.revokeObjectURL(s.src); s.src = URL.createObjectURL(b); modoRevisione(true); }
function modoRevisione(on) { $('camShot').hidden = !on; $('camRev').hidden = !on; $('camCtl').hidden = on; $('camGhost').style.visibility = on ? 'hidden' : ''; }
$('camRedo').onclick = () => { cam.blob = null; modoRevisione(false); };
$('camUse').onclick = async () => { if (!cam.blob) return; const { d, posa, blob } = cam; chiudiCamera(); await salvaFoto(d, posa, blob); render(); };
$('camGal').onclick = () => $('camFile').click();
$('camFile').onchange = async () => {
  const f = $('camFile').files[0]; $('camFile').value = ''; if (!f) return;
  try { const bmp = await createImageBitmap(f); mostraScatto(await ritaglia(bmp, bmp.width, bmp.height, false)); bmp.close?.(); }
  catch (e) { alert('Non riesco a leggere questa immagine.'); }
};

/* ---------- sport ---------- */
let attEdit = null;
function apriAtt(a) {
  attEdit = a ? { ...a } : { id: null, d: giornoSel, tipo: 'corsa', min: null, km: null, nota: '' };
  $('attTitle').textContent = a ? 'Modifica allenamento' : 'Nuovo allenamento';
  $('attTipo').innerHTML = Object.entries(TIPI).map(([k, t]) => `<button class="chip${attEdit.tipo === k ? ' on' : ''}" data-tipo="${k}">${t.ico} ${t.nome}</button>`).join('');
  $('attMin').value = attEdit.min ?? ''; $('attKm').value = attEdit.km != null ? String(attEdit.km).replace('.', ',') : ''; $('attNota').value = attEdit.nota || '';
  $('attKmL').hidden = attEdit.tipo !== 'corsa'; $('attDel').hidden = !a; $('attErr').hidden = true;
  const sv = a?.fonte === 'strava';
  $('attStrava').hidden = !sv;
  if (sv) $('attStrava').innerHTML = `Preso da Strava${a.modificato ? ', modificato qui: Strava non lo sovrascrive più' : ''}. <a class="lnk-s" href="https://www.strava.com/activities/${a.sid}" target="_blank" rel="noopener">Vedi su Strava</a>`;
  $('dlgAtt').showModal();
}
$('addAtt').onclick = () => apriAtt(null);
$('attList').onclick = e => { const r = e.target.closest('[data-att]'); if (r) apriAtt(S.att[r.dataset.att]); };
$('attTipo').onclick = e => { const b = e.target.closest('[data-tipo]'); if (!b) return; attEdit.tipo = b.dataset.tipo; [...$('attTipo').children].forEach(x => x.classList.toggle('on', x === b)); $('attKmL').hidden = attEdit.tipo !== 'corsa'; };
$('attCancel').onclick = () => $('dlgAtt').close();
$('attOk').onclick = async () => {
  const min = Math.round(num($('attMin').value) || 0), km = attEdit.tipo === 'corsa' ? num($('attKm').value) : null;
  if (min <= 0 || min > 600) { $('attErr').hidden = false; $('attErr').textContent = 'Scrivi quanti minuti (da 1 a 600).'; return; }
  const a = { ...attEdit, min, km: km && km > 0 ? Math.round(km * 100) / 100 : null, nota: $('attNota').value.trim(), fonte: attEdit.fonte || 'manuale' };
  if (a.fonte === 'strava') { const o = S.att[a.id]; if (!o || o.tipo !== a.tipo || o.min !== a.min || o.km !== a.km || (o.nota || '') !== a.nota) a.modificato = true; }
  if (!a.id) { a.id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); a.ts = Date.now(); }
  S.att[a.id] = a; await idb.put('attivita', a); await sporca();
  $('dlgAtt').close(); render();
};
$('attDel').onclick = async () => {
  if (!attEdit?.id || !confirm('Eliminare questo allenamento?')) return;
  if (attEdit.fonte === 'strava' && attEdit.sid && !ST.ignora.includes(attEdit.sid)) { ST.ignora.push(attEdit.sid); await salvaST(); }
  delete S.att[attEdit.id]; await idb.del('attivita', attEdit.id); await sporca();
  $('dlgAtt').close(); render();
};

/* ---------- CONFRONTO ---------- */
const conf = { posa: 'fronte', modo: 'sfoglia', si: null, a: null, b: null, pos: 50, i: 0, fps: 4, play: false, timer: null };
function fotoDi(posa) { return Object.values(S.foto).filter(f => f.posa === posa).sort((a, b) => a.d < b.d ? -1 : 1); }
function renderRiepilogo() {
  const i = inizio(), m = mediaFinoA(today()), giorni = Math.max(0, diffDays(i.d, today())) + 1;
  const att = Object.values(S.att).filter(a => a.d >= i.d);
  const ore = t => att.filter(a => a.tipo === t).reduce((q, a) => q + (a.min || 0), 0) / 60;
  const km = att.filter(a => a.tipo === 'corsa').reduce((q, a) => q + (a.km || 0), 0);
  const peso = pesoRif(today()), kcal = att.reduce((q, a) => q + kcalAtt(a, peso), 0);
  const vi = vitaIni(), vf = vitaFinoA(today());
  const nf = new Set(Object.values(S.foto).map(f => f.d)).size;
  $('riepMeta').textContent = `dal ${fmtDY(i.d)}`;
  const t = (k, v, s2) => `<div class="tile"><div class="k">${k}</div><div class="v num">${v}</div><div class="s">${s2}</div></div>`;
  $('riep').innerHTML = t('Giorni', giorni, `${nf} con foto`)
    + t('Peso', m && i.peso != null ? segno(m.v - i.peso) : '—', 'kg, media 7 gg')
    + t('Vita', vi != null && vf && vf.v !== vi ? segno(vf.v - vi) : '—', 'cm')
    + t('Corsa', f1(km), `km · ${f1(ore('corsa'))} ore`)
    + t('Tennis', f1(ore('tennis')), `ore · ${att.filter(a => a.tipo === 'tennis').length} volte`)
    + t('Sport', kc(kcal), 'kcal bruciate (stima)');
}
function renderConfronto() {
  renderRiepilogo();
  $('confPosa').innerHTML = POSE.map(p => `<button data-p="${p.id}" class="${conf.posa === p.id ? 'on' : ''}">${p.nome}</button>`).join('');
  $('confModo').innerHTML = [['sfoglia', 'Sfoglia'], ['cursore', 'Cursore'], ['affiancate', 'Affiancate'], ['timelapse', 'Timelapse']].map(([k, n]) => `<button data-m="${k}" class="${conf.modo === k ? 'on' : ''}">${n}</button>`).join('');
  const lista = fotoDi(conf.posa), nome = POSE.find(p => p.id === conf.posa).nome;
  if (lista.length < 2) {
    $('confSel').hidden = true; $('confDelta').innerHTML = '';
    $('confStage').innerHTML = `<div class="card empty">Servono almeno due foto “${nome}” per confrontarle.<br>Ne hai ${lista.length}.</div>`; return;
  }
  const ids = lista.map(f => f.id);
  if (!ids.includes(conf.a)) conf.a = ids[0];
  if (!ids.includes(conf.b) || conf.b === conf.a) conf.b = ids[ids.length - 1];
  const opt = sel => lista.map(f => `<option value="${f.id}"${f.id === sel ? ' selected' : ''}>${fmtDY(f.d)}</option>`).join('');
  $('confSel').hidden = conf.modo === 'timelapse' || conf.modo === 'sfoglia';
  $('confA').innerHTML = opt(conf.a); $('confB').innerHTML = opt(conf.b);
  const A = S.foto[conf.a], B = S.foto[conf.b];
  if (conf.modo === 'sfoglia') {
    fermaTL();
    if (conf.si == null || conf.si >= lista.length) conf.si = lista.length - 1;
    $('confStage').innerHTML = `<div class="stage sf" id="sf" tabindex="0" aria-label="Foto: trascina a destra e sinistra per sfogliare"><img id="sfImg" alt=""><div class="over" id="sfOver"></div><div class="bar"><i id="sfPos"></i></div><span class="hintsf" id="sfHint">‹ trascina per sfogliare ›</span></div>
      <div class="strip" id="strip">${lista.map((f, k) => `<button data-k="${k}" aria-label="${fmtDY(f.d)}"><img src="${fotoUrl(f.id)}" alt=""></button>`).join('')}</div>`;
    lista.forEach(f => { const im = new Image(); im.decoding = 'async'; im.src = fotoUrl(f.id); });
    const st = $('sf'), strip = $('strip');
    const mostra = (k, scorri = true) => {
      conf.si = k = clamp(k, 0, lista.length - 1); const f = lista[k], mm = mediaFinoA(f.d);
      $('sfImg').src = fotoUrl(f.id);
      $('sfOver').innerHTML = `${fmtDY(f.d)}<small>giorno ${diffDays(lista[0].d, f.d) + 1} di ${diffDays(lista[0].d, lista[lista.length - 1].d) + 1}${mm ? ` · ${f1(mm.v)} kg` : ''}</small>`;
      $('sfPos').style.left = (lista.length > 1 ? k / (lista.length - 1) * 100 : 0) + '%';
      strip.querySelector('.on')?.classList.remove('on');
      const b = strip.children[k]; b.classList.add('on');
      if (scorri) strip.scrollLeft = b.offsetLeft - strip.clientWidth / 2 + b.clientWidth / 2;
    };
    mostra(conf.si);
    let x0 = null, k0 = 0;
    st.onpointerdown = e => { st.setPointerCapture(e.pointerId); x0 = e.clientX; k0 = conf.si; $('sfHint').style.opacity = 0; };
    st.onpointermove = e => { if (x0 == null) return; const passo = clamp(st.clientWidth / lista.length, 5, 30); const k = k0 + Math.round((e.clientX - x0) / passo); if (k !== conf.si) mostra(k); };
    st.onpointerup = st.onpointercancel = () => { x0 = null; };
    st.onkeydown = e => { if (e.key === 'ArrowRight') mostra(conf.si + 1); if (e.key === 'ArrowLeft') mostra(conf.si - 1); };
    strip.onclick = e => { const b = e.target.closest('[data-k]'); if (b) mostra(+b.dataset.k, false); };
    confDelta(lista[0], lista[conf.si]);
    st.addEventListener('pointerup', () => confDelta(lista[0], lista[conf.si]));
    strip.addEventListener('click', () => confDelta(lista[0], lista[conf.si]));
  } else if (conf.modo === 'cursore') {
    fermaTL();
    $('confStage').innerHTML = `<div class="stage" id="stage"><img src="${fotoUrl(B.id)}" alt="Dopo, ${fmtDY(B.d)}"><img id="imgA" src="${fotoUrl(A.id)}" alt="Prima, ${fmtDY(A.d)}" style="clip-path:inset(0 ${100 - conf.pos}% 0 0)"><div class="handle" id="handle" style="left:${conf.pos}%"></div><span class="lab" style="left:10px">${fmtD(A.d)}</span><span class="lab" style="right:10px">${fmtD(B.d)}</span></div><p class="hint c" style="margin-top:8px">Trascina la linea per scoprire il prima e il dopo</p>`;
    const st = $('stage');
    const muovi = e => { const r = st.getBoundingClientRect(); conf.pos = clamp((e.clientX - r.left) / r.width * 100, 0, 100); $('imgA').style.clipPath = `inset(0 ${100 - conf.pos}% 0 0)`; $('handle').style.left = conf.pos + '%'; };
    st.onpointerdown = e => { st.setPointerCapture(e.pointerId); muovi(e); };
    st.onpointermove = e => { if (st.hasPointerCapture(e.pointerId)) muovi(e); };
    confDelta(A, B);
  } else if (conf.modo === 'affiancate') {
    fermaTL();
    $('confStage').innerHTML = `<div class="side"><figure><img src="${fotoUrl(A.id)}" alt="Prima"><figcaption>${fmtDY(A.d)}</figcaption></figure><figure><img src="${fotoUrl(B.id)}" alt="Dopo"><figcaption>${fmtDY(B.d)}</figcaption></figure></div>`;
    confDelta(A, B);
  } else {
    conf.i = clamp(conf.i, 0, lista.length - 1);
    $('confStage').innerHTML = `<div class="stage tl"><img id="tlImg" alt=""><div class="over" id="tlOver"></div></div>
      <div class="tlctl"><button class="btn sm" id="tlPlay">${conf.play ? 'Pausa' : 'Play'}</button><input type="range" id="tlRange" min="0" max="${lista.length - 1}" value="${conf.i}" aria-label="Fotogramma"><select id="tlFps" class="in" style="width:auto;height:36px">${[2, 4, 8, 12].map(f => `<option value="${f}"${f === conf.fps ? ' selected' : ''}>${f}/s</option>`).join('')}</select></div>`;
    lista.forEach(f => { const i = new Image(); i.src = fotoUrl(f.id); });
    const mostra = () => {
      const f = lista[conf.i]; $('tlImg').src = fotoUrl(f.id); $('tlRange').value = conf.i;
      const m = mediaFinoA(f.d);
      $('tlOver').innerHTML = `${fmtDY(f.d)}<small>giorno ${diffDays(lista[0].d, f.d) + 1}${m ? ` · ${f1(m.v)} kg` : ''}</small>`;
    };
    conf.mostra = mostra; mostra();
    $('tlRange').oninput = () => { conf.i = +$('tlRange').value; mostra(); };
    $('tlFps').onchange = () => { conf.fps = +$('tlFps').value; if (conf.play) { fermaTL(); avviaTL(lista.length); } };
    $('tlPlay').onclick = () => { if (conf.play) fermaTL(); else { if (conf.i >= lista.length - 1) conf.i = 0; avviaTL(lista.length); } $('tlPlay').textContent = conf.play ? 'Pausa' : 'Play'; };
    if (conf.play) { fermaTL(); avviaTL(lista.length); }
    confDelta(lista[0], lista[lista.length - 1]);
  }
}
function avviaTL(n) { conf.play = true; conf.timer = setInterval(() => { conf.i++; if (conf.i >= n) { conf.i = n - 1; fermaTL(); const b = $('tlPlay'); if (b) b.textContent = 'Play'; return; } conf.mostra?.(); }, 1000 / conf.fps); }
function fermaTL() { clearInterval(conf.timer); conf.timer = null; conf.play = false; }
function confDelta(A, B) {
  const ma = mediaFinoA(A.d), mb = mediaFinoA(B.d), va = vitaFinoA(A.d), vb = vitaFinoA(B.d);
  const dp = ma && mb ? mb.v - ma.v : null, dv = va && vb && va.d !== vb.d ? vb.v - va.v : null;
  $('confDelta').innerHTML = `<div class="tile"><div class="k">Giorni</div><div class="v num">${diffDays(A.d, B.d)}</div><div class="s">tra le due foto</div></div>
    <div class="tile"><div class="k">Peso</div><div class="v num">${dp == null ? '—' : segno(dp)}</div><div class="s">kg, media 7 gg</div></div>
    <div class="tile"><div class="k">Vita</div><div class="v num">${dv == null ? '—' : segno(dv)}</div><div class="s">cm</div></div>`;
}
$('confPosa').onclick = e => { const b = e.target.closest('[data-p]'); if (b) { conf.posa = b.dataset.p; conf.a = conf.b = null; conf.i = 0; conf.si = null; fermaTL(); renderConfronto(); } };
$('confModo').onclick = e => { const b = e.target.closest('[data-m]'); if (b) { conf.modo = b.dataset.m; fermaTL(); renderConfronto(); } };
$('confA').onchange = () => { conf.a = $('confA').value; renderConfronto(); };
$('confB').onchange = () => { conf.b = $('confB').value; renderConfronto(); };

/* ---------- ANDAMENTO ---------- */
const an = { liv: 'mese', y: new Date().getFullYear(), m: new Date().getMonth() };
const LIVELLI = [['mese', 'Mese'], ['anno', 'Anno'], ['tutto', 'Tutto']];
function rangeAn() {
  if (an.liv === 'mese') return { da: iso(new Date(an.y, an.m, 1)), a: iso(new Date(an.y, an.m + 1, 0)), titolo: cap(MESI[an.m]) + ' ' + an.y };
  if (an.liv === 'anno') return { da: `${an.y}-01-01`, a: `${an.y}-12-31`, titolo: String(an.y) };
  const tutte = [...giorniOrd(), ...Object.values(S.att).map(a => a.d), ...Object.values(S.foto).map(f => f.d)].sort();
  let da = tutte[0] || addDays(today(), -30); const a = today();
  if (diffDays(da, a) < 30) da = addDays(a, -30);
  return { da, a, titolo: 'Dall\'inizio' };
}
function renderAndamento() {
  const r = rangeAn();
  $('anTitle').textContent = r.titolo;
  $('anPrev').disabled = $('anNext').disabled = an.liv === 'tutto';
  $('anLiv').innerHTML = LIVELLI.map(([k, n]) => `<button data-l="${k}" class="${an.liv === k ? 'on' : ''}">${n}</button>`).join('');
  // riquadri
  const pIn = pesi().filter(x => x.d >= r.da && x.d <= r.a);
  const m1 = pIn.length ? media7(pIn[pIn.length - 1].d) : null, m0 = pIn.length ? media7(pIn[0].d) : null;
  const att = Object.values(S.att).filter(a => a.d >= r.da && a.d <= r.a);
  const rr = ritmoReale(), ritmo = rr == null ? null : -rr;
  const km = att.filter(a => a.tipo === 'corsa').reduce((s, a) => s + (a.km || 0), 0);
  $('anTiles').innerHTML = `
    <div class="tile"><div class="k">Peso nel periodo</div><div class="v num">${m1 != null && pIn.length > 1 ? segno(m1 - m0) : '—'}</div><div class="s">kg, media 7 gg</div></div>
    <div class="tile"><div class="k">Ritmo attuale</div><div class="v num">${ritmo == null ? '—' : segno(ritmo)}</div><div class="s">kg a settimana (ultime 4)</div></div>
    <div class="tile"><div class="k">Allenamenti</div><div class="v num">${att.length}</div><div class="s">${f0(att.reduce((s, a) => s + (a.min || 0), 0) / 60)} ore in tutto</div></div>
    <div class="tile"><div class="k">Corsa</div><div class="v num">${f1(km)}</div><div class="s">km</div></div>`;
  // peso
  const giorni = []; for (let d = r.da; d <= r.a; d = addDays(d, 1)) giorni.push(d);
  const fino = r.a > today() ? today() : r.a;
  const linea = giorni.filter(d => d <= fino).map(d => ({ d, v: media7(d) })).filter(p => p.v != null && pesi().some(x => x.d <= p.d && x.d >= addDays(p.d, -6)));
  const piano = giorni.map(d => ({ d, v: d >= inizio().d ? pianoAl(d) : null })).filter(p => p.v != null);
  chartLinea($('chPeso'), { da: r.da, a: r.a, punti: pIn, linea, piano, obiettivo: S.set.pesoObiettivo, u: 'kg', vuoto: 'Nessuna pesata in questo periodo' });
  const vIn = giorniOrd().filter(d => d >= r.da && d <= r.a && S.giorni[d].vita != null).map(d => ({ d, v: S.giorni[d].vita }));
  chartLinea($('chVita'), { da: r.da, a: r.a, punti: vIn, linea: vIn, piano: [], obiettivo: S.set.vitaObiettivo, u: 'cm', puntiPieni: true, vuoto: 'Nessuna misura del giro vita in questo periodo' });
  // sport
  let secchi;
  if (an.liv === 'mese') secchi = giorni.map(d => ({ k: d, et: String(parse(d).getDate()), nome: fmtD(d), test: a => a.d === d }));
  else {
    const mesi = []; let y = +r.da.slice(0, 4), m = +r.da.slice(5, 7) - 1;
    while (iso(new Date(y, m, 1)) <= r.a) { const da = iso(new Date(y, m, 1)), a = iso(new Date(y, m + 1, 0)); mesi.push({ k: da, et: MESIB[m], nome: `${cap(MESI[m])} ${y}`, test: x => x.d >= da && x.d <= a }); m++; if (m > 11) { m = 0; y++; } }
    secchi = mesi;
  }
  secchi.forEach(s => { s.val = {}; for (const t in TIPI) s.val[t] = att.filter(a => a.tipo === t && s.test(a)).reduce((q, a) => q + (a.min || 0), 0); });
  $('sportKey').innerHTML = Object.entries(TIPI).map(([k, t]) => `<span><i class="sw" style="background:var(--s-${k})"></i>${t.nome}</span>`).join('');
  chartBarre($('chSport'), secchi);
  const conDati = secchi.filter(s => Object.values(s.val).some(v => v));
  $('sportTab').innerHTML = conDati.length ? `<table><thead><tr><th>${an.liv === 'mese' ? 'Giorno' : 'Mese'}</th>${Object.values(TIPI).map(t => `<th>${t.nome}</th>`).join('')}<th>Totale</th></tr></thead><tbody>${conDati.map(s => `<tr><td>${s.nome}</td>${Object.keys(TIPI).map(t => `<td class="num">${s.val[t] || ''}</td>`).join('')}<td class="num"><b>${Object.values(s.val).reduce((a, b) => a + b, 0)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="hint">Nessun allenamento nel periodo.</p>';
}
function zoomAn(dir) { const i = LIVELLI.findIndex(l => l[0] === an.liv); const n = clamp(i + dir, 0, 2); if (n !== i) { an.liv = LIVELLI[n][0]; renderAndamento(); } }
function spostaAn(n) { if (an.liv === 'mese') { an.m += n; if (an.m < 0) { an.m = 11; an.y--; } if (an.m > 11) { an.m = 0; an.y++; } } else if (an.liv === 'anno') an.y += n; else return; renderAndamento(); }
$('anTitle').onclick = () => { if (an.liv === 'tutto') { an.liv = 'mese'; renderAndamento(); } else zoomAn(1); };
$('anPrev').onclick = () => spostaAn(-1); $('anNext').onclick = () => spostaAn(1);
$('anLiv').onclick = e => { const b = e.target.closest('[data-l]'); if (b) { an.liv = b.dataset.l; renderAndamento(); } };
gesti($('v-andamento'), { fuori: () => zoomAn(1), dentro: () => zoomAn(-1), prima: () => spostaAn(-1), dopo: () => spostaAn(1), salta: '.chart,details' });

function passoTacche(span) { const raw = span / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p; return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p; }
function etichetteX(da, a, W, X) {
  const n = diffDays(da, a), out = [];
  if (n <= 40) { for (let d = da; d <= a; d = addDays(d, 1)) { const g = parse(d).getDate(); if (g === 1 || g % 7 === 1 && g < 29) out.push({ d, t: g === 1 && n > 31 ? MESIB[parse(d).getMonth()] : String(g) }); } }
  else { const passo = n > 500 ? 3 : n > 200 ? 1 : 1; let y = +da.slice(0, 4), m = +da.slice(5, 7) - 1, k = 0; while (iso(new Date(y, m, 1)) <= a) { const d = iso(new Date(y, m, 1)); if (d >= da && k % passo === 0) out.push({ d, t: m === 0 ? String(y) : MESIB[m] }); k++; m++; if (m > 11) { m = 0; y++; } } }
  return out.filter(e => X(e.d) <= W - 8);
}
function chartLinea(box, o) {
  if (!o.punti.length) { box.innerHTML = `<div class="empty">${o.vuoto}</div>`; return; }
  const W = Math.max(260, box.clientWidth || 320), H = 200, L = 34, R = 8, T = 18, B = 22;
  const n = Math.max(1, diffDays(o.da, o.a));
  const X = d => L + diffDays(o.da, d) / n * (W - L - R);
  const vals = [...o.punti, ...o.linea, ...o.piano].map(p => p.v); if (o.obiettivo != null) vals.push(o.obiettivo);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pd = Math.max(0.6, (hi - lo) * 0.1); lo -= pd; hi += pd;
  const Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const st = passoTacche(hi - lo); let g = '';
  for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${L - 6}" y="${Y(v) + 3.5}" text-anchor="end">${Number.isInteger(st) ? v : f1(v)}</text>`;
  for (const e of etichetteX(o.da, o.a, W, X)) g += `<text x="${X(e.d)}" y="${H - 5}" text-anchor="middle">${e.t}</text>`;
  const path = pts => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.d).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
  let s = '';
  if (o.piano.length > 1) s += `<path d="${path(o.piano)}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4" opacity=".7"/>`;
  if (o.obiettivo != null) s += `<line x1="${L}" x2="${W - R}" y1="${Y(o.obiettivo)}" y2="${Y(o.obiettivo)}" stroke="var(--gold)" stroke-width="1.5" stroke-dasharray="2 4"/><text x="${W - R}" y="${Y(o.obiettivo) - 5}" text-anchor="end" style="fill:var(--gold);font-weight:700">obiettivo ${f1(o.obiettivo)}</text>`;
  if (!o.puntiPieni) s += o.punti.map(p => `<circle cx="${X(p.d)}" cy="${Y(p.v)}" r="2.6" fill="var(--s-peso)" opacity=".4"/>`).join('');
  if (o.linea.length > 1) s += `<path d="${path(o.linea)}" fill="none" stroke="var(--s-peso)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  if (o.puntiPieni) s += o.punti.map(p => `<circle cx="${X(p.d)}" cy="${Y(p.v)}" r="4" fill="var(--s-peso)" stroke="var(--surface)" stroke-width="2"/>`).join('');
  const ult = o.linea[o.linea.length - 1];
  if (ult && !o.puntiPieni) s += `<circle cx="${X(ult.d)}" cy="${Y(ult.v)}" r="4.5" fill="var(--s-peso)" stroke="var(--surface)" stroke-width="2"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Grafico ${o.u}">${g}${s}<g id="xh" style="display:none"><line y1="${T}" y2="${H - B}" stroke="var(--muted)" stroke-width="1"/><circle r="5" fill="var(--s-peso)" stroke="var(--surface)" stroke-width="2"/></g><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg><div class="tip" hidden></div>`;
  const svg = box.querySelector('svg'), xh = svg.querySelector('#xh'), tip = box.querySelector('.tip');
  const mappaP = Object.fromEntries(o.punti.map(p => [p.d, p.v])), mappaL = Object.fromEntries(o.linea.map(p => [p.d, p.v]));
  const tutti = [...new Set([...o.punti.map(p => p.d), ...o.linea.map(p => p.d)])].sort();
  const mostra = e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width;
    let best = null, bd = 1e9; for (const d of tutti) { const q = Math.abs(X(d) - x); if (q < bd) { bd = q; best = d; } }
    if (!best || bd > 40) { xh.style.display = 'none'; tip.hidden = true; return; }
    const vy = mappaL[best] ?? mappaP[best];
    xh.style.display = ''; xh.querySelector('line').setAttribute('x1', X(best)); xh.querySelector('line').setAttribute('x2', X(best));
    xh.querySelector('circle').setAttribute('cx', X(best)); xh.querySelector('circle').setAttribute('cy', Y(vy));
    tip.hidden = false; tip.style.left = clamp(X(best) / W * r.width, 70, r.width - 70) + 'px';
    tip.innerHTML = `<b>${fmtDY(best)}</b><br>${o.puntiPieni ? `${f1(mappaP[best])} ${o.u}` : `${mappaP[best] != null ? `pesata ${f1(mappaP[best])} kg<br>` : ''}${mappaL[best] != null ? `media ${f1(mappaL[best])} kg` : ''}`}`;
  };
  svg.addEventListener('pointermove', mostra); svg.addEventListener('pointerdown', mostra);
  svg.addEventListener('pointerleave', () => { xh.style.display = 'none'; tip.hidden = true; });
}
function chartBarre(box, secchi) {
  const tot = s => Object.values(s.val).reduce((a, b) => a + b, 0);
  const max = Math.max(...secchi.map(tot));
  if (!max) { box.innerHTML = '<div class="empty">Nessun allenamento in questo periodo</div>'; return; }
  const W = Math.max(260, box.clientWidth || 320), H = 180, L = 34, R = 8, T = 10, B = 22;
  const n = secchi.length, bw = (W - L - R) / n, w = Math.max(2, Math.min(28, bw * 0.7));
  const st = passoTacche(max), top = Math.ceil(max / st) * st, Y = v => T + (top - v) / top * (H - T - B);
  let g = '';
  for (let v = 0; v <= top; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${L - 6}" y="${Y(v) + 3.5}" text-anchor="end">${v}</text>`;
  const ogni = Math.ceil(n / 12);
  let s = '';
  secchi.forEach((q, i) => {
    const cx = L + bw * i + bw / 2;
    if (i % ogni === 0) g += `<text x="${cx}" y="${H - 5}" text-anchor="middle">${q.et}</text>`;
    let y0 = Y(0); const parti = Object.keys(TIPI).filter(t => q.val[t]);
    parti.forEach((t, j) => {
      const h = Y(0) - Y(q.val[t]), y = y0 - h, gap = j ? 2 : 0, hh = Math.max(1, h - gap);
      const ultimo = j === parti.length - 1, rr = Math.min(4, w / 2, hh);
      s += ultimo ? `<path d="M${cx - w / 2},${y0 - gap} V${y + rr} Q${cx - w / 2},${y} ${cx - w / 2 + rr},${y} H${cx + w / 2 - rr} Q${cx + w / 2},${y} ${cx + w / 2},${y + rr} V${y0 - gap} Z" fill="var(--s-${t})"/>`
        : `<rect x="${cx - w / 2}" y="${y0 - gap - hh}" width="${w}" height="${hh}" fill="var(--s-${t})"/>`;
      y0 = y;
    });
  });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Minuti di sport">${g}${s}<rect id="hl" y="${T}" height="${H - T - B}" fill="var(--fg)" opacity="0" rx="4"/><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg><div class="tip" hidden></div>`;
  const svg = box.querySelector('svg'), tip = box.querySelector('.tip'), hl = svg.querySelector('#hl');
  const mostra = e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, i = Math.floor((x - L) / bw);
    const q = secchi[i]; if (!q || !tot(q)) { tip.hidden = true; hl.setAttribute('opacity', 0); return; }
    hl.setAttribute('x', L + bw * i); hl.setAttribute('width', bw); hl.setAttribute('opacity', 0.06);
    tip.hidden = false; tip.style.left = clamp((L + bw * i + bw / 2) / W * r.width, 70, r.width - 70) + 'px';
    tip.innerHTML = `<b>${q.nome}</b><br>` + Object.keys(TIPI).filter(t => q.val[t]).map(t => `<span class="sq" style="background:var(--s-${t})"></span>${TIPI[t].nome} ${q.val[t]}′`).join('<br>') + `<br>Totale <b>${tot(q)}′</b>`;
  };
  svg.addEventListener('pointermove', mostra); svg.addEventListener('pointerdown', mostra);
  svg.addEventListener('pointerleave', () => { tip.hidden = true; hl.setAttribute('opacity', 0); });
}

/* ---------- DIARIO (calendario con zoom mese → anno → anni) ---------- */
let cal = { liv: 'mese', y: new Date().getFullYear(), m: new Date().getMonth() };
function renderDiario() {
  const box = $('cal'), oggi = today();
  if (cal.liv === 'mese') {
    $('calTitle').textContent = cap(MESI[cal.m]) + ' ' + cal.y;
    $('calHint').textContent = 'Tocca il titolo o pizzica per vedere tutto l\'anno';
    const primo = new Date(cal.y, cal.m, 1), vuoti = (primo.getDay() + 6) % 7, ngg = new Date(cal.y, cal.m + 1, 0).getDate();
    let h = '<div class="cgrid">' + ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => `<div class="wd">${x}</div>`).join('');
    for (let i = 0; i < vuoti; i++) h += '<div class="cday fuori"></div>';
    for (let g = 1; g <= ngg; g++) {
      const d = iso(new Date(cal.y, cal.m, g)), dd = S.giorni[d], f = POSE.map(p => d + '_' + p.id).find(id => S.foto[id]);
      const at = attDel(d);
      h += `<button class="cday${f ? ' foto' : ''}${d === oggi ? ' oggi' : ''}${d > oggi ? ' futuro' : ''}" data-d="${d}" ${d > oggi ? 'disabled' : ''} aria-label="${fmtLungo(d)}">${f ? `<span class="bg" style="background-image:url(${fotoUrl(f)})"></span>` : ''}<span class="n">${g}</span>${at.length ? `<span class="sp">${at.map(a => `<i style="background:var(--s-${a.tipo})"></i>`).join('')}</span>` : ''}${dd?.peso != null ? `<span class="p num">${f1(dd.peso)}</span>` : ''}</button>`;
    }
    box.innerHTML = h + '</div>';
  } else if (cal.liv === 'anno') {
    $('calTitle').textContent = String(cal.y);
    $('calHint').textContent = 'Tocca un mese per aprirlo, il titolo per vedere gli anni';
    let h = '<div class="ygrid">';
    for (let m = 0; m < 12; m++) {
      const primo = new Date(cal.y, m, 1), vuoti = (primo.getDay() + 6) % 7, ngg = new Date(cal.y, m + 1, 0).getDate(); let nf = 0, g2 = '';
      for (let i = 0; i < vuoti; i++) g2 += '<i class="x"></i>';
      for (let g = 1; g <= ngg; g++) { const d = iso(new Date(cal.y, m, g)), f = haFoto(d), s = attDel(d).length; if (f) nf++; g2 += `<i class="${f ? 'f' : ''}${s ? ' s' : ''}${d === oggi ? ' t' : ''}"></i>`; }
      const cur = cal.y === new Date().getFullYear() && m === new Date().getMonth();
      h += `<button class="mini${cur ? ' cur' : ''}" data-m="${m}"><h4>${MESI[m]}</h4><div class="g">${g2}</div><div class="c">${nf ? `${nf} giorni con foto` : '&nbsp;'}</div></button>`;
    }
    box.innerHTML = h + '</div>';
  } else {
    const y0 = cal.y - ((cal.y - 2024) % 6 + 6) % 6;
    $('calTitle').textContent = `${y0} – ${y0 + 5}`;
    $('calHint').textContent = 'Tocca un anno per aprirlo';
    let h = '<div class="anni">';
    for (let y = y0; y < y0 + 6; y++) {
      const gg = Object.keys(S.giorni).filter(d => d.startsWith(y + '-'));
      const nf = new Set(Object.values(S.foto).filter(f => f.d.startsWith(y + '-')).map(f => f.d)).size;
      const pp = pesi().filter(p => p.d.startsWith(y + '-'));
      const dp = pp.length > 1 ? media7(pp[pp.length - 1].d) - media7(pp[0].d) : null;
      const ns = Object.values(S.att).filter(a => a.d.startsWith(y + '-')).length;
      h += `<button class="anno${!gg.length && !nf && !ns ? ' vuoto' : ''}" data-y="${y}"><b>${y}</b><div>${nf} giorni con foto · ${ns} allenamenti${dp != null ? `<br>peso ${segno(dp)} kg` : ''}</div></button>`;
    }
    box.innerHTML = h + '</div>';
  }
}
function zoomCal(dir) {
  const L = ['mese', 'anno', 'anni'], i = L.indexOf(cal.liv), n = clamp(i + dir, 0, 2);
  if (n === i) return; cal.liv = L[n];
  if (dir < 0 && cal.liv === 'mese') cal.m = cal.y === new Date().getFullYear() ? new Date().getMonth() : 0;
  renderDiario();
}
function spostaCal(n) {
  if (cal.liv === 'mese') { cal.m += n; if (cal.m < 0) { cal.m = 11; cal.y--; } if (cal.m > 11) { cal.m = 0; cal.y++; } }
  else cal.y += cal.liv === 'anno' ? n : 6 * n;
  renderDiario();
}
$('calTitle').onclick = () => zoomCal(1);
$('calPrev').onclick = () => spostaCal(-1); $('calNext').onclick = () => spostaCal(1);
$('cal').onclick = e => {
  const d = e.target.closest('[data-d]'); if (d) { giornoSel = d.dataset.d; return vai('oggi'); }
  const m = e.target.closest('[data-m]'); if (m) { cal.liv = 'mese'; cal.m = +m.dataset.m; return renderDiario(); }
  const y = e.target.closest('[data-y]'); if (y) { cal.liv = 'anno'; cal.y = +y.dataset.y; renderDiario(); }
};
gesti($('v-diario'), { fuori: () => zoomCal(1), dentro: () => zoomCal(-1), prima: () => spostaCal(-1), dopo: () => spostaCal(1) });

/* ---------- OBIETTIVI ---------- */
function renderObiettivi() {
  const i = inizio(), o = S.set.pesoObiettivo, m = mediaFinoA(today()), h = S.set.altezza;
  let hero;
  if (o == null || i.peso == null) {
    hero = `<h3>Il tuo obiettivo</h3><div class="big" style="font-size:1.8rem">Da impostare</div><div class="sub">Scrivi qui sotto altezza e peso: ti propongo io un obiettivo sensato e il ritmo per arrivarci.</div>`;
  } else {
    const prev = dataPrevista(), perso = m ? i.peso - m.v : 0, pct = clamp(perso / (i.peso - o) * 100, 0, 100);
    const sett = prev ? Math.ceil(diffDays(today(), prev) / 7) : null;
    hero = `<h3>Il tuo obiettivo</h3><div class="big num">${f1(o)} <small>kg</small></div>
      <div class="sub">Partenza <b>${f1(i.peso)} kg</b> il ${fmtDY(i.d)} · da perdere <b>${f1(Math.max(0, i.peso - o))} kg</b></div>
      <div class="prog"><i style="width:${pct}%"></i></div>
      <div class="row"><span><b>${f0(pct)}%</b> del percorso</span><span>${prev ? (sett > 0 ? `Secondo il piano: <b>${fmtDY(prev)}</b>` : `Il piano finiva il <b>${fmtDY(prev)}</b>`) : ''}</span></div>`;
    const ra = ritmoReale();
    if (m && m.v > o) hero += `<div class="row" style="margin-top:6px"><span>Al ritmo delle ultime 4 settimane</span><span>${ra && ra > 0.05 ? `arrivi il <b>${fmtDY(addDays(today(), Math.ceil((m.v - o) / ra * 7)))}</b>` : 'serve più costanza'}</span></div>`;
    else if (m) hero += `<div class="row" style="margin-top:6px"><span class="stato su">Obiettivo raggiunto! Ora si mantiene.</span></div>`;
    if (h && m) { const bmi = m.v / (h / 100) ** 2; hero += `<div class="row" style="margin-top:6px"><span>Indice di massa corporea <b>${f1(bmi)}</b></span><span>Ritmo <b>${f1(ritmoKg())} kg</b>/sett</span></div>`; }
  }
  $('obHero').innerHTML = hero;
  renderCorpo();
  const tp = tappe();
  const prossima = tp.find(t => !t.quando);
  $('tappe').innerHTML = tp.length ? tp.map(t => `<div class="tappa${t.quando ? ' ok' : t === prossima ? ' prox' : ''}"><span class="bx"></span><div><div class="t">${t.nome}</div><div class="d">${t.quando ? `raggiunta il ${fmtDY(t.quando)}` : t === prossima && m ? `mancano ${f1(Math.max(0, m.v - t.v))} kg` : 'da raggiungere'}</div></div><span class="v num">${f1(t.v)}</span></div>`).join('')
    : '<div class="empty">Imposta peso di partenza e obiettivo per vedere le tappe.</div>';
  renderSettimana($('settOb'), $('settMeta2'), today());
  // form
  const sv = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v == null ? '' : String(v).replace('.', ','); };
  sv('obAltezza', h); sv('obPesoIni', S.set.pesoIniziale); sv('obPesoOb', o); sv('obVitaIni', S.set.vitaIniziale); sv('obVitaOb', S.set.vitaObiettivo);
  sv('obSess', S.set.sessSett); sv('obMin', S.set.minSett); sv('obFoto', S.set.fotoSett); sv('obPesate', S.set.pesateSett);
  if (document.activeElement !== $('obInizio')) $('obInizio').value = S.set.dataInizio || '';
  if (document.activeElement !== $('obNascita')) $('obNascita').value = S.set.nascita || '';
  [...$('obSesso').children].forEach(b => b.classList.toggle('on', b.dataset.sx === S.set.sesso));
  $('obPesoIni').placeholder = i.peso != null && S.set.pesoIniziale == null ? `${f1(i.peso)} (prima pesata)` : 'kg';
  $('obInizio').title = 'Se vuota, conta dalla prima pesata';
  const vi = vitaIni(); $('obVitaIni').placeholder = vi != null && S.set.vitaIniziale == null ? `${f1(vi)} (prima misura)` : 'cm';
  // proposte
  const sp = [];
  if (i.peso != null) sp.push({ v: Math.round(i.peso * 0.9 * 2) / 2, t: 'Primo traguardo: −10%' });
  if (h) { const b = Math.round(24.9 * (h / 100) ** 2 * 2) / 2; if (!i.peso || b < i.peso) sp.push({ v: b, t: 'Peso nella norma (IMC 24,9)' }); }
  $('suggPeso').innerHTML = sp.map(x => `<button data-pob="${x.v}">${x.t}: ${f1(x.v)} kg</button>`).join('');
  $('suggVita').innerHTML = h ? `<button data-vob="${Math.round(h / 2)}">Metà dell'altezza: ${Math.round(h / 2)} cm</button>` + (vi ? ` <button data-vob="${Math.round(vi - 5)}">Primo traguardo: −5 cm (${Math.round(vi - 5)})</button>` : '') : '<span class="hint" style="margin:0">Scrivi l\'altezza per avere una proposta.</span>';
  $('obRitmo').innerHTML = RITMI.map(r => `<button class="chip${S.set.ritmo === r.v ? ' on' : ''}" data-r="${r.v}">${r.n} ${r.v.toLocaleString('it-IT')}%</button>`).join('');
  const rk = ritmoKg();
  $('ritmoHint').textContent = rk ? `Vuol dire circa ${f1(rk)} kg a settimana (${f1(rk * 4.3)} al mese).${S.set.ritmo >= 1 ? ' Con tennis e corsa rischi di perdere forza e fiato: usalo solo per brevi periodi.' : ''}` : 'Percentuale del peso di partenza da perdere ogni settimana.';
}
const CAMPI = { obAltezza: ['altezza', 100, 230, 1], obPesoIni: ['pesoIniziale', 30, 300, 0.1], obPesoOb: ['pesoObiettivo', 30, 300, 0.1], obVitaIni: ['vitaIniziale', 40, 200, 0.1], obVitaOb: ['vitaObiettivo', 40, 200, 0.1], obSess: ['sessSett', 0, 21, 1, 3], obMin: ['minSett', 0, 3000, 1, 150], obFoto: ['fotoSett', 0, 7, 1, 6], obPesate: ['pesateSett', 0, 7, 1, 5] };
async function salvaSet() { await idb.put('kv', S.set, 'set'); await sporca(); $('obSalvato').textContent = 'Salvato ✓'; setTimeout(() => $('obSalvato').textContent = '', 1500); renderObiettivi(); }
for (const [id, [k, lo, hi, q, def]] of Object.entries(CAMPI)) {
  $(id).addEventListener('change', () => {
    const v = num($(id).value);
    S.set[k] = v == null || v < lo || v > hi ? (def ?? null) : Math.round(v / q) * q;
    if (q < 1 && S.set[k] != null) S.set[k] = Math.round(S.set[k] * 10) / 10;
    $(id).value = ''; salvaSet();
  });
}
function renderCorpo() {
  const a = eta(), m = mediaFinoA(today()), h = S.set.altezza, box = $('bilCorpo');
  $('bilEta').textContent = a != null ? `${a} anni` : '';
  if (!h || a == null || !S.set.sesso) { box.innerHTML = '<p class="hint" style="margin:0">Metti altezza, data di nascita e sesso qui sotto per vedere i tuoi bilanci.</p>'; return; }
  const peso = m?.v ?? inizio().peso, i = inizio();
  if (!peso) { box.innerHTML = '<p class="hint" style="margin:0">Pesati per vedere i tuoi bilanci.</p>'; return; }
  const bmi = peso / (h / 100) ** 2, gr = grassoStimato(bmi, a), base = bmr(peso), fcmax = Math.round(208 - 0.7 * a);
  const vita = vitaFinoA(today()), rv = vita ? vita.v / h : null;
  const bmiIni = i.peso ? i.peso / (h / 100) ** 2 : null, grIni = bmiIni ? grassoStimato(bmiIni, eta(i.d)) : null;
  const pg = gr != null ? peso * gr / 100 : null, pgIni = grIni != null && i.peso ? i.peso * grIni / 100 : null;
  const rr = ritmoReale();
  box.innerHTML = `<div class="r"><span>Indice di massa corporea</span><span>${f1(bmi)} <small>${bmi < 18.5 ? 'sotto' : bmi < 25 ? 'norma' : bmi < 30 ? 'sovrappeso' : 'obesità'}</small></span></div>
    <div class="r"><span>Massa grassa stimata</span><span>${f1(gr)}% <small>${f1(pg)} kg</small></span></div>
    ${pgIni != null && i.peso !== peso ? `<div class="r"><span>Grasso rispetto all'inizio <small>(stima)</small></span><span>${segno(pg - pgIni)} kg</span></div>` : ''}
    <div class="r"><span>Massa magra stimata</span><span>${f1(peso - pg)} kg</span></div>
    ${rv ? `<div class="r"><span>Rapporto vita / altezza</span><span>${rv.toLocaleString('it-IT', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} <small>${rv < 0.5 ? 'ok' : 'sopra 0,50'}</small></span></div>` : ''}
    <div class="r tot"><span>Metabolismo a riposo</span><span>${kc(base)} kcal</span></div>
    <div class="r"><span>Consumo senza sport</span><span>${kc(base * 1.2)} kcal</span></div>
    ${rr != null ? `<div class="r"><span>Deficit reale <small>(dalla bilancia, ultime 4 sett.)</small></span><span>${rr > 0 ? '−' : '+'}${kc(Math.abs(rr) * 7700 / 7)} kcal/giorno</span></div>` : ''}
    <div class="r tot"><span>Frequenza cardiaca max stimata</span><span>${fcmax} bpm</span></div>
    <div class="r"><span>Corsa facile (zona 2)</span><span>${Math.round(fcmax * 0.6)}–${Math.round(fcmax * 0.7)} bpm</span></div>
    <div class="r"><span>Soglia (zona 4)</span><span>${Math.round(fcmax * 0.8)}–${Math.round(fcmax * 0.9)} bpm</span></div>
    <p class="nota">Massa grassa con la formula di Deurenberg (da IMC, età e sesso) e frequenza massima con quella di Tanaka: sono stime, una bilancia impedenziometrica o un test da sforzo sono più precisi.</p>`;
}
$('obNascita').addEventListener('change', () => { const v = $('obNascita').value; S.set.nascita = v && v >= '1920-01-01' && v < today() ? v : null; salvaSet(); });
$('obSesso').onclick = e => { const b = e.target.closest('[data-sx]'); if (b) { S.set.sesso = b.dataset.sx; salvaSet(); } };
$('obInizio').addEventListener('change', () => { S.set.dataInizio = $('obInizio').value || null; salvaSet(); });
$('obRitmo').onclick = e => { const b = e.target.closest('[data-r]'); if (b) { S.set.ritmo = +b.dataset.r; salvaSet(); } };
$('suggPeso').onclick = e => { const b = e.target.closest('[data-pob]'); if (b) { S.set.pesoObiettivo = +b.dataset.pob; if (S.set.pesoIniziale == null && inizio().peso != null) S.set.pesoIniziale = inizio().peso; salvaSet(); } };
$('suggVita').onclick = e => { const b = e.target.closest('[data-vob]'); if (b) { S.set.vitaObiettivo = +b.dataset.vob; salvaSet(); } };

/* ---------- backup su Google Drive ---------- */
const API = 'https://www.googleapis.com/drive/v3/files', UP = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
let fb = null, token = null, inCorso = false, tBackup = null;
try { const t = JSON.parse(sessionStorage.getItem('fisico-tok') || 'null'); if (t && t.exp > Date.now()) token = t; } catch (e) {}
const tokenOk = () => token && token.exp > Date.now() + 60e3;
async function firebase() {
  if (fb) return fb;
  const V = '10.12.2';
  const { firebaseConfig } = await import('./firebase-config.js');
  const [{ initializeApp }, A] = await Promise.all([import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`), import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`)]);
  const auth = A.getAuth(initializeApp(firebaseConfig));
  fb = { A, auth };
  try { const r = await A.getRedirectResult(auth); if (r) { prendiToken(r); const dopo = sessionStorage.getItem('fisico-dopo'); sessionStorage.removeItem('fisico-dopo'); if (dopo === 'backup') eseguiBackup(true); if (dopo === 'ripristina') eseguiRipristino(); } } catch (e) {}
  return fb;
}
function prendiToken(r) {
  const c = fb.A.GoogleAuthProvider.credentialFromResult(r);
  if (!c?.accessToken) return false;
  token = { v: c.accessToken, exp: Date.now() + 55 * 60e3 };
  sessionStorage.setItem('fisico-tok', JSON.stringify(token));
  if (r.user?.email) { S.sync.email = r.user.email; salvaSync(); }
  return true;
}
// Va chiamata direttamente dal tocco: il browser apre la finestra di Google solo se segue un gesto.
async function accedi(dopo) {
  if (!fb) { try { await firebase(); } catch (e) { mostraErr('Non riesco a caricare l\'accesso Google: controlla la connessione.'); return false; } }
  const { A, auth } = fb, p = new A.GoogleAuthProvider();
  p.addScope(SCOPE); if (S.sync.email) p.setCustomParameters({ login_hint: S.sync.email });
  try { const r = await A.signInWithPopup(auth, p); return prendiToken(r) || (mostraErr('Google non ha dato il permesso per Drive. Riprova e lascia la spunta su Drive.'), false); }
  catch (e) {
    if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return false;
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-environment') { sessionStorage.setItem('fisico-dopo', dopo); await A.signInWithRedirect(auth, p); return false; }
    mostraErr(e.code === 'auth/unauthorized-domain' ? 'Questo indirizzo non è abilitato in Firebase (Authentication › Settings › Domini autorizzati).' : e.code === 'auth/network-request-failed' ? 'Sei senza internet.' : 'Accesso a Google non riuscito: ' + (e.message || e.code));
    return false;
  }
}
async function gd(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { Authorization: 'Bearer ' + token.v, ...(opt.headers || {}) } });
  if (r.ok) return r;
  let j = null; try { j = await r.json(); } catch (e) {}
  const err = new Error(j?.error?.message || r.statusText); err.status = r.status; err.reason = j?.error?.errors?.[0]?.reason || j?.error?.status;
  if (r.status === 401) { token = null; sessionStorage.removeItem('fisico-tok'); }
  throw err;
}
async function trova(q) {
  let out = [], pt = '';
  do {
    const r = await gd(`${API}?q=${encodeURIComponent(q)}&spaces=drive&pageSize=1000&fields=nextPageToken,files(id,name,modifiedTime,appProperties)${pt ? '&pageToken=' + pt : ''}`);
    const j = await r.json(); out = out.concat(j.files || []); pt = j.nextPageToken || '';
  } while (pt);
  return out;
}
const qNome = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
async function cercaCartella(nome, parent) { const f = await trova(`name='${qNome(nome)}' and mimeType='application/vnd.google-apps.folder' and trashed=false${parent ? ` and '${parent}' in parents` : ''}`); return f[0]?.id || null; }
async function creaCartella(nome, parent) { const r = await gd(API + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nome, mimeType: 'application/vnd.google-apps.folder', ...(parent ? { parents: [parent] } : {}) }) }); return (await r.json()).id; }
async function esiste(id) { if (!id) return false; try { const r = await gd(`${API}/${id}?fields=id,trashed`); return !(await r.json()).trashed; } catch (e) { if (e.status === 404) return false; throw e; } }
async function caricaFile(meta, blob, fileId) {
  const b = 'fisico' + Math.random().toString(36).slice(2);
  const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`, blob, `\r\n--${b}--`]);
  const r = await gd(fileId ? `${UP}/${fileId}?uploadType=multipart&fields=id` : `${UP}?uploadType=multipart&fields=id`, { method: fileId ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body });
  return (await r.json()).id;
}
function spiegaErrore(e) {
  if (e.mio) return e.message;
  if (e.reason === 'accessNotConfigured' || /has not been used|is disabled/i.test(e.message)) return 'Le API di Google Drive non sono attive nel progetto Google dell\'app. Va attivata “Google Drive API” nella console (una volta sola).';
  if (e.status === 401) return 'L\'accesso a Google è scaduto: tocca di nuovo “Fai backup ora”.';
  if (e.status === 403) return 'Google Drive ha rifiutato l\'operazione: ' + e.message;
  if (e instanceof TypeError) return 'Sei senza internet: il backup riparte appena torni online.';
  return 'Backup non riuscito: ' + e.message;
}
const prg = t => { $('syncPrg').textContent = t; };
function mostraErr(t) { $('syncErr').hidden = !t; $('syncErr').textContent = t || ''; }

let dopoRipristina = false;
async function eseguiBackup(silenzioso) {
  if (inCorso || !tokenOk()) return false;
  inCorso = true; aggiornaStatoSync(); mostraErr('');
  try {
    prg('Controllo la cartella su Drive…');
    if (!(await esiste(S.sync.folder))) {
      const id = (await cercaCartella(CARTELLA)) || (await creaCartella(CARTELLA));
      if (id !== S.sync.folder) Object.assign(S.sync, { folder: id, fotoFolder: null, datiId: null, files: {}, cestino: [] });
    }
    // Telefono nuovo o app reinstallata: su Drive c’è già un backup che questo telefono non ha mai letto.
    if (!S.sync.datiId) {
      const gia = await trova(`name='dati.json' and '${S.sync.folder}' in parents and trashed=false`);
      if (gia.length) {
        if (silenzioso) throw Object.assign(new Error('Su Drive c’è già un backup fatto prima: apri Backup e scegli se ripristinarlo o sovrascriverlo.'), { mio: true });
        if (!confirm('Su Drive c’è già un backup, fatto da un altro telefono o prima di reinstallare l’app.\n\nOK = sovrascrivilo con i dati di questo telefono\nAnnulla = prima ripristina il backup qui')) { dopoRipristina = true; return false; }
        S.sync.datiId = gia[0].id;
      }
    }
    if (!(await esiste(S.sync.fotoFolder))) S.sync.fotoFolder = (await cercaCartella('Foto', S.sync.folder)) || (await creaCartella('Foto', S.sync.folder));
    await salvaSync();
    // Ogni foto ha un solo file su Drive e il backup lo sovrascrive: mai copie, anche dopo una reinstallazione o su un altro telefono.
    prg('Controllo cosa c\'è già su Drive…');
    const suDrive = {};
    for (const x of await trova(`'${S.sync.fotoFolder}' in parents and trashed=false`)) {
      const k = x.appProperties?.fisico || (x.name.match(/^(\d{4}-\d{2}-\d{2}) (\w+)\.jpg$/) || []).slice(1).join('_');
      if (!k) continue;
      const g = suDrive[k];
      if (!g) { suDrive[k] = x; continue; }
      const tieni = x.id === S.sync.files[k]?.fileId ? x : g;          // tengo quello che conosco, l'altro va nel cestino
      S.sync.cestino.push((tieni === x ? g : x).id); suDrive[k] = tieni;
    }
    for (const k of Object.keys(S.sync.files)) if (!suDrive[k]) delete S.sync.files[k];   // tolto a mano da Drive: lo ricarico
    for (const [k, x] of Object.entries(suDrive)) if (S.sync.files[k]?.fileId !== x.id) S.sync.files[k] = { fileId: x.id, ts: +x.appProperties?.ts || -1 };
    const daFare = Object.values(S.foto).filter(f => S.sync.files[f.id]?.ts !== f.ts);
    let k = 0;
    for (const f of daFare) {
      prg(`Carico le foto: ${++k} di ${daFare.length}`);
      const meta = { name: `${f.d} ${f.posa}.jpg`, appProperties: { fisico: f.id, ts: String(f.ts) } }, prima = S.sync.files[f.id];
      let id = null;
      if (prima) { try { id = await caricaFile(meta, f.blob, prima.fileId); } catch (e) { if (e.status !== 404) throw e; } }
      if (!id) id = await caricaFile({ ...meta, parents: [S.sync.fotoFolder] }, f.blob);
      S.sync.files[f.id] = { fileId: id, ts: f.ts }; await salvaSync();
    }
    prg('Salvo i numeri (dati.json)…');
    const dati = new Blob([JSON.stringify({ app: 'Fisico', versione: 1, salvato: new Date().toISOString(), impostazioni: S.set, giorni: Object.values(S.giorni), attivita: Object.values(S.att) }, null, 1)], { type: 'application/json' });
    const tuttiDati = await trova(`name='dati.json' and '${S.sync.folder}' in parents and trashed=false`);
    const datiOk = tuttiDati.find(x => x.id === S.sync.datiId) || tuttiDati[0];
    for (const x of tuttiDati) if (x !== datiOk) S.sync.cestino.push(x.id);
    const did = await caricaFile(datiOk ? { name: 'dati.json' } : { name: 'dati.json', parents: [S.sync.folder] }, dati, datiOk?.id);
    while (S.sync.cestino.length) {
      prg('Tolgo i file vecchi o doppi…');
      const id = S.sync.cestino[0];
      try { await gd(`${API}/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }); } catch (e) { if (e.status !== 404) throw e; }
      S.sync.cestino.shift(); await salvaSync();
    }
    Object.assign(S.sync, { datiId: did, ultimo: Date.now(), sporco: false }); await salvaSync();
    prg(`Fatto: ${Object.keys(S.foto).length} foto e tutti i numeri sono su Drive.`);
    return true;
  } catch (e) {
    console.error(e); prg(''); if (!silenzioso || $('dlgSync').open) mostraErr(spiegaErrore(e)); else mostraBanner(spiegaErrore(e));
    return false;
  } finally { inCorso = false; aggiornaStatoSync(); if ($('dlgSync').open) statoDialog(); if (tab === 'oggi') renderBannerBk(); if (dopoRipristina) { dopoRipristina = false; eseguiRipristino(); } }
}
async function eseguiRipristino() {
  if (inCorso || !tokenOk()) return;
  inCorso = true; mostraErr('');
  try {
    prg('Cerco la cartella su Drive…');
    const root = await cercaCartella(CARTELLA);
    if (!root) { mostraErr(`Su questo account non trovo la cartella “${CARTELLA}” creata dall'app.`); return; }
    const fotoF = await cercaCartella('Foto', root);
    const dj = await trova(`name='dati.json' and '${root}' in parents and trashed=false`);
    if (dj[0]) {
      prg('Leggo i numeri…');
      const j = await (await gd(`${API}/${dj[0].id}?alt=media`)).json();
      for (const g of j.giorni || []) { S.giorni[g.d] = { ...(S.giorni[g.d] || {}), ...g }; await idb.put('giorni', S.giorni[g.d]); }
      for (const a of j.attivita || []) { S.att[a.id] = a; await idb.put('attivita', a); }
      S.set = { ...DEF, ...S.set, ...(j.impostazioni || {}) }; await idb.put('kv', S.set, 'set');
    }
    let n = 0;
    if (fotoF) {
      const files = (await trova(`'${fotoF}' in parents and trashed=false`)).filter(f => f.appProperties?.fisico);
      const mancano = files.filter(f => !S.foto[f.appProperties.fisico]);
      for (const f of mancano) {
        prg(`Scarico le foto: ${++n} di ${mancano.length}`);
        const id = f.appProperties.fisico, [d, posa] = id.split('_');
        const blob = await (await gd(`${API}/${f.id}?alt=media`)).blob();
        const ts = +f.appProperties.ts || Date.parse(f.modifiedTime);
        const rec = { id, d, posa, blob: new Blob([blob], { type: 'image/jpeg' }), ts };
        await idb.put('foto', rec); S.foto[id] = rec; S.sync.files[id] = { fileId: f.id, ts };
      }
      for (const f of files) if (S.foto[f.appProperties.fisico] && !S.sync.files[f.appProperties.fisico]) S.sync.files[f.appProperties.fisico] = { fileId: f.id, ts: -1 };
    }
    Object.assign(S.sync, { folder: root, fotoFolder: fotoF, datiId: dj[0]?.id || null }); await salvaSync();
    prg(`Ripristino fatto: ${n === 1 ? '1 foto scaricata' : n + ' foto scaricate'} e numeri aggiornati.`);
    render();
  } catch (e) { console.error(e); prg(''); mostraErr(spiegaErrore(e).replace('Backup non riuscito', 'Ripristino non riuscito')); }
  finally { inCorso = false; aggiornaStatoSync(); statoDialog(); }
}
function pianificaBackup() { if (DEMO || !tokenOk()) return; clearTimeout(tBackup); tBackup = setTimeout(() => eseguiBackup(true), 20000); }
const quando = t => { const d = new Date(t), g = iso(d); return `${g === today() ? 'oggi' : g === addDays(today(), -1) ? 'ieri' : fmtDY(g)} alle ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function aggiornaStatoSync() {
  const b = $('syncBtn');
  b.classList.toggle('ok', !S.sync.sporco && !!S.sync.ultimo);
  $('syncTxt').textContent = DEMO ? 'Prova' : inCorso ? 'In corso…' : !S.sync.ultimo ? 'Backup' : S.sync.sporco ? 'Da salvare' : 'Salvato';
  if (tab === 'oggi') renderBannerBk();
}
function renderBannerBk() {
  const vecchio = !S.sync.ultimo || Date.now() - S.sync.ultimo > 20 * 3600e3;
  const ha = Object.keys(S.foto).length || Object.keys(S.giorni).length;
  if (DEMO || inCorso || !ha || !S.sync.sporco || !vecchio) { $('bkBanner').hidden = true; return; }
  $('bkBanner').hidden = false;
  $('bkTxt').textContent = S.sync.ultimo ? `Ultimo backup su Drive ${quando(S.sync.ultimo)}.` : 'Non hai ancora fatto il backup su Drive.';
}
function mostraBanner(t) { $('bkBanner').hidden = false; $('bkTxt').textContent = t; }
function statoDialog() {
  const nf = Object.keys(S.foto).length, daCaricare = Object.values(S.foto).filter(f => S.sync.files[f.id]?.ts !== f.ts).length;
  $('syncStat').innerHTML = `Ultimo backup: <b>${S.sync.ultimo ? quando(S.sync.ultimo) : 'mai'}</b><br>Sul telefono: <b>${nf}</b> foto, <b>${Object.keys(S.giorni).length}</b> ${Object.keys(S.giorni).length === 1 ? 'giorno' : 'giorni'} con misure, <b>${Object.keys(S.att).length}</b> ${Object.keys(S.att).length === 1 ? 'allenamento' : 'allenamenti'}${daCaricare ? `<br>Foto da caricare: <b>${daCaricare}</b>` : ''}${S.sync.email ? `<br>Account: <b>${esc(S.sync.email)}</b>` : ''}`;
  $('syncGo').disabled = $('syncRest').disabled = inCorso || DEMO;
}
async function clickBackup() {
  if (DEMO) { mostraErr('In modalità prova il backup è spento.'); return; }
  mostraErr('');
  if (!tokenOk() && !(await accedi('backup'))) return;
  await eseguiBackup(false);
}
$('syncBtn').onclick = () => { prg(''); mostraErr(''); statoDialog(); $('dlgSync').showModal(); };
$('syncClose').onclick = () => $('dlgSync').close();
$('syncGo').onclick = clickBackup;
$('bkBannerBtn').onclick = () => { prg(''); statoDialog(); $('dlgSync').showModal(); clickBackup(); };
$('syncRest').onclick = async () => {
  if (DEMO) return;
  if (!confirm('Ripristinare da Drive? Scarico le foto che mancano su questo telefono e aggiorno i numeri con quelli del backup.')) return;
  if (!tokenOk() && !(await accedi('ripristina'))) return;
  eseguiRipristino();
};
addEventListener('online', () => { if (S.sync.sporco) pianificaBackup(); });

/* ---------- Strava ----------
   Il Garmin si sincronizza già su Strava: da lì prendiamo corse, tennis e il resto.
   Client ID e Secret li inserisce l'utente e restano solo su questo telefono (non vanno nel backup né su GitHub). */
let ST = { clientId: null, secret: null, access: null, refresh: null, exp: 0, atleta: null, ultimo: null, ultimaAtt: null, dal: null, ignora: [], attesa: null };
let stvInCorso = false;
const salvaST = () => idb.put('kv', ST, 'strava');
const stvCollegato = () => !!ST.refresh;
const URL_APP = location.origin + location.pathname;
function tipoDa(act) {
  const t = act.sport_type || act.type || '', n = act.name || '';
  if (/Run$/.test(t)) return 'corsa';
  if (/^Tennis$/i.test(t) || (/tennis/i.test(n) && !/table|ping/i.test(t + n))) return 'tennis';
  return 'altro';
}
async function stvPost(params) {
  const r = await fetch('https://www.strava.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.message || 'errore ' + r.status); e.status = r.status; e.det = JSON.stringify(j.errors || ''); throw e; }
  return j;
}
function stvSalvaToken(j) { Object.assign(ST, { access: j.access_token, refresh: j.refresh_token, exp: j.expires_at }); if (j.athlete) ST.atleta = [j.athlete.firstname, j.athlete.lastname].filter(Boolean).join(' '); }
async function stvToken() {
  if (ST.access && ST.exp * 1000 > Date.now() + 120e3) return ST.access;
  const j = await stvPost({ client_id: ST.clientId, client_secret: ST.secret, grant_type: 'refresh_token', refresh_token: ST.refresh });
  stvSalvaToken(j); await salvaST(); return ST.access;
}
async function stvScambia(code) {
  const j = await stvPost({ client_id: ST.clientId, client_secret: ST.secret, code: code.trim(), grant_type: 'authorization_code' });
  stvSalvaToken(j); ST.attesa = null; await salvaST();
}
function spiegaStrava(e) {
  if (e instanceof TypeError) return 'Sei senza internet: riprovo più tardi.';
  if (/client_id|client_secret|invalid/i.test(e.message + e.det) && e.status === 400) return 'Client ID o Client Secret non giusti: ricontrollali su strava.com/settings/api.';
  if (e.status === 401) return 'Strava non riconosce più il collegamento: scollega e ricollega.';
  if (e.status === 429) return 'Strava dice che abbiamo chiesto troppo: riprovo tra un quarto d\'ora.';
  return 'Strava: ' + e.message;
}
async function syncStrava(manuale) {
  if (DEMO || !stvCollegato() || stvInCorso) return;
  stvInCorso = true; stvPrg(manuale ? 'Scarico gli allenamenti da Strava…' : ''); renderStravaBar();
  let nuovi = 0;
  try {
    const tok = await stvToken();
    const dal = ST.dal || S.set.dataInizio || addDays(today(), -60);
    let after = Math.floor(parse(dal).getTime() / 1000);
    if (ST.ultimaAtt) after = Math.max(after, ST.ultimaAtt - 7 * 86400);
    for (let page = 1; page < 30; page++) {
      const r = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=100&page=${page}`, { headers: { Authorization: 'Bearer ' + tok } });
      if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.message || 'errore ' + r.status); e.status = r.status; throw e; }
      const lista = await r.json();
      for (const act of lista) {
        const sid = String(act.id), id = 's' + sid, d = (act.start_date_local || act.start_date).slice(0, 10);
        if (d < dal || ST.ignora.includes(sid)) continue;
        const vecchio = S.att[id]; if (vecchio?.modificato) continue;
        const tipo = tipoDa(act);
        const sec = tipo === 'corsa' ? (act.moving_time || act.elapsed_time) : (act.elapsed_time || act.moving_time);
        const a = { id, sid, d, tipo, min: Math.max(1, Math.round((sec || 0) / 60)), km: tipo === 'corsa' && act.distance ? Math.round(act.distance / 10) / 100 : null, nota: act.name || '', fc: act.average_heartrate || null, dislivello: act.total_elevation_gain || null, sport: act.sport_type || act.type, fonte: 'strava', ts: Date.parse(act.start_date) || Date.now() };
        if (!vecchio || JSON.stringify({ ...vecchio, ts: 0 }) !== JSON.stringify({ ...a, ts: 0 })) { S.att[id] = a; await idb.put('attivita', a); nuovi++; }
        const t = Math.floor(Date.parse(act.start_date) / 1000); if (!ST.ultimaAtt || t > ST.ultimaAtt) ST.ultimaAtt = t;
      }
      if (lista.length < 100) break;
    }
    ST.ultimo = Date.now(); await salvaST();
    if (nuovi) await sporca();
    stvPrg(manuale ? (nuovi ? `Fatto: ${nuovi === 1 ? '1 allenamento nuovo o aggiornato' : nuovi + ' allenamenti nuovi o aggiornati'}.` : 'Fatto: niente di nuovo su Strava.') : '');
    stvErr('');
  } catch (e) { console.error(e); stvPrg(''); stvErr(spiegaStrava(e)); ST.errore = spiegaStrava(e); }
  finally { stvInCorso = false; if (nuovi || tab === 'oggi') render(); if ($('dlgStrava').open) statoStrava(); }
}
const stvPrg = t => { $('stvPrg').textContent = t; };
function stvErr(t) { $('stvErr').hidden = !t; $('stvErr').textContent = t || ''; if (!t) delete ST.errore; }
function renderStravaBar() {
  const b = $('stravaBar'); if (!b) return;
  if (DEMO) { b.innerHTML = '<span>In prova Strava è spento.</span>'; return; }
  if (!stvCollegato()) { b.innerHTML = '<span>Il Garmin finisce già su Strava: collegalo e gli allenamenti arrivano da soli.</span><button class="btn strava sm" id="stvApri">Collega Strava</button>'; return; }
  b.innerHTML = `<span>${stvInCorso ? 'Sincronizzo con Strava…' : ST.errore ? esc(ST.errore) : `Strava aggiornato ${ST.ultimo ? quando(ST.ultimo) : 'mai'}`}</span><button class="btn ghost sm" id="stvApri">Strava</button>`;
}
function statoStrava() {
  const on = stvCollegato();
  $('stvSetup').hidden = on; $('stvOn').hidden = !on; $('stvOff').hidden = !on && !ST.clientId;
  $('stvGo').textContent = on ? 'Sincronizza ora' : 'Collega Strava';
  $('stvGo').disabled = stvInCorso || DEMO;
  if (!on) { if (document.activeElement !== $('stvId')) $('stvId').value = ST.clientId || ''; if (document.activeElement !== $('stvSecret')) $('stvSecret').value = ST.secret ? '••••••••' + ST.secret.slice(-4) : ''; }
  const n = Object.values(S.att).filter(a => a.fonte === 'strava').length;
  if (on) $('stvStat').innerHTML = `Collegato${ST.atleta ? ` come <b>${esc(ST.atleta)}</b>` : ''}<br>Ultima sincronizzazione: <b>${ST.ultimo ? quando(ST.ultimo) : 'mai'}</b><br>Allenamenti presi da Strava: <b>${n}</b>`;
  if (document.activeElement !== $('stvDal')) $('stvDal').value = ST.dal || S.set.dataInizio || addDays(today(), -60);
}
function apriStrava() { stvPrg(''); stvErr(ST.errore || ''); $('stvCodice').hidden = true; $('stvGo').hidden = false; $('stvIncolla').hidden = false; statoStrava(); $('dlgStrava').showModal(); }
document.addEventListener('click', e => { if (e.target.closest('#stvApri')) apriStrava(); });
$('stvClose').onclick = () => $('dlgStrava').close();
async function leggiCredenziali() {
  const id = $('stvId').value.trim(), sec = $('stvSecret').value.trim();
  if (!/^\d+$/.test(id)) { stvErr('Il Client ID è un numero: copialo da strava.com/settings/api.'); return false; }
  if (!sec.startsWith('••••')) { if (!/^[0-9a-f]{20,}$/i.test(sec)) { stvErr('Il Client Secret è una lunga serie di lettere e numeri: copialo con "Mostra" da strava.com/settings/api.'); return false; } ST.secret = sec; }
  if (!ST.secret) { stvErr('Manca il Client Secret.'); return false; }
  ST.clientId = id; await salvaST(); return true;
}
$('stvGo').onclick = async () => {
  stvErr('');
  if (stvCollegato()) return syncStrava(true);
  if (!(await leggiCredenziali())) return;
  ST.attesa = 'fisico' + Math.random().toString(36).slice(2, 10); await salvaST();
  location.href = `https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(ST.clientId)}&redirect_uri=${encodeURIComponent(URL_APP)}&response_type=code&approval_prompt=auto&scope=activity:read_all&state=${ST.attesa}`;
};
$('stvCodeOk').onclick = async () => {
  stvErr(''); const c = $('stvCode').value.trim(); if (!c) return;
  if (!stvCollegato() && !ST.clientId && !(await leggiCredenziali())) return;
  try { stvPrg('Collego Strava…'); await stvScambia(c); $('stvCode').value = ''; $('stvIncolla').open = false; statoStrava(); await syncStrava(true); }
  catch (e) { stvPrg(''); stvErr(spiegaStrava(e)); }
};
$('stvCopia').onclick = async () => { try { await navigator.clipboard.writeText($('stvCodiceTxt').textContent); $('stvCopia').textContent = 'Copiato ✓'; } catch (e) { } };
$('stvDal').addEventListener('change', async () => { const v = $('stvDal').value; if (!v) return; const prima = ST.dal; ST.dal = v; if (!prima || v < prima) ST.ultimaAtt = null; await salvaST(); });
$('stvOff').onclick = async () => {
  if (!confirm('Scollegare Strava? Gli allenamenti già presi restano. Se lo ricolleghi dovrai autorizzare di nuovo.')) return;
  if (ST.access) fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + ST.access } }).catch(() => {});
  Object.assign(ST, { access: null, refresh: null, exp: 0, atleta: null, ultimo: null, attesa: null }); delete ST.errore; await salvaST(); statoStrava(); renderStravaBar();
};
// Ritorno da Strava con ?code=…&state=fisico…
async function ritornoStrava() {
  const q = new URLSearchParams(location.search), state = q.get('state') || '';
  if (!state.startsWith('fisico')) return;
  history.replaceState(null, '', location.pathname + (DEMO ? '?demo' : ''));
  const code = q.get('code'), err = q.get('error'), scope = q.get('scope') || '';
  apriStrava();
  if (err) { stvErr('Su Strava non hai dato il permesso: tocca di nuovo "Collega Strava" e premi Autorizza.'); return; }
  if (!code) return;
  if (!/activity:read/.test(scope)) { stvErr('Su Strava hai tolto la spunta sulle attività: ricollega lasciandola attiva.'); return; }
  if (!ST.clientId || !ST.secret) { $('stvSetup').hidden = true; $('stvGo').hidden = true; $('stvCodice').hidden = false; $('stvCodiceTxt').textContent = code; $('stvIncolla').hidden = true; return; }
  try { stvPrg('Collego Strava…'); await stvScambia(code); statoStrava(); await syncStrava(true); }
  catch (e) { stvPrg(''); stvErr(spiegaStrava(e)); }
}
function stravaAutomatico() { if (stvCollegato() && (!ST.ultimo || Date.now() - ST.ultimo > 30 * 60e3)) syncStrava(false); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && !DEMO) stravaAutomatico(); });

/* ---------- prova con dati inventati ---------- */
function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
async function sagoma(posa, k, r) {
  const W = 450, H = 600, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#d9d4cc'); gr.addColorStop(1, '#b9b2a6'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(0,0,0,.08)'; x.fillRect(0, H * 0.82, W, H * 0.18);
  const dx = (r() - 0.5) * 10, cx = W / 2 + dx, larg = 1 - k * 0.13, pancia = 1 - k * 0.55;
  x.fillStyle = '#7c5a46'; x.strokeStyle = '#7c5a46'; x.lineCap = 'round';
  x.beginPath(); x.arc(cx, 95, 38, 0, 7); x.fill();
  x.fillRect(cx - 14, 125, 28, 30);
  if (posa === 'fronte') {
    x.beginPath(); x.ellipse(cx, 270, 92 * larg, 125, 0, 0, 7); x.fill();
    x.lineWidth = 30; x.beginPath(); x.moveTo(cx - 88 * larg, 185); x.lineTo(cx - 115 * larg, 340); x.moveTo(cx + 88 * larg, 185); x.lineTo(cx + 115 * larg, 340); x.stroke();
    x.lineWidth = 40; x.beginPath(); x.moveTo(cx - 40, 380); x.lineTo(cx - 48, 560); x.moveTo(cx + 40, 380); x.lineTo(cx + 48, 560); x.stroke();
    x.fillStyle = '#2f3e52'; x.fillRect(cx - 82 * larg, 345, 164 * larg, 60);
  } else {
    x.beginPath(); x.ellipse(cx, 270, 55, 125, 0, 0, 7); x.fill();
    x.beginPath(); x.ellipse(cx + 30 + 22 * pancia, 300, 30 + 30 * pancia, 70, 0, 0, 7); x.fill();
    x.lineWidth = 28; x.beginPath(); x.moveTo(cx, 190); x.lineTo(cx - 6, 345); x.stroke();
    x.lineWidth = 40; x.beginPath(); x.moveTo(cx, 380); x.lineTo(cx, 560); x.stroke();
    x.fillStyle = '#2f3e52'; x.fillRect(cx - 52, 345, 110 + 20 * pancia, 60);
  }
  x.fillStyle = 'rgba(0,0,0,.35)'; x.font = '600 16px sans-serif'; x.fillText('FOTO DI PROVA', 14, H - 16);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.7));
}
async function creaProva() {
  if (await idb.get('kv', 'prova')) return;
  const r = rnd(42), N = 84, start = addDays(today(), -N);
  for (let i = 0; i <= N; i++) {
    const d = addDays(start, i), dow = parse(d).getDay(), k = i / N;
    const g = { d };
    if (r() < 0.85) g.peso = Math.round((91.4 - i * 0.078 + (r() - 0.5) * 1.3 + (dow === 1 ? 0.4 : 0)) * 10) / 10;
    if (dow === 1) g.vita = Math.round((101 - i * 0.075 + (r() - 0.5)) * 10) / 10;
    if (r() < 0.6) g.energia = 2 + Math.floor(r() * 4);
    if (g.peso != null || g.vita != null || g.energia) await idb.put('giorni', g);
    if (r() < 0.8) for (const p of POSE) await idb.put('foto', { id: d + '_' + p.id, d, posa: p.id, blob: await sagoma(p.id, k, r), ts: Date.now() });
    const add = (tipo, min, km, nota) => idb.put('attivita', { id: 'p' + d + tipo, d, tipo, min, km, nota, ts: Date.now(), fonte: 'manuale' });
    if ((dow === 2 || dow === 4) && r() < 0.85) { const min = 30 + Math.round(r() * 25); await add('corsa', min, Math.round(min / (5.9 - k * 0.5) * 10) / 10, ''); }
    if (dow === 0 && r() < 0.6) await add('corsa', 70, 12.5, 'lungo');
    if ((dow === 3 || dow === 6) && r() < 0.8) await add('tennis', dow === 6 ? 90 : 60, null, dow === 6 ? 'partita' : 'allenamento');
    if (dow === 5 && r() < 0.4) await add('altro', 35, null, 'palestra');
  }
  await idb.put('kv', { ...DEF, altezza: 180, nascita: '1990-05-14', sesso: 'm', pesoIniziale: 91.4, dataInizio: start, pesoObiettivo: 82, vitaObiettivo: 90, ritmo: 0.75 }, 'set');
  await idb.put('kv', true, 'prova');
}

/* ---------- avvio ---------- */
(async () => {
  if (DEMO) await creaProva();
  await leggiTutto();
  ST = { ...ST, ...((await idb.get('kv', 'strava')) || {}) };
  render();
  if (!DEMO) {
    await ritornoStrava();
    stravaAutomatico();
    firebase().catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    if (tokenOk() && S.sync.sporco) pianificaBackup();
  }
})();
