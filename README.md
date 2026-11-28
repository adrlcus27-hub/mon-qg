# Mon QG

PWA personnelle : habitudes, planning, repas & courses, tri des mails, veille BIA 2027 et surveillance de prix.
Aucune dépendance, aucun build : des fichiers statiques.

| Fichier | Rôle |
|---|---|
| `index.html`, `styles.css`, `app.js` | L'application |
| `donnees.json` | **Toutes les données** (mises à jour par les tâches planifiées) |
| `INSTRUCTIONS_CLAUDE.md` | Schéma exact de `donnees.json` pour les tâches planifiées |
| `manifest.json`, `sw.js`, `icons/` | Installation sur l'écran d'accueil + fonctionnement hors ligne |

## Tester sur le Mac
```bash
cd ~/Desktop/DASHBOARD && python3 -m http.server 8765
```
Puis ouvrir http://localhost:8765. (Ajouter `?date=2026-11-28` à l'URL pour simuler un autre jour.)

## Mise en ligne sur GitHub Pages (gratuit)
> ⚠️ Avec un compte GitHub gratuit, le dépôt **et** le site sont **publics** : tout le contenu de `donnees.json` (résumés de mails, planning, prix…) est lisible par quiconque connaît l'adresse. Le site est exclu des moteurs de recherche (`robots.txt` + `noindex`), mais ce n'est pas une protection. N'y mettez rien de sensible.

1. Créez un dépôt **vide** sur https://github.com/new (nom : `mon-qg`, Public, sans README).
2. Créez un jeton d'accès : https://github.com/settings/personal-access-tokens/new → *Only select repositories* : `mon-qg` → *Repository permissions* → **Contents : Read and write**. Copiez le jeton.
3. Dans le Terminal :
   ```bash
   cd ~/Desktop/DASHBOARD && ./sync.sh init https://github.com/VOTRE-PSEUDO/mon-qg.git
   ```
   Identifiant = votre pseudo GitHub, mot de passe = **le jeton** (il est ensuite mémorisé dans le trousseau).
4. Sur GitHub : dépôt → **Settings → Pages** → *Source* : **Deploy from a branch**, *Branch* : `main` / `(root)` → **Save**.
5. Après 1 à 2 minutes, l'app est en ligne sur `https://VOTRE-PSEUDO.github.io/mon-qg/`.

## Installer sur iPhone / iPad
Ouvrez l'adresse ci-dessus dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil**. Sur Mac : Safari → **Fichier → Ajouter au Dock**.

## Publier les mises à jour (`sync.sh`)
| Commande | Effet |
|---|---|
| `./sync.sh` | Publie `donnees.json` s'il a changé (à lancer à la fin d'une tâche planifiée) |
| `./sync.sh --watch` | Surveille `donnees.json` et le publie automatiquement à chaque modification |
| `./sync.sh --tout` | Publie aussi le code (après une modification de l'app) |

Un `donnees.json` invalide n'est jamais publié. GitHub Pages met jusqu'à ~10 min à servir la nouvelle version.

## Synchronisation
- Les coches (habitudes, priorités, courses) et le frigo sont enregistrés **sur l'appareil** (localStorage).
- **Export & sync → Exporter donnees.json** produit un fichier fusionné (données + coches) à déposer à la place de `donnees.json` pour que les tâches planifiées et vos autres appareils en tiennent compte.
- **Importer** recharge un `donnees.json` sur l'appareil.

Après une modification de `index.html`, `styles.css` ou `app.js`, incrémentez `VERSION` dans `sw.js` pour forcer la mise à jour sur les appareils.
