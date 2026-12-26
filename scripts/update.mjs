// Récupère le programme TV sur programmefoot.com et écrit data/programme.json.
// Lancé chaque heure par GitHub Actions (voir .github/workflows/update.yml).
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const BASE = 'https://www.programmefoot.com';
const PAGES = [
  '/',
  '/competition/angleterre/premier-league',
  '/competition/espagne/liga',
  '/competition/italie/serie-a',
  '/competition/allemagne/bundesliga',
  '/competition/france/ligue-1',
  '/competition/europe/ligue-des-champions-uefa',
  // Sélections nationales (trêves internationales)
  '/equipe/france',
  '/competition/europe/uefa-nations-league',
  '/competition/international/matchs-amicaux',
  '/equipe/stade-rennais-fc',
  '/equipe/real-madrid'
];

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const text = s => s.replace(/<[^>]*>/g, '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m)).trim();
const attr = (s, name) => { const m = s.match(new RegExp(name + '="([^"]*)"')); return m ? text(m[1]) : ''; };

function parse(html, names) {
  for (const m of html.matchAll(/<article class="card comp-card" data-comp="([^"]+)">[\s\S]*?<h3>([\s\S]*?)<\/h3>/g)) names[m[1]] = text(m[2]);
  const out = [];
  for (const m of html.matchAll(/<li class="m( [^"]*)?"([^>]*)>([\s\S]*?)<\/li>/g)) {
    const cls = m[1] || '', head = m[2], body = m[3];
    const ts = +attr(head, 'data-ts');
    const link = body.match(/<a class="m-teams m-link" href="([^"]+)"/);
    const teams = [...body.matchAll(/<span class="n-l">([\s\S]*?)<\/span>/g)].map(x => text(x[1]));
    if (!ts || !link || teams.length < 2) continue;
    const sc = [...body.matchAll(/<b class="t-sc">(\d+)<\/b>/g)].map(x => +x[1]);
    const ch = body.match(/<a class="m-ch"[^>]*title="([^"]*)"/);
    const slugs = attr(head, 'data-teams').split(' ');
    out.push({
      id: link[1], ts, comp: attr(head, 'data-comp'),
      home: teams[0], away: teams[1], hs: slugs[0] || '', as: slugs[1] || '',
      ch: ch ? text(ch[1]).split(/,\s*/).filter(Boolean) : [],
      sc: sc.length === 2 ? sc : null,
      st: /is-live/.test(cls) ? 'live' : /is-over/.test(cls) ? 'over' : ''
    });
  }
  return out;
}

// Ajoute les autres compétitions de sélections que le site propose (éliminatoires Euro / Coupe du monde…)
try {
  const idx = await (await fetch(BASE + '/competition/', { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; foot-tv-perso/1.0)' } })).text();
  for (const [, h] of idx.matchAll(/href="(\/competition\/[a-z-]+\/[a-z0-9-]+)"/g))
    if (/international|nations|monde|eliminatoires|qualif|euro-?20|coupe-d-europe|can-|copa-america/.test(h) && !/u1\d|u2\d|femin|youth|club/.test(h) && !PAGES.includes(h)) PAGES.push(h);
} catch (e) { console.error('Index des compétitions illisible', e.message); }

const names = {}, all = new Map();
let ok = 0;
for (const p of PAGES) {
  try {
    const r = await fetch(BASE + p, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; foot-tv-perso/1.0)', 'Accept-Language': 'fr-FR' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    for (const m of parse(await r.text(), names)) if (!all.has(m.id) || (m.sc && !all.get(m.id).sc)) all.set(m.id, m);
    ok++;
  } catch (e) { console.error('Échec', p, e.message); }
  await new Promise(r => setTimeout(r, 800));
}
if (!ok) { console.error('Aucune page lue, on garde les anciennes données.'); process.exit(1); }

const now = Date.now() / 1000;
const matches = [...all.values()].filter(m => m.ts > now - 3 * 86400).sort((a, b) => a.ts - b.ts)
  .map(m => ({ ...m, cn: names[m.comp] || m.comp }));
// ---------- Combats : UFC et PFL (ESPN) + liste manuelle ----------
async function combats() {
  const out = [];
  for (const [lg, org] of [['ufc', 'UFC'], ['pfl', 'PFL']]) {
    try {
      const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/mma/${lg}/scoreboard`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      for (const c of j.leagues?.[0]?.calendar || []) {
        const label = c.label || '', t = Date.parse(c.startDate);
        if (!label || !t || t < Date.now() - 12 * 3600e3) continue;
        // Seulement les gros événements : UFC numérotés, PFL Champions/Super Fights, et tout ce qui se passe en France
        const big = /^UFC \d+/.test(label) || /Paris|Lyon|Marseille|Nice|France|Champions|Super ?Fight/i.test(label);
        if (!big) continue;
        const [titre, affiche = ''] = label.split(/:\s*/);
        let [a, b] = affiche.split(/\s+vs\.?\s+/i);
        let rev = '';
        if (b && /\s\d+$/.test(b)) { b = b.replace(/\s\d+$/, ''); rev = ' · revanche'; }
        out.push({ id: lg + '-' + t, sport: 'MMA', org, titre: titre.trim() + rev, a: a || '', b: b || '', debut: new Date(t).toISOString(), chaines: ['RMC Sport'] });
      }
    } catch (e) { console.error('Combats', lg, e.message); }
  }
  let manuels = [];
  try { manuels = JSON.parse(readFileSync('data/combats-manuels.json', 'utf8')); } catch (e) {}
  for (const m of manuels) if (Date.parse(m.principal || m.debut) > Date.now() - 12 * 3600e3) out.push(m);
  out.sort((x, y) => Date.parse(x.debut) - Date.parse(y.debut));
  writeFileSync('data/combats.json', JSON.stringify({ updated: new Date().toISOString(), combats: out }) + '\n');
  console.log(out.length, 'combats écrits.');
}
await combats();

const file = 'data/programme.json';
const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
if (prev && JSON.stringify(prev.matches) === JSON.stringify(matches)) { console.log('Rien de nouveau.'); process.exit(0); }
writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), matches }, null, 0) + '\n');
console.log(matches.length, 'matchs écrits depuis', ok, 'pages.');
