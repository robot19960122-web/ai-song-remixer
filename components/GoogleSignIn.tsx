'use client';

import {useId, useRef, useState, type CSSProperties} from 'react';

type GoogleIdentity = {
  initialize(config: {
    client_id: string;
    nonce: string;
    use_fedcm_for_button: true;
    button_auto_select: false;
    callback: (response: {credential?: string}) => void;
  }): void;
  renderButton(element: HTMLElement, options: {theme: 'outline'; size: 'large'; text: 'continue_with'; width: number}): void;
};
type IdentityWindow = Window & {google?: {accounts?: {id?: GoogleIdentity}}};

let loadingIdentity: Promise<GoogleIdentity> | undefined;

function loadIdentity(): Promise<GoogleIdentity> {
  const identity = (window as IdentityWindow).google?.accounts?.id;
  if (identity) return Promise.resolve(identity);
  if (loadingIdentity) return loadingIdentity;
  loadingIdentity = new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    const timeout = window.setTimeout(fail, 10000);
    function fail() {
      window.clearTimeout(timeout);
      script.remove();
      reject(new Error('Google Identity Services could not load'));
    }
    script.onerror = fail;
    script.onload = () => {
      const api = (window as IdentityWindow).google?.accounts?.id;
      if (!api) { fail(); return; }
      window.clearTimeout(timeout);
      resolve(api);
    };
    document.head.append(script);
  }).catch(error => { loadingIdentity = undefined; throw error; });
  return loadingIdentity;
}

export function GoogleSignIn({label, buttonStyle, onSignedIn}: {
  label: string; buttonStyle?: CSSProperties; onSignedIn: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const attempt = useRef(0);
  const processing = useRef(false);
  const titleId = useId();
  const [status, setStatus] = useState('');

  async function open() {
    const modal = dialog.current;
    if (!modal || modal.open) return;
    modal.showModal();
    const id = ++attempt.current;
    container.current?.replaceChildren();
    setStatus('Loading Google sign-in…');
    try {
      const [google, response] = await Promise.all([
        loadIdentity(),
        fetch('/api/auth/google/challenge', {method:'POST', credentials:'same-origin', cache:'no-store'}),
      ]);
      if (!response.ok) throw new Error();
      const {clientId, nonce} = await response.json();
      const root = container.current;
      if (id !== attempt.current || !modal.open || !root) return;
      if (typeof clientId !== 'string' || typeof nonce !== 'string') throw new Error();
      google.initialize({
        client_id: clientId,
        nonce,
        use_fedcm_for_button: true,
        button_auto_select: false,
        callback: async ({credential}) => {
          if (!credential || id !== attempt.current || processing.current) return;
          processing.current = true;
          setStatus('Signing in…');
          try {
            const result = await fetch('/api/auth/google/credential', {
              method:'POST', credentials:'same-origin',
              headers:{'Content-Type':'application/json'}, body:JSON.stringify({credential}),
            });
            if (!result.ok) throw new Error();
            await onSignedIn();
            if (modal.open) modal.close();
          } catch { setStatus('Google sign-in could not finish. Close this window and try again.'); }
          finally { processing.current = false; }
        },
      });
      google.renderButton(root, {theme:'outline', size:'large', text:'continue_with', width:Math.min(320, root.clientWidth)});
      setStatus('');
    } catch {
      if (id === attempt.current && modal.open) setStatus('The Google button did not load. Use the sign-in link below.');
    }
  }

  return <>
    <button type="button" data-shipsite-google-login="true" style={buttonStyle} onClick={() => { void open(); }}>{label}</button>
    <dialog ref={dialog} className="google-sign-in" aria-labelledby={titleId} onClose={() => { attempt.current++; }}>
      <div className="google-sign-in-head">
        <h2 id={titleId}>Continue with Google</h2>
        <button type="button" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <p>Google Sign-In identifies your account for history, saved presets, and paid features. You can remix and download MP3s without signing in. See our <a href="/privacy">Privacy Policy</a>.</p>
      <div ref={container} className="google-sign-in-button" />
      <p role="status">{status}</p>
      <a href="/api/auth/google/start">Use Google sign-in in a new page</a>
    </dialog>
  </>;
}
