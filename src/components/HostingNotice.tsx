'use client';
import {useEffect,useState} from 'react';
import {ChevronDown,Coffee,Heart,X} from 'lucide-react';

/**
 * Bandeau de reprise (10/12/2026) : coupure du 27/11 (quota gratuit de Supabase dépassé), passage sur un serveur
 * loué chez OVH, compensation, et cagnotte Ko-fi du mois avec son avancement.
 * Visible jusqu'au 31/12/2026 (Paris), refermable (mémorisé sur l'appareil).
 */
const UNTIL=Date.parse('2027-01-01T00:00:00+01:00');
const DISMISS_KEY='cartema:hosting-notice:2026-12';
const KOFI='https://ko-fi.com/swiiptz';
/** Prix du serveur OVH VPS-2 par mois, TTC (8,49 € HT). */
export const MONTHLY_COST=10.19;
/** Dons Ko-fi reçus pour le mois en cours, en euros : à mettre à jour à la main. */
export const RAISED=0;
const MONTH='décembre';

const euros=(n:number)=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});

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
 const pct=Math.min(100,Math.round(RAISED/MONTHLY_COST*100));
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
  <div className="hosting-goal">
   <div className="hosting-goal-head"><span>Serveur de {MONTH} : <b>{euros(RAISED)}</b> sur {euros(MONTHLY_COST)}</span><span>{pct} %</span></div>
   <div className="meter" role="progressbar" aria-label={`Serveur de ${MONTH} financé`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{'--v':`${pct}%`} as React.CSSProperties}/></div>
   <p>Le serveur coûte <strong>{euros(MONTHLY_COST)} par mois</strong>, que je paie moi-même. Si le jeu vous plaît et que vous le pouvez, un petit don sur Ko-fi aide à le garder en ligne. Ce n’est pas obligatoire : le jeu reste gratuit, sans rien en échange.</p>
   <a className="primary compact" href={KOFI} target="_blank" rel="noopener noreferrer"><Coffee size={15}/> Soutenir sur Ko-fi</a>
  </div>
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
