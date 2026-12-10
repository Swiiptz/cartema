#!/usr/bin/env bash
# Pose le jeton de vérification Ko-fi dans la base (10/12/2026), sans l'afficher ni l'écrire dans le dépôt.
#   1. Ko-fi › Settings › More › API : copier le « Verification Token ».
#   2. sudo nano /opt/cartema/serveur/kofi.env  →  KOFI_JETON=<le jeton>
#   3. sudo bash serveur/kofi-jeton.sh
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
[ "$(id -u)" -eq 0 ] || { echo "à lancer en root"; exit 1; }
jeton=$(grep '^KOFI_JETON=' "$ICI/kofi.env" 2>/dev/null | cut -d= -f2- | tr -d '\r"'"'"' ')
[ -n "$jeton" ] || { echo "KOFI_JETON vide dans $ICI/kofi.env"; exit 1; }
# Le jeton passe par une variable d'environnement (ni dans la ligne de commande, ni à l'écran).
export KOFI_JETON="$jeton"
docker exec -i -e KOFI_JETON supabase-db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -Xq >/dev/null <<'SQL'
\getenv jeton KOFI_JETON
select private.set_kofi_token(:'jeton');
SQL
echo "Jeton Ko-fi enregistré (${#jeton} caractères)."
