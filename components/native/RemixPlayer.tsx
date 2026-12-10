'use client';

import {useEffect, useRef, useState, type PointerEvent} from 'react';
import {createRemixEffects, type RemixSettings} from '@/lib/remix-effects';
import {clipFades, type Clip, minClipLength} from '@/lib/remix-clip';
import type {UiStrings} from '@/lib/ui-strings';
import {RemixIcon} from './RemixIcon';

export type Track = {url: string; duration: number; peaks: number[]};
export type Variant = 'a' | 'b';
export type Version = 'original' | Variant;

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

export function RemixPlayer({source, settings, version, onVersionChange, onPreview, clip, loop, selecting, onRange, strings: t}: {
  source: Track; settings: RemixSettings; version: Version; onVersionChange: (value: Version) => void;
  onPreview: () => void; clip?: Clip; loop: boolean; selecting: boolean;
  onRange: (start: number, end: number) => void; strings: UiStrings;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const graph = useRef<ReturnType<typeof connectPlayer> | null>(null);
  const pointerStart = useRef<number | null>(null);
  const [marker, setMarker] = useState<{start: number; end: number}>();
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const rate = version === 'original' ? 1 : settings.tempo / 100;
  const length = source.duration / rate;
  const progress = Math.min(1, time / source.duration);
  const action = version === 'original' ? (playing ? t.pauseOriginal : t.playOriginal) : (playing ? t.pauseRemix : t.playRemix);
  const selection = marker ?? clip;
  const waveformWidth = source.peaks.length * 3;

  useEffect(() => () => {
    const active = graph.current;
    graph.current = null;
    if (active) void active.context.close().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (audio.current) {
      audio.current.preservesPitch = version === 'original' || settings.style !== 'nightcore';
      if (audio.current.playbackRate !== rate) audio.current.playbackRate = rate;
    }
    if (graph.current) updatePlayer(graph.current, version, settings, true);
  }, [rate, settings, version]);

  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    if (!loop || !clip) {
      if (graph.current) graph.current.envelope.gain.value = 1;
      return;
    }
    let frame = 0;
    const {start: clipStart, end: clipEnd} = clip;
    const {fadeIn, fadeOut} = clipFades(clip, rate);
    function update() {
      if (!element) return;
      if (element.currentTime < clipStart || element.currentTime >= clipEnd) element.currentTime = clipStart;
      if (graph.current) {
        const position = element.currentTime;
        graph.current.envelope.gain.value = Math.max(0, Math.min(1,
          fadeIn ? (position - clipStart) / rate / fadeIn : 1,
          fadeOut ? (clipEnd - position) / rate / fadeOut : 1));
      }
    }
    function tick() {
      update();
      if (!element?.paused) frame = requestAnimationFrame(tick);
    }
    function start() { cancelAnimationFrame(frame); tick(); }
    function restart() {
      if (!element) return;
      element.currentTime = clipStart;
      void element.play().catch(() => setPlaying(false));
    }
    update();
    if (playing) {
      start();
      element.addEventListener('timeupdate', update);
      element.addEventListener('ended', restart);
    }
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('timeupdate', update);
      element.removeEventListener('ended', restart);
    };
  }, [clip, loop, playing, rate]);

  useEffect(() => {
    if (playing && version !== 'original') onPreview();
  }, [playing, version, onPreview]);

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

  async function togglePlay() {
    const element = audio.current;
    if (!element) return;
    if (!element.paused) { element.pause(); return; }
    setError(false);
    try {
      if (!graph.current) {
        const context = new AudioContext();
        try { graph.current = connectPlayer(element, context); }
        catch (error) { void context.close().catch(() => undefined); throw error; }
        updatePlayer(graph.current, version, settings, false);
      }
      if (loop && clip && (element.currentTime < clip.start || element.currentTime >= clip.end)) element.currentTime = clip.start;
      // Start both within the click so browsers can authorize audio playback.
      await Promise.all([graph.current.context.resume(), element.play()]);
    } catch { element.pause(); setError(true); }
  }

  return <div className="remix-deck">
    <div className="remix-deck-head">
      <div className="remix-segments" role="group" aria-label={t.listeningVersion}>
        <button type="button" aria-pressed={version === 'original'} onClick={() => onVersionChange('original')}>{t.original}</button>
        {(['a', 'b'] as const).map(value => <button key={value} type="button" data-version={value} aria-label={`Version ${value.toUpperCase()}`}
          aria-pressed={version === value} onClick={() => onVersionChange(value)}><span>Version </span>{value.toUpperCase()}</button>)}
      </div>
      <output className="remix-clock">{formatDuration(Math.min(time / rate, length))} / {formatDuration(length)}</output>
    </div>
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
    <audio ref={audio} src={source.url} preload="metadata" onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onWaiting={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)} />
    <div className="remix-transport">
      <button type="button" className="remix-play" data-playing={playing || undefined} aria-label={action} onClick={() => { void togglePlay(); }}><RemixIcon name={playing ? 'pause' : 'play'} /></button>
      <input type="range" data-seek={version} min={0} max={length} step=".01" value={Math.min(time / rate, length)}
        aria-label={version === 'original' ? t.seekOriginal : t.seekRemix} onChange={event => {
          const position = event.currentTarget.valueAsNumber * rate;
          if (audio.current) audio.current.currentTime = position;
          setTime(position);
        }} />
    </div>
    {error && <p role="alert">{t.playbackFailed}</p>}
  </div>;
}
