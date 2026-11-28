/* Mon QG — application (vanilla JS, aucune dépendance)
 * - Les données « sources » viennent de donnees.json (mis à jour par les tâches planifiées).
 * - Les actions de l'utilisateur (cases cochées, frigo, habitudes modifiées) sont stockées
 *   dans localStorage sous forme de surcouche, puis fusionnées à l'affichage et à l'export.
 */
'use strict';

const CLE_ETAT = 'monqg.etat.v1';
const CLE_CACHE = 'monqg.donnees.cache.v1';
const MAX_SLOTS = 4;
const COULEURS = ['#22c55e', '#6366f1', '#0ea5e9', '#f59e0b', '#ec4899', '#ef4444', '#14b8a6', '#a855f7'];

/* ---------- utilitaires ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const lundiDe = (s) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const jourCourt = (s) => { const d = parse(s); return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`; };
const jourLong = (s) => { const d = parse(s); return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS_LONG[d.getMonth()]} ${d.getFullYear()}`; };
const heure = (s) => { const d = new Date(s); return isNaN(d) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dateHeure = (s) => {
  if (!s) return '—';
  const d = new Date(s); if (isNaN(d)) return '—';
  const j = iso(d) === aujourdhui() ? "aujourd'hui" : iso(d) === addDays(aujourdhui(), -1) ? 'hier' : jourCourt(iso(d));
  return `${j} à ${heure(s)}`;
};
const ilYa = (s) => {
  if (!s) return '';
  const m = Math.round((Date.now() - new Date(s)) / 60000);
  if (isNaN(m)) return '';
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 60 * 24) return `il y a ${Math.round(m / 60)} h`;
  return `il y a ${Math.round(m / 1440)} j`;
};
const euros = (n, dev = 'EUR') => (typeof n === 'number' ? n.toLocaleString('fr-FR', { style: 'currency', currency: dev }) : '—');
const maintenantLocal = () => { const d = new Date(); return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const uid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
// ?date=AAAA-MM-JJ permet de simuler un autre jour (pratique pour tester)
const aujourdhui = () => new URLSearchParams(location.search).get('date') || iso(new Date());

/** État vide discret pour une rubrique pas encore remplie par une tâche planifiée. */
const ATTENTE_TXT = 'En attente de la prochaine synchronisation';
const attente = (detail = '') => `<div class="attente"><span aria-hidden="true">⏳</span><div>${ATTENTE_TXT}${detail ? `<small>${esc(detail)}</small>` : ''}</div></div>`;

const SVG_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

/* ---------- état local ---------- */
const etatVide = () => ({
  v: 1,
  habitudes_jours: {},       // { idHabitude: { 'AAAA-MM-JJ': true|false } } — surcharge de l'historique JSON
  habitudes_modifs: {},      // { idHabitude: { nom, icone, couleur, objectif_hebdo } }
  habitudes_ajoutees: [],    // habitudes créées dans l'app
  habitudes_supprimees: [],  // ids masqués
  courses: {},               // { 'genere_le|idArticle': true|false }
  courses_ajouts: [],        // [{ id, nom, quantite, rayon, liste: genere_le }]
  priorites: {},             // { idPriorite: true|false }
  frigo: null,               // { date_inventaire, articles, notes, modifie_le }
  masquer_coches: false,
});
let ETAT = chargerEtat();
let DATA = null;
let HORS_LIGNE = false;

function chargerEtat() {
  try { return { ...etatVide(), ...JSON.parse(localStorage.getItem(CLE_ETAT) || '{}') }; } catch { return etatVide(); }
}
function sauver() {
  try { localStorage.setItem(CLE_ETAT, JSON.stringify(ETAT)); } catch { toast('Sauvegarde locale impossible'); }
}

/* ---------- données ---------- */
const DONNEES_VIDES = { version: 1, meta: {}, habitudes: [], planning: { jours: {} }, repas: { menu: [] }, courses: { rayons: [] }, frigo: { articles: [] }, mails: { items: [] }, veille_bia: {}, prix: { produits: [] } };

async function chargerDonnees(force = false) {
  try {
    const r = await fetch(`donnees.json${force ? `?t=${Date.now()}` : ''}`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    DATA = { ...DONNEES_VIDES, ...(await r.json()) };
    HORS_LIGNE = false;
    try { localStorage.setItem(CLE_CACHE, JSON.stringify(DATA)); } catch { /* quota */ }
  } catch {
    HORS_LIGNE = true;
    try { DATA = { ...DONNEES_VIDES, ...JSON.parse(localStorage.getItem(CLE_CACHE)) }; } catch { DATA = { ...DONNEES_VIDES }; }
    if (!DATA.meta) DATA.meta = {};
  }
}

/* ---------- habitudes ---------- */
function habitudes() {
  const sup = new Set(ETAT.habitudes_supprimees);
  const base = (DATA.habitudes || []).filter((h) => !sup.has(h.id));
  return [...base, ...ETAT.habitudes_ajoutees].map((h) => ({ ...h, ...(ETAT.habitudes_modifs[h.id] || {}) }));
}
function fait(h, date) {
  const o = ETAT.habitudes_jours[h.id]?.[date];
  if (o !== undefined) return o;
  return (h.historique || []).includes(date);
}
function basculerHabitude(id, date) {
  const h = habitudes().find((x) => x.id === id); if (!h) return;
  const v = !fait(h, date);
  (ETAT.habitudes_jours[id] ||= {})[date] = v;
  sauver();
  if (v && date === aujourdhui() && navigator.vibrate) navigator.vibrate(10);
}
function serie(h) {
  let d = aujourdhui(), n = 0;
  if (!fait(h, d)) d = addDays(d, -1);
  while (fait(h, d) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}
function meilleureSerie(h, jours = 90) {
  let best = 0, cur = 0;
  for (let i = jours - 1; i >= 0; i--) { if (fait(h, addDays(aujourdhui(), -i))) { cur++; best = Math.max(best, cur); } else cur = 0; }
  return best;
}
function semaineFaite(h) {
  const l = lundiDe(aujourdhui()); let n = 0;
  for (let i = 0; i < 7; i++) { const d = addDays(l, i); if (d > aujourdhui()) break; if (fait(h, d)) n++; }
  return n;
}
function taux(h, jours) {
  let n = 0; for (let i = 0; i < jours; i++) if (fait(h, addDays(aujourdhui(), -i))) n++;
  return Math.round((n / jours) * 100);
}

/* ---------- planning / courses / frigo ---------- */
const jourPlanning = (d) => DATA.planning?.jours?.[d] || { creneaux: [], priorites: [] };
const prioriteFaite = (p) => ETAT.priorites[p.id] ?? !!p.fait;
const repasDu = (d) => (DATA.repas?.menu || []).find((m) => m.date === d);
const cleCourse = (id) => `${DATA.courses?.genere_le || ''}|${id}`;
const coche = (a) => ETAT.courses[cleCourse(a.id)] ?? !!a.coche;

function rayons() {
  const liste = DATA.courses?.genere_le || '';
  const rs = (DATA.courses?.rayons || []).map((r) => ({ ...r, articles: [...(r.articles || [])] }));
  for (const a of ETAT.courses_ajouts.filter((x) => x.liste === liste)) {
    let r = rs.find((x) => x.nom === a.rayon);
    if (!r) { r = { nom: a.rayon || 'Divers', icone: '🛒', articles: [] }; rs.push(r); }
    r.articles.push({ ...a, ajout: true });
  }
  return rs;
}
function frigo() {
  const j = DATA.frigo || { articles: [] };
  const l = ETAT.frigo;
  if (l && (!j.date_inventaire || l.modifie_le >= j.date_inventaire)) return l;
  return j;
}
function modifierFrigo(fn) {
  const f = frigo();
  const copie = { date_inventaire: aujourdhui(), articles: [...(f.articles || [])], notes: f.notes || '' };
  fn(copie);
  copie.modifie_le = maintenantLocal();
  ETAT.frigo = copie; sauver();
}

/* ---------- alertes ---------- */
function baissesPrix() {
  return (DATA.prix?.produits || []).filter((p) => {
    const h = p.historique || [];
    const prev = h.length > 1 ? h[h.length - 2].prix : null;
    return (prev != null && p.prix_actuel < prev) || (p.prix_cible != null && p.prix_actuel <= p.prix_cible);
  });
}
const BIA_LIB = { ouvert: 'Ouvert', ferme: 'Fermé', bientot: 'Bientôt', inconnu: 'Inconnu' };
function prochaineDateBia() {
  return (DATA.veille_bia?.dates_cles || []).filter((d) => d.date && d.date >= aujourdhui()).sort((a, b) => a.date.localeCompare(b.date))[0];
}

/* ====================================================================== */
/*                                 VUES                                   */
/* ====================================================================== */

function enteteJour() {
  const h = new Date().getHours();
  const salut = h < 5 ? 'Bonne nuit' : h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  return `<header class="page-head"><p class="eyebrow">${esc(jourLong(aujourdhui()))}</p><h1>${salut} 👋</h1></header>`;
}

/* Une rubrique est « remplie » dès qu'une tâche planifiée y a écrit quelque chose. */
const rempli = {
  mails: () => !!DATA.mails?.dernier_tri || (DATA.mails?.items || []).length > 0,
  bia: () => !!DATA.veille_bia?.dernier_controle,
  prix: () => !!DATA.prix?.dernier_controle || (DATA.prix?.produits || []).length > 0,
  planning: () => Object.keys(DATA.planning?.jours || {}).length > 0,
  menu: () => (DATA.repas?.menu || []).length > 0,
  courses: () => !!DATA.courses?.genere_le || (DATA.courses?.rayons || []).some((r) => (r.articles || []).length),
};

function blocAlertes() {
  const alerte = (tone, ico, titre, sous) => `<a class="alerte ${tone}" href="#veilles"><span class="ico">${ico}</span><div><strong>${titre}</strong><span>${sous}</span></div></a>`;
  const enAttente = (ico, titre) => alerte('tone-idle', ico, titre, 'En attente de synchronisation');
  let mail, bia, prix;

  if (rempli.mails()) {
    const m = DATA.mails;
    const urg = (m.items || []).filter((x) => x.priorite === 'urgent').length;
    const imp = (m.items || []).filter((x) => x.priorite === 'important').length;
    const titre = urg || imp ? [urg && `${urg} urgent${urg > 1 ? 's' : ''}`, imp && `${imp} important${imp > 1 ? 's' : ''}`].filter(Boolean).join(' · ') : 'Rien d\'important';
    mail = alerte(urg ? 'tone-danger' : imp ? 'tone-warn' : 'tone-ok', '✉️', titre, m.dernier_tri ? `Dernier tri ${esc(ilYa(m.dernier_tri))}` : 'Tri des mails');
  } else mail = enAttente('✉️', 'Tri des mails');

  if (rempli.bia()) {
    const b = DATA.veille_bia, st = b.statut || 'inconnu', nb = prochaineDateBia();
    bia = alerte(st === 'ouvert' ? 'tone-ok' : st === 'bientot' ? 'tone-warn' : st === 'ferme' ? 'tone-danger' : 'tone-info', '✈️',
      `BIA 2027 : ${esc(BIA_LIB[st] || st)}`,
      nb ? `${esc(String(nb.libelle || '').replace(/\s*\(.*\)/, ''))} · ${esc(jourCourt(nb.date))}` : `Contrôle ${esc(ilYa(b.dernier_controle))}`);
  } else bia = enAttente('✈️', 'Veille BIA 2027');

  if (rempli.prix()) {
    const baisses = baissesPrix(), top = baisses[0], n = (DATA.prix.produits || []).length;
    prix = alerte(baisses.length ? 'tone-ok' : 'tone-info', '📉',
      baisses.length ? `${baisses.length} baisse${baisses.length > 1 ? 's' : ''} de prix` : 'Aucune baisse',
      top ? `${esc(top.nom)} : ${euros(top.prix_actuel, top.devise)}` : `${n} produit${n > 1 ? 's' : ''} suivi${n > 1 ? 's' : ''}`);
  } else prix = enAttente('📉', 'Surveillance de prix');

  return `<section class="alertes" aria-label="Alertes rapides">${mail}${bia}${prix}</section>`;
}

function carteHabitude(h) {
  const a = aujourdhui(), on = fait(h, a), s = serie(h), sem = semaineFaite(h), obj = h.objectif_hebdo || 7;
  return `<div class="habit" style="--c:${esc(h.couleur || '#6366f1')}">
    <button class="check ${on ? 'on' : ''}" data-action="habitude" data-id="${esc(h.id)}" data-date="${a}" aria-pressed="${on}" aria-label="${esc(h.nom)}">${SVG_CHECK}</button>
    <div class="habit-body">
      <div class="habit-top"><span class="habit-name">${esc(h.icone || '')} ${esc(h.nom)}</span>
        <span class="streak ${s ? '' : 'zero'}">${s ? `🔥 ${s} j` : 'Pas de série'}</span></div>
      <div class="bar"><span style="width:${Math.min(100, Math.round((sem / obj) * 100))}%"></span></div>
      <div class="habit-meta">${sem}/${obj} cette semaine${sem >= obj ? ' · objectif atteint ✓' : ''}</div>
    </div>
  </div>`;
}

function carteHabitudesDuJour() {
  const hs = habitudes();
  const affichees = hs.slice(0, MAX_SLOTS);
  const vides = Math.max(0, MAX_SLOTS - affichees.length);
  const faites = affichees.filter((h) => fait(h, aujourdhui())).length;
  return `<section class="card">
    <div class="card-head"><span class="emoji">✅</span><h2>Mes habitudes du jour</h2><span class="meta">${faites}/${affichees.length || 0}</span></div>
    <div class="habits quad">
      ${affichees.map(carteHabitude).join('')}
      ${Array.from({ length: vides }, () => '<button class="habit vide" data-action="nouvelle-habitude">＋ Ajouter une habitude</button>').join('')}
    </div>
  </section>`;
}

function listeCreneaux(creneaux, date) {
  if (!creneaux?.length) return '<p class="empty">Aucun créneau prévu.</p>';
  const now = `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
  const estAuj = date === iso(new Date());
  return `<div class="timeline">${[...creneaux].sort((a, b) => a.debut.localeCompare(b.debut)).map((c) => {
    const etat = estAuj ? (c.fin && c.fin <= now ? 'past' : c.debut <= now && (!c.fin || now < c.fin) ? 'now' : '') : '';
    return `<div class="slot cat-${esc(c.categorie || 'autre')} ${etat}"><time>${esc(c.debut)}${c.fin ? `<small>${esc(c.fin)}</small>` : ''}</time><div class="t">${esc(c.titre)}</div></div>`;
  }).join('')}</div>`;
}

function listePriorites(prios) {
  if (!prios?.length) return '<p class="empty">Aucune tâche prioritaire.</p>';
  return `<ul class="checklist">${prios.map((p) => {
    const on = prioriteFaite(p);
    return `<li><button class="ck ${on ? 'on' : ''}" data-action="priorite" data-id="${esc(p.id)}" aria-pressed="${on}">
      <span class="box">${SVG_CHECK}</span><span class="lbl">${esc(p.titre)}</span>${p.niveau ? `<span class="tag ${esc(p.niveau)}">${esc(p.niveau)}</span>` : ''}</button></li>`;
  }).join('')}</ul>`;
}

function cartePlanningDuJour() {
  const j = jourPlanning(aujourdhui());
  const reste = (j.priorites || []).filter((p) => !prioriteFaite(p)).length;
  return `<section class="card">
    <div class="card-head"><span class="emoji">🗓️</span><h2>Planning du jour</h2><span class="meta">${reste ? `${reste} tâche${reste > 1 ? 's' : ''} à faire` : ''}</span></div>
    ${!rempli.planning() ? attente() : `${listeCreneaux(j.creneaux, aujourdhui())}
    <h3 class="subhead">Tâches prioritaires</h3>
    ${listePriorites(j.priorites)}`}
  </section>`;
}

function carteRepasDuJour() {
  const r = repasDu(aujourdhui());
  return `<section class="card">
    <div class="card-head"><span class="emoji">🍽️</span><h2>Repas du jour</h2><a class="meta" href="#repas">Menu de la semaine →</a></div>
    ${r ? `<div class="meals">
      <div class="meal"><span class="ico">🥣</span><div><small>Petit-déjeuner</small>${esc(r.petit_dejeuner || '—')}</div></div>
      <div class="meal"><span class="ico">🥗</span><div><small>Déjeuner</small>${esc(r.dejeuner || '—')}</div></div>
      <div class="meal"><span class="ico">🍲</span><div><small>Dîner</small>${esc(r.diner || '—')}</div></div>
    </div>` : rempli.menu() ? '<p class="empty">Pas de menu prévu pour aujourd\'hui.</p>' : attente('Le menu est généré le dimanche.')}
  </section>`;
}

function vueAujourdhui() {
  return `${enteteJour()}${blocAlertes()}
  <div class="grid cols-2">
    <div class="span-2">${carteHabitudesDuJour()}</div>
    ${cartePlanningDuJour()}
    ${carteRepasDuJour()}
  </div>`;
}

/* ---------- Repas & Courses ---------- */
function vueRepas() {
  const menu = [...(DATA.repas?.menu || [])].sort((a, b) => a.date.localeCompare(b.date));
  const rs = rayons();
  const tous = rs.flatMap((r) => r.articles);
  const nbCoches = tous.filter(coche).length;
  const f = frigo();
  const sem = DATA.repas?.semaine_du;
  return `<header class="page-head"><p class="eyebrow">${sem ? 'Repas &amp; courses' : 'Menu, courses et frigo'}</p><h1>${sem ? `Semaine du ${esc(jourCourt(sem).replace(/^\S+ /, ''))}` : 'Repas &amp; courses'}</h1>
    ${DATA.repas?.genere_le ? `<p class="sub">Menu généré ${esc(dateHeure(DATA.repas.genere_le))}</p>` : ''}</header>
  <div class="grid">
    <section class="card">
      <div class="card-head"><span class="emoji">📅</span><h2>Menu de la semaine</h2></div>
      ${menu.length ? `<div class="menu-week">${menu.map((m) => `<article class="mday ${m.date === aujourdhui() ? 'today' : ''}" ${m.date === aujourdhui() ? 'id="menu-auj"' : ''}>
        <h3>${esc(jourCourt(m.date))}</h3>
        <dl><dt>Petit-déj.</dt><dd>${esc(m.petit_dejeuner || '—')}</dd><dt>Déjeuner</dt><dd>${esc(m.dejeuner || '—')}</dd><dt>Dîner</dt><dd>${esc(m.diner || '—')}</dd></dl>
      </article>`).join('')}</div>` : attente('Le menu de la semaine est généré le dimanche.')}
    </section>

    <div class="grid cols-2">
      <section class="card">
        <div class="card-head"><span class="emoji">🛒</span><h2>Liste de courses</h2><span class="meta">${tous.length ? `${nbCoches}/${tous.length}` : ''}</span></div>
        ${tous.length ? `<div class="bar" style="--c:var(--ok);margin-top:-4px"><span style="width:${Math.round((nbCoches / tous.length) * 100)}%"></span></div>
        <div class="row" style="margin:10px 0 4px">
          <button class="btn sm" data-action="masquer-coches">${ETAT.masquer_coches ? 'Afficher les articles pris' : 'Masquer les articles pris'}</button>
          ${nbCoches ? '<button class="btn sm ghost" data-action="tout-decocher">Tout décocher</button>' : ''}
        </div>` : ''}
        ${rs.length ? rs.map((r) => {
          const arts = r.articles.filter((a) => !(ETAT.masquer_coches && coche(a)));
          const n = r.articles.filter(coche).length;
          if (!arts.length && ETAT.masquer_coches) return '';
          return `<div class="rayon"><div class="rayon-head"><span>${esc(r.icone || '🛒')}</span>${esc(r.nom)}<span class="count">${n}/${r.articles.length}</span></div>
            <ul class="checklist">${arts.map((a) => `<li class="row" style="flex-wrap:nowrap;gap:0">
              <button class="ck ${coche(a) ? 'on' : ''}" data-action="course" data-id="${esc(a.id)}" aria-pressed="${coche(a)}"><span class="box">${SVG_CHECK}</span><span class="lbl">${esc(a.nom)}</span><span class="qte">${esc(a.quantite || '')}</span></button>
              ${a.ajout ? `<button class="del" data-action="suppr-course" data-id="${esc(a.id)}" aria-label="Retirer ${esc(a.nom)}">×</button>` : ''}
            </li>`).join('')}</ul></div>`;
        }).join('') : attente('La liste est générée le dimanche à partir du menu et du frigo.')}
        <form class="add-form" data-form="course">
          <input type="text" name="nom" placeholder="Ajouter un article" required aria-label="Article">
          <select name="rayon" aria-label="Rayon">${[...new Set([...rs.map((r) => r.nom), 'Divers'])].map((n) => `<option>${esc(n)}</option>`).join('')}</select>
          <button class="btn primary" type="submit">Ajouter</button>
        </form>
        ${DATA.courses?.genere_le ? `<p class="small muted" style="margin:10px 0 0">Générée ${esc(dateHeure(DATA.courses.genere_le))}</p>` : ''}
      </section>

      <section class="card">
        <div class="card-head"><span class="emoji">🧊</span><h2>Inventaire frigo</h2><span class="meta">${f.date_inventaire ? `Inventaire du ${esc(jourCourt(f.date_inventaire).replace(/^\S+ /, ''))}` : ''}</span></div>
        <p class="small muted" style="margin:-4px 0 8px">À remplir le samedi : la liste de courses du dimanche en tiendra compte.</p>
        ${(f.articles || []).length ? `<ul class="frigo-list">${f.articles.map((a, i) => {
          const urgent = a.peremption && a.peremption <= addDays(aujourdhui(), 2);
          return `<li><span class="n">${esc(a.nom)}</span><span class="q">${esc(a.quantite || '')}</span>
            ${a.peremption ? `<span class="tag ${urgent ? 'urgent' : ''}">${urgent ? 'À finir · ' : ''}${esc(jourCourt(a.peremption).replace(/^\S+ /, ''))}</span>` : ''}
            <button class="del" data-action="suppr-frigo" data-i="${i}" aria-label="Retirer ${esc(a.nom)}">×</button></li>`;
        }).join('')}</ul>` : '<p class="empty">Aucun produit noté pour l\'instant.</p>'}
        <form class="add-form" data-form="frigo">
          <input type="text" name="nom" placeholder="Produit" required aria-label="Produit">
          <input type="text" name="quantite" placeholder="Qté" style="flex:0 1 90px" aria-label="Quantité">
          <input type="date" name="peremption" style="flex:0 1 150px" aria-label="Date de péremption">
          <button class="btn primary" type="submit">Ajouter</button>
        </form>
        <div class="field" style="margin-top:12px"><label for="frigo-notes">Notes</label>
          <textarea id="frigo-notes" data-input="frigo-notes" placeholder="Ex : finir les restes dimanche…">${esc(f.notes || '')}</textarea></div>
      </section>
    </div>
  </div>`;
}

/* ---------- Planning & Habitudes ---------- */
function detailHabitude(h) {
  const a = aujourdhui(), l = lundiDe(a);
  const s7 = Array.from({ length: 7 }, (_, i) => addDays(l, i));
  const s30 = Array.from({ length: 30 }, (_, i) => addDays(a, i - 29));
  return `<div class="hd" style="--c:${esc(h.couleur || '#6366f1')}">
    <div class="hd-head"><span class="habit-name">${esc(h.icone || '')} ${esc(h.nom)}</span>
      <button class="btn sm" data-action="editer-habitude" data-id="${esc(h.id)}">Modifier</button></div>
    <div class="stats">
      <div class="stat"><b>${serie(h)}</b><span>série</span></div>
      <div class="stat"><b>${meilleureSerie(h)}</b><span>record</span></div>
      <div class="stat"><b>${taux(h, 7)}%</b><span>7 jours</span></div>
      <div class="stat"><b>${taux(h, 30)}%</b><span>30 jours</span></div>
    </div>
    <div class="week7">${s7.map((d) => {
      const fut = d > a;
      return `<button class="day7 ${fait(h, d) ? 'on' : ''} ${d === a ? 'today' : ''}" ${fut ? 'disabled' : `data-action="habitude" data-id="${esc(h.id)}" data-date="${d}"`} aria-label="${esc(jourCourt(d))}" aria-pressed="${fait(h, d)}" style="${fut ? 'opacity:.4' : ''}">
        ${JOURS[parse(d).getDay()].slice(0, 3)}<i>${parse(d).getDate()}</i></button>`;
    }).join('')}</div>
    <div class="heat" role="group" aria-label="30 derniers jours">${s30.map((d) => `<button class="${fait(h, d) ? 'on' : ''} ${d === a ? 'today' : ''}" data-action="habitude" data-id="${esc(h.id)}" data-date="${d}" title="${esc(jourCourt(d))}" aria-label="${esc(jourCourt(d))}" aria-pressed="${fait(h, d)}"></button>`).join('')}</div>
    <div class="legend"><span>il y a 30 j</span><span>aujourd'hui</span></div>
  </div>`;
}

function vuePlanning() {
  const a = aujourdhui(), l = lundiDe(a);
  const jours = Array.from({ length: 7 }, (_, i) => addDays(l, i));
  const hs = habitudes();
  return `<header class="page-head"><p class="eyebrow">Planning &amp; habitudes</p><h1>Ma semaine</h1>
    <p class="sub">Du ${esc(jourCourt(jours[0]))} au ${esc(jourCourt(jours[6]))}</p></header>
  <div class="grid">
    <section class="card">
      <div class="card-head"><span class="emoji">🗓️</span><h2>Vue de la semaine</h2></div>
      ${!rempli.planning() ? attente('Le planning de la semaine est généré le dimanche.') : `<div class="week">${jours.map((d) => {
        const j = jourPlanning(d);
        const prios = j.priorites || [];
        return `<div class="wday ${d === a ? 'today' : ''}"><h3>${esc(jourCourt(d))}${d === a ? '<span class="tag info">Aujourd\'hui</span>' : ''}</h3>
          ${(j.creneaux || []).length ? `<ul class="slots">${[...j.creneaux].sort((x, y) => x.debut.localeCompare(y.debut)).map((c) => `<li class="cat-${esc(c.categorie || 'autre')}"><time>${esc(c.debut)}</time><span>${esc(c.titre)}</span></li>`).join('')}</ul>` : '<p class="empty" style="padding:0">Rien de prévu</p>'}
          ${prios.length ? `<div style="margin-top:8px">${listePriorites(prios)}</div>` : ''}
        </div>`;
      }).join('')}</div>`}
    </section>
    <section class="card">
      <div class="card-head"><span class="emoji">📈</span><h2>Suivi des habitudes</h2>
        <button class="btn sm primary" style="margin-left:auto" data-action="nouvelle-habitude">＋ Ajouter</button></div>
      <p class="small muted" style="margin:-4px 0 12px">Touchez un jour pour le cocher ou le décocher (même dans le passé).</p>
      ${hs.length ? hs.map(detailHabitude).join('') : '<p class="empty">Aucune habitude. Ajoutez-en une !</p>'}
    </section>
  </div>`;
}

/* ---------- Veilles & Mails ---------- */
function sparkline(p) {
  const h = (p.historique || []).map((x) => x.prix).filter((x) => typeof x === 'number');
  if (h.length < 2) return '';
  const vals = p.prix_cible != null ? [...h, p.prix_cible] : h;
  const min = Math.min(...vals), max = Math.max(...vals), rg = max - min || 1;
  const y = (v) => (32 - ((v - min) / rg) * 28 - 2).toFixed(1);
  const pts = h.map((v, i) => `${((i / (h.length - 1)) * 100).toFixed(1)},${y(v)}`).join(' ');
  const cible = p.prix_cible != null ? `<line x1="0" x2="100" y1="${y(p.prix_cible)}" y2="${y(p.prix_cible)}"/>` : '';
  return `<svg class="spark" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">${cible}<polyline points="${pts}"/></svg>`;
}

function carteProduit(p) {
  const h = p.historique || [];
  const prev = h.length > 1 ? h[h.length - 2].prix : null;
  const premier = h.length ? h[0].prix : null;
  const diff = prev != null ? p.prix_actuel - prev : 0;
  const pct = prev ? Math.round((diff / prev) * 100) : 0;
  const pctTotal = premier ? Math.round(((p.prix_actuel - premier) / premier) * 100) : 0;
  const atteint = p.prix_cible != null && p.prix_actuel <= p.prix_cible;
  return `<article class="produit">
    <div class="produit-top"><b>${esc(p.nom)}</b>${atteint ? '<span class="tag ok">🎯 Cible atteinte</span>' : diff < 0 ? '<span class="tag ok">En baisse</span>' : ''}</div>
    <div class="prix"><span class="now">${euros(p.prix_actuel, p.devise)}</span>
      <span class="var ${diff < 0 ? 'down' : diff > 0 ? 'up' : 'flat'}">${diff < 0 ? '▼' : diff > 0 ? '▲' : '='} ${diff ? `${euros(Math.abs(diff), p.devise)} (${pct > 0 ? '+' : ''}${pct} %)` : 'stable'}</span>
      <span class="cible">cible ${euros(p.prix_cible, p.devise)}</span></div>
    ${sparkline(p)}
    <div class="produit-bas"><span>${esc(p.marchand || '')}${premier ? ` · ${pctTotal > 0 ? '+' : ''}${pctTotal} % depuis ${esc(jourCourt(h[0].date).replace(/^\S+ /, ''))}` : ''}</span>
      ${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Voir ↗</a>` : ''}</div>
  </article>`;
}

function vueVeilles() {
  const m = DATA.mails || {}, st = m.stats || {};
  const ordre = { urgent: 0, important: 1, info: 2 };
  const items = [...(m.items || [])].sort((a, b) => (ordre[a.priorite] ?? 3) - (ordre[b.priorite] ?? 3) || String(b.recu_le).localeCompare(String(a.recu_le)));
  const prochain = m.dernier_tri ? new Date(new Date(m.dernier_tri).getTime() + (m.intervalle_heures || 5) * 3600e3) : null;
  const b = DATA.veille_bia || {};
  const s = b.statut || 'inconnu';
  const pr = DATA.prix || {};
  return `<header class="page-head"><p class="eyebrow">Veilles &amp; mails</p><h1>Ce qui a bougé</h1></header>
  <div class="grid cols-2">
    <section class="card span-2">
      <div class="card-head"><span class="emoji">✉️</span><h2>Tri des mails</h2>
        ${m.dernier_tri ? `<span class="meta">Dernier tri ${esc(dateHeure(m.dernier_tri))}${prochain ? `<br>Prochain vers ${heure(prochain)}` : ''}</span>` : ''}</div>
      ${!rempli.mails() ? attente(`Le tri des mails a lieu toutes les ${m.intervalle_heures || 5} h.`) : `<div class="kpis">
        <div class="kpi danger"><b>${st.urgents ?? items.filter((x) => x.priorite === 'urgent').length}</b><span>urgents</span></div>
        <div class="kpi warn"><b>${st.importants ?? items.filter((x) => x.priorite === 'important').length}</b><span>importants</span></div>
        <div class="kpi"><b>${st.info ?? '—'}</b><span>infos</span></div>
        <div class="kpi"><b>${st.analyses ?? '—'}</b><span>analysés</span></div>
      </div>
      ${items.length ? items.map((x) => `<div class="mail">
        <div class="mail-top"><span class="tag ${esc(x.priorite)}">${esc(x.priorite)}</span><b>${esc(x.expediteur)}</b><span class="muted">${x.recu_le ? esc(dateHeure(x.recu_le)) : ''}</span></div>
        <p><strong>${esc(x.objet)}</strong></p>
        ${x.resume ? `<p class="muted">${esc(x.resume)}</p>` : ''}
        ${x.action ? `<div class="act">→ ${esc(x.action)}${x.echeance ? ` · avant le ${esc(jourCourt(x.echeance))}` : ''}</div>` : ''}
      </div>`).join('') : '<p class="empty">Rien d\'important à signaler.</p>'}`}
    </section>

    <section class="card">
      <div class="card-head"><span class="emoji">✈️</span><h2>${esc(b.intitule || 'Veille BIA 2027')}</h2></div>
      ${!rempli.bia() ? attente('La veille vérifie chaque jour l\'ouverture des inscriptions.') : `<div class="row"><span class="status ${esc(s)}">${esc(BIA_LIB[s] || s)}</span>
        <span class="small muted">Contrôlé ${b.dernier_controle ? esc(dateHeure(b.dernier_controle)) : '—'}</span></div>
      ${b.message ? `<p class="small" style="margin:12px 0 0">${esc(b.message)}</p>` : ''}
      ${(b.dates_cles || []).filter((d) => d.date).length ? `<ul class="dates">${b.dates_cles.filter((d) => d.date).sort((x, y) => x.date.localeCompare(y.date)).map((d) => {
        const dt = parse(d.date);
        return `<li class="${d.date < aujourdhui() ? 'passe' : ''}"><div class="d"><b>${dt.getDate()}</b><span>${MOIS[dt.getMonth()]} ${String(dt.getFullYear()).slice(2)}</span></div>
          <div class="l">${esc(d.libelle)}</div><span class="tag ${d.confirmee ? 'ok' : ''}">${d.confirmee ? 'Confirmée' : 'Estimée'}</span></li>`;
      }).join('')}</ul>` : ''}
      ${b.source_url ? `<p style="margin:12px 0 0"><a href="${esc(b.source_url)}" target="_blank" rel="noopener noreferrer">Site de l'académie ↗</a></p>` : ''}`}
    </section>

    <section class="card">
      <div class="card-head"><span class="emoji">🏷️</span><h2>Surveillance de prix</h2>
        <span class="meta">${pr.dernier_controle ? `Contrôle ${esc(ilYa(pr.dernier_controle))}` : ''}</span></div>
      ${(pr.produits || []).length ? `<div class="produits" style="grid-template-columns:1fr">${pr.produits.map(carteProduit).join('')}</div>` : rempli.prix() ? '<p class="empty">Aucun produit suivi.</p>' : attente('Les prix sont contrôlés une fois par jour.')}
    </section>
  </div>`;
}

/* ====================================================================== */
/*                            MODALES / SYNC                              */
/* ====================================================================== */
const modale = () => $('#modale');
function ouvrirModale(html) {
  const m = modale(); m.innerHTML = html;
  if (typeof m.showModal === 'function') m.showModal(); else m.setAttribute('open', '');
}
function fermerModale() { const m = modale(); if (m.open) m.close?.(); m.removeAttribute('open'); }

function modaleHabitude(id) {
  const h = id ? habitudes().find((x) => x.id === id) : null;
  if (!h && habitudes().length >= 8) { toast('8 habitudes maximum'); return; }
  const c = h?.couleur || COULEURS[habitudes().length % COULEURS.length];
  ouvrirModale(`<form class="sheet" data-form="habitude" data-id="${esc(id || '')}">
    <h2>${h ? 'Modifier l\'habitude' : 'Nouvelle habitude'}</h2>
    <div class="row" style="flex-wrap:nowrap">
      <div class="field" style="flex:0 0 76px"><label for="h-ico">Icône</label><input id="h-ico" type="text" name="icone" value="${esc(h?.icone || '⭐')}" maxlength="4" style="text-align:center;width:100%"></div>
      <div class="field" style="flex:1"><label for="h-nom">Nom</label><input id="h-nom" type="text" name="nom" value="${esc(h?.nom || '')}" placeholder="Ex : Méditer 10 min" required style="width:100%"></div>
    </div>
    <div class="field"><label>Couleur</label><div class="swatches">${COULEURS.map((k) => `<label><input type="radio" name="couleur" value="${k}" ${k === c ? 'checked' : ''} aria-label="${k}"><span style="--s:${k}"></span></label>`).join('')}</div></div>
    <div class="field"><label for="h-obj">Objectif par semaine (jours)</label><input id="h-obj" type="number" name="objectif_hebdo" min="1" max="7" value="${esc(h?.objectif_hebdo || 5)}"></div>
    ${habitudes().indexOf(h) >= MAX_SLOTS || (!h && habitudes().length >= MAX_SLOTS) ? `<p class="small muted">Seules les ${MAX_SLOTS} premières habitudes apparaissent sur l'écran « Aujourd'hui ».</p>` : ''}
    <div class="sheet-actions">
      ${h ? '<button type="button" class="btn danger" data-action="supprimer-habitude">Supprimer</button>' : ''}
      <button type="button" class="btn" data-action="fermer">Annuler</button>
      <button type="submit" class="btn primary">Enregistrer</button>
    </div>
  </form>`);
}

function enregistrerHabitude(form) {
  const fd = new FormData(form), id = form.dataset.id;
  const v = { nom: fd.get('nom').trim(), icone: fd.get('icone').trim(), couleur: fd.get('couleur'), objectif_hebdo: Math.max(1, Math.min(7, +fd.get('objectif_hebdo') || 5)) };
  if (!v.nom) return;
  if (id) {
    const ajoutee = ETAT.habitudes_ajoutees.find((x) => x.id === id);
    if (ajoutee) Object.assign(ajoutee, v); else ETAT.habitudes_modifs[id] = v;
  } else {
    ETAT.habitudes_ajoutees.push({ id: uid('h'), ...v, historique: [] });
  }
  sauver(); fermerModale(); rendre(); toast('Habitude enregistrée');
}

function supprimerHabitude(id) {
  if (!confirm('Supprimer cette habitude et son suivi ?')) return;
  const i = ETAT.habitudes_ajoutees.findIndex((x) => x.id === id);
  if (i >= 0) ETAT.habitudes_ajoutees.splice(i, 1); else ETAT.habitudes_supprimees.push(id);
  delete ETAT.habitudes_modifs[id]; delete ETAT.habitudes_jours[id];
  sauver(); fermerModale(); rendre(); toast('Habitude supprimée');
}

function modaleSync() {
  const maj = DATA.meta?.derniere_mise_a_jour;
  ouvrirModale(`<div class="sheet">
    <h2>Export &amp; synchronisation</h2>
    <div class="info-box">Données reçues ${maj ? `<b>${esc(dateHeure(maj))}</b> (${esc(ilYa(maj))})` : '—'}${HORS_LIGNE ? '<br>⚠️ Hors ligne : affichage de la dernière copie.' : ''}<br>
      Vos coches sont enregistrées sur cet appareil. Exportez un <b>donnees.json fusionné</b> pour les transmettre à vos tâches planifiées ou à un autre appareil.</div>
    <div class="sync-list">
      <button class="btn" data-action="recharger">🔄 Recharger donnees.json</button>
      <button class="btn" data-action="exporter">📤 Exporter / partager donnees.json</button>
      <button class="btn" data-action="copier">📋 Copier le JSON fusionné</button>
      <button class="btn" data-action="importer">📥 Importer un fichier JSON</button>
      <button class="btn danger" data-action="reinitialiser">🗑️ Effacer les données locales</button>
    </div>
    <div class="sheet-actions"><button class="btn" data-action="fermer">Fermer</button></div>
  </div>`);
}

/** Construit un donnees.json complet intégrant l'état local (coches, frigo, habitudes). */
function exportFusionne() {
  const out = structuredClone(DATA);
  out.meta = { ...(out.meta || {}), exporte_le: maintenantLocal(), exporte_depuis: 'app' };
  const debut = addDays(aujourdhui(), -400);
  out.habitudes = habitudes().map((h) => {
    const dates = new Set(h.historique || []);
    for (const [d, v] of Object.entries(ETAT.habitudes_jours[h.id] || {})) { if (v) dates.add(d); else dates.delete(d); }
    return { id: h.id, nom: h.nom, icone: h.icone, couleur: h.couleur, objectif_hebdo: h.objectif_hebdo, historique: [...dates].filter((d) => d >= debut).sort() };
  });
  if (out.courses) {
    const rs = rayons();
    out.courses.rayons = rs.map((r) => ({ nom: r.nom, icone: r.icone, articles: r.articles.map((a) => ({ id: a.id, nom: a.nom, quantite: a.quantite || '', coche: coche(a) })) }));
  }
  for (const j of Object.values(out.planning?.jours || {})) for (const p of j.priorites || []) p.fait = prioriteFaite(p);
  const f = frigo();
  out.frigo = { date_inventaire: f.date_inventaire, articles: f.articles || [], notes: f.notes || '' };
  return out;
}

async function exporter() {
  const json = JSON.stringify(exportFusionne(), null, 2);
  const fichier = new File([json], 'donnees.json', { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [fichier] })) { await navigator.share({ files: [fichier], title: 'Mon QG – donnees.json' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const url = URL.createObjectURL(fichier);
  const a = Object.assign(document.createElement('a'), { href: url, download: 'donnees.json' });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  toast('donnees.json exporté');
}

async function copier() {
  try { await navigator.clipboard.writeText(JSON.stringify(exportFusionne(), null, 2)); toast('JSON copié'); } catch { toast('Copie impossible sur ce navigateur'); }
}

/** Importe un donnees.json (fusionné ou non) : les données deviennent la source + l'état local est recalculé. */
async function importer(file) {
  try {
    const d = JSON.parse(await file.text());
    if (!d || typeof d !== 'object' || !('habitudes' in d || 'planning' in d || 'mails' in d)) throw new Error('format');
    DATA = { ...DONNEES_VIDES, ...d };
    ETAT = { ...etatVide(), masquer_coches: ETAT.masquer_coches };
    try { localStorage.setItem(CLE_CACHE, JSON.stringify(DATA)); } catch { /* quota */ }
    sauver(); fermerModale(); rendre(); toast('Données importées');
  } catch { toast('Fichier JSON invalide'); }
}

/* ====================================================================== */
/*                         RENDU & ÉVÉNEMENTS                             */
/* ====================================================================== */
const VUES = { aujourdhui: vueAujourdhui, repas: vueRepas, planning: vuePlanning, veilles: vueVeilles };
const ongletCourant = () => { const h = location.hash.slice(1); return VUES[h] ? h : 'aujourdhui'; };

function rendre() {
  if (!DATA) return;
  const tab = ongletCourant();
  const y = window.scrollY;
  $('#vue').innerHTML = (HORS_LIGNE ? '<div class="hors-ligne">Hors ligne — dernière copie des données affichée.</div>' : '') + VUES[tab]();
  window.scrollTo(0, y);
  document.querySelectorAll('.nav a').forEach((a) => { if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const urg = (DATA.mails?.items || []).filter((x) => x.priorite === 'urgent').length;
  const badge = $('#badge-veilles'); badge.hidden = !urg; badge.textContent = urg;
  const maj = DATA.meta?.derniere_mise_a_jour;
  $('#fraicheur').textContent = maj ? `Mis à jour ${ilYa(maj)}` : '';
}

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]'); if (!el) return;
  const { action, id } = el.dataset;
  switch (action) {
    case 'habitude': basculerHabitude(id, el.dataset.date); rendre(); break;
    case 'priorite': {
      const p = Object.values(DATA.planning?.jours || {}).flatMap((j) => j.priorites || []).find((x) => x.id === id);
      if (p) { ETAT.priorites[id] = !prioriteFaite(p); sauver(); rendre(); }
      break;
    }
    case 'course': {
      const a = rayons().flatMap((r) => r.articles).find((x) => x.id === id);
      if (a) { ETAT.courses[cleCourse(id)] = !coche(a); sauver(); rendre(); }
      break;
    }
    case 'suppr-course': ETAT.courses_ajouts = ETAT.courses_ajouts.filter((x) => x.id !== id); sauver(); rendre(); break;
    case 'masquer-coches': ETAT.masquer_coches = !ETAT.masquer_coches; sauver(); rendre(); break;
    case 'tout-decocher': for (const a of rayons().flatMap((r) => r.articles)) ETAT.courses[cleCourse(a.id)] = false; sauver(); rendre(); break;
    case 'suppr-frigo': modifierFrigo((f) => f.articles.splice(+el.dataset.i, 1)); rendre(); break;
    case 'nouvelle-habitude': modaleHabitude(null); break;
    case 'editer-habitude': modaleHabitude(id); break;
    case 'supprimer-habitude': supprimerHabitude(el.closest('form').dataset.id); break;
    case 'sync': modaleSync(); break;
    case 'fermer': fermerModale(); break;
    case 'recharger': await chargerDonnees(true); fermerModale(); rendre(); toast(HORS_LIGNE ? 'Hors ligne : rechargement impossible' : 'Données rechargées'); break;
    case 'exporter': await exporter(); break;
    case 'copier': await copier(); break;
    case 'importer': $('#fichier-import').click(); break;
    case 'reinitialiser':
      if (confirm('Effacer toutes les coches, le frigo et les habitudes modifiées sur cet appareil ?')) { ETAT = etatVide(); sauver(); fermerModale(); rendre(); toast('Données locales effacées'); }
      break;
  }
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const fd = new FormData(f);
  if (f.dataset.form === 'habitude') return enregistrerHabitude(f);
  if (f.dataset.form === 'course') {
    const nom = String(fd.get('nom')).trim(); if (!nom) return;
    ETAT.courses_ajouts.push({ id: uid('u'), nom, quantite: '', rayon: fd.get('rayon') || 'Divers', liste: DATA.courses?.genere_le || '' });
    sauver(); rendre(); $('form[data-form="course"] input')?.focus();
  }
  if (f.dataset.form === 'frigo') {
    const nom = String(fd.get('nom')).trim(); if (!nom) return;
    modifierFrigo((fr) => fr.articles.push({ nom, quantite: String(fd.get('quantite')).trim(), peremption: fd.get('peremption') || null }));
    rendre(); $('form[data-form="frigo"] input')?.focus();
  }
});

let notesTimer;
document.addEventListener('input', (e) => {
  if (e.target.dataset.input === 'frigo-notes') {
    clearTimeout(notesTimer);
    const v = e.target.value;
    notesTimer = setTimeout(() => modifierFrigo((f) => { f.notes = v; }), 400);
  }
});

$('#fichier-import').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importer(f); e.target.value = ''; });
modale().addEventListener('click', (e) => { if (e.target === modale()) fermerModale(); });
function centrerMenuDuJour() {
  const c = $('#menu-auj'); if (!c) return;
  const box = c.parentElement;
  if (box.scrollWidth > box.clientWidth) box.scrollLeft = c.offsetLeft - box.offsetLeft - 16;
}
window.addEventListener('hashchange', () => { rendre(); window.scrollTo(0, 0); centrerMenuDuJour(); });

// Rafraîchit à la reprise de l'app (retour depuis l'arrière-plan) ou au changement de jour
let dernierJour = aujourdhui();
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  await chargerDonnees();
  dernierJour = aujourdhui();
  rendre();
});
setInterval(() => { if (aujourdhui() !== dernierJour) { dernierJour = aujourdhui(); rendre(); } }, 60e3);

/* ---------- démarrage ---------- */
(async () => {
  await chargerDonnees();
  rendre();
  centrerMenuDuJour();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* non bloquant */ });
  }
})();
