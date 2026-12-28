'use client';

import {useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref} from 'react';
import {useAccount} from '@/components/AccountArea';
import type {RemixSettings} from '@/lib/remix-engine';
import {exportRequirement} from '@/lib/remix-export-policy.mjs';
import {encodeWav} from '@/lib/remix-wav';

export type RemixPaidToolsHandle={requestWav:()=>Promise<void>};
type Settings = Omit<RemixSettings, 'strength'> & {dynamics: number};
type Preset = Settings & {name: string};
type Access = {plan:string; wavRemaining:number; singleCredits:number; presets:Preset[]; resetAt:number|null};

async function post(path: string, body: unknown) {
  return fetch('/api/pay/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
}

export function RemixPaidTools({render,filename,settings,onPreset,disabled,onExport,actionRef,onUpgrade,onChecking,onAccessError}: {
  actionRef:Ref<RemixPaidToolsHandle>;onUpgrade:(quota:boolean)=>void;onChecking:(checking:boolean)=>void;onAccessError:()=>void;
  render:()=>Promise<AudioBuffer>; filename:string; settings:Settings; onPreset:(value:Settings)=>void; disabled:boolean; onExport:()=> (success:boolean)=>void;
}) {
  const account=useAccount();
  const email=account.status==='signed-in' ? account.user.email : '';
  const [access,setAccess]=useState<Access>();
  const [status,setStatus]=useState('');
  const [name,setName]=useState('');
  const [busy,setBusy]=useState(false);
  const operation=useRef(false);
  const checking=useRef(false);
  const exportState=useRef<{buffer:AudioBuffer; exportId:string; blob:Blob}|null>(null);
  const load=useCallback(async (signal?:AbortSignal)=>{
    const response=await fetch('/api/pay/access',{cache:'no-store',signal});
    if (response.ok){const value=await response.json() as Access;setAccess(value);return value;}
    if(response.status!==401)throw Error('access unavailable');
    setAccess(undefined);return undefined;
  },[]);
  useEffect(()=>{
    setAccess(undefined);
    exportState.current=null;
    if (!email) return;
    const controller=new AbortController();
    const refresh = () => { void load(controller.signal).catch(()=>undefined); };
    refresh();
    window.addEventListener('remix-wav-allowance-changed', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('remix-wav-allowance-changed', refresh);
    };
  },[email,load]);

  async function requestWav(){
    if(disabled||checking.current||operation.current)return;
    if(!email){onUpgrade(false);return;}
    checking.current=true;onChecking(true);setStatus('Checking WAV allowance…');
    try{const value=await load();if(!value){onUpgrade(false);return;}const requirement=exportRequirement('wav',settings.style,value);if(!requirement){await exportWav();}else onUpgrade(requirement==='quota');}
    catch{setStatus('Could not check your WAV allowance. Please try again.');onAccessError();}
    finally{checking.current=false;onChecking(false);}
  }
  useImperativeHandle(actionRef,()=>({requestWav}));

  async function exportWav() {
    if (operation.current) return;
    operation.current=true;
    setBusy(true);
    setStatus('');
    const complete=onExport();
    let success=false;
    let exportId: string | undefined;
    try {
      const result=await render();
      if (exportState.current?.buffer!==result) {
        exportState.current=null;
        exportId=crypto.randomUUID();
        const reservation=await post('wav/reserve',{exportId});
        if (!reservation.ok) throw new Error('No WAV export is available. Check your plan and remaining quota.');
        try {
          const channels=Array.from({length:Math.min(2,result.numberOfChannels)},(_, index)=>result.getChannelData(index));
          exportState.current={buffer:result,exportId,blob:new Blob([encodeWav({channels,sampleRate:result.sampleRate})],{type:'audio/wav'})};
        } catch {
          await post('wav/release',{exportId}).catch(()=>undefined);
          throw new Error('The WAV could not be prepared. Try again.');
        }
      }
      const prepared=exportState.current;
      const committed=await post('wav/commit',{exportId:prepared.exportId});
      if (!committed.ok) {
        if (committed.status===409) exportState.current=null;
        throw new Error('The export could not be confirmed. Try again.');
      }
      const url=URL.createObjectURL(prepared.blob);
      const link=document.createElement('a');link.target='_blank';link.rel='noopener';
      link.href=url;
      link.download=filename+'.wav';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      exportState.current=null;
      window.dispatchEvent(new Event('remix-wav-allowance-changed'));
      setStatus('WAV download started.');
      success=true;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'WAV export failed.');
    } finally {
      complete(success);
      operation.current=false;
      setBusy(false);
    }
  }

  async function changePreset(remove?:string) {
    setStatus('');
    setBusy(true);
    try {
      const response=await post(remove?'preset/delete':'preset',remove?{name:remove}:{...settings,name,bass:settings.bass ?? 0,keepPitch:settings.keepPitch ?? (settings.style !== 'nightcore')});
      if (!response.ok) throw new Error();
      if (!remove) setName('');
      await load();
    } catch { setStatus('Preset could not be saved or removed. Check your plan and preset allowance.'); }
    finally { setBusy(false); }
  }

  if (!email || !access || (access.plan==='free' && !access.wavRemaining)) return null;
  return <section className="remix-paid" aria-label="Paid remix tools">
    <p>{access.plan !== 'free' && <>{access.wavRemaining - access.singleCredits} monthly WAV exports left · Premium MP3 exports included</>}{access.singleCredits>0 && <>{access.plan !== 'free' && ' · '}{access.singleCredits} one-time credits for premium MP3 or WAV. {access.plan !== 'free' && 'Monthly WAV exports are used first.'}</>}{access.resetAt ? ` · Resets ${new Intl.DateTimeFormat('en',{dateStyle:'medium',timeZone:'UTC'}).format(access.resetAt*1000)} UTC` : ''}</p>

    {access.plan!=='free' && <details><summary>Saved presets</summary>
      <form onSubmit={event=>{event.preventDefault();void changePreset();}}>
        <label>Preset name <input value={name} maxLength={40} required onChange={event=>setName(event.target.value)} /></label>
        <button type="submit" disabled={disabled || busy}>Save current settings</button>
      </form>
      {access.presets.map(preset=><div key={preset.name}>
        <button type="button" disabled={disabled || busy} onClick={()=>onPreset(preset)}>{preset.name}</button>
        <button type="button" disabled={busy} aria-label={`Remove ${preset.name}`} onClick={()=>{void changePreset(preset.name);}}>Remove</button>
      </div>)}
    </details>}
    <p role="status">{status}</p>
  </section>;
}
