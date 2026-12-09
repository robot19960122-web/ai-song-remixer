'use client';

import {useRef, useState} from 'react';
import type {UiStrings} from '@/lib/ui-strings';
import {RemixIcon} from './RemixIcon';

export type Track = {url: string; duration: number; peaks: number[]};
type Version = 'original' | 'remix';

export function formatDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

export function RemixPlayer({source, result, strings: t}: {source: Track; result?: Track; strings: UiStrings}) {
  const audio = useRef<HTMLAudioElement>(null);
  const nextPosition = useRef<number | null>(null);
  const resume = useRef(false);
  const [selection, setSelection] = useState<{kind: Version; url: string}>({kind: 'original', url: source.url});
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const kind = selection.kind === 'remix' && result?.url === selection.url ? 'remix' : 'original';
  const track = kind === 'remix' ? result! : source;
  const progress = Math.min(1, time / track.duration);
  const action = kind === 'original' ? (playing ? t.pauseOriginal : t.playOriginal) : (playing ? t.pauseRemix : t.playRemix);

  function play(element: HTMLAudioElement) {
    setError(false);
    void element.play().catch(() => setError(true));
  }
  function select(version: Version) {
    const next = version === 'original' ? source : result;
    const element = audio.current;
    if (!next || !element || version === kind) return;
    resume.current = !element.paused;
    nextPosition.current = Math.min(next.duration, (element.currentTime / track.duration) * next.duration);
    element.pause();
    setTime(nextPosition.current);
    setSelection({kind: version, url: next.url});
  }

  return <div className="remix-deck">
    <div className="remix-deck-head">
      <div className="remix-segments" role="group" aria-label={t.listeningVersion}>
        <button type="button" aria-pressed={kind === 'original'} onClick={() => select('original')}>{t.original}</button>
        <button type="button" aria-pressed={kind === 'remix'} disabled={!result} onClick={() => select('remix')}>{t.remix}</button>
      </div>
      <output className="remix-clock">{formatDuration(Math.min(time, track.duration))} / {formatDuration(track.duration)}</output>
    </div>
    <svg className="remix-waveform" aria-hidden="true" viewBox={`0 0 ${track.peaks.length * 3} 64`} preserveAspectRatio="none">
      {track.peaks.map((peak, index) => <rect key={index} className={index / track.peaks.length < progress ? 'played' : undefined} x={index * 3} width="2" y={32 - peak} height={peak * 2} />)}
    </svg>
    <audio ref={audio} src={track.url} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
      onLoadedMetadata={event => {
        const element = event.currentTarget;
        const position = Math.min(nextPosition.current ?? 0, element.duration);
        nextPosition.current = null;
        element.currentTime = position;
        setTime(position);
        if (resume.current) { resume.current = false; play(element); }
      }} />
    <div className="remix-transport">
      <button type="button" className="remix-play" aria-label={action} onClick={() => {
        const element = audio.current;
        if (element?.paused) play(element);
        else element?.pause();
      }}><RemixIcon name={playing ? 'pause' : 'play'} /></button>
      <input type="range" min={0} max={track.duration} step=".01" value={Math.min(time, track.duration)}
        aria-label={kind === 'original' ? t.seekOriginal : t.seekRemix} onChange={event => {
          const position = event.currentTarget.valueAsNumber;
          if (audio.current) audio.current.currentTime = position;
          setTime(position);
        }} />
    </div>
    {error && <p role="alert">{t.playbackFailed}</p>}
  </div>;
}
