import type {Clip} from './remix-clip';

const marker = 'remix:trial-mp3:v1';
export function trialAvailable() {
  try { return typeof window !== 'undefined' && window.localStorage.getItem(marker) === null; }
  catch { return false; }
}

// A local trial, scoped to browser storage. No audio or device identity leaves the device.
export function claimTrial() {
  if (!trialAvailable()) return false;
  try { localStorage.setItem(marker, 'used'); return true; }
  catch { return false; }
}

export function trialClip(duration:number, tempo:number, selection?:Clip): Clip {
  const start = selection?.start ?? 0;
  const end = Math.min(duration, selection?.end ?? duration, start + 20 * tempo / 100);
  return {start,end,fadeIn:selection?.fadeIn ?? 0,fadeOut:selection?.fadeOut ?? 0};
}

export async function spendCredit(exportId:string, action:'reserve'|'commit') {
  // A lost response must retry the same operation, never a fresh credit.
  for (let attempt=0; attempt<2; attempt++) {
    try {
      const response=await fetch('/api/pay/credit/'+action, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({exportId}), signal:AbortSignal.timeout(12000),
      });
      if(response.ok) return true;
      if(response.status<500) return false;
    } catch { /* retry a transient transport failure */ }
  }
  throw new Error('Credit status unknown');
}
