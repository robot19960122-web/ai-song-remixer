'use client';

import {useEffect, useRef, useState} from 'react';
import {createRemixEffects, type RemixSettings} from '@/lib/remix-effects';
import type {UiStrings} from '@/lib/ui-strings';
import {RemixIcon} from './RemixIcon';

export type Track = {url: string; duration: number; peaks: number[]};
export type Version = 'original' | 'remix';

export function formatDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function connectPlayer(element: HTMLAudioElement, context: AudioContext) {
  const source = context.createMediaElementSource(element);
  const effects = createRemixEffects(context);
  const dry = context.createGain();
  const wet = context.createGain();
  source.connect(dry).connect(context.destination);
  source.connect(effects.input);
  effects.output.connect(wet).connect(context.destination);
  return {context, effects, dry, wet};
}

function updatePlayer(graph: ReturnType<typeof connectPlayer>, version: Version, settings: RemixSettings, smooth: boolean) {
  graph.effects.update(settings, smooth);
  const isRemix = version === 'remix';
  for (const [node, active] of [[graph.dry, !isRemix], [graph.wet, isRemix]] as const) {
    if (smooth) {
      node.gain.cancelScheduledValues(graph.context.currentTime);
      node.gain.setTargetAtTime(Number(active), graph.context.currentTime, .012);
    } else node.gain.value = Number(active);
  }
}

export function RemixPlayer({source, settings, version, onVersionChange, strings: t}: {
  source: Track; settings: RemixSettings; version: Version; onVersionChange: (value: Version) => void; strings: UiStrings;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const graph = useRef<ReturnType<typeof connectPlayer> | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const rate = version === 'remix' ? settings.tempo / 100 : 1;
  const length = source.duration / rate;
  const progress = Math.min(1, time / source.duration);
  const action = version === 'original' ? (playing ? t.pauseOriginal : t.playOriginal) : (playing ? t.pauseRemix : t.playRemix);

  useEffect(() => () => {
    const active = graph.current;
    graph.current = null;
    if (active) void active.context.close().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (audio.current) {
      audio.current.preservesPitch = true;
      if (audio.current.playbackRate !== rate) audio.current.playbackRate = rate;
    }
    if (graph.current) updatePlayer(graph.current, version, settings, true);
  }, [rate, settings, version]);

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
      // Start both within the click so browsers can authorize audio playback.
      await Promise.all([graph.current.context.resume(), element.play()]);
    } catch { element.pause(); setError(true); }
  }

  return <div className="remix-deck">
    <div className="remix-deck-head">
      <div className="remix-segments" role="group" aria-label={t.listeningVersion}>
        <button type="button" aria-pressed={version === 'original'} onClick={() => onVersionChange('original')}>{t.original}</button>
        <button type="button" aria-pressed={version === 'remix'} onClick={() => onVersionChange('remix')}>{t.remix}</button>
      </div>
      <output className="remix-clock">{formatDuration(Math.min(time / rate, length))} / {formatDuration(length)}</output>
    </div>
    <svg className="remix-waveform" aria-hidden="true" viewBox={`0 0 ${source.peaks.length * 3} 64`} preserveAspectRatio="none">
      {source.peaks.map((peak, index) => <rect key={index} className={index / source.peaks.length < progress ? 'played' : undefined} x={index * 3} width="2" y={32 - peak} height={peak * 2} />)}
    </svg>
    <audio ref={audio} src={source.url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)} />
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
