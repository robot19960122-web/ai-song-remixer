'use client';

import {useEffect, useRef, useState} from 'react';
import {accountNow} from '@/components/AccountArea';
import {decodeSong, renderSong, encodeSongMp3, type RemixSettings} from '@/lib/remix-engine';
import {outputName} from '@/lib/creator-workflow';
import css from './CreatorControls.module.css';

const maxBytes = 50 * 1024 * 1024;
const maxSeconds = 360;

async function checkDuration(file: File, signal: AbortSignal) {
  const element = new Audio();
  const url = URL.createObjectURL(file);
  let timer = 0;
  let abort = () => {};
  try {
    await new Promise<void>((resolve,reject)=>{
      const failed = () => reject(new Error('Could not read the duration. Check this MP3 or WAV.'));
      abort = failed;
      timer = window.setTimeout(failed, 15000);
      element.preload = 'metadata';
      element.onloadedmetadata = () => {
        if (!Number.isFinite(element.duration) || !element.duration) return failed();
        if (element.duration > maxSeconds) reject(new Error('Each source must be six minutes or less.'));
        else resolve();
      };
      element.onerror = failed;
      signal.addEventListener('abort',failed,{once:true});
      element.src = url;
      element.load();
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort',abort);
    element.onloadedmetadata = null;
    element.onerror = null;
    element.removeAttribute('src');
    element.load();
    URL.revokeObjectURL(url);
  }
}

// Keep at most one source and one new rendered buffer in scope at a time.
async function convert(file: File, settings: RemixSettings, signal: AbortSignal, report: (fraction:number)=>void) {
  await checkDuration(file,signal);
  signal.throwIfAborted();
  const source = await decodeSong(await file.arrayBuffer());
  if (source.duration > maxSeconds || !source.length || source.numberOfChannels > 2) throw new Error('Use mono or stereo recordings up to six minutes.');
  signal.throwIfAborted();
  const mix = await renderSong(source, settings, value => {signal.throwIfAborted();report(.65*value);});
  signal.throwIfAborted();
  const prepared = await encodeSongMp3(mix, value => {signal.throwIfAborted();report(.65+.35*value);});
  return new Uint8Array(await prepared.arrayBuffer());
}

export function CreatorBatch({settings, disabled, begin}: {
  settings: RemixSettings; disabled: boolean; begin: (count: number) => ((success:boolean) => void) | undefined;
}) {
  const [files,setFiles] = useState<File[]>([]);
  const [progress,setProgress] = useState<number>();
  const [status,setStatus] = useState('');
  const operation = useRef<AbortController|null>(null);
  useEffect(()=>()=>operation.current?.abort(),[]);
  async function run() {
    if (disabled || operation.current || files.length < 2 || files.length > 8) return;
    const account = accountNow();
    if (account.status !== 'signed-in' || account.plan !== 'studio') return;
    const email = account.user.email;
    const finish = begin(files.length);
    if (!finish) return;
    const controller = new AbortController();
    operation.current = controller;
    const {signal} = controller;
    let success = false;
    let number = 0;
    function confirm() {
      signal.throwIfAborted();
      const current = accountNow();
      if (current.status !== 'signed-in' || current.plan !== 'studio' || current.user.email !== email) throw new Error('Sign in with your Studio account again.');
    }
    setProgress(0);
    setStatus('Checking Studio access…');
    try {
      const access = await fetch('/api/pay/access',{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
      if (!access.ok || (await access.json()).plan !== 'studio') throw new Error('Studio access could not be confirmed. Try again.');
      const {zipSync} = await import('fflate');
      const entries: Record<string, Uint8Array> = {};
      for (const [index,file] of files.entries()) {
        confirm();
        number = index + 1;
        setStatus(`Preparing song ${number} of ${files.length}…`);
        const name = outputName(file.name.replace(/\.[^.]+$/,''),settings.tempo,settings);
        entries[`0${number}-${name}.mp3`] = await convert(file,settings,signal,value=>setProgress(index+value));
      }
      confirm();
      const archive = zipSync(entries,{level:0});
      const url = URL.createObjectURL(new Blob([archive as Uint8Array<ArrayBuffer>],{type:'application/zip'}));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'creator-songs.zip';
      link.target = '_blank';
      link.rel = 'noopener';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      success = true;
      setStatus('MP3 ZIP download started.');
    } catch(error) {
      setStatus(signal.aborted ? 'Stopped. No ZIP was downloaded.' : (number ? `Song ${number}: ` : '') + (error instanceof Error ? error.message : 'Could not prepare the batch.'));
    } finally {
      operation.current = null;
      setProgress(undefined);
      finish(success);
    }
  }
  return <details className={css.batch}>
    <summary>Process several songs</summary>
    <p>Apply the current version’s effects to 2–8 full songs. Select MP3 or WAV, mono or stereo, up to 50 MiB and six minutes each. The clip selection is ignored. Files stay on this device.</p>
    <input disabled={disabled} type="file" data-clarity-mask aria-label="Choose songs for Studio batch" multiple accept=".mp3,.wav,audio/mpeg,audio/wav"
      onChange={event=>{
        const selected = Array.from(event.currentTarget.files ?? []);
        if (selected.length < 2 || selected.length > 8 || selected.some(file=>file.size > maxBytes || !/\.(mp3|wav)$/i.test(file.name))) {
          setStatus('Select 2–8 MP3 or WAV files up to 50 MiB each.');
          setFiles([]);
          event.currentTarget.value = '';
        } else {setFiles(selected);setStatus('');}
      }} />
    {progress===undefined ? <button disabled={disabled || !files.length} type="button" onClick={()=>void run()}>Download songs ZIP</button> :
      <><progress aria-label="Songs prepared" max={files.length} value={progress}/><button type="button" onClick={()=>operation.current?.abort()}>Stop batch</button></>}
    <p role="status">{status}</p>
  </details>;
}
