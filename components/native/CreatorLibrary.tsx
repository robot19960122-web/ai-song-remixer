'use client';

import {useEffect, useRef, useState} from 'react';
import {adaptSetup, type Setup} from '@/lib/creator-workflow';
import {versionSlots} from '@/lib/remix-versions';
import css from './CreatorControls.module.css';

type Entry = {name: string; setup: Setup};
type Library = {templates: Entry[]; recent: Entry[]};
const empty: Library = {templates: [], recent: []};

async function libraryKey(account: string) {
  // Separate profiles on a shared browser without writing plain-text addresses.
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('local-creator-library:' + account));
  return 'remix-templates-v1:' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function validEntry(entry: Entry) {
  const {drafts, clip, variant, scope} = entry.setup;
  if (typeof entry.name !== 'string' || !drafts.a || !drafts.b || !versionSlots.includes(variant) || !drafts[variant]) return false;
  if (scope !== 'full' && scope !== 'clip') return false;
  if (clip && !(Number.isFinite(clip.end) && clip.start >= 0 && clip.end > clip.start && clip.fadeIn >= 0 && clip.fadeIn <= 3 && clip.fadeOut >= 0 && clip.fadeOut <= 3)) return false;
  return Object.values(drafts).every(({settings: s, name}) =>
    (!name || typeof name === 'string') && ['warm','clear','punch'].includes(s.direction) &&
    ['classic','nightcore','slowed-reverb'].includes(s.style ?? 'classic') &&
    s.tempo >= 50 && s.tempo <= 200 && s.strength >= 0 && s.strength <= 100 &&
    s.volume >= 0 && s.volume <= 150 && Math.abs(s.bass ?? 0) <= 12 && (s.reverb ?? 0) >= 0 && (s.reverb ?? 0) <= 100);
}

function readLibrary(key: string): Library {
  const data = localStorage.getItem(key);
  if (!data) return empty;
  const {templates, recent} = JSON.parse(data) as Library;
  return {templates: templates.filter(validEntry), recent: recent.filter(validEntry)};
}

export function CreatorLibrary({email, setup, duration, limit, disabled, apply}: {
  email: string; setup: Setup; duration: number; limit: number; disabled: boolean; apply: (value: Setup) => void;
}) {
  const [name,setName] = useState('');
  const [library,setLibrary] = useState<Library>(empty);
  const [key,setKey] = useState('');
  const [notice,setNotice] = useState('');
  const serialized = JSON.stringify(setup);
  const lastSaved = useRef(serialized);
  useEffect(() => {
    let active = true;
    void libraryKey(email).then(value => {
      if (!active) return;
      setLibrary(readLibrary(value));
      setKey(value);
    }).catch(() => {if (active) setNotice('Local settings could not be read. Check your browser storage.');});
    return () => {active = false;};
  },[email]);

  function change(next: (current: Library) => Library, message = '') {
    if (!key) return;
    try {
      const updated = next(readLibrary(key));
      localStorage.setItem(key, JSON.stringify(updated));
      setLibrary(updated);
      if (message) setNotice(message);
      return true;
    } catch {
      setNotice('Could not write the library. Allow local storage or free some space and retry.');
      return false;
    }
  }
  useEffect(() => {
    if (!key || lastSaved.current === serialized) return;
    const timer = setTimeout(() => {
      const settings = setup.drafts[setup.variant]?.settings;
      if (!settings) return;
      const stamp = new Date().toLocaleString('en', {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
      const label = `${stamp} · ${settings.tempo}% · ${settings.style && settings.style !== 'classic' ? settings.style : settings.direction}`;
      change(current => ({...current, recent: [{name: label, setup}, ...current.recent.filter(entry => JSON.stringify(entry.setup) !== serialized)].slice(0,5)}));
      lastSaved.current = serialized;
    }, 900);
    return () => clearTimeout(timer);
  },[key,serialized]);

  function save() {
    const title = name.trim();
    if (!title) return;
    if (library.templates.some(item => item.name === title)) {
      setNotice('That name is already taken. Choose another name or remove the old template.');
      return;
    }
    if (library.templates.length >= 10) {
      setNotice('Remove a template to make room for another.');
      return;
    }
    if (change(current => ({...current,templates:[{name:title,setup}, ...current.templates].slice(0,10)}),'Template saved on this device.')) setName('');
  }
  function restore(entry: Entry) {
    const next = adaptSetup(entry.setup,duration);
    const versions = versionSlots.slice(0,limit);
    apply({...next,variant: versions.includes(next.variant) ? next.variant : 'a',
      drafts:Object.fromEntries(versions.filter(v=>next.drafts[v]).map(v=>[v,next.drafts[v]]))});
    setNotice(next !== entry.setup ? 'Applied. The clip was fitted to this shorter song.' : 'Applied to the current song.');
  }

  return <details className={css.library}>
    <summary>Templates &amp; recent edits</summary>
    <p>Save up to 10 templates on this device. Each keeps your versions, sound and clip settings. Load another song and apply a template to reuse them. No audio is stored in this library.</p>
    <div className={css.row}>
      <input type="text" data-clarity-mask aria-label="Template name" placeholder="Template name" value={name} maxLength={40}
        onChange={event=>setName(event.target.value)} />
      <button type="button" disabled={disabled || !key || !name.trim()} onClick={save}>Save template</button>
    </div>
    <p role="status">{notice}</p>
    {(['templates','recent'] as const).map(group=><div key={group}>
      <strong>{group==='templates'?'Saved templates':'Last five edits'}</strong>
      {!library[group].length && <p>{group==='templates'?'No templates yet.':'Change a setting to start a local history.'}</p>}
      {library[group].map(entry=><div className={css.entry} key={entry.name + JSON.stringify(entry.setup)}>
        <span data-clarity-mask>{entry.name}</span>
        <button type="button" disabled={disabled} onClick={()=>restore(entry)}>{group==='templates'?'Apply':'Restore'}</button>
        <button type="button" className="remix-quiet" disabled={disabled} onClick={()=>change(current=>({...current,[group]:current[group].filter(item=>JSON.stringify(item)!==JSON.stringify(entry))}),'Removed from this browser.')}>Remove</button>
      </div>)}
    </div>)}
  </details>;
}
