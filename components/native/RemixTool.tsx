'use client';
import {useEffect, useRef, useState} from 'react';
import {decodeSong, renderSong, encodeSongMp3, type Direction} from '@/lib/remix-engine';
import type {UiStrings} from '@/lib/ui-strings';
import {RemixPlayer} from './RemixPlayer';

type Track = {url: string; duration: number; peaks: number[]};

export function RemixTool({strings: t}: {strings: UiStrings}) {
  const picker = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const urls = useRef(new Set<string>());
  const [file, setFile] = useState<File>();
  const [source, setSource] = useState<Track>();
  const [result, setResult] = useState<Track>();
  const [preset, setPreset] = useState<Direction>('punch');
  const [tempo, setTempo] = useState('100');
  const [dynamics, setDynamics] = useState('50');
  const [drag, setDrag] = useState(false);
  const [stage, setStage] = useState<{label: string; percent: number}>();
  const [fileError, setFileError] = useState('');
  const [renderError, setRenderError] = useState('');
  useEffect(() => {
    const allocated = urls.current;
    return () => { allocated.forEach(url => URL.revokeObjectURL(url)); allocated.clear(); };
  }, []);

  function release(audio?: Track) {
    if (audio) {URL.revokeObjectURL(audio.url); urls.current.delete(audio.url);}
  }
  function makeTrack(blob: Blob, buffer: AudioBuffer): Track {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    const samples = buffer.getChannelData(0);
    const peaks = Array.from({length: 96}, (_, i) => {
      let peak = 0;
      for (let j = Math.floor(i * samples.length / 96); j < Math.floor((i + 1) * samples.length / 96); j++) peak = Math.max(peak, Math.abs(samples[j]));
      return Math.max(1, Math.round(peak * 30));
    });
    return {url, duration: buffer.duration, peaks};
  }
  function choose(next?: File) {
    if (!next || busy.current) return;
    if (!/\.(mp3|wav)$/i.test(next.name)) {setFileError(t.unsupportedSong); return;}
    release(source); release(result);
    setSource(undefined); setResult(undefined);
    setFileError(''); setRenderError(''); setFile(next);
  }
  async function prepare() {
    if (busy.current) return;
    if (!file) {picker.current?.click(); return;}
    busy.current = true;
    release(result); setResult(undefined);
    setFileError(''); setRenderError('');
    setStage({label: t.readingSong, percent: 4});
    let decoded = false;
    try {
      const audio = await decodeSong(await file.arrayBuffer());
      if (!audio.length) throw new Error();
      decoded = true;
      if (!source) setSource(makeTrack(file, audio));
      const rendering = (f: number) => setStage({label: t.renderingSong, percent: Math.round(12 + 48 * f)});
      rendering(0);
      const remix = await renderSong(audio, {direction: preset, tempo: Number(tempo), strength: Number(dynamics)}, rendering);
      const encoding = (f: number) => setStage({label: t.encodingSong, percent: Math.round(60 + 40 * f)});
      encoding(0);
      const mp3 = await encodeSongMp3(remix, encoding);
      setResult(makeTrack(mp3, remix));
    } catch {
      if (decoded) setRenderError(t.failedRemix);
      else {setFileError(t.unreadableSong); setFile(undefined);}
    } finally {
      busy.current = false;
      setStage(undefined);
    }
  }

  return <section className="remix-tool" id="song-remix" data-tool="song-remix" data-tool-id="song-remix" data-capability="song-remix" data-operation="song-remix">
    <form onSubmit={e => {e.preventDefault(); void prepare();}}>
      <div className={`drop-zone${drag ? ' drag-over' : ''}`} onDragOver={e => {e.preventDefault(); if (!busy.current) setDrag(true);}} onDragLeave={() => setDrag(false)} onDrop={e => {e.preventDefault(); setDrag(false); choose(e.dataTransfer.files[0]);}}>
        <input ref={picker} hidden type="file" name="source" data-tool-input="source" aria-label={t.chooseFile} accept=".mp3,.wav,audio/mpeg,audio/wav" disabled={!!stage} onChange={e => {choose(e.currentTarget.files?.[0]); e.currentTarget.value = '';}} />
        <button type="button" className="pick" disabled={!!stage} onClick={() => picker.current?.click()}>{t.chooseFile}</button>
        <span>{file?.name ?? t.dropSong}</span>
        {fileError && <p role="alert">{fileError}</p>}
      </div>
      <div className="remix-settings">
        <label>{t.preset}<select name="preset" data-tool-input="preset" disabled={!!stage} value={preset} onChange={e => setPreset(e.target.value as Direction)}><option value="punch">{t.punch}</option><option value="warm">{t.warm}</option><option value="clear">{t.clear}</option></select></label>
        <label>{t.tempo} (%)<input name="tempo" data-tool-input="tempo" type="number" required min="50" max="200" disabled={!!stage} value={tempo} onChange={e => setTempo(e.target.value)} /></label>
        <label>{t.dynamics} (%)<input name="dynamics" data-tool-input="dynamics" type="number" required min="0" max="100" disabled={!!stage} value={dynamics} onChange={e => setDynamics(e.target.value)} /></label>
      </div>
      <button type="submit" formNoValidate={!file} data-primary data-tool-primary aria-busy={!!stage} aria-disabled={!file || !!stage}>{stage?.label ?? (file ? t.prepareRemix : t.addSong)}</button>
      {stage && <progress aria-label={stage.label} max={100} value={stage.percent} />}
      {renderError && <p role="alert">{renderError}</p>}
      <p className="remix-hint">{t.exportHint}</p>
    </form>
    {source && <div data-tool-output data-state={result ? 'success' : stage ? 'working' : 'error'} className="remix-output">
      <div className="waveforms">{([['original', source], ['remix', result]] as const).map(([kind, item]) => item && <div className="remix-track" key={item.url}>
        <svg aria-hidden="true" viewBox="0 0 288 64" preserveAspectRatio="none">{item.peaks.map((p, i) => <rect key={i} x={i * 3} width="2" y={32 - p} height={p * 2} fill="currentColor" />)}</svg>
        <RemixPlayer kind={kind} src={item.url} duration={item.duration} strings={t} />
      </div>)}</div>
      {result && <a className="remix-download" href={result.url} download={`${file?.name.replace(/\.[^.]+$/, '') ?? 'song'}-remix.mp3`}>{t.downloadMp3}</a>}
    </div>}
  </section>;
}
