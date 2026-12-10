import {describe,it,expect,beforeAll,vi} from 'vitest';

// Illustrations absentes du stockage (10/12) : une seule image testée à la fois, puis plus aucune demande après 3 échecs.
let requested:string[]=[];let succeed=false;
beforeAll(()=>{
  class FakeImage{onload:(()=>void)|null=null;onerror:(()=>void)|null=null;
    set src(u:string){requested.push(u);setTimeout(()=>succeed?this.onload?.():this.onerror?.(),1);}}
  vi.stubGlobal('Image',FakeImage);
});
const url=(i:number)=>`https://serveur.test/storage/v1/object/public/illustrations/c${i}.webp`;

describe('vérification des illustrations',()=>{
  it('stockage vide : 3 demandes au plus pour 200 cartes, toutes cachées',async()=>{
    const {checkImage}=await import('../src/lib/imageCheck');
    const r=await Promise.all(Array.from({length:200},(_,i)=>checkImage(url(i))));
    expect(r.every(x=>x===false)).toBe(true);
    expect(requested.length).toBe(3);
  });
  it('les images locales sont toujours vérifiées une par une',async()=>{
    const {checkImage}=await import('../src/lib/imageCheck');
    requested=[];succeed=true;
    expect(await checkImage('/illustrations/a.webp')).toBe(true);
    expect(requested).toEqual(['/illustrations/a.webp']);
  });
});
