# INSTRUCTIONS_CLAUDE — mise à jour de `donnees.json` (Mon QG)

Ce fichier décrit **le schéma exact** de `donnees.json`, l'unique source de données de l'app « Mon QG ».
Toute tâche planifiée qui met à jour l'app doit respecter les règles ci-dessous.

---

## 1. Règles d'or

1. **Lire → modifier uniquement sa section → réécrire tout le fichier.** Ne jamais supprimer ni réinitialiser une section qui ne vous concerne pas.
2. **JSON strict** : UTF-8, guillemets doubles, pas de commentaires, pas de virgule finale. Indentation 2 espaces.
3. **Dates** : `AAAA-MM-JJ` (ex. `2026-11-28`). **Date-heures** : ISO 8601 avec fuseau Europe/Paris (ex. `2026-11-28T15:00:00+01:00`, `+02:00` en heure d'été).
4. **Toujours mettre à jour** `meta.derniere_mise_a_jour` avec l'heure de votre écriture.
5. Les **`id` sont stables** : ne jamais renommer l'`id` d'une habitude, d'un article de courses, d'une priorité ou d'un produit existant (l'app y rattache les cases cochées par l'utilisateur).
6. Écriture **atomique** si possible : écrire dans `donnees.json.tmp`, valider (`python3 -m json.tool donnees.json.tmp`), puis renommer.
7. Les champs marqués *(optionnel)* peuvent être absents ou `null` ; l'app gère leur absence.

### Rubriques vides
Au départ, toutes les rubriques sont vides (`null`, `[]` ou `{}`) : l'app affiche alors « En attente de la prochaine synchronisation » au lieu d'inventer du contenu. Une rubrique est considérée comme remplie dès que :

| Rubrique | Condition |
|---|---|
| `mails` | `dernier_tri` renseigné (ou au moins un élément dans `items`) |
| `veille_bia` | `dernier_controle` renseigné |
| `prix` | `dernier_controle` renseigné (ou au moins un produit) |
| `planning` | au moins un jour dans `jours` |
| `repas` | au moins une entrée dans `menu` |
| `courses` | `genere_le` renseigné (ou au moins un article) |

Ne remplissez jamais une rubrique avec des valeurs inventées ou d'exemple : écrivez uniquement ce que la tâche a réellement constaté.

### Ce que l'app stocke elle-même (localStorage)
L'utilisateur coche ses habitudes, priorités et courses, édite le frigo et ses habitudes **sur l'appareil**. Ces actions **ne sont pas écrites** dans `donnees.json` automatiquement. Elles y arrivent uniquement si l'utilisateur utilise **Export & sync → Exporter donnees.json** (fichier fusionné) et remplace le fichier. Conséquences :
- Si un `donnees.json` exporté par l'app est présent (`meta.exporte_depuis == "app"`), **conservez** les champs `historique`, `coche`, `fait` et `frigo` qu'il contient.
- Ne mettez jamais `coche`/`fait` à `false` sur des éléments existants sans raison : l'app considère la valeur locale prioritaire, mais un export ultérieur partirait de votre valeur.

---

## 2. Structure générale

```json
{
  "version": 1,
  "meta":       { ... },
  "habitudes":  [ ... ],
  "planning":   { ... },
  "repas":      { ... },
  "courses":    { ... },
  "frigo":      { ... },
  "mails":      { ... },
  "veille_bia": { ... },
  "prix":       { ... }
}
```

---

## 3. Sections

### 3.1 `meta`
| Champ | Type | Description |
|---|---|---|
| `derniere_mise_a_jour` | date-heure | Dernière écriture par une tâche. **Obligatoire.** |
| `fuseau` | string | `"Europe/Paris"` |
| `source` | string *(optionnel)* | Libre, ex. `"Tâches planifiées Claude"` |
| `exporte_le` / `exporte_depuis` | *(ajoutés par l'app à l'export)* | Ne pas modifier. |

### 3.2 `habitudes` — tableau (4 emplacements affichés sur « Aujourd'hui », 8 max)
```json
{ "id": "sport", "nom": "Sport 30 min", "icone": "🏃", "couleur": "#22c55e",
  "objectif_hebdo": 4, "historique": ["2026-11-26", "2026-11-27"] }
```
| Champ | Type | Règle |
|---|---|---|
| `id` | string | Unique, minuscules, sans espace. Immuable. |
| `nom` | string | Court (≤ 30 caractères). |
| `icone` | string | Un emoji. |
| `couleur` | string | Hex `#rrggbb`. |
| `objectif_hebdo` | entier 1–7 | Jours visés par semaine (lundi → dimanche). |
| `historique` | tableau de dates | Jours où l'habitude a été faite, triés croissants, sans doublon. Garder ≥ 60 jours (l'export de l'app garde 400 jours). |

La série (streak), les barres hebdo et les taux 7/30 jours sont **calculés par l'app** : ne les stockez pas.

### 3.3 `planning`
```json
{
  "semaine_du": "2026-11-23",
  "jours": {
    "2026-11-28": {
      "creneaux":  [ { "debut": "08:30", "fin": "09:15", "titre": "Footing 5 km", "categorie": "sante" } ],
      "priorites": [ { "id": "2026-11-28-p1", "titre": "Faire l'inventaire du frigo", "niveau": "haute", "fait": false } ]
    }
  }
}
```
- `semaine_du` : le **lundi** de la semaine couverte.
- `jours` : objet indexé par date. Mettre les 7 jours de la semaine ; un jour sans rien peut être omis.
- `creneaux[].debut` / `fin` : `HH:MM` (24 h). `fin` optionnel.
- `creneaux[].categorie` : `travail` | `sante` | `etude` | `perso` | `maison` | `autre` (définit la couleur).
- `priorites[].id` : unique, format recommandé `AAAA-MM-JJ-pN`. `niveau` : `haute` | `moyenne` | `basse`. `fait` *(optionnel, défaut false)*.

### 3.4 `repas` — menu de la semaine (généré le **dimanche**)
```json
{
  "semaine_du": "2026-11-23",
  "genere_le": "2026-11-22T18:00:00+01:00",
  "menu": [
    { "date": "2026-11-23", "jour": "lundi", "petit_dejeuner": "…", "dejeuner": "…", "diner": "…" }
  ]
}
```
- 7 entrées, du lundi au dimanche. L'écran « Aujourd'hui » affiche l'entrée dont `date` = aujourd'hui.
- `jour` : nom du jour en minuscules (informatif).

### 3.5 `courses` — liste générée le dimanche à partir du menu **et** de `frigo`
```json
{
  "genere_le": "2026-11-22T18:05:00+01:00",
  "base_sur": { "menu_semaine_du": "2026-11-23", "inventaire_du": "2026-11-21" },
  "rayons": [
    { "nom": "Fruits & légumes", "icone": "🥕",
      "articles": [ { "id": "fl-1", "nom": "Bananes", "quantite": "6", "coche": false } ] }
  ]
}
```
- **`genere_le` est la clé de la liste** : quand vous générez une nouvelle liste, changez `genere_le` → toutes les cases cochées sur l'appareil sont remises à zéro automatiquement (et les articles ajoutés à la main pour l'ancienne liste disparaissent).
- `articles[].id` : unique dans la liste (préfixe du rayon + numéro conseillé : `fl-1`, `cr-3`…).
- Rayons conseillés, dans l'ordre du magasin : `Fruits & légumes` 🥕, `Boucherie & poisson` 🐟, `Crèmerie` 🧀, `Épicerie` 🥫, `Surgelés` 🧊, `Boulangerie` 🥖, `Boissons` 🧃, `Maison & hygiène` 🧴.
- Ne pas mettre dans la liste ce qui est déjà présent en quantité suffisante dans `frigo.articles`.

### 3.6 `frigo` — inventaire du **samedi**
```json
{
  "date_inventaire": "2026-11-28",
  "articles": [ { "nom": "Yaourts nature", "quantite": "4", "peremption": "2026-12-03" } ],
  "notes": "Penser à finir le curry dimanche midi."
}
```
- `peremption` : date ou `null`. L'app signale « À finir » les produits périmant sous 2 jours.
- L'utilisateur peut éditer le frigo dans l'app : la version locale l'emporte tant que sa date de modification est ≥ `date_inventaire`. Pour imposer un nouvel inventaire, écrivez une `date_inventaire` plus récente.
- La tâche du dimanche doit **lire** cette section (idéalement depuis un export de l'app) avant de calculer `courses`.

### 3.7 `mails` — tri toutes les **5 h**
```json
{
  "dernier_tri": "2026-11-28T15:00:00+01:00",
  "intervalle_heures": 5,
  "stats": { "analyses": 37, "urgents": 1, "importants": 3, "info": 6, "ignores": 27 },
  "items": [
    { "id": "m-101", "priorite": "urgent", "expediteur": "Vie scolaire du lycée",
      "objet": "Autorisation de sortie à signer",
      "resume": "Document à retourner signé avant lundi 30/11.",
      "action": "Signer et renvoyer", "echeance": "2026-11-30",
      "recu_le": "2026-11-28T11:42:00+01:00" }
  ]
}
```
- `priorite` : `urgent` | `important` | `info`. Le nombre d'`urgent` apparaît en pastille rouge sur l'onglet Veilles.
- `items` : **remplacer** la liste à chaque tri par les mails encore à traiter (10 max, les plus importants). `action`, `echeance` optionnels (`null`).
- Ne jamais recopier le corps complet d'un mail ni de données sensibles (codes, mots de passe, IBAN) : un résumé d'une ou deux phrases suffit.
- Le « prochain tri » affiché = `dernier_tri` + `intervalle_heures`.

### 3.8 `veille_bia` — inscription BIA 2027, Académie de Bordeaux
```json
{
  "intitule": "Inscription BIA 2027 – Académie de Bordeaux",
  "statut": "bientot",
  "message": "Inscriptions pas encore ouvertes…",
  "dernier_controle": "2026-11-28T08:00:00+01:00",
  "prochain_controle": "2026-11-29T08:00:00+01:00",
  "source_url": "https://www.ac-bordeaux.fr",
  "dates_cles": [ { "libelle": "Ouverture des inscriptions", "date": "2026-12-07", "confirmee": false } ],
  "historique": [ { "date": "2026-11-28T08:00:00+01:00", "statut": "bientot", "note": "Aucune publication nouvelle." } ]
}
```
- `statut` : `ouvert` | `ferme` | `bientot` | `inconnu`.
- `message` : une phrase factuelle sur ce qui a été constaté. Mettre l'URL exacte de la page officielle trouvée dans `source_url`.
- `dates_cles[].confirmee` : `true` seulement si la date figure sur une source officielle ; sinon `false` (affichée « Estimée »).
- `historique` : ajouter une entrée en tête à chaque contrôle, garder les 30 dernières.
- **Toujours** mettre à jour `dernier_controle`, même si rien n'a changé.

### 3.9 `prix` — surveillance de prix
```json
{
  "dernier_controle": "2026-11-28T14:00:00+01:00",
  "produits": [
    { "id": "casque", "nom": "Casque Sony WH-1000XM5", "marchand": "Amazon",
      "url": "https://…", "prix_actuel": 279.0, "prix_cible": 280.0, "devise": "EUR",
      "historique": [ { "date": "2026-11-27", "prix": 299.0 }, { "date": "2026-11-28", "prix": 279.0 } ] }
  ]
}
```
- Prix en **nombre** (point décimal), jamais en chaîne (`279.0`, pas `"279,00 €"`).
- À chaque contrôle : mettre à jour `prix_actuel` **et** ajouter `{date, prix}` à la fin de `historique` (une entrée par jour max : remplacer celle du jour si elle existe). Garder 90 entrées max.
- `historique` trié par date croissante ; **le dernier élément doit égaler `prix_actuel`**. L'app calcule la variation entre les deux derniers éléments.
- Une « baisse » est signalée si `prix_actuel` < avant-dernier prix, ou si `prix_actuel` ≤ `prix_cible`.

---

## 4. Calendrier des tâches recommandé

| Tâche | Fréquence | Sections écrites |
|---|---|---|
| Tri des mails | toutes les 5 h | `mails`, `meta` |
| Veille BIA 2027 | 1×/jour (8 h) | `veille_bia`, `meta` |
| Surveillance de prix | 1×/jour | `prix`, `meta` |
| Inventaire frigo (rappel / saisie) | samedi | `frigo`, `meta` |
| Menu + liste de courses + planning | dimanche soir | `repas`, `courses`, `planning`, `meta` |

## 5. Vérification avant d'écrire
- [ ] Le fichier se parse (`python3 -m json.tool donnees.json`).
- [ ] `meta.derniere_mise_a_jour` mis à jour.
- [ ] Aucune autre section n'a été modifiée ou vidée.
- [ ] Les `id` existants sont inchangés ; les nouveaux sont uniques.
- [ ] Dates au format `AAAA-MM-JJ`, heures avec fuseau.

## 6. Publication
Après l'écriture, lancer `./sync.sh` depuis le dossier de l'app : il valide le JSON puis publie `donnees.json` sur GitHub Pages
(inutile si `./sync.sh --watch` tourne déjà). Les données publiées sont **publiques** : ne jamais y écrire de numéros de compte,
codes, mots de passe, adresses ou contenus de mails complets.
