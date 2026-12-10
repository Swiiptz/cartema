'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {ArrowRight,Coffee,Heart} from 'lucide-react';

/**
 * Cagnotte Ko-fi du serveur (10/12/2026) : total reçu, mois de serveur payés à partir de décembre 2026 (compris),
 * avancement du mois suivant. Total lu en direct sur le serveur (dons Ko-fi reçus par webhook, ajustements admin).
 */
export const KOFI='https://ko-fi.com/swiiptz';
/** Prix du serveur OVH VPS-2 par mois, TTC (8,49 € HT). */
export const MONTHLY_COST=10.19;
import {useAuth} from './AuthProvider';
import {callRpc} from '@/lib/game';
/** Premier mois payé par les dons : décembre 2026 (mois 11 en JavaScript). */
const FIRST_MONTH=new Date(2026,11,1);
const monthName=(k:number)=>new Date(FIRST_MONTH.getFullYear(),FIRST_MONTH.getMonth()+k,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
const euros=(n:number)=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR'});

export function KofiGoal({compact=false}:{compact?:boolean}){
 const {client}=useAuth();
 const [raised,setRaised]=useState<number|null>(null);
 const [thanks,setThanks]=useState<string[]>([]);
 useEffect(()=>{
  // Sans serveur (aperçu local) : cagnotte à zéro.
  if(!client){setRaised(0);return;}
  let alive=true;
  callRpc<{total:number;thanks?:string[]}>(client,'get_kofi_total').then(t=>{if(alive){setRaised(Number(t.total)||0);setThanks(t.thanks??[]);}}).catch(()=>{});
  return()=>{alive=false;};
 },[client]);
 if(raised===null)return <div className="hosting-goal" aria-busy="true"><div className="hosting-goal-head"><span>Chargement de la cagnotte…</span></div></div>;
 const months=Math.floor(raised/MONTHLY_COST+1e-9);
 const rest=raised-months*MONTHLY_COST;
 const pct=Math.min(100,Math.round(rest/MONTHLY_COST*100));
 const covered=months===0?<>Pas encore de don : le serveur de <b>{monthName(0)}</b> reste à payer.</>
  :<>Le serveur est payé pour <b>{months} mois</b>, jusqu’à fin <b>{monthName(months-1)}</b> ({monthName(0).split(' ')[0]} compris).</>;
 const shown=compact?[months]:Array.from({length:Math.max(6,months+3)},(_,k)=>k);
 return <div className="hosting-goal">
  <div className="hosting-goal-head"><span><b>{euros(raised)}</b> reçus sur Ko-fi depuis décembre</span><span>{euros(MONTHLY_COST)} / mois</span></div>
  <p className="hosting-goal-covered">{covered}</p>
  {/* Mois depuis décembre : payés, celui en cours de financement, puis les suivants (au moins 6). */}
  <ol className="hosting-months">{shown.map(k=>{
   const v=k<months?100:k===months?pct:0;const label=monthName(k);
   return <li key={k} className={k<months?'paid':k===months?'current':''}>
    <span className="hosting-month-name">{label}</span>
    <span className="meter" role="progressbar" aria-label={`Serveur de ${label} financé`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}><i style={{'--v':`${v}%`} as React.CSSProperties}/></span>
    <span className="hosting-month-state">{k<months?'Payé':k===months?`${euros(rest)} · ${pct} %`:'À venir'}</span>
   </li>;})}</ol>
  <p>Le serveur coûte <strong>{euros(MONTHLY_COST)} par mois</strong>, que je paie moi-même. Si le jeu vous plaît et que vous le pouvez, un petit don sur Ko-fi aide à le garder en ligne. Ce n’est pas obligatoire : le jeu reste gratuit, sans rien en échange.</p>
  {/* Page Soutenir : merci, par le nom ou le pseudo que chaque donateur a rendu public. */}
  {!compact&&thanks.length>0&&<div className="kofi-thanks"><span className="eyebrow"><Heart size={12} aria-hidden="true"/> Merci à</span>
   <ul>{thanks.map(n=><li key={n}>{n}</li>)}</ul></div>}
  <div className="hosting-goal-actions"><a className="primary compact" href={KOFI} target="_blank" rel="noopener noreferrer"><Coffee size={15}/> Soutenir sur Ko-fi</a>
   {compact&&<Link className="text-link" href="/soutenir/">Voir tous les mois <ArrowRight size={13}/></Link>}</div>
 </div>;
}
