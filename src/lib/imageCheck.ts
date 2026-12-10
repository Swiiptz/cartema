/**
 * Illustrations introuvables (10/12/2026 : images restées chez l'ancien hébergeur jusqu'au 20/12) : la carte montre
 * sa silhouette au lieu de l'icône d'image cassée du navigateur. Une vérification par adresse.
 */
export const imageStatus=new Map<string,Promise<boolean>|boolean>();
export const fromStorage=(url:string)=>url.includes('/storage/v1/object/');
const probe=(url:string)=>new Promise<boolean>(resolve=>{const img=new Image();img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=url;});
// Stockage vide : une seule image testée à la fois tant qu'aucune n'a chargé ; après 3 échecs, plus aucune
// illustration du stockage n'est demandée pendant la visite (sinon une collection envoie des centaines de requêtes
// vouées à l'échec). Dès qu'une image charge, toutes les autres sont demandées normalement.
let storageOk=false,storageFails=0,gate:Promise<boolean>|null=null;
async function storageCheck(url:string):Promise<boolean>{
 for(;;){
  if(storageOk)return probe(url);
  if(storageFails>=3)return false;
  if(!gate){
   const mine=probe(url).then(ok=>{if(ok)storageOk=true;else storageFails++;gate=null;return ok;});
   gate=mine;return mine;
  }
  await gate;
 }
}
export function checkImage(url:string):Promise<boolean>|boolean{
 const known=imageStatus.get(url);
 if(known!==undefined)return known;
 const p=(fromStorage(url)?storageCheck(url):probe(url)).then(ok=>{imageStatus.set(url,ok);return ok;});
 imageStatus.set(url,p);
 return p;
}
