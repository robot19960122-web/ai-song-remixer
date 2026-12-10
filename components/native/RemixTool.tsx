'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {decodeSong, encodeSongMp3, renderSong, type Direction} from '@/lib/remix-engine';
import {accountNow, useAccount} from '@/components/AccountArea';
import type {UiStrings} from '@/lib/ui-strings';
import {RemixPaidTools} from './RemixPaidTools';
import {RemixIcon} from './RemixIcon';
import {formatDuration, RemixPlayer, type Track, type Version} from './RemixPlayer';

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

export function RemixTool({strings: t}: {strings: UiStrings}) {
  const account = useAccount();
  const showUpgrade = account.status !== 'signed-in' || !account.subscription;
  const picker = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const operation = useRef(0);
  const urls = useRef(new Set<string>());
  const [recording, setRecording] = useState<{file: File; buffer: AudioBuffer; track: Track}>();
  const [version, setVersion] = useState<Version>('remix');
  const renderCache = useRef<{key: string; render: Promise<AudioBuffer>} | null>(null);
  const [preset, setPreset] = useState<Direction>('punch');
  const [tempo, setTempo] = useState(100);
  const [dynamics, setDynamics] = useState(50);
  const [volume, setVolume] = useState(100);
  const settings = useMemo(() => ({direction: preset, tempo, strength: dynamics, volume}), [preset, tempo, dynamics, volume]);
  const [drag, setDrag] = useState(false);
  const [stage, setStage] = useState<{label: string; percent: number}>();
  const [error, setError] = useState('');
  const [exported, setExported] = useState(false);

  useEffect(() => {
    const allocated = urls.current;
    return () => {
      operation.current++;
      allocated.forEach(url => URL.revokeObjectURL(url));
      allocated.clear();
    };
  }, []);
  useEffect(() => { if (recording) heading.current?.focus({preventScroll: true}); }, [recording]);

  function release(track?: Track) {
    if (!track) return;
    URL.revokeObjectURL(track.url);
    urls.current.delete(track.url);
  }
  async function choose(file?: File) {
    if (!file || busy.current) return;
    if (!/\.(mp3|wav)$/i.test(file.name)) { setError(t.unsupportedSong); return; }
    busy.current = true;
    const id = ++operation.current;
    setError('');
    setStage({label: t.readingSong, percent: 4});
    try {
      const buffer = await decodeSong(await file.arrayBuffer());
      if (id !== operation.current) return;
      if (!buffer.length) throw new Error('Empty audio');
      renderCache.current = null;
      setExported(false);
      setVersion('remix');
      release(recording?.track);
      setRecording({file, buffer, track: makeTrack(file, buffer, urls.current)});
      setPreset('punch');
      setTempo(100);
      setDynamics(50);
      setVolume(100);
    } catch {
      if (id === operation.current) setError(t.unreadableSong);
    } finally {
      if (id === operation.current) { busy.current = false; setStage(undefined); }
    }
  }
  function getMix(progress: (fraction: number) => void = () => undefined) {
    if (!recording) throw new Error('Select a recording before exporting');
    const key = [recording.track.url, preset, tempo, dynamics, volume].join(':');
    if (renderCache.current?.key === key) return renderCache.current.render;
    const render = renderSong(recording.buffer, settings, progress).catch(error => {
      if (renderCache.current?.render === render) renderCache.current = null;
      throw error;
    });
    renderCache.current = {key, render};
    return render;
  }

  async function downloadMp3() {
    if (!recording || busy.current) return;
    busy.current = true;
    const id = ++operation.current;
    setExported(false);
    const user = accountNow();
    const activityId = user.status === 'signed-in' ? crypto.randomUUID() : null;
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
      if (id === operation.current) setStage({label, percent});
    }
    try {
      report(t.renderingSong, 12);
      const mix = await getMix(fraction => report(t.renderingSong, 12 + 48 * fraction));
      if (id !== operation.current) return;
      report(t.encodingSong, 60);
      const mp3 = await encodeSongMp3(mix, fraction => report(t.encodingSong, 60 + 40 * fraction));
      if (id === operation.current) {
        const url = URL.createObjectURL(mp3);
        urls.current.add(url);
        const link = document.createElement('a');
        link.href = url;
        link.download = recording.file.name.replace(/\.[^.]+$/, '') + '-remix.mp3';
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => { URL.revokeObjectURL(url); urls.current.delete(url); }, 30000);
        setExported(true);
        logActivity('prepared');
      }
    } catch {
      if (id === operation.current) {
        setError(t.failedRemix);
        logActivity('failed');
      }
    } finally {
      if (id === operation.current) { busy.current = false; setStage(undefined); }
    }
  }

  return <section className={`remix-tool${drag ? ' is-dragging' : ''}`} id="song-remix" data-tool="song-remix" data-tool-id="song-remix" data-capability="song-remix" data-operation="song-remix"
    onDragOver={event => { event.preventDefault(); if (!busy.current) setDrag(true); }}
    onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDrag(false); }}
    onDrop={event => { event.preventDefault(); setDrag(false); void choose(event.dataTransfer.files[0]); }}>
    <input ref={picker} hidden type="file" name="source" data-tool-input="source" aria-label={t.chooseFile} accept=".mp3,.wav,audio/mpeg,audio/wav" disabled={!!stage}
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void choose(file); }} />
    {!recording ? <div className="remix-empty">
      <div className="remix-drop">
        <span className="remix-emblem"><RemixIcon name="file-audio" /></span>
        <h2>{t.addSong}</h2>
        <p>{t.dropSong}</p>
        <button type="button" data-primary disabled={!!stage} onClick={() => picker.current?.click()}><RemixIcon name="folder-open" />{t.chooseFile}</button>
      </div>
      <div className="remix-foot">
        <p><RemixIcon name="shield-check" />{t.exportHint}</p>
        <div className="remix-foot-actions">
          <button type="button" className="remix-quiet" disabled={!!stage} onClick={async () => {
            try { const {createRemixSample} = await import('@/lib/remix-sample'); void choose(createRemixSample()); }
            catch { setError(t.unreadableSong); }
          }}><RemixIcon name="play-circle" />{t.trySample}</button>
          {showUpgrade && <a className="remix-plan-link" href="#plans">{t.paidTools}<span aria-hidden="true">↓</span></a>}
        </div>
      </div>
    </div> : <>
      <div className="remix-file">
        <span className="remix-emblem"><RemixIcon name="file-audio" /></span>
        <div><h2 ref={heading} tabIndex={-1} data-clarity-mask="true">{recording.file.name}</h2>
          <p>{recording.file.name.split('.').at(-1)?.toUpperCase()} · {formatDuration(recording.track.duration)}</p></div>
        <button type="button" className="remix-quiet" disabled={!!stage} onClick={() => picker.current?.click()}><RemixIcon name="arrows-clockwise" />{t.changeFile}</button>
      </div>
      <div data-tool-output data-state={stage ? 'working' : exported ? 'success' : 'ready'}>
        <RemixPlayer key={recording.track.url} source={recording.track} settings={settings} version={version} onVersionChange={setVersion} strings={t} />
      </div>
      <p className="remix-live-hint">{t.liveHint}</p>
      <fieldset>
        <legend><RemixIcon name="sliders-horizontal" />{t.preset}</legend>
        <div className="remix-presets">
          {([['punch', 'lightning'], ['warm', 'fire'], ['clear', 'sparkle']] as const).map(([direction, icon]) =>
            <label key={direction}><input type="radio" name="preset" value={direction} checked={preset === direction}
              onChange={() => { setPreset(direction); setVersion('remix'); }} /><RemixIcon name={icon} />{t[direction]}</label>)}
        </div>
        <details className="remix-adjust" open>
          <summary>{t.adjustRemix}</summary>
          {([
            ['tempo', t.tempo, 50, 200, tempo, setTempo],
            ['dynamics', t.dynamics, 0, 100, dynamics, setDynamics],
            ['volume', t.volume, 0, 150, volume, setVolume],
          ] as const).map(([key, label, min, max, value, update]) =>
            <label key={key}>{label} (%) <output>{value}%</output>
              <input type="range" data-tool-input={key} min={min} max={max} value={value}
                onChange={event => { update(event.currentTarget.valueAsNumber); setVersion('remix'); }} />
            </label>)}
        </details>
      </fieldset>
      <div className="remix-export-actions">
        <div className="remix-free-export">
          <button type="button" className="remix-download" data-tool-primary disabled={!!stage} onClick={() => { void downloadMp3(); }}>
            <RemixIcon name="download-simple" />{t.downloadMp3}
          </button>
          <p className="remix-free-note">{t.freeExportNote}</p>
          {exported && <p className="remix-export-status" role="status">{t.downloadStarted}</p>}
        </div>
        {showUpgrade && <aside className="remix-upgrade" aria-label={t.paidTools}>
          <span className="remix-upgrade-icon"><RemixIcon name="waveform" /></span>
          <div><strong>{t.paidTools}</strong><p>{t.paidToolsNote}</p></div>
          <a className="remix-plan-link" href="#plans">{t.comparePaidPlans}<span aria-hidden="true">↓</span></a>
        </aside>}
      </div>
      <RemixPaidTools render={getMix} filename={recording.file.name} disabled={!!stage}
        settings={{direction:preset,tempo,dynamics,volume}} onPreset={value=>{
          setPreset(value.direction);
          setTempo(value.tempo);
          setDynamics(value.dynamics);
          setVolume(value.volume);
          setVersion('remix');
        }} />
    </>}
    {stage && <div className="remix-progress"><p role="status">{stage.label}</p><progress aria-label={stage.label} max={100} value={stage.percent} /></div>}
    {error && <p className="remix-error" role="alert">{error}</p>}
  </section>;
}
