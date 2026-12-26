// Foot à la télé — programme TV (programmefoot.com via GitHub) + scores et classements en direct (ESPN).
{
'use strict';

// ---------- Réglages ----------
const LEAGUES = [
  { key: 'ligue-des-champions-uefa', espn: 'uefa.champions', name: 'Ligue des champions', country: 'Europe', bg: '#0b1d5e', fg: '#fff', ab: 'LDC', cup: true },
  { key: 'ligue-1', espn: 'fra.1', name: 'Ligue 1', country: 'France', bg: '#091c3e', fg: '#cdfb48', ab: 'L1' },
  { key: 'premier-league', espn: 'eng.1', name: 'Premier League', country: 'Angleterre', bg: '#3d195b', fg: '#fff', ab: 'PL' },
  { key: 'liga', espn: 'esp.1', name: 'Liga', country: 'Espagne', bg: '#ff4b44', fg: '#fff', ab: 'LL' },
  { key: 'serie-a', espn: 'ita.1', name: 'Serie A', country: 'Italie', bg: '#0a2ea8', fg: '#fff', ab: 'SA' },
  { key: 'bundesliga', espn: 'ger.1', name: 'Bundesliga', country: 'Allemagne', bg: '#d20515', fg: '#fff', ab: 'BL' }
];
const LG = Object.fromEntries(LEAGUES.map(l => [l.key, l]));
const DOMESTIC = LEAGUES.filter(l => !l.cup);
const UCL = 'ligue-des-champions-uefa';
// Compétitions de sélections nationales : affichées en petit, à part
const isNat = m => /nations|amicaux|eliminatoires|qualif|coupe-du-monde|euro-?20|copa-america|coupe-d-afrique/.test(m.comp) && !/u1\d|u2\d|femin|youth/.test(m.comp);
// Coupes où jouent nos équipes de cœur, pour les scores en direct
const CUPS = { 'coupe-de-france': 'fra.coupe_de_france', 'ligue-des-champions-uefa': 'uefa.champions', 'uefa-europa-league': 'uefa.europa',
  'uefa-europa-conference-league': 'uefa.europa.conf', 'coupe-du-roi': 'esp.copa_del_rey', 'supercoupe-despagne': 'esp.super_cup' };
const espnOf = comp => LG[comp]?.espn || CUPS[comp] || null;
// Équipes de cœur : identifiant programmefoot -> infos
const FAV = { 'stade-rennais-fc': { cls: 'ren', label: 'Rennes', espnId: '169' }, 'real-madrid': { cls: 'rm', label: 'Real Madrid', espnId: '86' } };
const FAV_IDS = new Set(Object.values(FAV).map(f => f.espnId));
const favOf = m => FAV[m.hs] || FAV[m.as] || null;

const ESPN = 'https://site.api.espn.com/apis';
const STAND_TTL = 30 * 60e3, BOARD_TTL = 10 * 60e3, LIVE_TTL = 55e3, PROG_TTL = 20 * 60e3;

// ---------- Petits outils ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).toLowerCase();
const pad = n => String(n).padStart(2, '0');
const dayKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const hhmm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
const DOW = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const DOWL = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MON = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const ord = n => n === 1 ? '1er' : n + 'e';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('foottv.' + k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem('foottv.' + k, JSON.stringify(v)); } catch (e) {} }
};
async function getJSON(url) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try { const r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(t); }
}

// ---------- Importance des clubs (pour classer les affiches) ----------
const CLUBS = [
  [10, ['manchester city', 'man city', 'liverpool', 'arsenal', 'real madrid', 'barcelon', 'bayern', 'paris sg', 'paris saint', 'psg']],
  [9, ['chelsea', 'manchester united', 'man united', 'atlético', 'atletico', 'inter', 'milan', 'juventus', 'dortmund', 'marseille']],
  [8, ['tottenham', 'newcastle', 'naples', 'napoli', 'leverkusen', 'lyon', 'monaco']],
  [7, ['aston villa', 'roma', 'atalanta', 'lazio', 'leipzig', 'lille', 'lens', 'rennes']],
  [6, ['athletic', 'betis', 'sociedad', 'villarreal', 'séville', 'sevilla', 'stuttgart', 'francfort', 'frankfurt', 'nice', 'brighton', 'fiorentina', 'bologne', 'bologna']]
];
const NATIONS = [[10, ['france']], [9, ['espagne', 'angleterre', 'argentine', 'brésil', 'bresil', 'allemagne', 'portugal']],
  [8, ['italie', 'pays-bas', 'belgique']], [7, ['croatie', 'maroc', 'uruguay', 'norvège', 'norvege', 'colombie', 'états-unis', 'etats-unis']]];
const natWeight = t => { const n = norm(t); for (const [w, keys] of NATIONS) if (keys.some(k => n === k || n.startsWith(k + ' '))) return w; return 4; };
const natScore = m => natWeight(m.home) + natWeight(m.away) + Math.min(natWeight(m.home), natWeight(m.away));
const weight = t => { const n = norm(t); for (const [w, keys] of CLUBS) if (keys.some(k => n.includes(k))) return w; return 4; };
// La Ligue des champions passe devant à affiche égale
const score = m => { const a = weight(m.home), b = weight(m.away); return a + b + Math.min(a, b) + (m.comp === UCL ? 5 : 0); };
const isHot = m => Math.min(weight(m.home), weight(m.away)) >= 7 || score(m) >= 22;

// ---------- Couleurs des clubs, écussons, chaînes ----------
const hue = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const COLORS = [
 [['arsenal'],'#db0007','#ffffff'],[['manchester united','man united'],'#da291c','#111111'],[['manchester city','man city'],'#6cabdd','#1c2c5b'],
 [['liverpool'],'#c8102e','#00a398'],[['chelsea'],'#034694','#ffffff'],[['tottenham'],'#ffffff','#132257','#132257'],[['newcastle'],'#111111','#ffffff'],
 [['aston villa'],'#670e36','#95bfe5'],[['everton'],'#003399','#ffffff'],[['brighton'],'#0057b8','#ffffff'],[['leeds'],'#ffffff','#1d428a','#1d428a'],
 [['real madrid'],'#ffffff','#d4ad2c','#1a1405'],[['barcelon'],'#a50044','#004d98'],[['atlético','atletico'],'#cb3524','#ffffff'],[['athletic'],'#ee2523','#ffffff'],
 [['betis'],'#00954c','#ffffff'],[['séville','sevilla'],'#ffffff','#d71920','#d71920'],[['valence','valencia'],'#ffffff','#ee3524','#111111'],[['villarreal'],'#ffe667','#005187','#005187'],
 [['celta'],'#8ac3ee','#ffffff','#0b2a4a'],[['sociedad'],'#0067b1','#ffffff'],[['getafe'],'#005999','#ffffff'],
 [['inter'],'#0068a8','#111111'],[['milan'],'#fb090b','#111111'],[['juventus'],'#111111','#ffffff'],[['naples','napoli'],'#12a0d7','#ffffff'],
 [['roma'],'#8e1f2f','#f0bc42'],[['lazio'],'#87d8f7','#ffffff','#0b2a4a'],[['atalanta'],'#1e71b8','#111111'],[['fiorentina'],'#482e92','#ffffff'],[['bologne','bologna'],'#a21c26','#1a2f48'],
 [['torino'],'#8a1e03','#ffffff'],[['genoa'],'#a3191c','#002855'],[['udinese'],'#111111','#ffffff'],
 [['bayern'],'#dc052d','#0066b2'],[['dortmund'],'#fde100','#111111','#111111'],[['leverkusen'],'#e32221','#111111'],[['leipzig'],'#dd0741','#ffffff'],
 [['stuttgart'],'#ffffff','#e32219','#e32219'],[['francfort','frankfurt'],'#e1000f','#111111'],[['fribourg','freiburg'],'#111111','#e30613'],[['union berlin'],'#eb1923','#ffffff'],
 [['hoffenheim'],'#1961b5','#ffffff'],[['schalke'],'#004d9d','#ffffff'],[["m'gladbach",'gladbach'],'#111111','#ffffff'],[['wolfsburg'],'#65b32e','#ffffff'],
 [['paris sg','paris saint','psg'],'#004170','#da291c'],[['marseille'],'#2faee0','#ffffff'],[['lyon','lyonnais'],'#ffffff','#14387f','#14387f'],[['monaco'],'#e7192b','#ffffff'],
 [['lille','losc'],'#e01e13','#20325f'],[['lens'],'#ffd700','#e2001a','#7a0010'],[['rennes'],'#e2001a','#111111'],[['nice'],'#c8102e','#111111'],[['nantes'],'#fcd405','#00833f','#00502a']
];
function colorsOf(t) { const n = norm(t); for (const [k, a, b, f] of COLORS) if (k.some(x => n.includes(x))) return [a, b, f]; const h = hue(t); return [`hsl(${h} 50% 34%)`, `hsl(${(h + 40) % 360} 45% 22%)`]; }
const lightC = c => /^#(f|e)/i.test(c) || ['#87d8f7', '#8ac3ee', '#6cabdd', '#fde100', '#ffe667', '#ffd700', '#fcd405'].includes(c);
const abbr = t => { const w = t.replace(/^(FC|AS|AC|SSC|RC|OGC|LOSC|SL|CF|Olympique( de)?|Borussia|Stade|Sporting)\s+/i, '').replace(/^Real (?!Madrid)/i, '').trim();
  const parts = w.split(/[\s-]+/).filter(x => /^[A-Za-zÀ-ÿ]/.test(x));
  return (parts.length > 1 && !/madrid/i.test(w) ? parts.map(x => x[0]).join('') : w.replace(/[^A-Za-zÀ-ÿ]/g, '').slice(0, 3)).slice(0, 3).toUpperCase(); };
const shield = (t, size) => { const [a, b, f] = colorsOf(t); const fg = f || (lightC(a) ? '#111' : '#fff');
  return `<div class="shield ${size}" style="background:linear-gradient(135deg,${a} 0 52%,${b} 52% 100%);color:${fg}">${size === 'xl' ? `<span>${esc(abbr(t))}</span>` : ''}</div>`; };
function chStyle(name) {
  const n = norm(name);
  if (n.includes('canal')) return 'background:#111;color:#fff';
  if (n.includes('bein')) return 'background:#5b2d8e;color:#fff';
  if (n.includes('dazn')) return 'background:#f2ff00;color:#111';
  if (n.includes('disney')) return 'background:#0b3d91;color:#fff';
  if (n.includes('ligue 1+')) return 'background:#091c3e;color:#cdfb48';
  if (n.includes('amazon') || n.includes('prime')) return 'background:#00a8e1;color:#fff';
  if (n.includes('france')) return 'background:#1d4ed8;color:#fff';
  if (n.includes('m6') || n.includes('w9')) return 'background:#d62b2b;color:#fff';
  if (n.includes('rmc')) return 'background:#e30613;color:#fff';
  if (n.includes('youtube')) return 'background:#ff0000;color:#fff';
  if (n.includes('tf1')) return 'background:#0045a6;color:#fff';
  if (n.includes('équipe') || n.includes('equipe')) return 'background:#e4002b;color:#fff';
  return '';
}
const chName = s => s.replace(/beIN SPORTS/i, 'beIN Sports').replace(/\bMAX (\d+)HD\b/, 'MAX $1').replace(/^CANAL\+/, 'Canal+').replace(/ LIVE /, ' Live ').replace(/ FOOT$/, ' Foot');
const chips = m => m.ch.map(c => `<span class="ch" style="${chStyle(c)}">${esc(chName(c))}</span>`).join('');

// Noms ESPN (anglais) -> noms français affichés
const FR = { 'Internazionale': 'Inter', 'Napoli': 'Naples', 'Barcelona': 'FC Barcelone', 'Sevilla': 'Séville', 'Valencia': 'Valence', 'Athletic Club': 'Athletic Bilbao',
  'Deportivo': 'La Corogne', 'Mallorca': 'Majorque', 'Girona': 'Gérone', 'Bologna': 'Bologne', 'SC Freiburg': 'Fribourg', 'FC Cologne': 'Cologne',
  'Borussia Dortmund': 'Dortmund', 'Borussia Mönchengladbach': "M'gladbach", 'Eintracht Frankfurt': 'Francfort', 'Werder Bremen': 'Werder Brême',
  'Hamburg SV': 'Hambourg', 'Mainz': 'Mayence', '1. FC Union Berlin': 'Union Berlin', 'TSG Hoffenheim': 'Hoffenheim', 'VfB Stuttgart': 'Stuttgart',
  'Bayer Leverkusen': 'Leverkusen', 'Paris Saint-Germain': 'PSG', 'Stade Rennais': 'Rennes', 'Le Havre AC': 'Le Havre', 'AS Monaco': 'Monaco', 'AJ Auxerre': 'Auxerre',
  'Brighton & Hove Albion': 'Brighton', 'Tottenham Hotspur': 'Tottenham', 'AFC Bournemouth': 'Bournemouth', 'Newcastle United': 'Newcastle', 'Leeds United': 'Leeds',
  'Manchester United': 'Man United', 'Manchester City': 'Man City', 'Wolverhampton Wanderers': 'Wolverhampton', 'West Ham United': 'West Ham', 'Racing Santander': 'Santander',
  'Real Betis': 'Betis', 'Málaga': 'Malaga', 'SV Elversberg': 'Elversberg', 'SC Paderborn 07': 'Paderborn', 'FC Augsburg': 'Augsbourg' };
const NOTE_FR = { 'champions league': 'Ligue des champions', 'champions league qualifying': 'Barrages Ligue des champions', 'europa league': 'Ligue Europa',
  'europa league qualifying': 'Barrages Ligue Europa', 'conference league': 'Ligue Conférence', 'conference league qualifying': 'Barrages Ligue Conférence',
  'qualifies for round of 16': 'Huitièmes de finale', 'knockout phase playoffs - seeded': 'Barrages (tête de série)',
  'knockout phase playoffs - unseeded': 'Barrages', 'eliminated': 'Éliminé', 'relegation': 'Relégation', 'relegation playoff': 'Barrage de relégation', 'relegation play-off': 'Barrage de relégation', 'promotion': 'Promotion' };
const noteFr = d => NOTE_FR[norm(d || '')] || d || '';

// ---------- Rapprocher un match programmefoot (français) et un match ESPN (anglais) ----------
const ALIAS = [[/\binter milan\b/g, 'internazionale'], [/\binter\b/g, 'internazionale'], [/\bac milan\b/g, 'milan'], [/\bparis sg\b/g, 'paris saint germain'], [/\bpsg\b/g, 'paris saint germain'],
  [/\bnaples\b/g, 'napoli'], [/\bbologne\b/g, 'bologna'], [/\bcorogne\b/g, 'coruna deportivo'], [/\bvalence\b/g, 'valencia'], [/\bseville\b/g, 'sevilla'],
  [/\bbarcelone\b/g, 'barcelona'], [/\bbilbao\b/g, 'athletic'], [/\bmajorque\b/g, 'mallorca'], [/\bgerone\b/g, 'girona'], [/\brome\b/g, 'roma'], [/\bturin\b/g, 'torino'],
  [/\bvenise\b/g, 'venezia'], [/\bbergame\b/g, 'atalanta'], [/\bgenes\b/g, 'genoa'], [/\bparme\b/g, 'parma'], [/\bcome\b/g, 'como'], [/\bverone\b/g, 'verona'], [/\bpise\b/g, 'pisa'],
  [/\bfribourg\b/g, 'freiburg'], [/\bmayence\b/g, 'mainz'], [/\bbreme\b/g, 'bremen'], [/\bhambourg\b/g, 'hamburg'], [/\bm gladbach\b/g, 'monchengladbach'], [/\bgladbach\b/g, 'monchengladbach'],
  [/\bfrancfort\b/g, 'frankfurt'], [/\baugsbourg\b/g, 'augsburg'], [/\blyonnais\b/g, 'lyon'], [/\bol\b/g, 'lyon'], [/\bom\b/g, 'marseille'], [/\brennais\b/g, 'rennes'],
  [/\bestac\b/g, 'troyes'], [/\blosc\b/g, 'lille'], [/\bbrestois\b/g, 'brest'], [/\bman united\b/g, 'manchester united'], [/\bman city\b/g, 'manchester city'], [/\bspurs\b/g, 'tottenham']];
const STOP = new Set(['fc', 'cf', 'afc', 'ac', 'as', 'ssc', 'sc', 'rc', 'cd', 'ud', 'sd', 'ca', 'club', 'de', 'la', 'le', 'les', 'del', 'calcio', 'stade', 'olympique', 'tsg', 'vfb', 'vfl',
  'sv', 'rb', 'borussia', 'us', 'hove', 'albion', 'balompie', 'real club', 'fbc', 'acf', 'cfc', 'hotspur', 'wanderers', 'sco', 'aj', 'ogc', 'hac', 'racing club', 'and']);
function toks(...names) {
  const out = new Set();
  for (const n of names) {
    let s = ' ' + String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    for (const [re, rep] of ALIAS) s = s.replace(re, rep);
    for (const t of s.split(' ')) if (t.length > 1 && !STOP.has(t) && !/^\d+$/.test(t)) out.add(t);
  }
  return out;
}
const sim = (a, b) => { let n = 0; for (const t of a) if (b.has(t)) n++; return n / Math.max(1, Math.min(a.size, b.size)) - (n ? 0 : 1) + n * 0.01; };

// ---------- Données ----------
let prog = store.get('prog');        // { updated, matches: [...] }
const stand = store.get('stand') || {};   // espn -> { at, rows }
const boards = store.get('boards') || {}; // 'espn|YYYYMMDD' -> { at, events }
const errs = {};

async function loadProg(force) {
  if (!force && prog && Date.now() - (prog.got || 0) < PROG_TTL) return;
  try { const d = await getJSON('data/programme.json?v=' + Math.floor(Date.now() / 60e3)); d.got = Date.now(); prog = d; store.set('prog', d); }
  catch (e) { errs.prog = true; }
}
let fights = store.get('fights');
async function loadFights(force) {
  if (!force && fights && Date.now() - (fights.got || 0) < PROG_TTL) return;
  try { const d = await getJSON('data/combats.json?v=' + Math.floor(Date.now() / 60e3)); d.got = Date.now(); fights = d; store.set('fights', d); }
  catch (e) { errs.fights = true; }
}
function parseStand(j) {
  const ents = (j.children?.[0]?.standings?.entries) || j.standings?.entries || [];
  const val = (e, n) => e.stats.find(s => s.name === n)?.value ?? 0;
  return ents.map(e => ({ id: String(e.team.id), name: e.team.displayName, short: e.team.shortDisplayName, gp: val(e, 'gamesPlayed'), w: val(e, 'wins'), d: val(e, 'ties'),
    l: val(e, 'losses'), gf: val(e, 'pointsFor'), ga: val(e, 'pointsAgainst'), pts: val(e, 'points'), note: e.note ? { c: e.note.color, d: e.note.description } : null }));
}
async function loadStand(espn, force) {
  const s = stand[espn];
  if (!force && s && Date.now() - s.at < STAND_TTL) return;
  try { stand[espn] = { at: Date.now(), rows: parseStand(await getJSON(`${ESPN}/v2/sports/soccer/${espn}/standings`)) }; store.set('stand', stand); }
  catch (e) { errs.espn = true; }
}
function parseBoard(j) {
  return (j.events || []).map(e => {
    const c = e.competitions?.[0] || {}, st = e.status?.type || {};
    const side = ha => { const t = (c.competitors || []).find(x => x.homeAway === ha) || {};
      return { id: String(t.team?.id || ''), name: t.team?.displayName || '', short: t.team?.shortDisplayName || '', score: t.score != null && t.score !== '' ? +t.score : null,
        rec: (t.records || [])[0]?.summary || '' }; };
    return { id: e.id, ts: Date.parse(e.date), state: st.state, detail: st.shortDetail || '', clock: e.status?.displayClock || '', home: side('home'), away: side('away') };
  });
}
const yyyymmdd = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
const boardKey = (espn, day) => espn + '|' + day.replace(/-/g, '');
function boardLive(b) { const now = Date.now(); return b && b.events.some(e => e.state === 'in' || (e.state === 'pre' && e.ts < now + 5 * 60e3 && e.ts > now - 3 * 3600e3)); }
async function loadBoard(espn, day, force) {
  const k = boardKey(espn, day), b = boards[k];
  const ttl = boardLive(b) ? LIVE_TTL : day < dayKey(new Date()) ? 12 * 3600e3 : BOARD_TTL;
  if (!force && b && Date.now() - b.at < ttl) return;
  try { boards[k] = { at: Date.now(), events: parseBoard(await getJSON(`${ESPN}/site/v2/sports/soccer/${espn}/scoreboard?dates=${day.replace(/-/g, '')}`)) };
    for (const key of Object.keys(boards)) if (Date.now() - boards[key].at > 3 * 86400e3) delete boards[key];
    store.set('boards', boards); }
  catch (e) { errs.espn = true; }
}

// Match programme -> événement ESPN
const linkCache = new Map();
function espnEvent(m) {
  const espn = espnOf(m.comp); if (!espn) return null;
  const b = boards[boardKey(espn, dayKey(new Date(m.ts * 1000)))]; if (!b) return null;
  const A = toks(m.home, m.hs.replace(/-/g, ' ')), B = toks(m.away, m.as.replace(/-/g, ' '));
  let best = null, bs = -1;
  for (const e of b.events) {
    if (Math.abs(e.ts - m.ts * 1000) > 100 * 60e3) continue;
    const s = sim(A, toks(e.home.name, e.home.short)) + sim(B, toks(e.away.name, e.away.short));
    if (s > bs) { bs = s; best = e; }
  }
  return bs > 0 ? best : null;
}

// Classement en direct : classement ESPN + résultats provisoires des matchs en cours
const recN = r => (r.match(/\d+/g) || []).reduce((a, b) => a + +b, 0);
function liveTable(espn) {
  const s = stand[espn]; if (!s) return null;
  const rows = s.rows.map((r, i) => ({ ...r, base: i + 1, live: null }));
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  const today = boards[boardKey(espn, dayKey(new Date()))];
  for (const e of today?.events || []) {
    if (e.state !== 'in' && e.state !== 'post') continue;
    const h = byId[e.home.id], a = byId[e.away.id];
    if (!h || !a || e.home.score == null || e.away.score == null) continue;
    // Déjà compté par ESPN ? (le classement est mis à jour peu après la fin du match)
    const hn = recN(e.home.rec);
    if (e.state === 'post' ? h.gp >= hn : h.gp > hn) continue;
    const hs = e.home.score, as = e.away.score;
    for (const [t, f, c] of [[h, hs, as], [a, as, hs]]) {
      t.gp++; t.gf += f; t.ga += c; if (f > c) { t.w++; t.pts += 3; } else if (f === c) { t.d++; t.pts++; } else t.l++;
      t.live = e.state === 'in' ? { f, c, clock: clockOf(e) } : null;
    }
  }
  rows.sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || x.base - y.base);
  rows.forEach((r, i) => { r.rank = i + 1; r.delta = r.base - r.rank; });
  return rows;
}
const tables = {};
function rankOf(teamId, espnHint) {
  if (!teamId) return null;
  const order = [espnHint, ...DOMESTIC.map(l => l.espn)];
  for (const e of order) { const t = tables[e]; const r = t?.find(x => x.id === teamId); if (r) return { ...r, lg: e }; }
  return null;
}
function byName(name, slug, espn) {
  const A = toks(name, slug.replace(/-/g, ' ')); let best = null, bs = 0.6;
  for (const r of tables[espn] || []) { const x = sim(A, toks(r.name, r.short, FR[r.name])); if (x > bs) { bs = x; best = r; } }
  return best ? { ...best, lg: espn } : null;
}
function clockOf(e) { if (/HT|half/i.test(e.detail)) return 'MT'; return e.clock && e.clock !== "0'" ? e.clock : 'en cours'; }

// État affiché d'un match : programme + ESPN
function view(m) {
  const e = espnEvent(m);
  const v = { ...m, e, fav: favOf(m), lg: LG[m.comp] || null };
  if (e && e.home.score != null && e.state !== 'pre') { v.sc = [e.home.score, e.away.score]; v.st = e.state === 'in' ? 'live' : 'over'; v.clock = e.state === 'in' ? clockOf(e) : ''; }
  else if (e && e.state === 'pre') { v.st = ''; v.sc = null; }
  const espn = espnOf(m.comp);
  v.rh = e ? rankOf(e.home.id, espn) : null;
  v.ra = e ? rankOf(e.away.id, espn) : null;
  if (!e && v.fav) { const f = v.fav, r = rankOf(f.espnId); if (FAV[m.hs]) v.rh = r; else v.ra = r; }
  // Pas encore de match ESPN (jour lointain) : on retrouve l'équipe par son nom
  if (LG[m.comp] && tables[espn]) { if (!v.rh) v.rh = byName(m.home, m.hs, espn); if (!v.ra) v.ra = byName(m.away, m.as, espn); }
  return v;
}

// ---------- Rendu ----------
const rkPill = (r, withLg) => {
  if (!r) return '';
  const d = r.delta ? `<span class="${r.delta > 0 ? 'up' : 'down'}">${r.delta > 0 ? '▲' : '▼'}${Math.abs(r.delta)}</span>` : '';
  const SHORT = { 'uefa.champions': 'LDC', 'fra.1': 'L1', 'eng.1': 'PL', 'esp.1': 'Liga', 'ita.1': 'Serie A', 'ger.1': 'Bundesliga' };
  const lgn = withLg ? ' · ' + (SHORT[r.lg] || '') : '';
  return `<span class="rk" title="Place au classement"><b>${ord(r.rank)}</b>${esc(lgn)}${d}</span>`;
};
const liveTag = '<span class="tag live"><span class="dot"></span>En direct</span>';
const lgChip = v => { const l = v.lg; return `<span class="lg"><i style="background:${l ? l.bg : '#8a958d'}"></i>${esc(l ? l.name : v.cn)}</span>`; };
const timeOf = m => hhmm(new Date(m.ts * 1000));

function card(v) {
  const done = v.sc && v.st !== 'live', [h, a] = v.sc || [];
  const tags = [v.fav ? `<span class="tag ${v.fav.cls}">${esc(v.fav.label)}</span>` : '', isHot(v) ? '<span class="tag hot">Grosse affiche</span>' : ''].join('');
  const row = (t, g, r, lose) => `<div class="row${lose ? ' lose' : ''}">${shield(t, 'sm')}<span class="nm">${esc(t)}</span>${rkPill(r)}${v.sc ? `<span class="g">${g}</span>` : ''}</div>`;
  const sub = v.st === 'live' ? `<small class="clock">${esc(v.clock || 'en cours')}</small>` : done ? '<small>Terminé</small>' : '';
  return `<article class="m${v.fav ? ' ' + v.fav.cls : ''}">
    <div class="t">${esc(timeOf(v))}${sub}</div>
    <div class="side">${row(v.home, h, v.rh, done && h < a)}${row(v.away, a, v.ra, done && a < h)}</div>
    <div class="info">${v.st === 'live' ? liveTag : ''}${tags}${chips(v)}${lgChip(v)}</div>
  </article>`;
}
function updLine() {
  const p = prog?.updated ? new Date(prog.updated) : null;
  const bits = [];
  if (p) bits.push('Programme de ' + hhmm(p) + (dayKey(p) !== dayKey(new Date()) ? ' le ' + p.toLocaleDateString('fr-FR') : ''));
  if (errs.espn) bits.push('scores indisponibles');
  return bits.join(' · ') || 'Chargement…';
}
const refreshBtn = `<button id="refresh" type="button" aria-label="Actualiser"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg><span>Actualiser</span></button>`;

// Liste des matchs gardés : 5 grands championnats + équipes de cœur
const kept = () => (prog?.matches || []).filter(m => LG[m.comp] || favOf(m) || isNat(m));

let sel = dayKey(new Date());
function renderMatches() {
  const today = dayKey(new Date());
  const all = kept().filter(m => dayKey(new Date(m.ts * 1000)) >= today);
  const lastDay = all.reduce((a, m) => { const d = dayKey(new Date(m.ts * 1000)); return d > a ? d : a; }, today);
  const days = [];
  // 7 jours d'affilée, puis seulement les jours où il y a des matchs (LDC, trêve…)
  const withM = new Set(all.map(m => dayKey(new Date(m.ts * 1000))));
  for (let d = parseDay(today), i = 0; (dayKey(d) <= lastDay || days.length < 3) && days.length < 40; d.setDate(d.getDate() + 1), i++) if (i < 7 || withM.has(dayKey(d))) days.push(dayKey(d));
  if (!days.includes(sel)) sel = today;
  const dt = parseDay(sel), dayLabel = `${DOW[dt.getDay()]} ${dt.getDate()} ${MON[dt.getMonth()]}`;
  const done = v => !!v.sc && v.st !== 'live';
  const dayAll = all.filter(m => dayKey(new Date(m.ts * 1000)) === sel).map(view);
  const list = dayAll.filter(v => !isNat(v)).sort((a, b) => done(a) - done(b) || score(b) - score(a) || a.ts - b.ts);
  const nats = dayAll.filter(v => isNat(v)).sort((a, b) => done(a) - done(b) || natScore(b) - natScore(a) || a.ts - b.ts);
  // Jour de trêve : la plus belle affiche de sélections passe en grand
  if (!list.length && nats.length) list.push(nats.shift());
  const top = list[0];
  let hero;
  if (!top) hero = `<div class="empty"><div class="lbl" style="justify-content:center">${esc(dayLabel)}</div><div class="cond">Relâche ce jour-là</div><p style="margin:6px 0 0;opacity:.85">Aucun gros match à la télé.</p></div>`;
  else hero = `<div class="lbl">L'affiche du ${esc(dayLabel)}${isHot(top) ? ' <span class="tag hot">Grosse affiche</span>' : ''}</div>
    <div class="teams"><div>${shield(top.home, 'xl')}<div class="tn">${esc(top.home)}</div>${rkPill(top.rh, true)}</div>
    <div class="board">${top.sc ? top.sc.join(' - ') : esc(timeOf(top))}${top.sc ? `<small>${top.st === 'live' ? esc(top.clock || 'en cours') : 'terminé'}</small>` : ''}</div>
    <div>${shield(top.away, 'xl')}<div class="tn">${esc(top.away)}</div>${rkPill(top.ra, true)}</div></div>
    <div class="meta">${top.st === 'live' ? liveTag : ''}${top.sc ? `<span>${esc(timeOf(top))}</span>` : ''}${chips(top)}<span style="opacity:.9">${esc(top.lg?.name || top.cn)}</span></div>`;
  $('head').innerHTML = `<div class="bar"><div style="flex:1"><h1>Foot à la télé</h1><div class="sub">Ligue des champions, 5 grands championnats et tes équipes de cœur</div><div class="upd">${esc(updLine())}</div></div>${refreshBtn}</div>
    <nav class="days" id="days" role="tablist" aria-label="Jours">${days.map((d, i) => { const x = parseDay(d); const n = all.filter(m => dayKey(new Date(m.ts * 1000)) === d).length;
      const lab = i === 0 ? "Aujourd'hui" : i === 1 ? 'Demain' : DOW[x.getDay()] + ' ' + x.getDate();
      return `<button class="day" role="tab" type="button" data-d="${d}" aria-selected="${d === sel}"><b>${lab}</b><span>${n ? n + ' match' + (n > 1 ? 's' : '') : '—'}</span></button>`; }).join('')}</nav>
    <section class="hero">${hero}</section>`;
  const rest = list.slice(1), mine = rest.filter(v => v.fav), others = rest.filter(v => !v.fav);
  $('main').innerHTML = (mine.length ? `<h2>Équipe de cœur</h2><div class="list">${mine.map(card).join('')}</div>` : '')
    + (others.length ? `<h2>Les autres matchs <small>de la plus grosse affiche à la plus petite, terminés en bas</small></h2><div class="list">${others.map(card).join('')}</div>` : '')
    + (nats.length ? `<details class="nats"${nats.some(v => /^france$/i.test(v.home) || /^france$/i.test(v.away)) ? ' open' : ''}><summary>Sélections nationales <span>${nats.length} match${nats.length > 1 ? 's' : ''}</span></summary>
      <ul>${nats.map(v => `<li${/^france$/i.test(v.home) || /^france$/i.test(v.away) ? ' class="fr"' : ''}><time>${esc(timeOf(v))}</time><span class="nt">${esc(v.home)} <b>${v.sc ? v.sc.join('-') : '-'}</b> ${esc(v.away)}</span><span class="nc">${chips(v)}</span></li>`).join('')}</ul></details>` : '');
  document.querySelector(`.day[data-d="${sel}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function favLine(l) {
  const t = tables[l.espn]; if (!t) return 'Classement en chargement…';
  const lead = t[0], favs = t.filter(r => FAV_IDS.has(r.id));
  return 'Leader : ' + (FR[lead.name] || lead.name) + favs.map(r => ` · ${FR[r.name] || r.name} ${ord(r.rank)}`).join('');
}
function renderLeagues() {
  $('head').innerHTML = `<div class="bar"><div style="flex:1"><h1>Championnats</h1><div class="sub">Classements en direct et matchs à venir</div></div>${refreshBtn}</div>
    <div class="lgs">${LEAGUES.map(l => `<button class="lgcard" type="button" data-go="#${l.key}"><div class="ic" style="background:${l.bg};color:${l.fg}">${l.ab}</div>
      <div><b>${esc(l.name)}</b><span>${esc(favLine(l))}</span></div><i aria-hidden="true">›</i></button>`).join('')}</div>`;
  $('main').innerHTML = '';
}

// ---------- Combats ----------
const hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', 'h');
const dayLabel = t => {
  const d = new Date(t), k = dayKey(d), today = dayKey(new Date()), tom = dayKey(new Date(Date.now() + 864e5));
  if (k === today) return "Ce soir";
  if (k === tom) return 'Demain';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
};
function renderFights() {
  $('head').innerHTML = `<div class="bar"><div style="flex:1"><h1>Combats</h1><div class="sub">Les grosses soirées MMA &amp; boxe · heure française</div></div>${refreshBtn}</div>`;
  const list = (fights?.combats || []).filter(f => Date.parse(f.principal || f.debut) > Date.now() - 4 * 3600e3);
  if (!fights) { $('main').innerHTML = `<p class="empty">${errs.fights ? 'Impossible de charger les combats.' : 'Chargement…'}</p>`; return; }
  if (!list.length) { $('main').innerHTML = '<p class="empty">Aucune grosse soirée de prévue pour l’instant.</p>'; return; }
  $('main').innerHTML = `<div class="fights">${list.map(f => {
    const now = Date.now(), start = Date.parse(f.debut), main = f.principal ? Date.parse(f.principal) : null;
    const live = now >= start && now < (main || start) + 3 * 3600e3;
    return `<article class="fight${live ? ' on' : ''}">
      <div class="fhead"><span class="fsport ${f.sport === 'Boxe' ? 'bx' : 'mma'}">${esc(f.org || f.sport)}</span><span class="fwhen">${live ? '<i class="dot"></i>En cours' : esc(dayLabel(start))}</span></div>
      ${f.a && f.b ? `<div class="fvs"><b>${esc(f.a)}</b><em>vs</em><b>${esc(f.b)}</b></div>` : ''}
      <div class="fname">${esc(f.sport === 'Boxe' ? f.lieu || '' : f.titre)}</div>
      <div class="ftimes"><div><span>Début de la soirée</span><b>${hm(start)}</b></div>${main ? `<div><span>Combat principal</span><b>vers ${hm(main)}</b></div>` : `<div><span>Combat principal</span><b>vers ${hm(start + 3 * 3600e3)}</b></div>`}</div>
      <div class="chs">${(f.chaines || []).map(c => `<span class="ch" style="${chStyle(c)}">${esc(c)}</span>`).join('')}</div>
      ${f.note ? `<p class="fnote">${esc(f.note)}</p>` : ''}
    </article>`;
  }).join('')}</div>`;
}

let seg = 'table';
function renderLeague(l) {
  const t = tables[l.espn];
  const live = (boards[boardKey(l.espn, dayKey(new Date()))]?.events || []).filter(e => e.state === 'in').length;
  $('head').innerHTML = `<div class="bar" style="margin-top:2px"><button class="back" type="button" data-go="#championnats"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>Championnats</button><span style="flex:1"></span>${refreshBtn}</div>
    <div class="lghead"><div class="ic" style="background:${l.bg};color:${l.fg}">${l.ab}</div><div><h1>${esc(l.name)}</h1><div class="sub">${esc(l.country)}${live ? ` · ${live} match${live > 1 ? 's' : ''} en cours` : ''}</div></div></div>
    <div class="seg" role="group" aria-label="Affichage"><button type="button" data-seg="table" aria-pressed="${seg === 'table'}">Classement</button><button type="button" data-seg="games" aria-pressed="${seg === 'games'}">Matchs</button></div>`;
  if (seg === 'table') {
    if (!t) { $('main').innerHTML = `<p class="note" style="margin-top:20px">${errs.espn ? 'Classement indisponible pour le moment.' : 'Chargement du classement…'}</p>`; return; }
    const notes = [...new Map(t.filter(r => r.note).map(r => [r.note.d, r.note.c])).entries()];
    $('main').innerHTML = (live ? `<div class="livebar" style="margin-top:18px"><span class="dot"></span>Classement en direct, avec les scores des matchs en cours</div>` : '<div style="height:18px"></div>')
      + `<table class="st"><thead><tr><th class="pos">#</th><th>Équipe</th><th>J</th><th>Diff.</th><th>Pts</th></tr></thead><tbody>${t.map(r => {
        const fav = FAV_IDS.has(r.id), cls = fav ? (r.id === '86' ? 'fav rm' : 'fav') : '', nm = FR[r.name] || r.name;
        const d = r.delta ? `<span class="dl ${r.delta > 0 ? 'up' : 'down'}">${r.delta > 0 ? '▲' : '▼'}${Math.abs(r.delta)}</span>` : '';
        const gd = r.gf - r.ga;
        return `<tr class="${cls}"><td class="pos"><span style="${r.note ? `background:${esc(r.note.c)};color:#0c1710` : ''}">${r.rank}</span></td>
          <td class="tm"><div class="tmw">${shield(nm, 'sm')}<span class="nm">${esc(nm)}</span>${d}</div>${r.live ? `<span class="lv">● ${r.live.f}-${r.live.c} · ${esc(r.live.clock)}</span>` : ''}</td>
          <td>${r.gp}</td><td>${gd > 0 ? '+' : ''}${gd}</td><td class="pts">${r.pts}</td></tr>`; }).join('')}</tbody></table>`
      + (notes.length ? `<div class="legend">${notes.map(([d, c]) => `<span><i style="background:${esc(c)}"></i>${esc(noteFr(d))}</span>`).join('')}</div>` : '');
  } else {
    const today = dayKey(new Date());
    const ms = (prog?.matches || []).filter(m => m.comp === l.key && dayKey(new Date(m.ts * 1000)) >= today).map(view);
    if (!ms.length) { $('main').innerHTML = '<p class="note" style="margin-top:20px">Aucun match annoncé à la télé pour le moment.</p>'; return; }
    const byDay = new Map();
    for (const v of ms) { const d = dayKey(new Date(v.ts * 1000)); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(v); }
    $('main').innerHTML = [...byDay].map(([d, vs]) => { const x = parseDay(d);
      const lab = d === today ? "Aujourd'hui" : `${DOWL[x.getDay()]} ${x.getDate()} ${MON[x.getMonth()]}`;
      return `<div class="dayh">${esc(lab[0].toUpperCase() + lab.slice(1))}</div><div class="list">${vs.sort((a, b) => a.ts - b.ts || score(b) - score(a)).map(card).join('')}</div>`; }).join('');
  }
}

// ---------- Navigation ----------
const route = () => { const h = location.hash.slice(1); if (LG[h]) return { name: 'league', l: LG[h] }; if (h === 'championnats') return { name: 'leagues' }; if (h === 'combats') return { name: 'fights' }; return { name: 'matchs' }; };
function render() {
  for (const l of LEAGUES) tables[l.espn] = liveTable(l.espn);
  const r = route();
  $('tab-matchs').setAttribute('aria-current', r.name === 'matchs' ? 'page' : 'false');
  $('tab-lg').setAttribute('aria-current', r.name === 'leagues' || r.name === 'league' ? 'page' : 'false');
  $('tab-mma').setAttribute('aria-current', r.name === 'fights' ? 'page' : 'false');
  if (r.name === 'fights') renderFights(); else if (r.name === 'league') renderLeague(r.l); else if (r.name === 'leagues') renderLeagues(); else renderMatches();
}

// Ce qu'il faut charger pour l'écran affiché
function needed() {
  const r = route(), today = dayKey(new Date()), out = new Set();
  if (r.name === 'matchs') for (const m of kept()) { const d = dayKey(new Date(m.ts * 1000)); const e = espnOf(m.comp); if (d === sel && e) out.add(boardKey(e, d)); }
  if (r.name === 'league') { out.add(boardKey(r.l.espn, today)); if (seg === 'games') for (const m of prog?.matches || []) if (m.comp === r.l.key) { const d = dayKey(new Date(m.ts * 1000)); if (d >= today) out.add(boardKey(r.l.espn, d)); } }
  // Matchs du jour des 5 championnats, pour le classement en direct
  for (const m of prog?.matches || []) if (LG[m.comp] && dayKey(new Date(m.ts * 1000)) === today) out.add(boardKey(LG[m.comp].espn, today));
  return [...out].slice(0, 14);
}
let busy = false;
async function refresh(force) {
  if (busy) return; busy = true;
  const btn = $('refresh'); if (btn) btn.disabled = true;
  try {
    errs.espn = false;
    await Promise.all([loadProg(force), loadFights(force)]);
    render();
    if (route().name === 'fights') return;
    await Promise.all([...LEAGUES.map(l => loadStand(l.espn, force)), ...needed().map(k => { const [e, d] = k.split('|'); return loadBoard(e, d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6), force); })]);
  } finally { busy = false; render(); }
}

document.addEventListener('click', e => {
  const go = e.target.closest('[data-go]'); if (go) { location.hash = go.dataset.go; return; }
  const d = e.target.closest('.day'); if (d) { sel = d.dataset.d; render(); refresh(false); return; }
  const s = e.target.closest('[data-seg]'); if (s) { seg = s.dataset.seg; render(); refresh(false); return; }
  if (e.target.closest('#refresh')) refresh(true);
});
document.addEventListener('keydown', e => {
  if (!e.target.closest?.('.days')) return;
  const bs = [...document.querySelectorAll('.day')], i = bs.findIndex(b => b.dataset.d === sel);
  const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
  if (j >= 0 && j < bs.length) { sel = bs[j].dataset.d; render(); document.querySelector(`.day[data-d="${sel}"]`).focus(); refresh(false); }
});
addEventListener('hashchange', () => { scrollTo(0, 0); if (!LG[location.hash.slice(1)]) seg = 'table'; render(); refresh(false); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(false); });

render();
refresh(false);
// Toutes les 30 s on regarde s'il faut recharger : ~1 min pendant les matchs, sinon 10 min
setInterval(() => { if (!document.hidden) refresh(false); }, 30e3);
}
