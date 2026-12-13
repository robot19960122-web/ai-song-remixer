'use client';

import {useId, useRef, useState} from 'react';
import {type RemixDrafts, type Variant, versionLabel} from '@/lib/remix-versions';

export function RemixVersions({drafts, variant, enabled, limit, onAdd, onRename, disabled}: {
  drafts: RemixDrafts; variant: Variant; enabled: Variant[]; limit: number;
  onAdd: () => void; onRename: (name: string) => void; disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(drafts[variant]?.name ?? '');
  const input = useId();
  const rename = useRef<HTMLButtonElement>(null);
  function closeRename() {
    setEditing(false);
    requestAnimationFrame(() => rename.current?.focus());
  }

  return <div role="group" className="remix-versions" aria-label="Version settings">
    <div className="remix-versions-current">
      <strong data-clarity-mask title={versionLabel(variant, drafts[variant])}>{versionLabel(variant, drafts[variant])}</strong>
      <span>{enabled.length} / {limit} versions</span>
    </div>
    {editing ? <form className="remix-rename" onSubmit={event => {
      event.preventDefault();
      onRename(name.trim());
      closeRename();
    }}>
      <label htmlFor={input} className="remix-visually-hidden">Name for Version {variant.toUpperCase()}</label>
      <input id={input} data-clarity-mask autoFocus maxLength={40} value={name} placeholder={`Version ${variant.toUpperCase()}`}
        onChange={event => setName(event.currentTarget.value)} />
      <button type="submit" disabled={disabled}>Save name</button>
      <button className="remix-quiet" type="button" onClick={closeRename}>Cancel</button>
    </form> : <div className="remix-version-actions">
      <button ref={rename} type="button" className="remix-quiet" disabled={disabled} onClick={() => setEditing(true)}>Rename</button>
      {enabled.length < limit && <button type="button" disabled={disabled} onClick={onAdd}>Add version</button>}
    </div>}
  </div>;
}
