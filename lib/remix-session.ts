// One local draft per tab. Audio never leaves the browser.
import type {RemixDrafts, Variant} from './remix-versions';
import type {Clip} from './remix-clip';
export type RemixSession = {toolSlug?:string; drafts:RemixDrafts; editing:Variant; monitor:'original'|Variant; clip?:Clip; scope:'full'|'clip'; loop:boolean; selecting:boolean; adjustOpen:boolean; source:'file'|'sample'; position:number; previewed:boolean; savedAt:number};
const key = () => {
  let value=sessionStorage.getItem('remix_draft_tab');
  if(!value){value=crypto.randomUUID();sessionStorage.setItem('remix_draft_tab',value);}
  return value;
};
async function db(){return new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('ai-song-remixer-drafts',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function put(kind:string,value:unknown){const store=await db();try{await new Promise<void>((resolve,reject)=>{const t=store.transaction('drafts','readwrite');t.objectStore('drafts').put(value,`${key()}:${kind}`);t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}finally{store.close();}}
export async function saveRemixFile(file:File){await put('state',{savedAt:Date.now(),pending:true});if(file.size>100*1024*1024){await put('file',null);throw Error('Draft too large');}await put('file',file);}
export const saveRemixSession=(state:RemixSession)=>put('state',state);
export async function loadRemixSession(){const store=await db();try{return await new Promise<{file:File;state:RemixSession}|undefined>((resolve,reject)=>{const t=store.transaction('drafts','readwrite');const s=t.objectStore('drafts');const f=s.get(`${key()}:file`);const r=s.get(`${key()}:state`);t.oncomplete=()=>{const state=r.result as RemixSession|undefined;resolve(f.result instanceof File&&state?.drafts&&Date.now()-state.savedAt<7*86400000?{file:f.result,state}:undefined);};t.onerror=()=>reject(t.error);});}finally{store.close();}}
export async function clearRemixSession(){await put('file',null);await put('state',null);}

let flush:()=>Promise<void>=async()=>{};
export function registerRemixFlush(next:()=>Promise<void>){flush=next;return()=>{if(flush===next)flush=async()=>{};};}
export const flushRemixDraft=()=>flush();
