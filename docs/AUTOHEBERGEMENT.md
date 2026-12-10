# Quitter Supabase hébergé : Supabase auto-hébergé sur un VPS OVH

Pourquoi : l'offre gratuite de Supabase (base 500 Mo, stockage 1 Go) est presque pleine
(436 Mo et 971 Mo le 30/11/2026, +6 Mo par jour pour la base), et l'offre Pro coûte 25 $ par mois.
Le même logiciel (Supabase, open source) tourne sur un VPS OVH VPS-2 (4 vCores, 8 Go, 75 Go,
~8,49 € HT par mois) : **le site ne change pas**, seules l'adresse de l'API et la clé publique changent.

Fichiers : `serveur/` (installation, bascule, sauvegarde). Rien de secret dans le dépôt : les
secrets restent sur le serveur (`/opt/supabase/.env`, `serveur/cartema.env`, `serveur/bascule.env`).

Répétition déjà faite en local (30/11) sur la configuration officielle figée dans `installer.sh` :
les 126 migrations passent sur son Postgres 17, l'inscription, les RPC, le stockage, la redirection
Discord, la copie des fichiers, l'import des données, le remplacement des adresses, la
vérification, le gel et le dégel fonctionnent. Pas encore essayé : la copie depuis le vrai projet
(versions des tables de comptes), l'envoi réel d'e-mails, la connexion Discord de bout en bout.

## 1. À préparer (Swiiptz)

1. **Commander le VPS-2** chez OVHcloud : Ubuntu 24.04 ou 26.04, centre de données en France (Gravelines ou
   Roubaix). Ajouter sa clé SSH à la commande si possible. Noter le nom du serveur
   (`vps-xxxxxxxx.vps.ovh.net`) et son adresse IP.
2. **Adresse de l'API** : le nom donné par OVH suffit. Un sous-domaine à soi
   (ex. `api.mondomaine.fr`, ~10 € par an pour le domaine) se lit mieux et permet de changer de
   serveur plus tard sans toucher au site : il doit pointer (enregistrement A) vers l'IP du VPS.
3. **E-mails** : compte gratuit chez Brevo (300 e-mails par jour) ou Resend, adresse
   d'expédition validée, identifiants SMTP.
4. **Discord** : dans Supabase › Authentication › Providers › Discord, noter le Client ID et le
   secret. Dans le portail développeur Discord (OAuth2 › Redirects), **ajouter**
   `https://<adresse de l'API>/auth/v1/callback` sans retirer l'ancienne adresse.
5. **Réglage e-mail actuel** : Supabase › Authentication › Providers › Email › « Confirm email ».
6. **Clé de sauvegarde**, sur votre PC :
   ```bash
   ssh-keygen -t ed25519 -N "" -C cartema-sauvegarde -f cartema-sauvegarde
   ```
   `cartema-sauvegarde.pub` va dans `cartema.env` ; `cartema-sauvegarde` (privée) ira dans GitHub.

## 2. Installer le serveur

Sur les images Ubuntu d'OVH, on se connecte avec l'utilisateur `ubuntu`, puis on passe root :
```bash
ssh ubuntu@<serveur>
```
```bash
sudo -i
git clone https://github.com/Swiiptz/cartema /opt/cartema
cp /opt/cartema/serveur/cartema.env.example /opt/cartema/serveur/cartema.env
nano /opt/cartema/serveur/cartema.env
bash /opt/cartema/serveur/installer.sh
```

L'installation (10 minutes environ) : mises à jour automatiques de sécurité, pare-feu (SSH, 80,
443), fail2ban, Docker, CLI Supabase, Supabase avec HTTPS automatique, utilisateur `sauvegarde`.
Elle affiche l'adresse de l'API et dit où trouver la clé publique (`ANON_KEY`).
**Recopier `/opt/supabase/.env` dans un gestionnaire de mots de passe** : il contient tous les secrets.

Ce qui est public : seulement `/auth/v1`, `/rest/v1` et `/storage/v1`. La base et le tableau de
bord n'écoutent que sur le serveur. Tableau de bord (Studio) :
```bash
ssh -L 3000:127.0.0.1:3000 ubuntu@<serveur>
```
puis http://localhost:3000 (identifiants `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` du `.env`).

## 3. Répétition (sans couper le jeu)

```bash
cp /opt/cartema/serveur/bascule.env.example /opt/cartema/serveur/bascule.env
nano /opt/cartema/serveur/bascule.env
cd /opt/cartema
bash serveur/bascule.sh structure   # migrations du dépôt
bash serveur/bascule.sh donnees     # ~2 min : copie du jeu et des comptes
bash serveur/bascule.sh fichiers    # ~1 Go : illustrations, contributions, dessins
bash serveur/bascule.sh adresses    # adresses d'illustrations vers le serveur
bash serveur/bascule.sh verifier
```

`verifier` doit dire « Structure identique » et ne montrer que de petits écarts sur les tables
vivantes (le jeu a continué pendant la copie). Puis essayer le site **en local** branché sur le
serveur (`.env.local` : `NEXT_PUBLIC_SUPABASE_URL=https://<adresse>` et
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<ANON_KEY>`, `npm run dev`) : se connecter avec son compte
(mot de passe et Discord), ouvrir la collection, l'admin, « Mot de passe oublié » (e-mail reçu ?).
Attention : ce qu'on fait pendant la répétition sera effacé le jour J.

## 4. Jour J (une heure, annoncée aux joueurs)

1. Annonce (bandeau, Discord) : maintenance de 30 minutes à 1 heure.
2. Sur le serveur :
   ```bash
   cd /opt/cartema && git pull
   bash serveur/bascule.sh gel         # plus aucune écriture possible sur l'ancien projet
   bash serveur/bascule.sh donnees
   bash serveur/bascule.sh fichiers    # ne recopie que les fichiers nouveaux depuis la répétition
   bash serveur/bascule.sh adresses
   bash serveur/bascule.sh verifier    # doit dire « Identiques »
   ```
3. GitHub › Settings › Secrets and variables › Actions › **Variables** :
   `NEXT_PUBLIC_SUPABASE_URL` = `https://<adresse>`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = `ANON_KEY`.
   Puis Actions › « Déployer sur GitHub Pages ».
4. Vérifier sur le site en ligne : connexion, ouverture d'un booster, marché.
   Chaque joueur devra se reconnecter une fois (les sessions ne sont pas copiées, les mots de
   passe si).
5. `bash serveur/bascule.sh ouvrir` : le serveur est en service, `donnees` refusera désormais
   d'écraser la base. Laisser l'ancien projet gelé.

**Retour en arrière** (avant `ouvrir`) : remettre les deux variables GitHub d'avant, redéployer,
puis `bash serveur/bascule.sh degel`. Rien n'est perdu : l'ancien projet n'a pas été modifié.
Le gel se lève tout seul au bout de 4 heures.

## 5. Après la bascule

- **Sauvegarde** : secrets GitHub `SERVEUR_HOTE` (adresse), `SERVEUR_CLE_SSH` (contenu de
  `cartema-sauvegarde`), `SERVEUR_EMPREINTE` (résultat de
  `ssh-keyscan -t ed25519 <serveur>`). Lancer « Sauvegarde de la base » à la main avec
  « fichiers » coché et vérifier l'artefact. Le dimanche, les fichiers du stockage sont sauvegardés
  aussi. Effacer `serveur/bascule.env` et la clé privée du PC une fois rangée.
- **Mentions légales et confidentialité** : l'hébergeur des comptes devient OVH SAS (France), plus
  Supabase, Inc. (`src/app/mentions-legales/page.tsx`, `src/app/confidentialite/page.tsx`).
- **Outils à adapter** : `npm run illustrations` passe par `supabase … --linked` (projet hébergé)
  et ne marche plus tel quel ; même chose pour les commandes `--linked` de `CLAUDE.md`.
  Migrations désormais, par tunnel SSH :
  ```bash
  ssh -N -L 55432:127.0.0.1:5432 ubuntu@<serveur>
  ```
  ```bash
  npx supabase db push --db-url "postgresql://postgres.cartema:<POSTGRES_PASSWORD>@127.0.0.1:55432/postgres?sslmode=disable"
  ```
- **Une semaine plus tard**, si tout va bien : supprimer le projet Supabase hébergé.

## 6. Entretien courant

- Correctifs du système : automatiques chaque nuit. Redémarrer le VPS de temps en temps
  (`reboot`, ~1 minute de coupure ; Supabase redémarre tout seul).
- Supabase, deux ou trois fois par an : changer `SUPABASE_COMMIT` dans `serveur/installer.sh`
  pour un commit récent du dépôt supabase/supabase, lire son `docker/CHANGELOG.md`, essayer en
  local, puis sur le serveur : copier le nouveau `docker-compose.yml` dans `/opt/supabase`, puis
  `docker compose pull && docker compose up -d`.
- Espace disque : `df -h /` (75 Go ; ~2 Go utilisés au départ).
- Journaux : `cd /opt/supabase && docker compose logs --tail 100 <auth|rest|storage|db|caddy>`.
