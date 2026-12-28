'use client';

import {useEffect, useImperativeHandle, useRef, useState, type PointerEvent, type Ref} from 'react';
import {createRemixEffects, type RemixSettings} from '@/lib/remix-effects';
import {clipFades, type Clip, minClipLength} from '@/lib/remix-clip';
import {remixPlaybackEvent} from '@/lib/remix-sample';
import {type RemixDrafts, type Variant, versionLabel} from '@/lib/remix-versions';
import type {UiStrings} from '@/lib/ui-strings';
import {RemixIcon} from './RemixIcon';

export type Track = {url: string; duration: number; peaks: number[]};
export type Version = 'original' | Variant;
export type RemixTransport = {play: () => void;playClip: () => void; repeatClip: () => void; position: () => number};

export function formatDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function connectPlayer(element: HTMLAudioElement, context: AudioContext) {
  const source = context.createMediaElementSource(element);
  const effects = createRemixEffects(context);
  const dry = context.createGain();
  const wet = context.createGain();
  const envelope = context.createGain();
  source.connect(dry).connect(context.destination);
  source.connect(effects.input);
  effects.output.connect(wet).connect(envelope).connect(context.destination);
  return {context, effects, dry, wet, envelope};
}

function updatePlayer(graph: ReturnType<typeof connectPlayer>, version: Version, settings: RemixSettings, smooth: boolean) {
  graph.effects.update(settings, smooth);
  const isRemix = version !== 'original';
  for (const [node, active] of [[graph.dry, !isRemix], [graph.wet, isRemix]] as const) {
    if (smooth) {
      node.gain.cancelScheduledValues(graph.context.currentTime);
      node.gain.setTargetAtTime(Number(active), graph.context.currentTime, .012);
    } else node.gain.value = Number(active);
  }
}

export function RemixPlayer({initialPosition = 0, ref, source, settings, version, enabled, drafts, onVersionChange, onPreview, clip, loop, selecting, onRange, strings: t}: {
  initialPosition?:number; ref: Ref<RemixTransport>; source: Track; settings: RemixSettings; version: Version; enabled: Variant[]; drafts: RemixDrafts; onVersionChange: (value: Version) => void;
  onPreview: () => void; clip?: Clip; loop: boolean; selecting: boolean;
  onRange: (start: number, end: number) => void; strings: UiStrings;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const graph = useRef<ReturnType<typeof connectPlayer> | null>(null);
  const pointerStart = useRef<number | null>(null);
  const [marker, setMarker] = useState<{start: number; end: number}>();
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playOnce, setPlayOnce] = useState(false);
  const audible = useRef(false);
  const playRequest = useRef(0);
  const [error, setError] = useState(false);
  const rate = version === 'original' ? 1 : settings.tempo / 100;
  const length = source.duration / rate;
  const progress = Math.min(1, time / source.duration);
  const action = version === 'original' ? (playing ? t.pauseOriginal : t.playOriginal) : (playing ? t.pauseRemix : t.playRemix);
  const selection = marker ?? clip;
  const waveformWidth = source.peaks.length * 3;

  useEffect(() => {
    const element = audio.current;
    function stop() {
      playRequest.current++;
      element?.pause();
      setPlayOnce(false);
    }
    function yieldPlayback(event: Event) {
      if (event.target !== element) stop();
    }
    document.addEventListener(remixPlaybackEvent, yieldPlayback);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener(remixPlaybackEvent, yieldPlayback);
      window.removeEventListener('pagehide', stop);
      playRequest.current++;
      element?.pause();
      const active = graph.current;
      graph.current = null;
      if (active) void active.context.close().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (audio.current) {
      audio.current.preservesPitch = version === 'original' || (settings.keepPitch ?? (settings.style !== 'nightcore'));
      if (audio.current.playbackRate !== rate) audio.current.playbackRate = rate;
    }
    if (graph.current) updatePlayer(graph.current, version, settings, true);
  }, [rate, settings, version]);

  const range = loop || playOnce ? clip : undefined;
  const start = range?.start;
  const end = range?.end;

  useEffect(() => {
    const element = audio.current;
    if (!element || start === undefined || end === undefined) return;
    // Align once when the edit moves outside the playhead. Repeated seeks while
    // the browser is seeking or rounding the target interrupt playback.
    if (element.currentTime < start - .025 || element.currentTime >= end) {
      element.currentTime = start;
    }
  }, [start, end]);

  useEffect(() => {
    const element = audio.current;
    if (!element || !range) {
      if (graph.current) graph.current.envelope.gain.value = 1;
      return;
    }
    let frame = 0;
    const {start, end} = range;
    const {fadeIn, fadeOut} = clipFades(range, rate);

    function update() {
      if (!element || element.seeking) return;
      if (graph.current) {
        const position = element.currentTime;
        graph.current.envelope.gain.value = Math.max(0, Math.min(1,
          fadeIn ? (position - start) / rate / fadeIn : 1,
          fadeOut ? (end - position) / rate / fadeOut : 1));
      }
      if (element.paused || element.ended || element.currentTime < end) return;
      if (playOnce) {
        element.pause();
        element.currentTime = end;
        setPlayOnce(false);
      } else element.currentTime = start;
    }

    function tick() {
      update();
      if (!element?.paused) frame = requestAnimationFrame(tick);
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    }

    update();
    if (playing) {
      schedule();
      element.addEventListener('timeupdate', update);
      element.addEventListener('seeked', update);
      element.addEventListener('play', schedule);
    }
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('timeupdate', update);
      element.removeEventListener('seeked', update);
      element.removeEventListener('play', schedule);
    };
  }, [range, playing, playOnce, rate]);

  useEffect(() => {
    if (playing && audible.current && version !== 'original') onPreview();
  }, [playing, version, onPreview]);

  useEffect(() => { if (!clip) setPlayOnce(false); }, [clip]);

  function waveformPosition(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * source.duration;
  }

  function previewSelection(event: PointerEvent<SVGSVGElement>) {
    if (pointerStart.current === null) return;
    const start = pointerStart.current;
    const end = waveformPosition(event);
    setMarker({start: Math.min(start, end), end: Math.max(start, end)});
  }

  function commitSelection(event: PointerEvent<SVGSVGElement>) {
    const start = pointerStart.current;
    if (start === null) return;
    const end = waveformPosition(event);
    const minimum = minClipLength(source.duration);
    const first = Math.min(start, end, source.duration - minimum);
    onRange(first, Math.min(source.duration, Math.max(start, end, first + minimum)));
    pointerStart.current = null;
    setMarker(undefined);
  }

  async function startPlayback(once = false, restart = once) {
    const element = audio.current;
    if (!element || (once && !clip)) return;
    const request = ++playRequest.current;
    element.dispatchEvent(new Event(remixPlaybackEvent, {bubbles: true}));
    setError(false);
    setPlayOnce(once);
    try {
      if (!graph.current) {
        const context = new AudioContext();
        try { graph.current = connectPlayer(element, context); }
        catch (error) { void context.close().catch(() => undefined); throw error; }
        updatePlayer(graph.current, version, settings, false);
      }
      const target = once || loop ? clip : undefined;
      if (target && (restart || element.currentTime < target.start - .025 || element.currentTime >= target.end)) {
        element.currentTime = target.start;
      }
      if (target?.fadeIn && element.currentTime <= target.start + .025) graph.current.envelope.gain.value = 0;
      // Start both within the click so browsers can authorize audio playback.
      await Promise.all([graph.current.context.resume(), element.play()]);
    } catch {
      if (request !== playRequest.current) return;
      element.pause();
      setPlayOnce(false);
      setError(true);
    }
  }

  function togglePlay() {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) {
      playRequest.current++;
      element.pause();
      setPlayOnce(false);
    } else void startPlayback();
  }

  function finishPlayback() {
    if (loop && clip && !playOnce) {
      void startPlayback(false, true);
      return;
    }
    audible.current = false;
    setPlaying(false);
    setPlayOnce(false);
  }

  useImperativeHandle(ref, () => ({
    position: () => audio.current?.currentTime ?? 0,
    play: () => {void startPlayback();},
    playClip: () => { void startPlayback(true); },
    repeatClip: () => setPlayOnce(false),
  }));

  function versionButton(value: Variant) {
    const label = versionLabel(value, drafts[value]);
    return <button key={value} type="button" data-version={value} data-clarity-mask={drafts[value]?.name ? true : undefined}
      aria-label={drafts[value]?.name ? `Version ${value.toUpperCase()}: ${label}` : label}
      title={label} aria-pressed={version === value} onClick={() => onVersionChange(value)}>
      <span>Version </span>{value.toUpperCase()}
    </button>;
  }

  return <div className="remix-deck">
    <div className="remix-deck-head">
      <div className="remix-segments" role="group" aria-label={t.listeningVersion}>
        <button type="button" aria-pressed={version === 'original'} onClick={() => onVersionChange('original')}>{t.original}</button>
        {enabled.slice(0, 2).map(value => versionButton(value))}
      </div>
      <output className="remix-clock">{formatDuration(Math.min(time / rate, length))} / {formatDuration(length)}</output>
    </div>
    {enabled.length > 2 && <div className="remix-segments remix-extra-versions" role="group" aria-label="Additional versions">
      {enabled.slice(2).map(value => versionButton(value))}
    </div>}
    <svg className="remix-waveform" data-selecting={selecting || undefined} aria-hidden="true"
      viewBox={`0 0 ${waveformWidth} 64`} preserveAspectRatio="none"
      onPointerDown={event => {
        if (!selecting || event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointerStart.current = waveformPosition(event);
        previewSelection(event);
      }}
      onPointerMove={previewSelection} onPointerUp={commitSelection}
      onPointerCancel={() => { pointerStart.current = null; setMarker(undefined); }}>
      {selection && <rect className="remix-selection" x={selection.start / source.duration * waveformWidth} y="0"
        width={(selection.end - selection.start) / source.duration * waveformWidth} height="64" />}
      {source.peaks.map((peak, index) => <rect key={index} className={index / source.peaks.length < progress ? 'played' : undefined} x={index * 3} width="2" y={32 - peak} height={peak * 2} />)}
    </svg>
    <audio onLoadedMetadata={()=>{if(audio.current && initialPosition>0)audio.current.currentTime=Math.min(initialPosition,source.duration);}} ref={audio} src={source.url} preload="metadata" onPlay={() => setPlaying(true)}
      onPlaying={() => {
        audible.current = true;
        if (version !== 'original') onPreview();
      }}
      onPause={event => {
        if (event.currentTarget.ended && loop && !playOnce) return;
        audible.current = false;
        setPlaying(false);
      }}
      onEnded={finishPlayback} onTimeUpdate={event => setTime(event.currentTarget.currentTime)} />
    <div className="remix-transport">
      <button type="button" className="remix-play" data-playing={playing || undefined} aria-label={action} onClick={() => { void togglePlay(); }}><RemixIcon name={playing ? 'pause' : 'play'} /></button>
      <input type="range" data-seek={version} min={0} max={length} step=".01" value={Math.min(time / rate, length)}
        aria-label={version === 'original' ? t.seekOriginal : t.seekRemix} onChange={event => {
          const requested = event.currentTarget.valueAsNumber * rate;
          const position = range ? Math.max(range.start, Math.min(requested, range.end - .001)) : requested;
          if (audio.current) audio.current.currentTime = position;
          setTime(position);
        }} />
    </div>
    {error && <p role="alert">{t.playbackFailed}</p>}
  </div>;
}
