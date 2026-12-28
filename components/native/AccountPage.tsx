'use client';

import {useEffect, useState} from 'react';
import {GooglePrompt} from '@/components/GooglePrompt';
import {AccountArea, useAccount, signOut} from '@/components/AccountArea';
import {Container} from '@/components/Layout';
import {paidPlans} from '@/lib/remix-plans.mjs';
import {RemixIcon} from './RemixIcon';

type Activity = {id: string; kind: 'remix' | 'wav' | 'mp3'; state: keyof typeof activityLabels; at: number};
type Access = {singleCredits:number; subscriptionWavRemaining:number; wavRemaining: number; presets: unknown[]; resetAt: number | null};
const activityLabels = {
  prepared: 'Succeeded', failed: 'Failed', exported: 'Exported',
  released: 'Not completed', expired: 'Expired', pending: 'In progress',
};
const dateTime = new Intl.DateTimeFormat('en', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'});

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, {cache: 'no-store', signal});
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

export default function AccountPage() {
  const account = useAccount();
  const [logoutError,setLogoutError]=useState(false);
  const email = account.status === 'signed-in' ? account.user.email : '';
  const [activity, setActivity] = useState<{owner: string; entries: Activity[] | null}>();
  const [access, setAccess] = useState<{owner: string; value: Access | null}>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!email) return;
    const controller = new AbortController();
    const signal = controller.signal;
    read<{entries: Activity[]}>('/api/remixes', signal)
      .then(data => { if (!signal.aborted) setActivity({owner: email, entries: data.entries}); })
      .catch(() => { if (!signal.aborted) setActivity({owner: email, entries: null}); });
    read<Access>('/api/pay/access', signal)
      .then(value => { if (!signal.aborted) setAccess({owner: email, value}); })
      .catch(() => { if (!signal.aborted) setAccess({owner: email, value: null}); });
    function restore(event: PageTransitionEvent) { if (event.persisted) setAttempt(value => value + 1); }
    window.addEventListener('pageshow', restore);
    return () => { controller.abort(); window.removeEventListener('pageshow', restore); };
  }, [email, attempt]);

  const entries = activity?.owner === email ? activity.entries : undefined;
  const usage = access?.owner === email ? access.value : undefined;
  const plan = account.status === 'signed-in' ? account.plan : '';
  const paid = plan === 'plus' || plan === 'studio' ? paidPlans[plan] : null;

  return <main id="main-content" className="account-page">
    <Container>
      <header className="account-page-intro"><h1>Account details</h1><p className="lead">View your profile, subscription and recent remix activity.</p></header>
      {account.status === 'loading' ? <p role="status">Loading your account…</p>
        : account.status !== 'signed-in' ? <section className="account-panel">
          <h2>Sign in to your account</h2>
          <p>Use Google to view your plan and remix history.</p>
          <GooglePrompt/>
          <AccountArea layout="list" />
        </section>
        : <>
          <div className="account-overview">
            <section className="account-panel" aria-labelledby="account-profile">
              <h2 id="account-profile">Profile</h2>
              <dl data-clarity-mask="true"><div><dt>Name</dt><dd>{account.user.name || '—'}</dd></div><div><dt>Email</dt><dd>{email}</dd></div></dl>
              <button type="button" className="remix-quiet" data-shipsite-sign-out="true" onClick={()=>{setLogoutError(false);void signOut().catch(()=>setLogoutError(true));}}>Sign out</button>
              {logoutError && <p role="alert">Could not sign out. Try again.</p>}
            </section>
            <section className="account-panel" aria-labelledby="account-plan">
              <h2 id="account-plan">{paid ? paid.name : 'Free'} plan</h2>
              {paid ? <>
                <dl>
                  <div><dt>WAV exports left</dt><dd>{usage ? `${usage.subscriptionWavRemaining} / ${paid.wav}` : '—'}</dd></div>
                  <div><dt>Saved presets</dt><dd>{usage ? `${usage.presets.length} / ${paid.presets}` : '—'}</dd></div>
                  {usage?.resetAt && <div><dt>Allowance resets</dt><dd>{dateTime.format(usage.resetAt * 1000)} UTC</dd></div>}
                </dl>
                {usage === null && <p role="status">Usage could not load.</p>}
              </> : <p>Remix MP3 or WAV files, compare versions and download classic MP3s for free.</p>}
              <p>Available WAV exports{usage ? `: ${usage.wavRemaining}` : ' loading…'}. One-time credits{usage ? `: ${usage.singleCredits}` : ''} can be used for premium MP3 or WAV exports and remain available until used.</p>
              <div className="account-actions">
                <a className="site-button" href="/pricing">{paid ? 'Compare plans' : 'View paid plans'}</a>
                {account.subscription && <form action="/api/pay/portal" method="post"><button type="submit">Manage subscription</button></form>}
              </div>
            </section>
          </div>
          <section className="account-panel account-history" aria-labelledby="account-history">
            <h2 id="account-history">Recent remix activity</h2>
            <p>Audio stays in your browser. This history shows processing and export status.</p>
            {entries === undefined ? <p role="status">Loading activity…</p>
              : entries === null ? <div><p>Activity could not load.</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>
                : entries.length === 0 ? <div className="account-empty"><RemixIcon name="waveform" /><p>No recent activity. MP3 and WAV export activity will appear here when you export while signed in.</p><a href="/#song-remix">Open the remixer</a></div>
                  : <ul className="account-history-list" data-clarity-mask="true">{entries.map(entry =>
                    <li key={`${entry.kind}-${entry.id}`}>
                      <div><strong>{entry.kind === 'wav' ? 'WAV export' : 'MP3 remix'}</strong><time dateTime={new Date(entry.at * 1000).toISOString()}>{dateTime.format(entry.at * 1000)} UTC</time></div>
                      <div><span className="activity-state" data-status={entry.state}>{activityLabels[entry.state]}</span>
                        {(entry.state === 'prepared' || entry.state === 'exported') && <small>File unavailable</small>}</div>
                    </li>)}</ul>}
          </section>
        </>}
    </Container>
  </main>;
}
