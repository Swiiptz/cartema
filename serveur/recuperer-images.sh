#!/usr/bin/env bash
# Récupération automatique des fichiers restés chez l'ancien projet Supabase (10/12/2026).
# Le projet hébergé est bloqué (quota de trafic dépassé) jusqu'au début de sa nouvelle période, le 20/12.
# Lancé chaque heure les 21 et 22/12 par cartema-images.timer (installé par « sudo bash serveur/recuperer-images.sh installer ») :
#   1. vérifie que l'ancien stockage répond de nouveau (pas de 402) ;
#   2. copie illustrations, contributions et dessins du concours (bascule.sh fichiers : les fichiers déjà copiés sont sautés) ;
#   3. une fois tout copié sans échec, désactive la minuterie.
# Journal : /var/log/cartema-images.log. Il faut ANCIENNE_CLE_SERVICE dans serveur/bascule.env.
set -uo pipefail
# Dépôt sur le serveur (bascule.sh, bascule.env) ; le script lui-même est installé dans /usr/local/bin.
ICI=/opt/cartema/serveur
JOURNAL=/var/log/cartema-images.log

if [ "${1:-}" = installer ]; then
  [ "$(id -u)" -eq 0 ] || { echo "à lancer en root"; exit 1; }
  install -m 755 "$0" /usr/local/bin/cartema-recuperer-images
  cat > /etc/systemd/system/cartema-images.service <<EOF
[Unit]
Description=Cartema : récupération des fichiers de l'ancien projet Supabase
After=docker.service network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/bin/cartema-recuperer-images
EOF
  cat > /etc/systemd/system/cartema-images.timer <<'EOF'
[Unit]
Description=Cartema : récupération des fichiers, chaque heure les 21 et 22/12/2026
[Timer]
OnCalendar=2026-12-21,22 *:05:00 Europe/Paris
Persistent=true
[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now cartema-images.timer
  systemctl list-timers cartema-images.timer --no-pager
  exit 0
fi

exec >> "$JOURNAL" 2>&1
echo "=== $(date '+%F %T') ==="

cle=$(grep '^ANCIENNE_CLE_SERVICE=' "$ICI/bascule.env" 2>/dev/null | cut -d= -f2- | tr -d '\r"'"'")
if [ -z "$cle" ]; then echo "ANCIENNE_CLE_SERVICE vide dans bascule.env : rien à faire."; exit 1; fi

# L'ancien stockage répond-il ? (402 = encore bloqué)
url=$(grep '^ANCIENNE_URL=' "$ICI/bascule.env" | cut -d= -f2- | tr -d '\r"'"'" | sed 's#/$##')
# Clé secrète sb_secret_… : en-tête apikey seul ; ancienne clé service_role (JWT) : aussi en Bearer.
auth=(); case "$cle" in eyJ*) auth=(-H "Authorization: Bearer $cle") ;; esac
code=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$url/storage/v1/bucket" -H "apikey: $cle" "${auth[@]}")
if [ "$code" = 402 ] || [ "$code" = 000 ]; then echo "Ancien projet encore bloqué ou injoignable (code $code). Nouvel essai dans une heure."; exit 1; fi

if bash "$ICI/bascule.sh" fichiers; then
  echo "Tous les fichiers sont copiés. Minuterie désactivée."
  systemctl disable --now cartema-images.timer
else
  echo "Copie incomplète : nouvel essai dans une heure (les fichiers déjà copiés sont sautés)."
  exit 1
fi
