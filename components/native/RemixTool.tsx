'use client';

import {loadRemixSession, saveRemixFile, saveRemixSession, clearRemixSession, registerRemixFlush} from '@/lib/remix-session';
import { track } from '@/lib/shipsite-events';
import {useEffect, useEffectEvent, useId, useRef, useState} from 'react';
import {trialAvailable, claimTrial, trialClip, spendCredit} from '@/lib/export-access';
import {createRemixSample, loadRemixSampleEvent, remixPlaybackEvent, remixSample} from '@/lib/remix-sample';
import {decodeSong, encodeSongMp3, renderSong, type RemixSettings} from '@/lib/remix-engine';
import {accountNow, useAccount} from '@/components/AccountArea';
import type {UiStrings} from '@/lib/ui-strings';
import {RemixFeatureUpgrade} from './RemixFeatureUpgrade';
import {RemixPurchaseOptions} from './RemixPurchaseOptions';
import {RemixExportPaywall, type ExportPaywallReason} from './RemixExportPaywall';
import {premiumExportModes,exportRequirement} from '@/lib/remix-export-policy.mjs';
import {RemixPaidTools, type RemixPaidToolsHandle} from './RemixPaidTools';
import {RemixIcon} from './RemixIcon';
import {formatDuration, RemixPlayer, type RemixTransport, type Track, type Version} from './RemixPlayer';

import {RemixClipControls} from './RemixClipControls';
import {RemixBatchExport} from './RemixBatchExport';
import {RemixVersions} from './RemixVersions';
import {freeVersions, paidPlans} from '@/lib/remix-plans.mjs';
import {exportVersionName, type RemixDrafts, type Variant, versionSlots} from '@/lib/remix-versions';
import type {Clip} from '@/lib/remix-clip';
import {beginRemixAttempt, elapsedMs, trackRemix} from '@/lib/remix-metrics';

import {classic, initialDrafts, styles, targetClip, type Setup} from '@/lib/creator-workflow';
import {CreatorLibrary} from './CreatorLibrary';
import {CreatorBatch} from './CreatorBatch';
import {TargetLength} from './TargetLength';
import css from './CreatorControls.module.css';
import stageCss from './StudioStage.module.css';

type ImportMetrics = {
  source: 'file' | 'sample'; start: number; preview?: number; chosen?: boolean; previewExported?: boolean;
  selected?: boolean; looped?: boolean; compared?: boolean;
  task?: {id: string; complete: boolean};
};

function reportResult(attempt: ImportMetrics | undefined) {
  if (!attempt?.task || attempt.task.complete) return;
  attempt.task.complete = true;
  track('task_complete', {tool: 'remix', source: attempt.source, task_attempt: attempt.task.id});
}
type Scope = 'full' | 'clip';

function presetName(settings: RemixSettings) {
  return settings.style && settings.style !== 'classic' ? settings.style : settings.direction;
}

function makeTrack(blob: Blob, buffer: AudioBuffer, urls: Set<string>): Track {
  const url = URL.createObjectURL(blob);
  urls.add(url);
  const samples = buffer.getChannelData(0);
  const bins = 144;
  const peaks = Array.from({length: bins}, (_, index) => {
    let peak = 0;
    for (let sample = Math.floor(index * samples.length / bins); sample < Math.floor((index + 1) * samples.length / bins); sample++) {
      peak = Math.max(peak, Math.abs(samples[sample]));
    }
    return Math.max(1, Math.round(peak * 30));
  });
  return {url, duration: buffer.duration, peaks};
}

export function RemixTool({strings: t, toolSlug}: {strings: UiStrings; toolSlug?: string}) {
  const homeDownloadCopy = true;
  const account = useAccount();
  const plan = account.status === 'signed-in' && (account.plan === 'plus' || account.plan === 'studio')
    ? paidPlans[account.plan] : undefined;
  const versionLimit = plan?.versions ?? freeVersions;
  const showUpgrade = !plan;
  const picker = useRef<HTMLInputElement>(null);
  const pickerId = useId();
  const pickerHintId = `${pickerId}-hint`;
  const reading = useRef(false);
  const [fileStatus, setFileStatus] = useState<
    {kind: 'reading'; name: string} | {kind: 'failed'; name: string; message: string}
  >();
  const [pickerCancelled, setPickerCancelled] = useState(false);
  const tool = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const wavAction=useRef<RemixPaidToolsHandle>(null);
  const [exportPaywall,setExportPaywall]=useState<ExportPaywallReason|null>(null);
  const cancelExport=useRef(false);
  const pendingExport=useRef<((success:boolean,outcome?:'cancelled'|'interrupted')=>void)|null>(null);
  useEffect(()=>{const hide=()=>pendingExport.current?.(false,'interrupted');window.addEventListener('pagehide',hide);return()=>window.removeEventListener('pagehide',hide);},[]);
  const operation = useRef(0);
  const urls = useRef(new Set<string>());
  const [recording, setRecording] = useState<{file: File; buffer: AudioBuffer; track: Track}>();
  const [monitor, setVersion] = useState<Version>('a');
  const [editing, setVariant] = useState<Variant>('a');
  const [drafts, setDrafts] = useState<RemixDrafts>(() => initialDrafts(toolSlug));
  const [undoPair,setUndoPair] = useState<Setup>();
  const [continueDraft,setContinueDraft] = useState(false);
  const allowedSlots = versionSlots.slice(0, versionLimit);
  const enabled = allowedSlots.filter((slot, index) => index < freeVersions || drafts[slot]);
  const variant = enabled.includes(editing) ? editing : 'a';
  const version = monitor === 'original' || enabled.includes(monitor) ? monitor : 'a';
  const settings = (drafts[variant] ?? drafts.a)?.settings ?? classic;
  const [clip, setClip] = useState<Clip>();
  const [scope, setScope] = useState<Scope>('full');
  const [selecting, setSelecting] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(true);
  const [loop, setLoop] = useState(false);
  const transport = useRef<RemixTransport>(null);
  const [wavBusy, setWavBusy] = useState(false);
  const metrics = useRef<ImportMetrics | undefined>(undefined);
  const renderCache = useRef<{key: string; render: Promise<AudioBuffer>} | null>(null);
  const [drag, setDrag] = useState(false);
  const [stage, setStage] = useState<{label: string; percent: number}>();
  const [error, setError] = useState('');
  const [exported, setExported] = useState(false);
  const [restoredPosition, setRestoredPosition] = useState(0);
  const [draftNotice, setDraftNotice] = useState('');
  const [draftReady, setDraftReady] = useState(false);
  const savingFile = useRef<Promise<void>>(Promise.resolve());
  const snapshot = useRef<() => Promise<void>>(async() => {});
  useEffect(() => {
    let cancelled=false;
    const revision=operation.current;
    void loadRemixSession().then(async saved => {
      if(!saved || cancelled || operation.current!==revision)return;
      if (toolSlug && saved.state.toolSlug !== toolSlug) {
        setContinueDraft(true);
        return;
      }
      const buffer=await decodeSong(await saved.file.arrayBuffer());
      if(cancelled || operation.current!==revision)return;
      const state=saved.state;
      setDrafts(state.drafts);setVariant(state.editing);setVersion(state.monitor);
      setClip(state.clip);setScope(state.scope);setLoop(state.loop);setSelecting(state.selecting);setAdjustOpen(state.adjustOpen);
      setRestoredPosition(state.position);
      beginRemixAttempt();
      metrics.current={source:state.source,start:performance.now(),...(state.previewed?{preview:performance.now()}: {})};
      setRecording({file:saved.file,buffer,track:makeTrack(saved.file,buffer,urls.current)});
      setDraftNotice('Your previous edit was restored on this device.');
      track('draft_restored',{tool:'remix'});
    }).catch(()=>{
      if (!cancelled && operation.current === revision) setDraftNotice('Local draft storage is unavailable. Keep this page open to preserve your edit.');
    })
      .finally(()=>{if(!cancelled)setDraftReady(true);});
    return ()=>{cancelled=true;};
  },[]);
  snapshot.current=()=>{
    if(!recording || !draftReady)return Promise.resolve();
    const state={toolSlug,drafts,editing,monitor,clip,scope,loop,selecting,adjustOpen,position:transport.current?.position()??restoredPosition,
      source:metrics.current?.source??'file',previewed:!!metrics.current?.preview,savedAt:Date.now()};
    const generation=operation.current;
    return savingFile.current.then(()=>{if(operation.current===generation)return saveRemixSession(state);}).catch(error=>{setDraftNotice('Could not save this draft locally. Keep this page open to preserve your edit.');throw error;});
  };
  useEffect(()=>{
    const timer=setTimeout(()=>{void snapshot.current().catch(()=>{});},500);
    return ()=>clearTimeout(timer);
  },[drafts,editing,monitor,clip,scope,loop,selecting,adjustOpen,recording,draftReady]);
  useEffect(()=>{
    const save=()=>{void snapshot.current().catch(()=>{});};
    const unregister=registerRemixFlush(()=>snapshot.current());
    const link=(event:MouseEvent)=>{
      const a=(event.target as Element)?.closest<HTMLAnchorElement>('a[href]');
      if(!a)return;
      const url=new URL(a.href,location.href);
      if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||a.target==='_blank'||a.hasAttribute('data-remix-native-checkout')||url.origin!==location.origin||a.getAttribute('href')?.startsWith('#'))return;
      event.preventDefault();event.stopPropagation();
      void snapshot.current().then(()=>location.assign(a.href)).catch(()=>{});
    };
    window.addEventListener('pagehide',save);document.addEventListener('click',link,true);
    const timer=setInterval(save,5000);
    return ()=>{save();unregister();clearInterval(timer);window.removeEventListener('pagehide',save);document.removeEventListener('click',link,true);};
  },[]);

  useEffect(() => {
    const allocated = urls.current;
    return () => {
      operation.current++;
      allocated.forEach(url => URL.revokeObjectURL(url));
      allocated.clear();
    };
  }, []);
  useEffect(() => { if (recording) heading.current?.focus({preventScroll: true}); }, [recording]);
  useEffect(() => {
    const input = picker.current;
    function cancel() {
      setPickerCancelled(true);
      setFileStatus(current => current?.kind === 'failed' ? undefined : current);
    }
    // Listen on the input itself for the browser's native file-picker cancellation.
    input?.addEventListener('cancel', cancel);
    return () => input?.removeEventListener('cancel', cancel);
  }, []);

  function trySample() {
    if (busy.current) return;
    tool.current?.dispatchEvent(new Event(remixPlaybackEvent, {bubbles: true}));
    try { void choose(createRemixSample(), 'sample'); }
    catch { setError(t.unreadableSong); }
  }

  const loadSampleFromPreview = useEffectEvent(trySample);
  useEffect(() => {
    const element = tool.current;
    const load = () => loadSampleFromPreview();
    element?.addEventListener(loadRemixSampleEvent, load);
    return () => element?.removeEventListener(loadRemixSampleEvent, load);
  }, []);

  function release(track?: Track) {
    if (!track) return;
    URL.revokeObjectURL(track.url);
    urls.current.delete(track.url);
  }
  async function choose(file?: File, source: ImportMetrics['source'] = 'file') {
    if (!file || (busy.current && !reading.current)) return;
    // File selection can supersede a read, but must not interrupt an export.
    const id = ++operation.current;
    setPickerCancelled(false);
    setError('');
    if (!/\.(mp3|wav)$/i.test(file.name) && !/^audio\/(mpeg|mp3|wav|wave|x-wav|vnd\.wave)$/i.test(file.type)) {
      reading.current = false;
      busy.current = false;
      setStage(undefined);
      setFileStatus({kind: 'failed', name: file.name, message: t.unsupportedSong});
      return;
    }
    reading.current = true;
    busy.current = true;
    setFileStatus({kind: 'reading', name: file.name});
    setStage({label: t.readingSong, percent: 4});
    const task = {id: beginRemixAttempt(), complete: false};
    const start = performance.now();
    track('task_start', {tool: 'remix', source, task_attempt: task.id});
    try {
      const bytes = await file.arrayBuffer();
      if (id !== operation.current) return;
      const buffer = await decodeSong(bytes);
      if (id !== operation.current) return;
      if (!buffer.length) throw new Error('Empty audio');
      const sourceTrack = makeTrack(file, buffer, urls.current);
      renderCache.current = null;
      setExported(false);
      setVersion('a');
      setVariant('a');
      setDrafts(initialDrafts(toolSlug));
      setContinueDraft(false);
      setDraftNotice('');
      setUndoPair(undefined);
      const startWithClip = toolSlug === 'song-clip-maker';
      setClip(startWithClip ? targetClip(buffer.duration, 100, 15) : undefined);
      setAdjustOpen(!!toolSlug || !window.matchMedia('(max-width: 540px) and (max-height: 610px)').matches);
      setScope(startWithClip ? 'clip' : 'full');
      setLoop(false);
      setSelecting(startWithClip);
      release(recording?.track);
      savingFile.current=savingFile.current.catch(()=>{}).then(()=>saveRemixFile(file));
      savingFile.current.catch(()=>setDraftNotice('This edit could not be stored locally. Keep this page open to preserve it.'));
      setRestoredPosition(0);
      setRecording({file, buffer, track: sourceTrack});
      setFileStatus(undefined);
      metrics.current = {source, start, task};
      trackRemix('remix_import', {remix_source: source});
      trackRemix('remix_decode_complete',{remix_source:source,value:elapsedMs(start)});
    } catch {
      if (id === operation.current) {
        setFileStatus({kind: 'failed', name: file.name, message: t.unreadableSong});
        track('task_error', {tool: 'remix', stage: 'decode', task_attempt: task.id});
      }
    } finally {
      if (id === operation.current) { reading.current = false; busy.current = false; setStage(undefined); }
    }
  }
  function applySetup(next: Setup) {
    if (busy.current) return;
    setDrafts(next.drafts);
    setVariant(next.variant);
    setVersion(next.variant);
    setScope(next.scope);
    setClip(next.clip);
    setSelecting(Boolean(next.clip));
    setLoop(false);
    setUndoPair(undefined);
    setExported(false);
  }

  function makeVersions() {
    if (busy.current) return;
    setUndoPair({drafts,variant,clip,scope});
    setDrafts({...drafts, a:{settings:styles.nightcore}, b:{settings:styles['slowed-reverb']}});
    setVersion('a');
    setVariant('a');
    setExported(false);
    if (clip) {
      setScope('clip');
      setLoop(true);
      transport.current?.repeatClip();
    }
    const attempt = metrics.current;
    if (attempt) trackRemix('remix_preset_applied', {remix_source:attempt.source,remix_variant:'a',remix_preset:'nightcore'});
  }

  function listen(next: Version) {
    if (next !== 'original') {
      if (!enabled.includes(next)) return;
      const attempt = metrics.current;
      if (next !== variant && attempt && !attempt.compared) {
        attempt.compared = true;
        trackRemix('remix_compare_switch', {remix_source: attempt.source, remix_variant: next});
      }
      setVariant(next);
    }
    setVersion(next);
  }

  function updateSettings(next: RemixSettings, reportPreset = false) {
    setDrafts(current => ({...current, [variant]: {...current[variant], settings: next}}));
    setVersion(variant);
    const attempt = metrics.current;
    if (reportPreset && attempt) trackRemix('remix_preset_applied', {
      remix_source: attempt.source, remix_variant: variant, remix_preset: presetName(next),
    });
  }

  function addVersion() {
    const slot = allowedSlots[enabled.length];
    if (!slot || busy.current) return;
    setDrafts(current => ({...current, [slot]: {settings}}));
    setVariant(slot);
    setVersion(slot);
    requestAnimationFrame(() => tool.current?.querySelector<HTMLButtonElement>(`[data-version="${slot}"]`)?.focus());
    const attempt = metrics.current;
    if (attempt) trackRemix('remix_version_added', {remix_source: attempt.source, remix_variant: slot});
  }

  function renameVersion(name: string) {
    if (!plan || busy.current) return;
    setDrafts(current => ({...current, [variant]: {settings, name: name || undefined}}));
  }

  function previewStarted() {
    const attempt = metrics.current;
    if (!attempt || attempt.preview !== undefined) return;
    attempt.preview = performance.now();
    reportResult(attempt);
    trackRemix('remix_first_preview', {remix_source: attempt.source, remix_variant: variant, value: elapsedMs(attempt.start)});
  }

  function selectRange(start: number, end: number) {
    setScope('clip');
    setClip(current => ({fadeIn: 0, fadeOut: 0, ...current, start, end}));
    const attempt = metrics.current;
    if (attempt && !attempt.selected) {
      attempt.selected = true;
      trackRemix('remix_clip_selected', {remix_source: attempt.source});
    }
  }

  function toggleLoop() {
    if (!loop) transport.current?.repeatClip();
    setLoop(!loop);
    const attempt = metrics.current;
    if (!loop && attempt && !attempt.looped) {
      attempt.looped = true;
      trackRemix('remix_loop_enabled', {remix_source: attempt.source});
    }
  }

  const awaitingCommit = useRef<{key:string; id:string; mp3:Blob; email:string} | null>(null);
  const [retryCredit, setRetryCredit] = useState(false);
  function beginExport(format: 'mp3' | 'wav', trial=false) {
    const attempt = metrics.current;
    const parameters = attempt && {
      remix_source: attempt.source, remix_variant: variant, remix_preset: presetName(settings),
      ...(trial?{trial_clip:'yes' as const}:{}), export_scope: trial ? 'clip' as const : scope, export_format: format,
    };
    const exportStart=performance.now();
    const exportAttempt=crypto.randomUUID();
    let finished=false;
    if (parameters) trackRemix('remix_export_started', {...parameters,export_attempt:exportAttempt});
    const finish=(success: boolean,outcome?:'cancelled'|'interrupted') => {
      if(finished)return;finished=true;pendingExport.current=null;
      if (!attempt || !parameters) return;
      trackRemix(outcome==='cancelled'?'remix_export_cancelled':outcome==='interrupted'?'remix_export_interrupted':success?'remix_export_success':'remix_export_failed', {...parameters,export_attempt:exportAttempt,duration_ms:elapsedMs(exportStart),outcome:outcome??(success?'success':'failed')});
      if(outcome){if(outcome==='cancelled')setDraftNotice('Export stopped. Your edit is still ready to use.');return;}
      if (!success) {
        track('task_error', {tool: 'remix', stage: 'export', ...(attempt.task ? {task_attempt:attempt.task.id} : {})});
        return;
      }
      reportResult(attempt);
      if (!attempt.chosen) {
        attempt.chosen = true;
        trackRemix('remix_version_chosen', {...parameters, value: elapsedMs(attempt.start)});
      }
      if (attempt.preview !== undefined && !attempt.previewExported) {
        attempt.previewExported = true;
        trackRemix('remix_preview_to_export', {...parameters, value: elapsedMs(attempt.preview)});
      }
    };
    pendingExport.current=finish;return finish;
  }

  const exportClip = scope === 'clip' ? clip : undefined;
  const sourceName = recording?.file.name.replace(/\.[^.]+$/, '') ?? '';
  const exportName = `${exportVersionName(sourceName, variant, plan ? drafts[variant] : {settings})}${exportClip ? '-clip' : ''}`;

  function getMix(progress: (fraction: number) => void = () => undefined) {
    if (!recording) throw new Error('Select a recording before exporting');
    const key = JSON.stringify([recording.track.url, settings, exportClip]);
    if (renderCache.current?.key === key) return renderCache.current.render;
    const render = renderSong(recording.buffer, settings, progress, exportClip).catch(error => {
      if (renderCache.current?.render === render) renderCache.current = null;
      throw error;
    });
    renderCache.current = {key, render};
    return render;
  }

  async function downloadMp3(trial=false) {
    if (!recording || busy.current) return;
    const key=JSON.stringify([recording.track.url,settings,exportClip,variant]);
    const previous=awaitingCommit.current;
    const owner=accountNow();
    const retry=previous?.key===key && owner.status==='signed-in' && owner.user.email===previous.email ? previous : null;
    let credit=false;
    if(trial && !trialAvailable()){setError('Free clip unavailable in this browser. Try a classic MP3.');return;}
    if(!trial && !retry && premiumExportModes.includes(settings.style??'')){
      busy.current=true;setWavBusy(true);setError('');
      try{const response=await fetch('/api/pay/access',{cache:'no-store'});
        if(!response.ok&&response.status!==401)throw Error('access');
        const access=response.ok?await response.json():null;
        if(exportRequirement('mp3',settings.style,access) && access?.singleCredits>0 && owner.status==='signed-in'){
          if(!window.confirm('Use one of your '+access.singleCredits+' one-time export credits for this MP3?'))return;
          credit=true;
        }else if(exportRequirement('mp3',settings.style,access)){setExportPaywall({kind:'mode',mode:settings.style==='nightcore'?'Nightcore':'Slowed + Reverb',format:'mp3'});return;}
      }catch{setError('Could not check export access. Please try again.');return;}finally{busy.current=false;setWavBusy(false);}
    }
    busy.current = true;
    const id = ++operation.current;
    setExported(false);
    const complete = beginExport('mp3',trial);
    cancelExport.current=false;
    const user = accountNow();
    const activityId = !credit && !retry && user.status === 'signed-in' ? crypto.randomUUID() : null;
    function logActivity(state: 'prepared' | 'failed') {
      const current = accountNow();
      if (!activityId || user.status !== 'signed-in' || current.status !== 'signed-in' || current.user.email !== user.user.email) return;
      void fetch('/api/remixes', {
        method: 'POST', keepalive: true,
        headers: {'X-Remix-Operation': activityId, 'X-Remix-State': state},
      }).catch(() => undefined);
    }
    setError('');
    function report(label: string, percent: number) {
      if (id === operation.current) setStage({label:cancelExport.current?'Stopping after the current step…':label, percent});
    }
    try {
      report(t.renderingSong, 12);
      let mp3=retry?.mp3;
      if (!mp3) {
        const progress=(fraction:number)=>report(t.renderingSong,12+48*fraction);
        const mix=trial ? await renderSong(recording.buffer,settings,progress,trialClip(recording.buffer.duration,settings.tempo,exportClip)) : await getMix(progress);
        if(id!==operation.current)return;
        if(cancelExport.current){complete(false,'cancelled');return;}
        report(t.encodingSong,60);
        mp3=await encodeSongMp3(mix,fraction=>report(t.encodingSong,60+40*fraction));
      }
      if (id === operation.current) {
        if(cancelExport.current){complete(false,'cancelled');return;}
        if (credit || retry) {
          const current=accountNow();
          if(current.status!=='signed-in' || owner.status!=='signed-in' || current.user.email!==owner.user.email) throw Error('Account changed');
          setWavBusy(true);
          report('Confirming export credit…',100);
          const prepared=retry ?? {key,id:crypto.randomUUID(),mp3,email:current.user.email};
          if(!retry && !await spendCredit(prepared.id,'reserve'))throw Error('Credit unavailable');
          awaitingCommit.current=prepared;
          setRetryCredit(true);
          if(!await spendCredit(prepared.id,'commit')){
            awaitingCommit.current=null;
            setRetryCredit(false);
            throw Error('Credit not confirmed');
          }
          awaitingCommit.current=null;
          setRetryCredit(false);
          window.dispatchEvent(new Event('remix-wav-allowance-changed'));
        }
        if(trial && !claimTrial())throw Error('Free clip unavailable');
        const url = URL.createObjectURL(mp3);
        urls.current.add(url);
        const link = document.createElement('a');
        link.target='_blank';link.rel='noopener';
        link.href = url;
        link.download = exportName + (trial ? '-trial' : '') + '.mp3';
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => { URL.revokeObjectURL(url); urls.current.delete(url); }, 30000);
        setExported(true);
        logActivity('prepared');
        complete(true);
      }
    } catch {
      if (id === operation.current) {
        setError(awaitingCommit.current ? 'Could not verify this credit. Retry MP3 without changing the edit to recover this export.' : t.failedRemix);
        logActivity('failed');
        complete(false);
      }
    } finally {
      if (id === operation.current) { busy.current = false; setWavBusy(false); setStage(undefined); }
    }
  }

  return <section ref={tool} className={`remix-tool${drag ? ' is-dragging' : ''}`} id={remixSample.toolAnchor} data-tool="song-remix" data-tool-id="song-remix" data-capability="song-remix" data-operation="song-remix"
    onDragOver={event => { event.preventDefault(); if (!busy.current || reading.current) setDrag(true); }}
    onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDrag(false); }}
    onDrop={event => { event.preventDefault(); setDrag(false); void choose(event.dataTransfer.files[0]); }}>
    <input ref={picker} id={pickerId} className={stageCss.sourcePicker} type="file" name="source" data-tool-input="source"
      aria-label={recording ? t.changeFile : t.chooseFile} aria-describedby={recording ? undefined : pickerHintId}
      accept=".mp3,.wav,audio/mpeg,audio/wav" disabled={wavBusy || (!!stage && fileStatus?.kind !== 'reading')}
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void choose(file); }} />
    <div role="status" aria-atomic="true" className={stageCss.sourceFeedback}>
      {fileStatus?.kind === 'reading' && <p><span data-clarity-mask="true">{fileStatus.name}</span> · {t.readingSong}</p>}
      {fileStatus?.kind === 'failed' && <p className="remix-error"><span data-clarity-mask="true">{fileStatus.name}</span> · {recording
        ? fileStatus.message : <label className={stageCss.retrySource} htmlFor={pickerId}>{fileStatus.message}</label>}</p>}
      {pickerCancelled && <p>No new file selected.</p>}
      {recording && fileStatus?.kind !== 'reading' && <p>{fileStatus || pickerCancelled ? 'Previous recording is still ready to remix.' : 'Ready to remix.'}</p>}
    </div>
    {!recording ? <div className="remix-empty">
      <label htmlFor={pickerId} className={`remix-drop ${stageCss.sourceTarget}`} data-primary>
        <span className="remix-emblem" aria-hidden="true"><RemixIcon name="file-audio" /></span>
        <span className="remix-drop-title">{t.addSong}</span>
        <span id={pickerHintId} className="remix-drop-hint">{t.dropSong}</span>
        <span className="remix-drop-cta" aria-hidden="true"><RemixIcon name="folder-open" />{t.chooseFile}</span>
      </label>
      <div className="remix-foot">
        <p><RemixIcon name="shield-check" />{t.exportHint}</p>
        <div className="remix-foot-actions">
          <button type="button" className="remix-quiet" data-sample={remixSample.id} disabled={!!stage || wavBusy} onClick={trySample}>
            <RemixIcon name="play-circle" />{t.trySample}
          </button>
          {continueDraft && <a className="remix-plan-link" href="/#song-remix">Continue previous edit</a>}
          {showUpgrade && <a className="remix-plan-link" href="#plans">{t.paidTools}<span aria-hidden="true">↓</span></a>}
        </div>
      </div>
    </div> : <>
      <div className="remix-file">
        <span className="remix-emblem"><RemixIcon name="file-audio" /></span>
        <div><h2 ref={heading} tabIndex={-1} data-clarity-mask="true">{recording.file.name}</h2>
          <p>{recording.file.name.split('.').at(-1)?.toUpperCase()} · {formatDuration(recording.track.duration)}</p></div>
        <label htmlFor={pickerId} className={`remix-quiet ${stageCss.sourceTarget}`}><RemixIcon name="arrows-clockwise" />{t.changeFile}</label>
      </div>
      <div data-tool-output data-state={stage ? 'working' : exported ? 'success' : 'ready'}>
        <RemixPlayer initialPosition={restoredPosition} ref={transport} key={recording.track.url} source={recording.track} settings={settings} version={version} enabled={enabled} drafts={plan ? drafts : {}} onVersionChange={listen}
          onPreview={previewStarted} clip={clip} loop={loop} selecting={selecting} onRange={selectRange} strings={t} />
      </div>
      {plan && <RemixVersions key={`${recording.track.url}:${variant}`} drafts={drafts} variant={variant} enabled={enabled} limit={versionLimit}
        onAdd={addVersion} onRename={renameVersion} disabled={!!stage || wavBusy} />}
      <div className={css.quick}>
        <button type="button" disabled={!!stage||wavBusy} onClick={()=>{
          if (scope === 'clip' && clip && !loop) transport.current?.playClip();
          else transport.current?.play();
        }}>{version === 'original' ? 'Play original' : 'Play your remix'}</button>
        <div>
          <strong>{version === 'original' ? 'Original' : `Version ${variant.toUpperCase()} · ${settings.tempo}% · ${settings.keepPitch ?? (settings.style !== 'nightcore') ? 'Pitch preserved' : 'Pitch follows speed'}`}</strong>
          <p>{undoPair ? 'Switch above between Original, A (fast) and B (slow). Both edits are adjustable.' : 'Compare Original with two edits. Replace A with Nightcore and B with Slowed + Reverb.'}</p>
        </div>
        {undoPair ? <button type="button" disabled={!!stage || wavBusy} onClick={()=>applySetup(undoPair)}>Undo three versions</button> :
          <button type="button" disabled={!!stage || wavBusy} onClick={makeVersions}>Make three versions</button>}
      </div>
      {plan && account.status === 'signed-in' && <CreatorLibrary key={'library:' + account.user.email + recording.track.url} email={account.user.email} disabled={!!stage || wavBusy}
        setup={{drafts,variant,clip,scope}} duration={recording.buffer.duration} limit={versionLimit} apply={applySetup} />}
      {showUpgrade&&<details className="remix-extra-tools" onToggle={event=>{if(event.currentTarget.open)track("paid_feature_view",{feature:"workspace",where:"tool"});}}><summary>More versions, saved presets &amp; ZIP export</summary><div className="remix-context-actions"><RemixFeatureUpgrade feature="versions" disabled={!!stage||wavBusy}/><RemixFeatureUpgrade feature="presets" disabled={!!stage||wavBusy}/><RemixFeatureUpgrade feature="batch" disabled={!!stage||wavBusy}/></div></details>}
      <fieldset disabled={!!stage || wavBusy}>
        <legend><RemixIcon name="sliders-horizontal" />{t.preset}<small>Editing {variant.toUpperCase()}</small></legend>
        <div className="remix-presets">
          {([
            ['punch', 'lightning', 'Add impact'],
            ['warm', 'fire', 'Soften the sound'],
            ['clear', 'sparkle', 'Bring out detail'],
            ['slowed-reverb', 'waveform', 'Slow down and add space'],
            ['nightcore', 'lightning', 'Speed up and raise pitch'],
          ] as const).map(([preset, icon, description]) =>
            <label key={preset}><input type="radio" name="preset" data-tool-input="preset" value={preset} checked={presetName(settings) === preset}
              onChange={() => updateSettings(preset in styles ? styles[preset as keyof typeof styles]
                : {...settings, direction: preset as RemixSettings['direction'], style: 'classic', keepPitch: true, reverb: 0}, true)} />
              <RemixIcon name={icon} />
              <span>{preset === 'slowed-reverb' ? 'Slowed + Reverb' : preset === 'nightcore' ? 'Nightcore' : t[preset]}
                <small className="remix-preset-description">{description}{premiumExportModes.includes(preset)?' · Free preview, paid export':''}</small>
              </span>
            </label>)}
        </div>
      </fieldset>
      <div className="remix-edit-panels">
        <details className="remix-adjust" open={adjustOpen} onToggle={event => setAdjustOpen(event.currentTarget.open)}>
          <summary>{t.adjustRemix}</summary>
          <div className="remix-adjust-fields">
            {([
              ['tempo', t.tempo, 50, 200, settings.tempo],
              ['dynamics', t.dynamics, 0, 100, settings.strength],
              ['volume', t.volume, 0, 150, settings.volume],
              ['reverb', 'Reverb', 0, 100, settings.reverb ?? 0],
            ] as const).map(([key, label, min, max, value]) =>
              <label key={key}>{label} (%) <output>{value}%</output>
                <input type="range" disabled={!!stage || wavBusy} data-tool-input={key} min={min} max={max} value={value}
                  onChange={event => updateSettings({...settings, [key === 'dynamics' ? 'strength' : key]: event.currentTarget.valueAsNumber})} />
              </label>)}
            <label>Bass (dB) <output>{(settings.bass ?? 0) > 0 ? '+' : ''}{settings.bass ?? 0} dB</output>
              <input type="range" disabled={!!stage || wavBusy} data-tool-input="bass" min={-12} max={12} step={1} value={settings.bass ?? 0}
                onChange={event=>updateSettings({...settings,bass:event.currentTarget.valueAsNumber})}/>
            </label>
            <label className={css.pitch}><input type="checkbox" disabled={!!stage || wavBusy} data-tool-input="keep-pitch" checked={settings.keepPitch ?? (settings.style !== 'nightcore')}
              onChange={event=>updateSettings({...settings,keepPitch:event.currentTarget.checked})}/>Keep pitch</label>
          </div>
        </details>
        <RemixClipControls open={selecting} key={recording.track.url} clip={clip} duration={recording.track.duration} loop={loop} onRange={selectRange}
          onFade={(edge, seconds) => setClip(current => current && {...current, [edge]: seconds})}
          onPlay={() => {
            setLoop(false);
            transport.current?.playClip();
            const attempt = metrics.current;
            if (attempt) trackRemix('remix_clip_play_once', {remix_source: attempt.source, remix_variant: variant});
          }}
          onLoop={toggleLoop} onToggle={setSelecting}
          onClear={() => { setClip(undefined); setLoop(false); setScope('full'); }} />
      </div>
      <TargetLength key={'target:' + recording.track.url} duration={recording.buffer.duration} tempo={settings.tempo} clip={clip} disabled={!!stage || wavBusy}
        apply={next=>{selectRange(next.start,next.end);setSelecting(true);}}/>
      {plan?.batch && account.status==='signed-in' && <CreatorBatch key={'batch:' + account.user.email + recording.track.url}
        settings={settings} disabled={!!stage || wavBusy} begin={count=>{
          if (busy.current) return;
          busy.current=true;
          setWavBusy(true);
          const attempt=metrics.current;
          const parameters=attempt && {remix_source:attempt.source,export_format:'mp3' as const,export_scope:'full' as const,value:count};
          if (parameters) trackRemix('remix_batch_export_started',parameters);
          return success=>{
            busy.current=false;
            setWavBusy(false);
            if (parameters) trackRemix(success?'remix_batch_export_success':'remix_batch_export_failed',parameters);
          };
        }}/>}
      <div className="remix-export-actions">
        <div className="remix-free-export">
          {clip && <div className="remix-export-scope" role="group" aria-label="Download range">
            <button type="button" aria-pressed={scope === 'full'} onClick={() => setScope('full')}>Full song</button>
            <button type="button" aria-pressed={scope === 'clip'} onClick={() => setScope('clip')}>Selected clip</button>
          </div>}
          <div className="remix-format-actions"><button type="button" className="remix-download" data-tool-primary aria-describedby={homeDownloadCopy ? 'remix-mp3-download-note' : undefined} disabled={!!stage || wavBusy} onClick={() => { void downloadMp3(); }}>
            <RemixIcon name="download-simple" />{retryCredit && awaitingCommit.current?.key===JSON.stringify([recording.track.url,settings,exportClip,variant]) ? 'Retry MP3 confirmation' : t.downloadMp3}
          </button>
          <button type="button" className="remix-wav-download" aria-describedby={homeDownloadCopy ? 'remix-wav-download-note' : undefined} disabled={!!stage||wavBusy} onClick={()=>{void wavAction.current?.requestWav();}}><RemixIcon name="download-simple"/>Download WAV</button></div>
          {homeDownloadCopy ? <p className="remix-free-note">
            <span id="remix-mp3-download-note">{premiumExportModes.includes(settings.style ?? '')
              ? 'MP3: One export credit or Plus / Studio. A first free clip of up to 20 seconds is available in supported browsers.'
              : 'MP3: This result is free to download. No sign-in required.'}</span><br />
            <span id="remix-wav-download-note">WAV: Uses one monthly export or one purchased credit.</span>
          </p> : <p className="remix-free-note">{premiumExportModes.includes(settings.style??'')?'Free preview · Export with a credit or subscription':'Punch, Warm & Clear MP3 exports · Free · No sign-in'}</p>}
          {exported && <p className="remix-export-status" role="status">{t.downloadStarted}</p>}
        </div>
      </div>
      {plan?.batch && <RemixBatchExport key={`${recording.track.url}:${account.status === 'signed-in' ? account.user.email : ''}`}
        enabled={enabled} drafts={drafts} buffer={recording.buffer} filename={sourceName} clip={exportClip} disabled={!!stage || wavBusy}
        begin={(format, count) => {
          if (busy.current) return;
          busy.current = true;
          setWavBusy(true);
          const attempt = metrics.current;
          const parameters = attempt && {remix_source: attempt.source, export_format: format, export_scope: scope, value: count};
          if (parameters) trackRemix('remix_batch_export_started', parameters);
          return success => {
            busy.current = false;
            setWavBusy(false);
            if (success) reportResult(attempt);
            if (parameters) trackRemix(success ? 'remix_batch_export_success' : 'remix_batch_export_failed', parameters);
          };
        }} />}
      {exported&&showUpgrade&&<RemixFeatureUpgrade feature="wav" disabled={!!stage||wavBusy}/>}
      {showUpgrade && <RemixPurchaseOptions disabled={!!stage || wavBusy} />}
      <RemixPaidTools onAccessError={()=>setError('Could not check WAV access. Please try again.')} actionRef={wavAction} onChecking={checking=>{busy.current=checking;setWavBusy(checking);}} onUpgrade={quota=>setExportPaywall({kind:quota?'quota':'wav',format:'wav'})} render={getMix} filename={exportName} disabled={!!stage || wavBusy}
        onExport={() => {
          busy.current = true;
          setWavBusy(true);
          const complete = beginExport('wav');
          return success => {
            busy.current = false;
            setWavBusy(false);
            complete(success);
          };
        }}
        settings={{...settings, dynamics: settings.strength}}
        onPreset={value => updateSettings({...value, strength: value.dynamics}, true)} />
    </>}
    {exportPaywall&&<RemixExportPaywall onTrial={exportPaywall.kind==='mode' && trialAvailable() ? ()=>{setExportPaywall(null);void downloadMp3(true);} : undefined} reason={exportPaywall} homeDownloadCopy={homeDownloadCopy} onClose={()=>setExportPaywall(null)}/>}
    {draftNotice && <p role="status" className="remix-live-hint">{draftNotice}</p>}
    {recording && <button type="button" className="remix-quiet" disabled={!!stage || wavBusy} onClick={()=>{
      operation.current++; release(recording.track);setRecording(undefined);setFileStatus(undefined);setPickerCancelled(false);setDrafts(initialDrafts(toolSlug));setUndoPair(undefined);setError('');renderCache.current=null;metrics.current=undefined;setClip(undefined);setLoop(false);setDraftNotice('Local draft cleared.');
      savingFile.current=savingFile.current.catch(()=>{}).then(()=>clearRemixSession());
    }}>Clear song and local draft</button>}
    {stage && fileStatus?.kind !== 'reading' && <div className="remix-progress"><p role="status">{stage.label}</p>{busy.current&&!wavBusy&&stage.percent>=12&&<button type="button" onClick={()=>{cancelExport.current=true;setStage(current=>current?{...current,label:"Stopping after the current step…"}:current);}}>Stop export after this step</button>}<p>Keep this page open. Audio stays on your device.</p><progress aria-label={stage.label} max={100} value={stage.percent} /></div>}
    {error && <p className="remix-error" role="alert">{error}</p>}
  </section>;
}
