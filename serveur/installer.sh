#!/usr/bin/env bash
# Installe Supabase auto-hébergé pour Cartema sur un serveur Ubuntu 24.04 ou 26.04 neuf (OVH VPS-2).
# À lancer en root depuis une copie du dépôt :
#   git clone https://github.com/Swiiptz/cartema /opt/cartema
#   cp /opt/cartema/serveur/cartema.env.example /opt/cartema/serveur/cartema.env   # puis le remplir
#   bash /opt/cartema/serveur/installer.sh
# Relançable sans risque : ne régénère jamais les secrets d'une installation existante.
set -euo pipefail

# Version de la configuration officielle de Supabase (docker/ du dépôt supabase/supabase), figée.
SUPABASE_COMMIT=ce6c5e71faf021016a4da1fe9cbb51a65750c972
# Même version de la CLI que package.json.
CLI_VERSION=2.119.0
CIBLE=/opt/supabase
ICI="$(cd "$(dirname "$0")" && pwd)"
VARS="$ICI/cartema.env"

etape() { printf '\n\033[1;33m== %s\033[0m\n' "$*"; }
erreur() { printf '\033[1;31mErreur : %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || erreur "à lancer en root (sudo -i)."
. /etc/os-release
case "$VERSION_ID" in 24.04|26.04) ;; *) erreur "prévu pour Ubuntu 24.04 ou 26.04 (trouvé : $PRETTY_NAME)." ;; esac
[ -f "$VARS" ] || erreur "$VARS manquant : copier cartema.env.example et le remplir."
set -a; . "$VARS"; set +a
for v in DOMAINE SITE SMTP_HOTE SMTP_PORT SMTP_UTILISATEUR SMTP_MOT_DE_PASSE SMTP_EXPEDITEUR DISCORD_CLIENT_ID DISCORD_SECRET; do
  [ -n "${!v:-}" ] || erreur "$v est vide dans $VARS."
done
case "$DOMAINE" in http*|*/*) erreur "DOMAINE sans https:// ni / (ex. vps-1a2b3c4d.vps.ovh.net)." ;; esac

etape "Mises à jour du système"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get upgrade -y -qq
apt-get install -y -qq ca-certificates curl git ufw fail2ban unattended-upgrades openssl >/dev/null
# Correctifs de sécurité installés chaque nuit, sans redémarrage automatique.
dpkg-reconfigure -f noninteractive unattended-upgrades

etape "Pare-feu : SSH, HTTP et HTTPS seulement"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null
systemctl enable --now fail2ban >/dev/null

etape "Docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
fi
# Journaux des conteneurs limités, sinon ils remplissent le disque.
if [ ! -f /etc/docker/daemon.json ]; then
  echo '{"log-driver":"json-file","log-opts":{"max-size":"20m","max-file":"3"}}' > /etc/docker/daemon.json
  systemctl restart docker
fi

etape "CLI Supabase $CLI_VERSION (migrations)"
if ! supabase --version 2>/dev/null | grep -q "$CLI_VERSION"; then
  curl -fsSL -o /tmp/supabase.deb \
    "https://github.com/supabase/cli/releases/download/v${CLI_VERSION}/supabase_${CLI_VERSION}_linux_$(dpkg --print-architecture).deb"
  dpkg -i /tmp/supabase.deb >/dev/null
  rm /tmp/supabase.deb
fi

etape "Configuration officielle de Supabase"
if [ ! -f "$CIBLE/docker-compose.yml" ]; then
  tmp=$(mktemp -d)
  git -C "$tmp" init -q
  git -C "$tmp" remote add origin https://github.com/supabase/supabase
  git -C "$tmp" fetch -q --depth 1 origin "$SUPABASE_COMMIT"
  git -C "$tmp" sparse-checkout set docker
  git -C "$tmp" checkout -q FETCH_HEAD
  mkdir -p "$CIBLE"
  cp -a "$tmp/docker/." "$CIBLE/"
  rm -rf "$tmp"
fi
cd "$CIBLE"

# Remplace KEY=… dans .env (ajoute la ligne si la clé n'existe pas).
regle() {
  local cle=$1 val=$2
  if grep -q "^${cle}=" .env; then
    # Valeurs passées par l'environnement : awk -v interpréterait les \ d'un mot de passe.
    K="$cle" V="$val" awk 'BEGIN{FS="="} $1==ENVIRON["K"]{print ENVIRON["K"] "=" ENVIRON["V"]; next} {print}' .env > .env.tmp
    mv .env.tmp .env
  else
    printf '%s=%s\n' "$cle" "$val" >> .env
  fi
}

if [ ! -f .env ]; then
  etape "Génération des secrets (une seule fois)"
  cp .env.example .env
  sh utils/generate-keys.sh --update-env >/dev/null
  regle POOLER_TENANT_ID "cartema"
fi
chmod 600 .env

etape "Réglages de Cartema"
regle COMPOSE_FILE "docker-compose.yml:docker-compose.caddy.yml:docker-compose.cartema.yml"
regle PROXY_DOMAIN "$DOMAINE"
regle SUPABASE_PUBLIC_URL "https://$DOMAINE"
regle API_EXTERNAL_URL "https://$DOMAINE/auth/v1"
regle SITE_URL "$SITE"
regle ADDITIONAL_REDIRECT_URLS "${SITE}connexion/,${SITE}profile/,http://localhost:3000/connexion/,http://localhost:3000/profile/,http://127.0.0.1:3000/connexion/"
regle JWT_EXPIRY 3600
regle DISABLE_SIGNUP false
regle ENABLE_EMAIL_SIGNUP true
regle ENABLE_EMAIL_AUTOCONFIRM "${INSCRIPTION_SANS_CONFIRMATION:-true}"
regle ENABLE_ANONYMOUS_USERS false
regle ENABLE_PHONE_SIGNUP false
regle ENABLE_PHONE_AUTOCONFIRM false
regle SMTP_ADMIN_EMAIL "$SMTP_EXPEDITEUR"
regle SMTP_HOST "$SMTP_HOTE"
regle SMTP_PORT "$SMTP_PORT"
regle SMTP_USER "$SMTP_UTILISATEUR"
regle SMTP_PASS "$SMTP_MOT_DE_PASSE"
regle SMTP_SENDER_NAME "${SMTP_NOM:-Cartema}"
regle PGRST_DB_SCHEMAS "public,graphql_public"
regle STUDIO_DEFAULT_ORGANIZATION "Cartema"
regle STUDIO_DEFAULT_PROJECT "Cartema"
regle DISCORD_CLIENT_ID "$DISCORD_CLIENT_ID"
regle DISCORD_SECRET "$DISCORD_SECRET"
cp "$ICI/docker-compose.cartema.yml" "$CIBLE/docker-compose.cartema.yml"
mkdir -p volumes/proxy/caddy
cp "$ICI/Caddyfile" volumes/proxy/caddy/Caddyfile

etape "Démarrage (le premier téléchargement prend quelques minutes)"
docker compose pull -q
docker compose up -d --wait --wait-timeout 600

etape "Sauvegardes"
install -m 0755 "$ICI/sauvegarde.sh" /usr/local/bin/cartema-sauvegarde
id sauvegarde >/dev/null 2>&1 || useradd --create-home --shell /bin/bash sauvegarde
echo 'sauvegarde ALL=(root) NOPASSWD: /usr/local/bin/cartema-sauvegarde' > /etc/sudoers.d/cartema-sauvegarde
chmod 440 /etc/sudoers.d/cartema-sauvegarde
if [ -n "${SAUVEGARDE_CLE_PUBLIQUE:-}" ]; then
  install -d -m 700 -o sauvegarde -g sauvegarde /home/sauvegarde/.ssh
  # Cette clé ne peut rien faire d'autre que produire une sauvegarde (commande imposée).
  printf 'command="sudo /usr/local/bin/cartema-sauvegarde \\"$SSH_ORIGINAL_COMMAND\\"",no-port-forwarding,no-X11-forwarding,no-agent-forwarding,no-pty %s\n' \
    "$SAUVEGARDE_CLE_PUBLIQUE" > /home/sauvegarde/.ssh/authorized_keys
  chown sauvegarde:sauvegarde /home/sauvegarde/.ssh/authorized_keys
  chmod 600 /home/sauvegarde/.ssh/authorized_keys
fi

etape "Vérification"
code=$(curl -s -o /dev/null -w '%{http_code}' "https://$DOMAINE/auth/v1/health" -H "apikey: $(grep '^ANON_KEY=' .env | cut -d= -f2-)" || true)
[ "$code" = 200 ] && echo "API joignable en HTTPS : https://$DOMAINE" \
  || echo "API pas encore joignable en HTTPS (code $code) : vérifier que $DOMAINE pointe vers ce serveur, puis : docker compose logs caddy"

cat <<FIN

Installation terminée.
  Adresse de l'API (variable GitHub NEXT_PUBLIC_SUPABASE_URL) : https://$DOMAINE
  Clé publique (variable GitHub NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) : ligne ANON_KEY de $CIBLE/.env
  Secrets : $CIBLE/.env (à recopier dans votre gestionnaire de mots de passe, jamais dans le dépôt)
  Tableau de bord : ssh -L 3000:127.0.0.1:3000 ubuntu@$DOMAINE puis http://localhost:3000
                    (identifiants DASHBOARD_USERNAME / DASHBOARD_PASSWORD de $CIBLE/.env)
  Adresse de retour à déclarer dans l'application Discord : https://$DOMAINE/auth/v1/callback
Suite : docs/AUTOHEBERGEMENT.md, « Répétition ».
FIN
