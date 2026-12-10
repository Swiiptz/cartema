import {describe,it,expect,beforeAll} from 'vitest';
import {createDb,rpc,createUser,seedEdition,expectError,type Db} from './harness';

// Reprise après la coupure du 27/11 (10/12) : séries en pause, compensation, calendrier de l'Avent.
let db:Db;
beforeAll(async()=>{
  db=await createDb();
  await seedEdition(db,{prefix:'CAM',perRarity:2});
  // Édition Neige publiée, et une édition cachée dont rien ne doit sortir.
  const ane=await seedEdition(db,{prefix:'ANE',perRarity:1});
  await db.query('update public.editions set snow_finish=true where id=$1',[ane]);
  const {rows:[h]}=await db.query<{id:string}>(`insert into public.editions (name,prefix,album_published,packs_enabled) values ('Cachée','SEC',false,false) returning id`);
  for(const [i,r] of ['Rare','Très rare','Épique','Légendaire','Mythique'].entries())
    await db.query(`insert into public.characters (edition_id,number,name,rarity,status) values ($1,$2,$3,$4,'published')`,[h.id,i+1,`Secret ${i+1}`,r]);
},30000);

const setToday=(day:number|null)=>db.query(`create or replace function private.advent_today(p_at timestamptz default now()) returns integer
  language sql stable set search_path = '' as $$ select ${day===null?'null::int':day} $$`);
async function player(){const u=await createUser(db,{createdAt:'2026-01-01T00:00:00Z',handle:true});
  await db.query('update public.booster_balances set free_count=0,purchased_count=0 where owner_id=$1',[u]);return u;}
const touch=async(u:string,at:string)=>(await db.query<{r:any}>('select private.touch_login_streak($1,$2::timestamptz) r',[u,at])).rows[0].r;

describe('séries pendant la coupure',()=>{
  it('garde la série d’un joueur revenu avant le 15/12, la casse après',async()=>{
    const a=await player();const b=await player();
    for(const u of [a,b])for(let d=20;d<=27;d++)await touch(u,`2026-11-${d}T20:00:00+01:00`);
    expect(await touch(a,'2026-12-11T09:00:00+01:00')).toMatchObject({streak:9,best:9});
    expect(await touch(b,'2026-12-16T09:00:00+01:00')).toMatchObject({streak:1,best:8});
  });
  it('ne pardonne pas un trou d’avant la coupure',async()=>{
    const u=await player();
    await touch(u,'2026-11-20T20:00:00+01:00');
    expect(await touch(u,'2026-12-11T09:00:00+01:00')).toMatchObject({streak:1});
  });
});

describe('calendrier de l’Avent',()=>{
  it('ouvre les 10 premiers jours, cache les suivants, donne chaque case une fois',async()=>{
    await setToday(10);
    const u=await player();
    const cal=await rpc(db,u,'get_advent');
    expect(cal.today).toBe(10);
    expect(cal.days).toHaveLength(24);
    expect(cal.days.filter((d:any)=>d.open)).toHaveLength(10);
    expect(cal.days[10]).toMatchObject({day:11,open:false,deniers:null,boosters:null,rarity:null});
    await expectError(rpc(db,u,'claim_advent_day',[11]),/advent_closed/);

    expect(await rpc(db,u,'claim_advent_day',[1])).toMatchObject({deniers:500,boosters:2,card:null});
    expect(await rpc(db,u,'claim_advent_day',[2])).toMatchObject({boosters:4});
    await expectError(rpc(db,u,'claim_advent_day',[2]),/advent_already_claimed/);
    const r3=await rpc(db,u,'claim_advent_day',[3]);
    expect(r3.card).toMatchObject({rarity:'Rare',finish:'Dorée'});
    expect(r3.card.code).not.toMatch(/^SEC/);
    // Neige : seulement d'une édition Neige.
    const r9=await rpc(db,u,'claim_advent_day',[9]);
    expect(r9.card).toMatchObject({rarity:'Rare',finish:'Neige'});
    expect(r9.card.code).toMatch(/^ANE-/);

    const {rows:[w]}=await db.query<{balance:number}>('select balance from public.wallets where owner_id=$1',[u]);
    expect(Number(w.balance)).toBeGreaterThanOrEqual(500);
    const {rows:[b]}=await db.query<{n:number}>('select purchased_count n from public.booster_balances where owner_id=$1',[u]);
    expect(b.n).toBe(7); // 4 (jour 2) + 2 (jour 1) + 1 (jour 9)
    const {rows:cards}=await db.query(`select finish from public.inventory_items where owner_id=$1 order by finish`,[u]);
    expect(cards.map((c:any)=>c.finish).sort()).toEqual(['Dorée','Neige']);
    const after=await rpc(db,u,'get_advent');
    expect(after.days[2]).toMatchObject({claimed:true,card:{code:r3.card.code}});
  });

  it('carte au choix : le joueur choisit parmi les personnages permis, jamais d’une édition cachée',async()=>{
    await setToday(10);
    const u=await player();
    const d5=(await rpc(db,u,'get_advent')).days[4];
    expect(d5).toMatchObject({day:5,choice:true,rarity:'Très rare',finish:'Dorée'});
    expect(d5.choices.length).toBeGreaterThan(0);
    expect(d5.choices.some((c:any)=>c.code.startsWith('SEC'))).toBe(false);
    await expectError(rpc(db,u,'claim_advent_day',[5]),/advent_invalid_choice/);
    const {rows:[sec]}=await db.query<{id:string}>(`select c.id from public.characters c join public.editions e on e.id=c.edition_id where e.prefix='SEC' and c.rarity='Très rare'`);
    await expectError(rpc(db,u,'claim_advent_day',[5,sec.id]),/advent_invalid_choice/);
    const {rows:[epic]}=await db.query<{id:string}>(`select c.id from public.characters c join public.editions e on e.id=c.edition_id where e.prefix='CAM' and c.rarity='Épique' limit 1`);
    await expectError(rpc(db,u,'claim_advent_day',[5,epic.id]),/advent_invalid_choice/);
    const r=await rpc(db,u,'claim_advent_day',[5,d5.choices[0].id]);
    expect(r.card).toMatchObject({code:d5.choices[0].code,finish:'Dorée'});
    expect((await rpc(db,u,'get_advent')).days[4]).toMatchObject({claimed:true,choices:null});
    // Neige au choix : seulement l'édition Neige.
    await setToday(14);
    expect((await rpc(db,u,'get_advent')).days[13].choices.every((c:any)=>c.code.startsWith('ANE-'))).toBe(true);
  });

  it('ne donne jamais une carte d’une édition cachée',async()=>{
    await setToday(24);
    for(let k=0;k<6;k++){
      const u=await player();
      for(const d of [7,16,19]){
        const r=await rpc(db,u,'claim_advent_day',[d]);
        expect(r.card.code).not.toMatch(/^SEC/);
      }
    }
  });

  it('est fermé après le 31/12',async()=>{
    await setToday(null);
    const u=await player();
    await expectError(rpc(db,u,'claim_advent_day',[1]),/advent_closed/);
    expect((await rpc(db,u,'get_advent')).days.every((d:any)=>!d.open)).toBe(true);
  });

  it('refuse un visiteur sans compte',async()=>{
    await expectError(rpc(db,null,'get_advent'),/permission denied|not_authenticated/);
  });
});
