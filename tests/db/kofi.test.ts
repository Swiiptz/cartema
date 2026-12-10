import {describe,it,expect,beforeAll} from 'vitest';
import {createDb,rpc,createUser,expectError,type Db} from './harness';

// Cagnotte Ko-fi (10/12) : avis de Ko-fi vérifiés par jeton, un don compté une fois, total public, ajustement admin.
let db:Db;let admin:string;
beforeAll(async()=>{
  db=await createDb();
  admin=await createUser(db,{handle:true});
  await db.query(`update public.profiles set role='admin' where id=$1`,[admin]);
  await db.query(`select private.set_kofi_token('jeton-de-test-123')`);
},30000);
const avis=(o:Record<string,unknown>)=>JSON.stringify({verification_token:'jeton-de-test-123',message_id:'m',timestamp:'2026-12-10T15:00:00Z',
  type:'Donation',is_public:true,from_name:'Anonyme',message:'Bravo',amount:'5.00',email:'x@y.z',currency:'EUR',kofi_transaction_id:'t-1',...o});

describe('cagnotte Ko-fi',()=>{
  it('compte un don une seule fois, visible sans compte',async()=>{
    expect(await rpc(db,null,'get_kofi_total')).toMatchObject({total:0,count:0});
    expect(await rpc(db,null,'kofi_webhook',[avis({})])).toBe('ok');
    expect(await rpc(db,null,'kofi_webhook',[avis({})])).toBe('duplicate');
    expect(await rpc(db,null,'kofi_webhook',[avis({kofi_transaction_id:'t-2',amount:'3.50'})])).toBe('ok');
    expect(await rpc(db,null,'get_kofi_total')).toMatchObject({total:8.5,count:2});
  });
  it('refuse un faux jeton ou un contenu illisible',async()=>{
    await expectError(rpc(db,null,'kofi_webhook',[avis({verification_token:'faux',kofi_transaction_id:'t-3'})]),/invalid_token/);
    await expectError(rpc(db,null,'kofi_webhook',['pas du json']),/invalid_payload/);
    await expectError(rpc(db,null,'kofi_webhook',[avis({kofi_transaction_id:'t-4',amount:'-2'})]),/invalid_payload/);
    expect((await rpc(db,null,'get_kofi_total')).total).toBe(8.5);
  });
  it('ne garde ni nom, ni e-mail, ni message',async()=>{
    const {rows}=await db.query(`select to_jsonb(d)::text t from private.kofi_donations d`);
    for(const r of rows as {t:string}[])expect(r.t).not.toMatch(/Anonyme|x@y\.z|Bravo/);
  });
  it('compte à part les autres devises',async()=>{
    await rpc(db,null,'kofi_webhook',[avis({kofi_transaction_id:'t-usd',currency:'USD',amount:'10'})]);
    expect(await rpc(db,null,'get_kofi_total')).toMatchObject({total:8.5,other_currencies:1});
  });
  it('ajustement admin journalisé, refusé aux joueurs',async()=>{
    const u=await createUser(db,{handle:true});
    await expectError(rpc(db,u,'admin_kofi_adjust',[5,'test']),/admin|forbidden|not_admin/);
    await expectError(rpc(db,admin,'admin_kofi_adjust',[5,'']),/reason_required/);
    await rpc(db,admin,'admin_kofi_adjust',[-3.5,'Remboursement']);
    expect((await rpc(db,null,'get_kofi_total')).total).toBe(5);
    const list=await rpc(db,admin,'admin_kofi_donations');
    expect(list.items[0]).toMatchObject({source:'manual',amount:-3.5,note:'Remboursement'});
    await expectError(rpc(db,null,'admin_kofi_donations'),/permission denied|not_authenticated/);
  });
  it('accepte les illustrations du nouveau serveur',async()=>{
    await db.query(`select private.assert_art('https://vps-0f335ab3.vps.ovh.net/storage/v1/object/public/illustrations/CAM/a.webp','{}')`);
    await expectError(db.query(`select private.assert_art('https://pirate.example/storage/v1/object/public/illustrations/a.webp','{}')`),/invalid_art_path/);
  });
});
