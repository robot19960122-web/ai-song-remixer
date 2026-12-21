'use client';

import {useRef, useState} from 'react';
import {accountNow} from '@/components/AccountArea';
import type {Clip} from '@/lib/remix-clip';
import {channelData, encodeSongMp3, renderSong} from '@/lib/remix-engine';
import {encodeWav} from '@/lib/remix-wav';
import {exportVersionName, type RemixDrafts, type Variant, versionLabel} from '@/lib/remix-versions';
import {RemixIcon} from './RemixIcon';

type Format = 'mp3' | 'wav';
type Prepared = {key: string; blob: Blob; exportId: string};
const maxArchiveBytes = 160 * 1024 * 1024;

function settle(action: 'reserve' | 'commit' | 'release', exportId: string, count: number) {
  return fetch('/api/pay/wav/batch/' + action, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({exportId, count}),
    signal: AbortSignal.timeout(15000),
  });
}

export function RemixBatchExport({enabled, drafts, buffer, filename, clip, disabled, begin}: {
  enabled: Variant[]; drafts: RemixDrafts; buffer: AudioBuffer; filename: string; clip?: Clip; disabled: boolean;
  begin: (format: Format, count: number) => ((success: boolean) => void) | undefined;
}) {
  const [excluded, setExcluded] = useState<Variant[]>([]);
  const [format, setFormat] = useState<Format>('mp3');
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState<{index: number; name: string; fraction: number}>();
  const prepared = useRef<Prepared | null>(null);
  const selected = enabled.filter(slot => !excluded.includes(slot));
  const scope = clip ? 'Selected clip' : 'Full song';

  async function download() {
    if (selected.length < 2) return;
    const account = accountNow();
    if (account.status !== 'signed-in' || account.plan !== 'studio') return;
    const email = account.user.email;
    const confirmAccount = () => {
      const current = accountNow();
      if (current.status !== 'signed-in' || current.plan !== 'studio' || current.user.email !== email) {
        throw new Error('Sign back in with your Studio account to export.');
      }
    };
    const finish = begin(format, selected.length);
    if (!finish) return;
    setStatus('');
    let success = false;
    const settingsFor = (slot: Variant) => (drafts[slot] ?? drafts.a)!.settings;
    const key = JSON.stringify([email, format, clip, selected.map(slot => [slot, drafts[slot]?.name, settingsFor(slot)])]);
    try {
      const accessResponse = await fetch('/api/pay/access', {cache: 'no-store', signal: AbortSignal.timeout(15000)});
      const access = accessResponse.ok ? await accessResponse.json() : null;
      if (access?.batchExport !== true) throw new Error('Batch export requires an active Studio plan.');
      confirmAccount();
      if (prepared.current?.key !== key) {
        prepared.current = null;
        if (format === 'wav' && access.wavRemaining < selected.length) {
          throw new Error(`This batch needs ${selected.length} WAV exports. Your plan has ${access.wavRemaining} remaining.`);
        }
        const duration = clip ? clip.end - clip.start : buffer.duration;
        const bytesPerSecond = format === 'wav' ? buffer.sampleRate * Math.min(2, buffer.numberOfChannels) * 2 : 24000;
        const estimated = selected.reduce((sum, slot) =>
          sum + (duration * 100 / settingsFor(slot).tempo + .15) * bytesPerSecond, 0);
        if (estimated > maxArchiveBytes) throw new Error('This batch is too large. Select fewer versions, a shorter clip, or MP3.');

        const {Zip, ZipPassThrough} = await import('fflate');
        const parts: BlobPart[] = [];
        let archiveError: Error | null = null;
        const archive = new Zip((error, chunk) => {
          if (error) archiveError = error;
          else parts.push(chunk as Uint8Array<ArrayBuffer>);
        });
        for (const [index, slot] of selected.entries()) {
          confirmAccount();
          const name = versionLabel(slot, drafts[slot]);
          const report = (fraction: number) => setProgress({index, name, fraction});
          report(0);
          const pcm = await renderSong(buffer, settingsFor(slot), fraction => report(fraction * .65), clip);
          const bytes = format === 'wav' ? encodeWav(channelData(pcm)) :
            await (await encodeSongMp3(pcm, fraction => report(.65 + fraction * .35))).arrayBuffer();
          const file = new ZipPassThrough(`${exportVersionName(filename, slot, drafts[slot])}${clip ? '-clip' : ''}.${format}`);
          archive.add(file);
          file.push(new Uint8Array(bytes), true);
        }
        archive.end();
        if (archiveError) throw archiveError;
        prepared.current = {key, blob: new Blob(parts, {type: 'application/zip'}), exportId: crypto.randomUUID()};
      }

      confirmAccount();
      const result = prepared.current;
      if (format === 'wav') {
        const reserved = await settle('reserve', result.exportId, selected.length);
        if (!reserved.ok) {
          if (reserved.status === 409) prepared.current = null;
          throw new Error('WAV allowance could not be reserved. Check your remaining exports and try again.');
        }
        confirmAccount();
        const committed = await settle('commit', result.exportId, selected.length);
        if (!committed.ok) {
          if (committed.status === 409) {
            prepared.current = null;
            await settle('release', result.exportId, selected.length).catch(() => undefined);
          }
          throw new Error('WAV allowance could not be confirmed. Try again to recover the download.');
        }
        window.dispatchEvent(new Event('remix-wav-allowance-changed'));
      }
      confirmAccount();
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
        link.target='_blank';link.rel='noopener';
      link.href = url;
      link.download = `${filename}-remix${clip ? '-clip' : ''}-${format}-versions.zip`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      prepared.current = null;
      setStatus('ZIP download started.');
      success = true;
    } catch (error) {
      setStatus(error instanceof Error && error.name !== 'TimeoutError'
        ? error.message : 'Batch export could not finish. Try again.');
    } finally {
      setProgress(undefined);
      finish(success);
    }
  }

  return <details className="remix-batch">
    <summary><RemixIcon name="download-simple" /> Export multiple versions</summary>
    <fieldset disabled={disabled}>
      <legend>Versions to include</legend>
      <div className="remix-batch-options">
        {enabled.map(slot => <label key={slot}>
          <input type="checkbox" checked={!excluded.includes(slot)} onChange={event => {
            setExcluded(event.currentTarget.checked ? excluded.filter(value => value !== slot) : [...excluded, slot]);
          }} />
          <strong>{slot.toUpperCase()}</strong>
          <span data-clarity-mask title={versionLabel(slot, drafts[slot])}>{versionLabel(slot, drafts[slot])}</span>
        </label>)}
      </div>
      <div className="remix-batch-footer">
        <label>Format <select value={format} onChange={event => setFormat(event.currentTarget.value === 'wav' ? 'wav' : 'mp3')}>
          <option value="mp3">MP3</option>
          <option value="wav">WAV</option>
        </select></label>
        <span>{scope} · {selected.length} selected{format === 'wav' ? ` · Uses ${selected.length} WAV exports` : ''}</span>
        <button type="button" disabled={selected.length < 2} onClick={() => { void download(); }}>
          Download {format.toUpperCase()} ZIP
        </button>
      </div>
      {selected.length < 2 && <p>Select at least two versions for a ZIP.</p>}
    </fieldset>
    {progress && <div className="remix-progress">
      <p>Preparing <span data-clarity-mask>{progress.name}</span> ({progress.index + 1} of {selected.length})</p>
      <progress aria-label="Batch export progress" max={selected.length} value={progress.index + progress.fraction} />
    </div>}
    <p role="status">{status}</p>
  </details>;
}
