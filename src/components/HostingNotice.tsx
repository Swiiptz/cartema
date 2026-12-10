'use client';
import {useEffect,useState} from 'react';
import {ChevronDown,Heart,X} from 'lucide-react';
import {KofiGoal} from './KofiGoal';

/**
 * Bandeau de reprise (10/12/2026) : coupure du 27/11 (quota gratuit de Supabase dépassé), passage sur un serveur
 * loué chez OVH, compensation, et rappel de la cagnotte Ko-fi (détail mois par mois sur /soutenir/).
 * Visible jusqu'au 31/12/2026 (Paris), refermable (mémorisé sur l'appareil).
 */
const UNTIL=Date.parse('2027-01-01T00:00:00+01:00');
const DISMISS_KEY='cartema:hosting-notice:2026-12';
export function HostingNotice(){
 const [visible,setVisible]=useState(false);
 const [details,setDetails]=useState(false);
 useEffect(()=>{
  let dismissed=false;
  try{dismissed=localStorage.getItem(DISMISS_KEY)==='1';}catch{/* stockage facultatif */}
  if(!dismissed&&Date.now()<UNTIL)setVisible(true);
 },[]);
 if(!visible)return null;
 const dismiss=()=>{setVisible(false);try{localStorage.setItem(DISMISS_KEY,'1');}catch{/* stockage facultatif */}};
 return <section className="panel hosting-notice rise" aria-labelledby="hosting-notice-title">
  <button type="button" className="icon-button hosting-notice-close" aria-label="Fermer le message" onClick={dismiss}><X size={16}/></button>
  <div className="hosting-notice-head">
   <span className="teaser-icon" aria-hidden="true"><Heart size={20}/></span>
   <div><span className="eyebrow">Cartema est de retour</span><h2 id="hosting-notice-title">Désolé pour la coupure</h2></div>
  </div>
  <p>Le 27 novembre au soir, Cartema a dépassé les limites de l’offre gratuite qui l’hébergeait, et le jeu s’est arrêté d’un coup. Il tourne maintenant sur <strong>son propre serveur</strong>, sans ces limites. <strong>Rien n’est perdu</strong> : cartes, Deniers, collections, succès et échanges sont tels que vous les avez laissés.</p>
  <ul className="hosting-points">
   <li><strong>Vos séries de connexion sont gardées</strong> : les jours de coupure ne comptent pas, si vous revenez d’ici le 15 décembre.</li>
   <li><strong>Une compensation</strong> vous attend : les boosters gratuits et les bonus de connexion de chaque jour sans jeu.</li>
   <li><strong>Le calendrier de l’Avent est ouvert</strong>, avec les 10 premiers jours d’un coup.</li>
   <li><strong>Les illustrations reviennent le 20 décembre</strong> : elles sont restées bloquées chez l’ancien hébergeur jusqu’à cette date. D’ici là, certaines cartes s’affichent sans image.</li>
  </ul>
  <KofiGoal compact/>
  <button type="button" className="text-link hosting-more" aria-expanded={details} aria-controls="hosting-details" onClick={()=>setDetails(d=>!d)}>Ce qui s’est passé, en détail <ChevronDown size={14} className={details?'open':''}/></button>
  {details&&<div id="hosting-details" className="hosting-details">
   <h3>Pourquoi le jeu s’est arrêté</h3>
   <p>Le site lui-même n’est fait que de pages. Tout le reste (comptes, cartes, tirages, marché, illustrations) vivait chez <strong>Supabase</strong>, sur son offre gratuite. Elle autorise 5 Go d’images envoyées par mois : avec vos centaines de boosters par jour, Cartema en a envoyé près de 19 Go en une semaine. Supabase a alors bloqué tout le projet jusqu’à la fin de la période, le 20 décembre.</p>
   <h3>Ce qui a changé</h3>
   <ul><li>Cartema tourne maintenant sur un serveur loué chez <strong>OVHcloud</strong> (4 processeurs, 8 Go de mémoire), en Suisse. Plus de plafond de trafic : ce genre de coupure ne peut plus arriver.</li><li>Les données ont été copiées telles quelles, à la ligne près.</li><li>La base est sauvegardée chaque nuit, chiffrée.</li></ul>
   <h3>Pourquoi les illustrations manquent</h3>
   <p>Le blocage empêche aussi de récupérer les images stockées chez Supabase. Elles ne sont pas perdues : dès la levée du blocage, le 20 décembre, elles seront copiées sur le nouveau serveur et réapparaîtront d’elles-mêmes.</p>
  </div>}
 </section>;
}
