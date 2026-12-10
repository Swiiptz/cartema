// Copie les fichiers du stockage de l'ancien projet Supabase vers le serveur, par l'API de stockage
// des deux côtés (les fichiers sont ainsi rangés et enregistrés comme par un envoi normal).
// Lancé par « bascule.sh fichiers » dans un conteneur node:22, sans dépendance.
//   node bascule-fichiers.mjs fichiers.tsv deja.tsv
// fichiers.tsv : bucket, nom, type, cache, taille (ancien projet) ; deja.tsv : bucket, nom, taille (serveur).
import {readFileSync} from 'node:fs';

const {ANCIENNE_URL, ANCIENNE_CLE, NOUVELLE_URL, NOUVELLE_CLE} = process.env;
for (const [k, v] of Object.entries({ANCIENNE_URL, ANCIENNE_CLE, NOUVELLE_URL, NOUVELLE_CLE}))
  if (!v) { console.error(`Variable ${k} manquante.`); process.exit(2); }

const lignes = f => readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'));
const aCopier = lignes(process.argv[2]);
const deja = new Map(lignes(process.argv[3]).map(([b, n, t]) => [`${b}/${n}`, t]));

// Ancienne clé secrète (sb_secret_…) : en-tête apikey seul. Ancienne clé service_role (JWT) : les deux.
const entetes = cle => cle.startsWith('eyJ') ? {apikey: cle, Authorization: `Bearer ${cle}`} : {apikey: cle};
const chemin = nom => nom.split('/').map(encodeURIComponent).join('/');

async function essayer(f, n = 4) {
  for (let i = 1; ; i++) {
    try { return await f(); }
    catch (e) { if (i >= n) throw e; await new Promise(r => setTimeout(r, 1000 * i)); }
  }
}

let copies = 0, sautes = 0, octets = 0;
const echecs = [];

async function copier([bucket, nom, type, cache, taille]) {
  if (taille && deja.get(`${bucket}/${nom}`) === taille) { sautes++; return; }
  try {
    const corps = await essayer(async () => {
      const r = await fetch(`${ANCIENNE_URL}/storage/v1/object/${bucket}/${chemin(nom)}`, {headers: entetes(ANCIENNE_CLE)});
      if (!r.ok) throw new Error(`lecture ${r.status} ${await r.text()}`);
      return Buffer.from(await r.arrayBuffer());
    });
    await essayer(async () => {
      const r = await fetch(`${NOUVELLE_URL}/storage/v1/object/${bucket}/${chemin(nom)}`, {
        method: 'POST',
        headers: {
          ...entetes(NOUVELLE_CLE),
          'content-type': type || 'application/octet-stream',
          'cache-control': cache ? (/^\d+$/.test(cache) ? `max-age=${cache}` : cache) : 'max-age=3600',
          'x-upsert': 'true',
        },
        body: corps,
      });
      if (!r.ok) throw new Error(`envoi ${r.status} ${await r.text()}`);
    });
    copies++; octets += corps.length;
  } catch (e) {
    echecs.push(`${bucket}/${nom} : ${e.message}`);
  }
  const fait = copies + sautes + echecs.length;
  if (fait % 100 === 0) console.log(`${fait}/${aCopier.length}…`);
}

// Six copies à la fois : assez rapide, sans surcharger l'ancien projet.
const file = [...aCopier];
await Promise.all(Array.from({length: 6}, async () => { while (file.length) await copier(file.shift()); }));

console.log(`Copiés : ${copies} (${(octets / 1048576).toFixed(0)} Mo), déjà présents : ${sautes}, échecs : ${echecs.length}.`);
if (echecs.length) { console.error(echecs.join('\n')); process.exit(1); }
