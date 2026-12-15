'use client';

import {useEffect, useRef, useState} from 'react';
import type {Direction} from '@/lib/remix-engine';
import {createRemixSample, loadRemixSampleEvent, remixPlaybackEvent, remixSample} from '@/lib/remix-sample';
import {RemixIcon} from './RemixIcon';

const examples = [
  {direction: 'punch', tempo: 118, strength: 100, volume: 100, icon: 'lightning'},
  {direction: 'warm', tempo: 83, strength: 92, volume: 100, icon: 'fire'},
  {direction: 'clear', tempo: 100, strength: 100, volume: 100, icon: 'sparkle'},
] as const;

export function RemixExamples({items}: {items: {title: string; body: string}[]}) {
  type PreviewKey = Direction | 'original';
  const player = useRef<HTMLAudioElement>(null);
  const cached = useRef(new Map<PreviewKey, string>());
  const [active, setActive] = useState<PreviewKey>();
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pending, setPending] = useState<PreviewKey>();
  const [message, setMessage] = useState('');
  const operation = useRef(0);

  useEffect(() => {
    const audio = player.current;
    const urls = cached.current;
    function stop() {
      operation.current++;
      audio?.pause();
      setPending(undefined);
      setPlaying(false);
    }
    function yieldPlayback(event: Event) {
      if (event.target !== audio) stop();
    }
    document.addEventListener(remixPlaybackEvent, yieldPlayback);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener(remixPlaybackEvent, yieldPlayback);
      window.removeEventListener('pagehide', stop);
      operation.current++;
      audio?.pause();
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  async function preview(example?: (typeof examples)[number]) {
    const audio = player.current;
    if (!audio) return;
    const request = ++operation.current;
    const key = example?.direction ?? 'original';
    let url = cached.current.get(key);
    const sameSource = !!url && audio.getAttribute('src') === url;
    setMessage('');
    if (sameSource && !audio.paused) {
      audio.pause();
      setPlaying(false);
      return;
    }
    if (!sameSource) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setReady(false);
      setPlaying(false);
    }
    setActive(key);
    setPending(url ? undefined : key);
    audio.dispatchEvent(new Event(remixPlaybackEvent, {bubbles: true}));
    try {
      if (!url) {
        const sample = createRemixSample();
        let clip: Blob = sample;
        if (example) {
          const {decodeSong, renderSong, encodeSongMp3} = await import('@/lib/remix-engine');
          if (operation.current !== request) return;
          const source = await decodeSong(await sample.arrayBuffer());
          if (operation.current !== request) return;
          const result = await renderSong(source, example, () => undefined);
          if (operation.current !== request) return;
          clip = await encodeSongMp3(result, () => undefined);
        }
        if (operation.current !== request) return;
        url = URL.createObjectURL(clip);
        cached.current.set(key, url);
      }
      if (!sameSource) audio.src = url;
      setReady(true);
      await audio.play();
    } catch (error) {
      if (operation.current !== request) return;
      setMessage(error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'Audio is ready. Press Play to listen.'
        : 'Audio could not play. Try again.');
    } finally {
      if (operation.current === request) setPending(undefined);
    }
  }

  const activeLabel = active === 'original' ? 'Original' : items[examples.findIndex(example => example.direction === active)]?.title;

  return <div className="example-section">
    <div className="home-feature-grid">
      {examples.map((example, index) => {
        const item = items[index];
        if (!item) return null;
        return <article key={example.direction}>
          <span className="home-feature-icon"><RemixIcon name={example.icon} /></span>
          <h3>{item.title}</h3><p>{renderCopy(item.body)}</p>
          <p className="example-settings">{example.tempo}% tempo · {example.strength}% dynamics</p>
          <button type="button" aria-controls="example-audio" disabled={pending === example.direction} onClick={() => { void preview(example); }}>
            <RemixIcon name={playing && active === example.direction ? 'pause' : 'play'} /> {playing && active === example.direction ? 'Pause' : 'Play'} {item.title}
          </button>
        </article>;
      })}
    </div>
    <div className="example-transport">
      <button type="button" aria-controls="example-audio" disabled={pending === 'original'} onClick={() => { void preview(); }}>
        {playing && active === 'original' ? 'Pause original' : 'Play original'}
      </button>
      <audio id="example-audio" ref={player} controls hidden={!ready} preload="none" aria-label={activeLabel ? `${activeLabel} example` : 'Remix example'}
        onPlay={event => {
          if (event.currentTarget.paused) return;
          event.currentTarget.dispatchEvent(new Event(remixPlaybackEvent, {bubbles: true}));
          setPlaying(true);
          setMessage('');
        }}
        onPause={event => { if (event.currentTarget.paused) setPlaying(false); }}
        onEnded={() => setPlaying(false)} />
      <span role="status">{pending ? 'Preparing audio…' : message || (ready ? activeLabel : '')}</span>
    </div>
    <p><a href={`#${remixSample.toolAnchor}`} data-sample={remixSample.id} onClick={event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      document.getElementById(remixSample.toolAnchor)?.dispatchEvent(new Event(loadRemixSampleEvent));
    }}>Load {remixSample.title} in the editor</a> (replaces the current track).</p>
  </div>;
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
