'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Eye,EyeOff,KeyRound,Mail} from 'lucide-react';
import {useAuth} from '@/components/AuthProvider';
import {TarotCard} from '@/components/Card';
import {Skeleton} from '@/components/ui';
import {showcase} from '@/data/demo';
import {withBase} from '@/lib/paths';
import {DiscordIcon} from '@/components/DiscordIcon';

const redirectTo=()=>`${window.location.origin}${withBase('/connexion/')}`;
const authMessages:Record<string,string>={
 'Invalid login credentials':'E-mail ou mot de passe incorrect.',
 'User already registered':'Un compte existe déjà avec cet e-mail.',
 'Password should be at least 8 characters.':'Le mot de passe doit contenir au moins 8 caractères.',
 'New password should be different from the old password.':'Choisissez un mot de passe différent de l’ancien.',
 'For security purposes, you can only request this after 60 seconds.':'Patientez une minute avant de redemander un lien.',
 'Email rate limit exceeded':'Trop de demandes. Réessayez dans quelques minutes.',
};
const expiredLink='Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.';


/** Connexion, inscription et mot de passe oublié ; le compte se gère depuis le profil. */
export default function Connexion(){
 const {configured,ready,client,session}=useAuth();
 const router=useRouter();
 const [mode,setMode]=useState<'signin'|'signup'|'forgot'>('signin');
 // Retour du lien de réinitialisation (?reinit=1) : la session est ouverte, il reste à choisir le mot de passe.
 const [recovery,setRecovery]=useState(false);
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [reveal,setReveal]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [notice,setNotice]=useState<string|null>(null);

 useEffect(()=>{
  const q=new URLSearchParams(window.location.search);
  if(q.get('mode')==='inscription')setMode('signup');
  if(q.has('reinit'))setRecovery(true);
  // Lien expiré ou déjà utilisé : Supabase renvoie l'erreur dans le fragment (#error_code=otp_expired…).
  if(new URLSearchParams(window.location.hash.slice(1)).get('error_code')){setMode('forgot');setError(expiredLink);history.replaceState(null,'',window.location.pathname);}
 },[]);
 useEffect(()=>{if(session&&!recovery)router.replace('/profile/');},[session,recovery,router]);

 async function run(action:()=>Promise<void>){
  setBusy(true);setError(null);setNotice(null);
  try{await action();}catch(e){const m=(e as Error).message;setError(authMessages[m]??m);}finally{setBusy(false);}
 }
 const submit=(e:React.FormEvent)=>{e.preventDefault();void run(async()=>{
  if(!client)return;
  if(mode==='forgot'){const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:`${redirectTo()}?reinit=1`});if(error)throw new Error(error.message);
   setNotice('Si un compte existe avec cette adresse, un lien vient de lui être envoyé. Ouvrez-le dans ce navigateur.');return;}
  if(mode==='signin'){const {error}=await client.auth.signInWithPassword({email,password});if(error)throw new Error(error.message);}
  else{const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo()}});if(error)throw new Error(error.message);if(!data.session)setNotice('Compte créé. Confirmez votre adresse depuis l’e-mail reçu.');}
 });};
 const choose=(e:React.FormEvent)=>{e.preventDefault();void run(async()=>{
  const {error}=await client!.auth.updateUser({password});if(error)throw new Error(error.message);
  setPassword('');setRecovery(false);history.replaceState(null,'',window.location.pathname);
 });};
 const switchMode=(m:typeof mode)=>{setMode(m);setError(null);setNotice(null);};
 const discord=()=>void run(async()=>{const {error}=await client!.auth.signInWithOAuth({provider:'discord',options:{redirectTo:redirectTo()}});if(error)throw new Error(error.message);});

 if(!configured)return <div className="page auth-screen"><section className="panel auth-panel"><span className="eyebrow">Comptes</span><h1>Le registre est fermé.</h1><p className="muted">Ce site n’est pas encore relié à son serveur de comptes.</p><Link href="/" className="primary ghost">Retour</Link></section></div>;
 const passwordField=(current:boolean)=><label className="auth-field"><span><KeyRound size={14}/> {current?'Mot de passe':'Nouveau mot de passe'}</span><span className="field-with-action"><input type={reveal?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} autoComplete={current?'current-password':'new-password'} minLength={8} required/><button type="button" aria-label={reveal?'Masquer le mot de passe':'Afficher le mot de passe'} aria-pressed={reveal} onClick={()=>setReveal(!reveal)}>{reveal?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>;
 // Nouveau mot de passe après le lien de réinitialisation.
 if(ready&&recovery)return <div className="page auth-screen"><section className="panel auth-panel rise">
  <span className="eyebrow">Mot de passe oublié</span>
  {session?<><h1>Choisissez un nouveau mot de passe.</h1>
   <form className="auth-form" onSubmit={choose}>{passwordField(false)}<p className="admin-hint">8 caractères minimum.</p>
    <button className="primary" disabled={busy}>{busy?'Un instant…':'Enregistrer le mot de passe'}</button></form></>
  :<><h1>Lien expiré.</h1><p className="muted">{expiredLink}</p><button className="primary" onClick={()=>{setRecovery(false);switchMode('forgot');history.replaceState(null,'',window.location.pathname);}}>Demander un nouveau lien</button></>}
  {error&&<p className="auth-error" role="alert">{error}</p>}
 </section></div>;
 if(!ready||session)return <div className="page auth-screen"><section className="panel auth-panel"><Skeleton style={{height:30,width:'60%'}}/><Skeleton style={{height:48}}/><Skeleton style={{height:48}}/></section></div>;

 return <div className="page auth-screen">
  <div className="auth-art" aria-hidden="true">{showcase.map((c,i)=><div key={c.id} className="fan-card" style={{'--i':i} as React.CSSProperties}><TarotCard card={c}/></div>)}</div>
  <section className="panel auth-panel rise">
   <span className="eyebrow">Cartema</span>
   <h1>{mode==='signin'?'Bon retour parmi nous.':mode==='signup'?'Rejoindre le cabinet.':'Mot de passe oublié.'}</h1>
   {mode==='forgot'?<p className="muted">Indiquez l’e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.</p>:<>
   <div className="segmented" role="tablist" aria-label="Connexion ou inscription">
    <button role="tab" aria-selected={mode==='signin'} onClick={()=>switchMode('signin')}>Connexion</button>
    <button role="tab" aria-selected={mode==='signup'} onClick={()=>switchMode('signup')}>Inscription</button>
   </div>
   <button className="primary discord-button" disabled={busy} onClick={discord}><DiscordIcon/> Continuer avec Discord</button>
   <div className="auth-divider"><span/>ou par e-mail<span/></div></>}
   <form className="auth-form" onSubmit={submit}>
    <label className="auth-field"><span><Mail size={14}/> E-mail</span><input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" required/></label>
    {mode!=='forgot'&&passwordField(mode==='signin')}
    {mode==='signup'&&<p className="admin-hint">8 caractères minimum. Vous choisirez votre pseudonyme juste après.</p>}
    {mode==='signup'&&<p className="admin-hint legal-consent">En créant un compte, vous acceptez les <Link className="text-link" href="/mentions-legales/">mentions légales</Link> et la <Link className="text-link" href="/confidentialite/">politique de confidentialité</Link>.</p>}
    <button className="primary" disabled={busy}>{busy?'Un instant…':mode==='signin'?'Se connecter':mode==='signup'?'Créer mon compte':'Recevoir le lien'}</button>
   </form>
   {mode==='signin'&&<button type="button" className="text-link auth-forgot" onClick={()=>switchMode('forgot')}>Mot de passe oublié ?</button>}
   {mode==='forgot'&&<button type="button" className="text-link auth-forgot" onClick={()=>switchMode('signin')}>Retour à la connexion</button>}
   {error&&<p className="auth-error" role="alert">{error}</p>}{notice&&<p className="auth-notice" role="status">{notice}</p>}
  </section>
 </div>;
}
