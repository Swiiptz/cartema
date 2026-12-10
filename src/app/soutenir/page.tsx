import type {Metadata} from 'next';
import Link from 'next/link';
import {KofiGoal} from '@/components/KofiGoal';
import {MONTHLY_COST} from '@/lib/kofi';

export const metadata:Metadata={title:'Soutenir Cartema'};

const euros=(n:number)=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});

/** Page « Soutenir » (10/12/2026) : cagnotte mois par mois et explication complète de l'hébergement. */
export default function Soutenir(){
 return <div className="page support-page">
  <header className="advent-head rise"><span className="eyebrow">Le serveur</span><h1>Soutenir Cartema</h1>
   <p className="muted">Cartema est gratuit et le restera. Voici, mois par mois, ce que les dons ont déjà payé, puis comment le jeu est hébergé et ce que ça coûte.</p></header>

  <section className="panel support-panel rise"><KofiGoal/></section>

  <section className="panel support-panel support-text rise">
   <h2>Un mot avant tout</h2>
   <p>Je n’aime pas trop demander de l’argent. Cartema est un projet de passion, fait pour la communauté, et je voulais qu’il tourne gratuitement. J’ai essayé : l’offre gratuite de notre ancien hébergeur n’a pas tenu. Le jeu ralentissait, puis il s’est arrêté net le 27 novembre. Il fallait donc payer un serveur. J’ai cherché la solution la moins chère qui tienne la charge, et je l’ai trouvée chez OVHcloud, pour bien moins cher qu’avant.</p>
   <p>Les dons servent <strong>uniquement</strong> à payer ce serveur. Personne n’est obligé de donner, et donner n’apporte rien dans le jeu.</p>

   <h2>Comment Cartema est hébergé</h2>
   <ul>
    <li><strong>Le site</strong> (les pages que vous voyez) est hébergé gratuitement par GitHub Pages. Il n’y a que des pages, sans données.</li>
    <li><strong>Le serveur</strong> fait tout le reste : vos comptes, vos cartes, les tirages, le marché, les échanges, les succès et les illustrations. C’est un serveur loué chez <strong>OVHcloud</strong> (offre VPS-2 : 4 processeurs, 8 Go de mémoire, 75 Go de disque), situé en <strong>Suisse</strong>. Il coûte <strong>{euros(MONTHLY_COST)} par mois</strong> (8,49 € hors taxes).</li>
    <li><strong>Le logiciel</strong> du serveur est Supabase, en version libre et gratuite, que j’installe moi-même : une base de données PostgreSQL, les connexions (e-mail et Discord), le stockage des images, et l’API qu’appelle le site. C’est le même outil qu’avant, mais sur notre propre machine.</li>
    <li><strong>Les e-mails</strong> (mot de passe oublié…) partent par Brevo, sur son offre gratuite.</li>
    <li><strong>Les sauvegardes</strong> : la base est copiée chaque nuit, chiffrée, et gardée 30 jours ; les illustrations sont sauvegardées chaque semaine.</li>
    <li><strong>La sécurité</strong> : le serveur n’ouvre que les accès web chiffrés (HTTPS). La base de données et l’outil d’administration ne sont pas joignables depuis Internet.</li>
   </ul>

   <h2>Pourquoi ça coûte moins cher qu’avant</h2>
   <p>Jusqu’ici, Cartema tournait chez Supabase, l’entreprise. Leur offre payante coûte environ 25 € par mois ; leur offre gratuite plafonne la taille de la base, le stockage et surtout le trafic des images : avec vos centaines de boosters par jour, Cartema a envoyé près de 19 Go d’images en une semaine, pour 5 Go autorisés par mois, et tout a été bloqué. Sur notre propre serveur, il n’y a plus de plafond de trafic, pour {euros(MONTHLY_COST)} par mois : plus de deux fois moins cher que l’offre payante, sans risque de nouvelle coupure de ce genre.</p>

   <h2>Une question ?</h2>
   <p>Si vous avez la moindre question sur l’argent, l’hébergement ou vos données, <strong>n’hésitez surtout pas</strong> : je réponds à tout, en toute transparence. Écrivez-moi par les <Link className="text-link" href="/doleances/">Doléances</Link> ou sur le Discord.</p>
  </section>
 </div>;
}
