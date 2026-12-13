'use client';
import {useState, type FormEvent} from 'react';
import {supportUi as ui} from '@/lib/ui-strings';

export function ContactForm() {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setStatus(ui.sending);
    try {
      const response = await fetch('/api/_site/contact', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...Object.fromEntries(new FormData(form)), path: location.pathname})});
      if (!response.ok || (await response.json()).ok !== true) throw new Error();
      form.reset();
      setStatus(ui.sent);
    } catch {setStatus(ui.failed);} finally {setBusy(false);}
  }
  return <form className="support-form" data-shipsite-contact onSubmit={send} aria-busy={busy}>
    <div><h2>Send feedback</h2><p>For billing questions, include the charge date and any Stripe receipt reference.</p></div>
    <label>{ui.email}<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
    <label>{ui.message}<textarea name="message" rows={6} required maxLength={5000} /></label>
    <button type="submit" className="site-button" disabled={busy}>{busy ? ui.sending : ui.send}</button>
    <p data-shipsite-status role="status" aria-live="polite">{status}</p>
  </form>;
}
