'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {Check,Coins,Gift,Lock,Package,Search,Sparkles} from 'lucide-react';
import {useAuth} from '@/components/AuthProvider';
import {palette} from '@/components/Card';
import {Sheet,Skeleton} from '@/components/ui';
import {callRpc,type GameError} from '@/lib/game';
import type {Rarity} from '@/lib/draw';

type Choice={id:string;name:string;code:string};
type Day={day:number;open:boolean;claimed:boolean;deniers:number|null;boosters:number|null;rarity:Rarity|null;finish:string|null;
 choice:boolean;choices:Choice[]|null;card:{name:string;code:string}|null};
type Advent={today:number|null;days:Day[]};
type Result={day:number;deniers:number;boosters:number;card:{name:string;code:string;rarity:Rarity;finish:string}|null};

const fmt=(n:number)=>n.toLocaleString('fr-FR');
const finishLabel=(f:string|null)=>f&&f!=='Standard'?` ${f}`:'';
function rewardText(d:{deniers:number|null;boosters:number|null;rarity:Rarity|null;finish:string|null;choice?:boolean}){
 const parts:string[]=[];
 if(d.rarity)parts.push(`${d.choice?'une carte au choix':'une carte'} ${d.rarity}${finishLabel(d.finish)}`);
 if(d.boosters)parts.push(`${d.boosters} booster${d.boosters>1?'s':''}`);
 if(d.deniers)parts.push(`${fmt(d.deniers)} Deniers`);
 return parts.join(' + ');
}

export default function Calendrier(){
 const {configured,ready,session,client,refreshPlayer}=useAuth();
 const refreshRef=useRef(refreshPlayer);refreshRef.current=refreshPlayer;
 const [advent,setAdvent]=useState<Advent|null>(null);
 const [error,setError]=useState<string|null>(null);
 const [picking,setPicking]=useState<Day|null>(null);
 const [query,setQuery]=useState('');
 const [result,setResult]=useState<Result|null>(null);
 const [busy,setBusy]=useState<number|null>(null);

 useEffect(()=>{
  if(!client||!session)return;
  let alive=true;
  callRpc<Advent>(client,'get_advent').then(a=>{if(alive)setAdvent(a);}).catch((e:GameError)=>{if(alive)setError(e.message);});
  return()=>{alive=false;};
 },[client,session]);

 async function claim(d:Day,characterId?:string){
  if(!client)return;
  setBusy(d.day);setError(null);
  try{
   const r=await callRpc<Result>(client,'claim_advent_day',{p_day:d.day,p_character_id:characterId??null});
   setPicking(null);setResult(r);
   setAdvent(a=>a&&{...a,days:a.days.map(x=>x.day===d.day?{...x,claimed:true,choices:null,card:r.card?{name:r.card.name,code:r.card.code}:null}:x)});
   void refreshRef.current();
  }catch(e){setError((e as GameError).message);}
  finally{setBusy(null);}
 }
 function openDay(d:Day){
  if(!d.open||d.claimed||busy)return;
  if(d.choice){setQuery('');setPicking(d);}else void claim(d);
 }

 const filtered=useMemo(()=>{
  const q=query.trim().toLowerCase();const list=picking?.choices??[];
  return q?list.filter(c=>c.name.toLowerCase().includes(q)||c.code.toLowerCase().includes(q)):list;
 },[picking,query]);

 if(configured&&!ready)return <div className="page"><Skeleton style={{height:40,width:'45%'}}/><Skeleton style={{height:320,marginTop:18}}/></div>;
 if(!configured||!session)return <div className="page advent-page">
  <header className="advent-head rise"><span className="eyebrow">Décembre</span><h1>Calendrier de l’Avent</h1>
   <p className="muted">Une case par jour jusqu’à Noël : Deniers, boosters et cartes en finition Dorée, Sanglante ou Neige.</p></header>
  <Link className="primary" href="/connexion/">Se connecter pour ouvrir les cases</Link>
 </div>;

 const ready2=advent!==null;
 const left=advent?advent.days.filter(d=>d.open&&!d.claimed).length:0;
 return <div className="page advent-page">
  <header className="advent-head rise">
   <span className="eyebrow">Décembre</span>
   <h1>Calendrier de l’Avent</h1>
   <p className="muted">Une case par jour jusqu’au 24. Les cases passées restent à prendre jusqu’au 31 décembre.{left>0?<> <strong>{left} case{left>1?'s':''} à ouvrir.</strong></>:null}</p>
  </header>
  {error&&<p className="auth-error" role="alert">{error}</p>}
  {!ready2?<div className="advent-grid">{Array.from({length:24},(_,i)=><Skeleton key={i} style={{aspectRatio:'1'}}/>)}</div>:
   advent.today===null?<p className="muted">Le calendrier est terminé. Rendez-vous l’an prochain.</p>:
   <ol className="advent-grid">{advent.days.map((d,i)=>{
    const state=d.claimed?'claimed':d.open?'open':'locked';
    const label=d.claimed?`Jour ${d.day}, ouvert${d.card?` : ${d.card.name}`:''}`:d.open?`Jour ${d.day} : ${rewardText(d)}. Ouvrir`:`Jour ${d.day}, pas encore ouvert`;
    return <li key={d.day} className="rise" style={{'--i':Math.min(i,12)} as React.CSSProperties}>
     <button type="button" className={`advent-door ${state}${d.day===advent.today?' today':''}`} disabled={state!=='open'||busy!==null}
       aria-label={label} onClick={()=>openDay(d)} style={d.rarity?{'--rc':palette[d.rarity]} as React.CSSProperties:undefined}>
      <span className="advent-num">{d.day}</span>
      {state==='locked'&&<Lock size={14} aria-hidden="true"/>}
      {state==='open'&&<span className="advent-hint">{d.rarity?<><Sparkles size={13} aria-hidden="true"/>{d.choice?'Au choix':d.rarity}</>:d.boosters?<><Package size={13} aria-hidden="true"/>{d.boosters}</>:<><Coins size={13} aria-hidden="true"/>{fmt(d.deniers??0)}</>}</span>}
      {state==='claimed'&&<span className="advent-hint"><Check size={13} aria-hidden="true"/>{d.card?d.card.name:'Ouvert'}</span>}
      {busy===d.day&&<span className="advent-busy" aria-hidden="true"/>}
     </button>
    </li>;})}</ol>}

  <Sheet open={picking!==null} onClose={()=>setPicking(null)} title={picking?`Jour ${picking.day} : votre carte ${picking.rarity}${finishLabel(picking.finish)}`:''}>
   {picking&&<div className="advent-pick">
    <p className="muted sheet-text">Choisissez le personnage : vous recevrez sa carte {picking.rarity}{finishLabel(picking.finish)}.{picking.boosters?` Avec ${picking.boosters} booster${picking.boosters>1?'s':''} en plus.`:''}{picking.deniers?` Avec ${fmt(picking.deniers)} Deniers en plus.`:''}</p>
    <label className="advent-search"><Search size={15} aria-hidden="true"/>
     <input type="search" aria-label="Chercher un personnage" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nom ou numéro"/></label>
    <ul className="advent-choices">{filtered.map(c=><li key={c.id}>
     <button type="button" disabled={busy!==null} onClick={()=>void claim(picking,c.id)}><strong>{c.name}</strong><small>{c.code}</small></button>
    </li>)}</ul>
    {filtered.length===0&&<p className="muted">Aucun personnage ne correspond.</p>}
   </div>}
  </Sheet>

  <Sheet open={result!==null} onClose={()=>setResult(null)} title={result?`Jour ${result.day} ouvert`:''}>
   {result&&<div className="advent-result">
    <span className="teaser-icon" aria-hidden="true"><Gift size={22}/></span>
    <ul>
     {result.card&&<li style={{'--rc':palette[result.card.rarity]} as React.CSSProperties}><Sparkles size={15} aria-hidden="true"/><span><strong>{result.card.name}</strong> · {result.card.code} · {result.card.rarity}{finishLabel(result.card.finish)}</span></li>}
     {result.boosters>0&&<li><Package size={15} aria-hidden="true"/><span><strong>{result.boosters} booster{result.boosters>1?'s':''}</strong> dans votre réserve</span></li>}
     {result.deniers>0&&<li><Coins size={15} aria-hidden="true"/><span><strong>{fmt(result.deniers)} Deniers</strong></span></li>}
    </ul>
    <div className="notice-actions">{result.card&&<Link className="text-link" href="/collection/">Voir ma collection</Link>}{result.boosters>0&&<Link className="text-link" href="/boosters/">Ouvrir mes boosters</Link>}
     <button className="primary" onClick={()=>setResult(null)}><Check size={15}/> Continuer</button></div>
   </div>}
  </Sheet>
 </div>;
}
