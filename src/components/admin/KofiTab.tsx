'use client';
import {useCallback,useEffect,useState} from 'react';
import {Plus} from 'lucide-react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Skeleton} from '@/components/ui';
import {callRpc} from '@/lib/game';

type Act=(label:string,action:(c:SupabaseClient)=>Promise<unknown>)=>Promise<boolean>;
type Reason=(message:string,confirmLabel?:string)=>Promise<string|null>;
type Item={id:number;source:'kofi'|'manual';kind:string|null;amount:number;currency:string;received_at:string;note:string|null};
type Data={total:{total:number;count:number;other_currencies:number;last_at:string|null};items:Item[]};
const euros=(n:number,c='EUR')=>Number(n).toLocaleString('fr-FR',{style:'currency',currency:c});
const when=(d:string)=>new Date(d).toLocaleString('fr-FR',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});

/** Cagnotte Ko-fi : dons reçus automatiquement (webhook) et ajustements à la main (remboursement, don reçu ailleurs). */
export function KofiTab({client,act,reason}:{client:SupabaseClient;act:Act;reason:Reason}){
 const [data,setData]=useState<Data|null>(null);
 const [amount,setAmount]=useState('');
 const load=useCallback(async()=>{setData(await callRpc<Data>(client,'admin_kofi_donations').catch(()=>null));},[client]);
 useEffect(()=>{void load();},[load]);
 const value=Number(amount.replace(',','.'));
 async function adjust(){
  const r=await reason(`Ajouter ${euros(value)} à la cagnotte ? Indique la raison (ex. « don reçu en direct », « remboursement »).`,'Ajouter');
  if(r!==null&&await act('Cagnotte ajustée.',c=>callRpc(c,'admin_kofi_adjust',{p_amount:value,p_note:r}))){setAmount('');await load();}
 }
 if(!data)return <Skeleton style={{height:200}}/>;
 return <div className="admin-reports">
  <section className="panel admin-edition">
   <span className="eyebrow">Cagnotte Ko-fi</span>
   <p className="admin-hint">Total affiché sur la page Soutenir : <strong>{euros(data.total.total)}</strong> ({data.total.count} don{data.total.count>1?'s':''} Ko-fi{data.total.last_at?`, dernier le ${when(data.total.last_at)}`:''}). Les dons arrivent tout seuls ; seuls les euros comptent{data.total.other_currencies?` (${data.total.other_currencies} don(s) dans une autre devise, à ajouter à la main en euros)`:''}.</p>
   <form className="admin-row" onSubmit={e=>{e.preventDefault();if(value)void adjust();}}>
    <label className="auth-field"><span>Ajustement en euros (négatif pour retirer)</span><input inputMode="decimal" value={amount} placeholder="5 ou -3,50" onChange={e=>setAmount(e.target.value)}/></label>
    <button className="primary" disabled={!value||Math.abs(value)>10000}><Plus size={15}/> Ajuster</button>
   </form>
  </section>
  {data.items.length===0?<p className="muted">Aucun don pour l’instant.</p>
   :<ul className="report-list">{data.items.map(d=><li key={d.id} className="panel report-item">
    <div className="report-head"><span className="status-chip">{d.source==='kofi'?(d.kind??'Ko-fi'):'Ajustement'}</span><strong>{euros(d.amount,d.currency)}</strong><small>{when(d.received_at)}{d.note?` · ${d.note}`:''}</small></div>
   </li>)}</ul>}
 </div>;
}
