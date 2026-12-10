#!/usr/bin/env bash
# Installé en /usr/local/bin/cartema-sauvegarde par installer.sh. Seule commande permise à la clé
# SSH de la sauvegarde GitHub : écrit la sauvegarde sur la sortie standard, rien d'autre.
#   base      export de la base (mêmes schémas et exclusions qu'avant la migration)
#   fichiers  archive tar des fichiers du stockage (illustrations, contributions, concours)
set -euo pipefail

case "${1:-}" in
  base)
    exec docker exec supabase-db pg_dump -U supabase_admin -d postgres \
      --format=custom --no-owner --no-privileges \
      --schema=public --schema=private --schema=auth --schema=storage \
      --exclude-table-data='auth.sessions' --exclude-table-data='auth.refresh_tokens' \
      --exclude-table-data='auth.audit_log_entries' --exclude-table-data='auth.flow_state' \
      --exclude-table-data='auth.one_time_tokens'
    ;;
  fichiers)
    exec tar -C /opt/supabase/volumes/storage -cf - .
    ;;
  *)
    echo "Usage : cartema-sauvegarde base|fichiers" >&2
    exit 2
    ;;
esac
