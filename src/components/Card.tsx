import {memo,useEffect,useId,useMemo,useState} from 'react';
import type {Rarity} from '@/lib/draw';
import {resolveIllustration} from '@/lib/paths';
import {checkImage,fromStorage,imageStatus} from '@/lib/imageCheck';
import {renderCard,renderBack} from './tarot-renderer';

export const palette:Record<Rarity,string>={'Commun':'#8d8a8f','Peu commun':'#5f9c7a','Rare':'#4a86c9','Très rare':'#3fb0b8','Épique':'#9b72e0','Légendaire':'#e0b04a','Mythique':'#e0405f'};
export type DemoCard={id:string;name:string;clan:string;role:string;rarity:Rarity;known:boolean;finish?:string;illustration?:string;originalIllustration?:string;artLayout?:'portrait'|'full'|'cover'|'fullart';artOffsetY?:number;provisional?:boolean;silhouette?:number;variant?:string;credit?:string;event?:string;unique?:boolean;
 /** Découverte par l'ouverture en cours (pastille « Nouveau »). */
 fresh?:boolean;
 /** Exemplaire signé : image de la signature posée sur l'illustration. */
 signature?:string;
 /** Exemplaire offert à l'auteur d'un dessin retenu au concours : pastille sur la carte. */
 artistCopy?:boolean};
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const sameCard=(a:DemoCard,b:DemoCard)=>a.id===b.id&&a.name===b.name&&a.clan===b.clan&&a.role===b.role&&a.rarity===b.rarity&&a.known===b.known&&a.finish===b.finish
 &&a.illustration===b.illustration&&a.artLayout===b.artLayout&&a.artOffsetY===b.artOffsetY&&a.provisional===b.provisional&&a.silhouette===b.silhouette&&a.unique===b.unique&&a.signature===b.signature&&!!a.artistCopy===!!b.artistCopy;
/** Vrai tant qu'il ne faut pas afficher l'illustration : en échec, ou (stockage) pas encore vérifiée. */
function useImageHidden(url:string|undefined){
 const initial=()=>{if(!url)return false;const k=imageStatus.get(url);return k===false||(fromStorage(url)&&k!==true);};
 const [hidden,setHidden]=useState(initial);
 useEffect(()=>{
  if(!url){setHidden(false);return;}
  const r=checkImage(url);
  if(typeof r==='boolean'){setHidden(!r);return;}
  setHidden(fromStorage(url));
  let alive=true;void r.then(ok=>{if(alive)setHidden(!ok);});
  return()=>{alive=false;};
 },[url]);
 return hidden;
}

/** Carte dessinée en SVG ; mémorisée car la collection en affiche des centaines. */
export const TarotCard=memo(function TarotCard({card}:{card:DemoCard}){
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const missing=useImageHidden(resolveIllustration(card.illustration));
 const html=useMemo(()=>{
 const tuple=[escape(card.id),escape(card.name),escape(card.known?card.clan:'?'),escape(card.role),card.rarity,card.known?1:0,card.finish==='Dorée'?'gold':card.finish==='Sanglante'?'blood':card.finish==='Neige'?'snow':''];
 // Only local illustration paths or the project's public storage are accepted; text and attributes are XML-escaped.
 const source=missing?undefined:resolveIllustration(card.illustration);
 const illustration=source?escape(source):undefined;
 return renderCard(tuple,id,illustration,card.artLayout==='full'||card.artLayout==='cover'||card.artLayout==='fullart'?card.artLayout:'portrait',!!card.provisional,Number.isFinite(card.artOffsetY)?Math.max(-40,Math.min(40,card.artOffsetY!)):0,card.silhouette,!!card.unique,card.signature?escape(resolveIllustration(card.signature)??''):undefined);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[id,missing,card.id,card.name,card.clan,card.role,card.rarity,card.known,card.finish,card.illustration,card.artLayout,card.artOffsetY,card.provisional,card.silhouette,card.unique,card.signature]);
 const label=`${card.known?card.name:'Personnage non découvert'}, ${card.provisional?'cadre de présentation':card.unique?'carte unique':card.id.startsWith('ETER-')?'carte éternelle':card.rarity}`;
 const face=<article className="tarot-card" style={{'--rarity-color':card.known&&card.id.startsWith('ETER-')?'#cfdbe6':palette[card.rarity]} as React.CSSProperties} aria-label={label} dangerouslySetInnerHTML={{__html:html}}/>;
 return card.artistCopy?<div className="artist-copy-card">{face}<span className="artist-pill" aria-hidden="true">Exemplaire de l’artiste</span></div>:face;
},(a,b)=>sameCard(a.card,b.card));
export function CardBack({pack=false}:{pack?:boolean}){
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
 return <div className="tarot-card card-back" aria-hidden="true" dangerouslySetInnerHTML={{__html:renderBack(pack?'CARTEMA':'',id)}}/>;
}
