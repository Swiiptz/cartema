#!/usr/bin/env bash
# Bascule des données de Supabase (hébergé) vers le serveur, étape par étape. En root, sur le serveur,
# après installer.sh. Variables de l'ancien projet dans serveur/bascule.env (voir bascule.env.example).
#
#   bash serveur/bascule.sh structure   tables, fonctions, règles et tâches planifiées (migrations du dépôt)
#   bash serveur/bascule.sh donnees     copie des données du jeu et des comptes (remplace tout sur le serveur)
#   bash serveur/bascule.sh fichiers    copie des illustrations, contributions et dessins de concours
#   bash serveur/bascule.sh adresses    remplace l'adresse de l'ancien stockage dans les données copiées
#   bash serveur/bascule.sh verifier    compare l'ancien projet et le serveur (lignes, fichiers, structure)
#   bash serveur/bascule.sh gel         ancien projet en lecture seule, tâches planifiées arrêtées (jour J)
#   bash serveur/bascule.sh degel       annule le gel (retour en arrière)
#   bash serveur/bascule.sh ouvrir      marque le serveur « en service » : donnees refusera ensuite d'écraser
#
# Répétition : structure, donnees, fichiers, adresses, verifier (sans gel ; l'ancien projet reste en service).
# Jour J : gel, donnees, fichiers, adresses, verifier, puis bascule du site, puis ouvrir.
set -euo pipefail

ICI="$(cd "$(dirname "$0")" && pwd)"
DEPOT="$(dirname "$ICI")"
SB=/opt/supabase
TRAVAIL=/opt/cartema-bascule
EN_SERVICE="$SB/EN_SERVICE"

erreur() { printf '\033[1;31mErreur : %s\033[0m\n' "$*" >&2; exit 1; }
etape() { printf '\n\033[1;33m== %s\033[0m\n' "$*"; }
env_sb() { grep "^$1=" "$SB/.env" | head -1 | cut -d= -f2-; }

[ "$(id -u)" -eq 0 ] || erreur "à lancer en root."
[ -f "$SB/.env" ] || erreur "Supabase n'est pas installé ($SB/.env absent) : lancer installer.sh."
[ -f "$ICI/bascule.env" ] || erreur "$ICI/bascule.env manquant : copier bascule.env.example et le remplir."
# Lecture ligne à ligne, sans passer par le shell : un mot de passe peut contenir & ; $ ou des espaces.
ANCIENNE_BASE=; ANCIENNE_URL=; ANCIENNE_CLE_SERVICE=
while IFS= read -r ligne || [ -n "$ligne" ]; do
  ligne="${ligne%$'\r'}"
  case "$ligne" in ANCIENNE_BASE=*|ANCIENNE_URL=*|ANCIENNE_CLE_SERVICE=*) ;; *) continue ;; esac
  valeur="${ligne#*=}"
  case "$valeur" in \"*\") valeur="${valeur:1:-1}" ;; \'*\') valeur="${valeur:1:-1}" ;; esac
  printf -v "${ligne%%=*}" '%s' "$valeur"
done < "$ICI/bascule.env"
ANCIENNE_URL="${ANCIENNE_URL%/}"
# Chaque étape ne demande que ce qu'elle utilise (sans la clé, on peut copier base et adresses).
requiert() { local v; for v in "$@"; do [ -n "${!v:-}" ] || erreur "$v vide dans bascule.env."; done; }
NOUVELLE_URL="https://$(env_sb PROXY_DOMAIN)"
mkdir -p "$TRAVAIL"; chmod 700 "$TRAVAIL"

# psql et pg_dump du conteneur de la base (Postgres 17, comme l'ancien projet).
local_sql() { docker exec -i supabase-db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -X -q "$@"; }
ancien_sql() { docker exec -i -e PGCONNECT_TIMEOUT=20 supabase-db psql "$ANCIENNE_BASE" -v ON_ERROR_STOP=1 -X -q "$@"; }

# Nombre de lignes par table : une seule requête, mêmes tables des deux côtés.
SQL_COMPTES="select s||'.'||t||E'\t'||(xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', s, t), false, true, '')))[1]::text
from (select table_schema s, table_name t from information_schema.tables
      where table_type = 'BASE TABLE' and (table_schema in ('public','private')
        or (table_schema, table_name) in (('auth','users'),('auth','identities'),('storage','objects'),('storage','buckets')))) x
order by 1;"

structure() {
  etape "Structure : migrations du dépôt"
  local existe
  existe=$(local_sql -tAc "select to_regclass('public.profiles') is not null")
  [ "$existe" = f ] || erreur "la structure existe déjà sur le serveur (public.profiles). Rien à faire."
  # Sans TLS : le pooler n'écoute que sur le serveur lui-même (127.0.0.1).
  local url
  url="postgresql://postgres.$(env_sb POOLER_TENANT_ID):$(env_sb POSTGRES_PASSWORD)@127.0.0.1:$(env_sb POSTGRES_PORT)/postgres?sslmode=disable"
  (cd "$DEPOT" && supabase db push --db-url "$url" --include-all --yes)
  local_sql -tAc "select count(*) || ' tâches planifiées : ' || string_agg(jobname, ', ') from cron.job"
}

donnees() {
  requiert ANCIENNE_BASE
  [ ! -f "$EN_SERVICE" ] || erreur "le serveur est en service ($EN_SERVICE) : copier les données effacerait les parties jouées depuis."
  etape "Export de l'ancien projet (jeu et comptes)"
  docker exec supabase-db rm -f /tmp/jeu.dump /tmp/comptes.dump
  docker exec -e PGCONNECT_TIMEOUT=20 supabase-db pg_dump "$ANCIENNE_BASE" --data-only --format=custom \
    --schema=public --schema=private --file=/tmp/jeu.dump
  # Comptes : identifiants et mots de passe (chiffrés). Sessions exclues : chacun se reconnecte une fois.
  docker exec -e PGCONNECT_TIMEOUT=20 supabase-db pg_dump "$ANCIENNE_BASE" --data-only --format=custom \
    --table=auth.users --table=auth.identities --table=auth.mfa_factors --file=/tmp/comptes.dump
  etape "Vidage du serveur (données posées par les migrations)"
  local_sql <<'SQL'
do $$ declare l text; begin
  select string_agg(format('%I.%I', schemaname, tablename), ', ') into l
    from pg_tables where schemaname in ('public','private');
  execute 'truncate auth.users cascade';
  if l is not null then execute 'truncate ' || l || ' cascade'; end if;
end $$;
SQL
  etape "Import (déclencheurs coupés : rien n'est recalculé, les données arrivent telles quelles)"
  docker exec supabase-db pg_restore -U supabase_admin -d postgres --data-only --disable-triggers \
    --single-transaction --exit-on-error /tmp/comptes.dump
  docker exec supabase-db pg_restore -U supabase_admin -d postgres --data-only --disable-triggers \
    --single-transaction --exit-on-error /tmp/jeu.dump
  docker exec supabase-db rm -f /tmp/jeu.dump /tmp/comptes.dump
  local_sql -tAc "select count(*) || ' comptes' from auth.users"
}

fichiers() {
  requiert ANCIENNE_BASE ANCIENNE_URL ANCIENNE_CLE_SERVICE
  etape "Liste des fichiers de l'ancien projet"
  ancien_sql -tAc "copy (select bucket_id, name, coalesce(metadata->>'mimetype',''), coalesce(metadata->>'cacheControl',''), coalesce(metadata->>'size','')
                       from storage.objects where name not like '%.emptyFolderPlaceholder' order by 1, 2) to stdout" > "$TRAVAIL/fichiers.tsv"
  local_sql -tAc "copy (select bucket_id, name, coalesce(metadata->>'size','') from storage.objects) to stdout" > "$TRAVAIL/deja.tsv"
  echo "$(wc -l < "$TRAVAIL/fichiers.tsv") fichiers à l'ancien projet, $(wc -l < "$TRAVAIL/deja.tsv") déjà sur le serveur."
  etape "Copie (les fichiers déjà copiés à l'identique sont sautés)"
  docker run --rm -v "$ICI:/s:ro" -v "$TRAVAIL:/w:ro" \
    -e ANCIENNE_URL="$ANCIENNE_URL" -e ANCIENNE_CLE="$ANCIENNE_CLE_SERVICE" \
    -e NOUVELLE_URL="$NOUVELLE_URL" -e NOUVELLE_CLE="$(env_sb SERVICE_ROLE_KEY)" \
    node:22-slim node /s/bascule-fichiers.mjs /w/fichiers.tsv /w/deja.tsv
}

adresses() {
  requiert ANCIENNE_URL
  etape "Adresses : $ANCIENNE_URL → $NOUVELLE_URL"
  # Les illustrations sont enregistrées avec leur adresse complète (characters.art_path, versions…).
  # Déclencheurs coupés : changer art_path déclencherait on_character_art_change (nouvelle version).
  local_sql -v ancienne="$ANCIENNE_URL" -v nouvelle="$NOUVELLE_URL" <<'SQL'
begin;
set local session_replication_role = replica;
select set_config('cartema.ancienne', :'ancienne', true) as _a, set_config('cartema.nouvelle', :'nouvelle', true) as _b \gset
do $$
declare
  r record; n bigint; total bigint := 0;
  a text := current_setting('cartema.ancienne'); b text := current_setting('cartema.nouvelle');
begin
  for r in
    select c.table_schema s, c.table_name t, c.column_name col, c.data_type d
      from information_schema.columns c
      join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
     where c.table_schema in ('public','private') and c.is_generated = 'NEVER'
       and c.data_type in ('text','character varying','jsonb','json')
  loop
    if r.d in ('jsonb','json') then
      execute format('update %I.%I set %I = replace(%I::text, %L, %L)::%s where %I::text like %L',
                     r.s, r.t, r.col, r.col, a, b, r.d, r.col, '%' || a || '%');
    else
      execute format('update %I.%I set %I = replace(%I, %L, %L) where %I like %L',
                     r.s, r.t, r.col, r.col, a, b, r.col, '%' || a || '%');
    end if;
    get diagnostics n = row_count;
    if n > 0 then raise notice '%.%.% : % lignes', r.s, r.t, r.col, n; total := total + n; end if;
  end loop;
  raise notice 'Total : % valeurs modifiées', total;
end $$;
commit;
SQL
}

verifier() {
  requiert ANCIENNE_BASE ANCIENNE_URL
  etape "Lignes par table (ancien projet / serveur)"
  ancien_sql -tAc "$SQL_COMPTES" > "$TRAVAIL/ancien.tsv"
  local_sql -tAc "$SQL_COMPTES" > "$TRAVAIL/serveur.tsv"
  if diff <(grep -v '^storage\.objects' "$TRAVAIL/ancien.tsv") <(grep -v '^storage\.objects' "$TRAVAIL/serveur.tsv") > "$TRAVAIL/ecarts.txt"; then
    echo "Identiques : $(wc -l < "$TRAVAIL/serveur.tsv") tables."
  else
    echo "Écarts (< ancien, > serveur) :"; cat "$TRAVAIL/ecarts.txt"
    echo "Sans gel de l'ancien projet, de petits écarts sur les tables vivantes sont normaux."
  fi
  echo "Fichiers : ancien $(grep '^storage\.objects' "$TRAVAIL/ancien.tsv" | cut -f2), serveur $(grep '^storage\.objects' "$TRAVAIL/serveur.tsv" | cut -f2)"

  etape "Structure (fonctions, tables, règles d'accès)"
  # Fins de ligne et espaces en fin de ligne ignorés : les migrations envoyées depuis Windows gardent des CRLF.
  local filtre='s/\r$//; s/[[:space:]]*$//; /^--/d; /^SET /d; /^SELECT pg_catalog/d; /^\\restrict/d; /^\\unrestrict/d; /^$/d'
  docker exec -e PGCONNECT_TIMEOUT=20 supabase-db pg_dump "$ANCIENNE_BASE" --schema-only --no-owner --no-privileges \
    --schema=public --schema=private | sed "$filtre" > "$TRAVAIL/structure-ancien.sql"
  docker exec supabase-db pg_dump -U supabase_admin -d postgres --schema-only --no-owner --no-privileges \
    --schema=public --schema=private | sed "$filtre" > "$TRAVAIL/structure-serveur.sql"
  if diff "$TRAVAIL/structure-ancien.sql" "$TRAVAIL/structure-serveur.sql" > "$TRAVAIL/structure.diff"; then
    echo "Structure identique."
  else
    echo "Structure différente : $(grep -c '^[<>]' "$TRAVAIL/structure.diff") lignes, détail dans $TRAVAIL/structure.diff"
  fi

  etape "Serveur"
  local_sql -tAc "select 'Adresses de l''ancien stockage restantes : ' || count(*) from public.characters where art_path like '%' || '$ANCIENNE_URL' || '%'"
  local_sql -tAc "select 'Tâche ' || jobname || ' : ' || schedule || case when active then '' else ' (ARRÊTÉE)' end from cron.job order by 1"
}

# Gel : une session garde un verrou EXCLUSIVE sur toutes les tables du jeu. Les lectures (pg_dump,
# vérifications) passent, toute écriture attend puis échoue (délai de 8 s des joueurs). Un réglage
# « lecture seule » par rôle ne suffit pas : l'API ouvre ses transactions en écriture explicitement.
gel() {
  requiert ANCIENNE_BASE
  etape "Gel de l'ancien projet"
  ancien_sql -c "select count(cron.alter_job(jobid, active := false)) || ' tâches planifiées arrêtées' from cron.job" -tA
  docker exec -d supabase-db psql "$ANCIENNE_BASE" -X -q -v ON_ERROR_STOP=1 \
    -c "set application_name = 'cartema-gel'" -c "set statement_timeout = 0" -c "begin" \
    -c "do \$\$ declare l text; begin
          select string_agg(format('%I.%I', schemaname, tablename), ', ') into l from pg_tables where schemaname in ('public','private');
          execute 'lock table ' || l || ' in exclusive mode';
        end \$\$" \
    -c "select pg_sleep(14400)"
  local i etat=""
  for i in $(seq 1 30); do
    etat=$(ancien_sql -tAc "select wait_event from pg_stat_activity where application_name = 'cartema-gel' and state = 'active'")
    [ "$etat" = PgSleep ] && break
    sleep 2
  done
  [ "$etat" = PgSleep ] || { degel; erreur "le verrou n'a pas pu être posé (gel annulé)."; }
  echo "Ancien projet gelé (4 h au plus) : ouvrir un booster sur le site doit maintenant échouer."
}

degel() {
  requiert ANCIENNE_BASE
  etape "Dégel de l'ancien projet"
  ancien_sql -tAc "select count(pg_terminate_backend(pid)) || ' verrou levé' from pg_stat_activity where application_name = 'cartema-gel'"
  ancien_sql -tAc "select count(cron.alter_job(jobid, active := true)) || ' tâches planifiées relancées' from cron.job"
  echo "Ancien projet de nouveau en service."
}

ouvrir() {
  date -u +%FT%TZ > "$EN_SERVICE"
  echo "Serveur marqué en service ($EN_SERVICE). « donnees » est désormais refusé."
}

case "${1:-}" in
  structure|donnees|fichiers|adresses|verifier|gel|degel|ouvrir) "$1" ;;
  *) sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
