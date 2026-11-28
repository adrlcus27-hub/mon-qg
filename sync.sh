#!/bin/bash
# =====================================================================
#  Mon QG — publication sur GitHub Pages
#
#  ./sync.sh init <url-du-depot>   Première mise en ligne (une seule fois)
#  ./sync.sh                       Publie donnees.json s'il a changé
#  ./sync.sh --watch               Surveille donnees.json et publie à chaque modification
#  ./sync.sh --tout                Publie tous les fichiers modifiés (code compris)
#
#  Variable optionnelle : INTERVALLE=10 (secondes entre deux vérifications en mode --watch)
# =====================================================================
set -u
cd "$(dirname "$0")" || exit 1

FICHIER="donnees.json"
INTERVALLE="${INTERVALLE:-10}"

log() { echo "[$(date '+%H:%M:%S')] $*"; }

json_valide() {
  python3 -c 'import json,sys; json.load(open(sys.argv[1], encoding="utf-8"))' "$FICHIER" 2>/dev/null
}

pousser() {
  if git push -q 2>/dev/null; then return 0; fi
  # Le dépôt distant a peut-être bougé : on récupère puis on réessaie
  git pull -q --rebase --autostash && git push -q
}

publier() {
  local mode="${1:-donnees}"
  if [ "$mode" = "donnees" ] || [ -n "$(git status --porcelain -- "$FICHIER")" ]; then
    if ! json_valide; then
      log "⚠️  $FICHIER n'est pas un JSON valide : publication annulée."
      return 1
    fi
  fi
  if [ "$mode" = "tout" ]; then git add -A; else git add -- "$FICHIER"; fi
  if git diff --cached --quiet; then
    log "Rien de nouveau à publier."
    return 0
  fi
  local message="Mise à jour des données – $(date '+%Y-%m-%d %H:%M')"
  [ "$mode" = "tout" ] && message="Mise à jour de l'app – $(date '+%Y-%m-%d %H:%M')"
  git commit -q -m "$message"
  if pousser; then
    log "✅ Publié en ligne (visible sur les appareils d'ici 1 à 10 min)."
  else
    log "❌ Échec de l'envoi vers GitHub (connexion ou identifiants). Le commit est gardé, il partira au prochain essai."
    return 1
  fi
}

initialiser() {
  local url="${1:-}"
  if [ -z "$url" ]; then
    echo "Usage : ./sync.sh init https://github.com/VOTRE-PSEUDO/mon-qg.git"
    exit 1
  fi
  [ -d .git ] || git init -q -b main
  if [ -z "$(git config user.name)" ]; then
    read -r -p "Votre nom (affiché dans l'historique GitHub) : " nom
    git config user.name "$nom"
  fi
  if [ -z "$(git config user.email)" ]; then
    echo "Astuce : utilisez l'adresse « noreply » de GitHub pour garder votre e-mail privé"
    echo "(GitHub → Settings → Emails → « Keep my email addresses private »)."
    read -r -p "E-mail du compte GitHub : " mail
    git config user.email "$mail"
  fi
  git config credential.helper osxkeychain   # mémorise le jeton dans le trousseau macOS
  if git remote get-url origin >/dev/null 2>&1; then
    git remote set-url origin "$url"
  else
    git remote add origin "$url"
  fi
  json_valide || { log "⚠️  $FICHIER invalide, corrigez-le avant la mise en ligne."; exit 1; }
  git add -A
  git diff --cached --quiet || git commit -q -m "Mon QG – mise en ligne initiale"
  log "Envoi vers GitHub… (si on vous demande un mot de passe, collez votre jeton d'accès GitHub)"
  if git push -u origin main; then
    log "✅ Code envoyé. Activez maintenant GitHub Pages (Settings → Pages → Branch : main / root)."
  else
    log "❌ Envoi impossible. Vérifiez l'URL du dépôt et votre jeton d'accès."
    exit 1
  fi
}

surveiller() {
  log "👀 Surveillance de $FICHIER (toutes les ${INTERVALLE}s). Ctrl+C pour arrêter."
  local dernier courant
  dernier=$(stat -f %m "$FICHIER" 2>/dev/null || echo 0)
  publier donnees   # publie d'éventuelles modifications en attente
  while true; do
    sleep "$INTERVALLE"
    courant=$(stat -f %m "$FICHIER" 2>/dev/null || echo 0)
    if [ "$courant" != "$dernier" ]; then
      sleep 2        # laisse l'écriture se terminer
      dernier=$(stat -f %m "$FICHIER" 2>/dev/null || echo 0)
      log "Modification détectée."
      publier donnees
    fi
  done
}

case "${1:-}" in
  init)      initialiser "${2:-}" ;;
  --watch|-w) surveiller ;;
  --tout|-a) publier tout ;;
  ""|--une-fois) publier donnees ;;
  *) sed -n '2,12p' "$0" ;;
esac
