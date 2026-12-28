'use client';

import {useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';
import {refreshAccount,useAccount} from './AccountArea';

type Identity = {
  initialize(options:{client_id:string;nonce:string;auto_select:false;callback:(value:{credential:string})=>void}):void;
  renderButton(element:HTMLElement,options:{type:'standard';text:'continue_with';theme:'outline';size:'large'}):void;
  prompt():void;
  cancel():void;
  disableAutoSelect():void;
};
const identity=()=> (window as Window & {google?:{accounts?:{id?:Identity}}}).google?.accounts?.id;
let sdk:Promise<void>|undefined;
function loadGoogle() {
  if(identity()) return Promise.resolve();
  return sdk ??= new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    script.onload=()=>resolve();
    script.onerror=()=>{sdk=undefined;script.remove();reject(Error('Google unavailable'));};
    document.head.append(script);
  });
}

export function GooglePrompt() {
  const path=usePathname();
  const account=useAccount();
  const button=useRef<HTMLDivElement>(null);
  const [error,setError]=useState(false);
  const ready=account.status==='signed-out' && account.signInReady;
  useEffect(()=>{
    if (!ready || !window.isSecureContext || ['/privacy','/terms','/contact'].includes(path)) return;
    let disposed=false;
    const controller=new AbortController();
    const target=button.current;
    async function start(){
      await loadGoogle();
      if(disposed || !identity())return;
      const challenge=await fetch('/api/auth/google/challenge',{method:'POST',signal:controller.signal});
      if(!challenge.ok || disposed)return;
      const {clientId,nonce}=await challenge.json();
      const id=identity();
      if(!clientId || !nonce || disposed || !id)return;
      id.initialize({client_id:clientId,nonce,auto_select:false,callback:async ({credential})=>{
        if(disposed || !credential)return;
        try{
          const response=await fetch('/api/auth/google/credential',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential}),signal:controller.signal});
          if(!response.ok)throw Error('Google sign-in unavailable');
          await refreshAccount();
        }catch{if(!disposed)setError(true);}
      }});
      if(path==='/account' && target)id.renderButton(target,{type:'standard',text:'continue_with',theme:'outline',size:'large'});
      let muted=false;
      try{muted=Number(sessionStorage.getItem('remix:google-prompt-until'))>Date.now();}catch{/* GIS handles cooldown. */}
      if(!muted && !document.hidden){
        id.prompt();
        try{sessionStorage.setItem('remix:google-prompt-until',String(Date.now()+30*60*1000));}catch{/* Storage is optional. */}
      }
    }
    void start().catch(()=>{/* The direct OAuth link remains available. */});
    return ()=>{disposed=true;controller.abort();identity()?.cancel();target?.replaceChildren();};
  },[ready,path]);
  return ready ? <><div ref={button} hidden={path!=='/account'}/>
    {path==='/account' && <small>By signing in you agree to the <a href="/terms">Terms</a> and acknowledge the <a href="/privacy">Privacy Policy</a>.</small>}
    {error && <p role="alert">Google could not finish signing you in. Use Sign in to retry.</p>}</> : null;
}
