'use client';
import {useEffect,useRef,useState} from 'react';
import {useAccount} from '@/components/AccountArea';
import {flushRemixDraft} from '@/lib/remix-session';
import {mayReport} from '@/lib/shipsite-events';
import {validCheckoutAttempt} from '@/backend/site-events.mjs';
import {paidPlans} from '@/lib/remix-plans.mjs';
type CheckoutMeasurement = {
  probe: boolean;
  begin: (plan: string, previous?: string) => string;
  report: (name: 'checkout_login_required' | 'checkout_error' | 'checkout_redirect', attempt: string, plan: string) => void | Promise<void>;
};

export function useRemixCheckout(home=false){
  const account=useAccount();
  if(typeof window!=='undefined')(window as Window & {__shipsiteMeasurementAllowed?:()=>boolean}).__shipsiteMeasurementAllowed=mayReport;
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [pending, setPending] = useState<keyof typeof paidPlans | 'single' | 'creator' | null>(null);
  const [message, setMessage] = useState('');
  const checkoutRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/pay/config', {cache: 'no-store', signal: controller.signal})
      .then(response => response.ok ? response.json() : null)
      .then(data => setAvailability(data?.enabled === true ? 'ready' : 'unavailable'))
      .catch(() => { if (!controller.signal.aborted) setAvailability('unavailable'); });
    if (!home && new URLSearchParams(window.location.search).get('checkout') === 'returned') {
      setMessage('If you completed payment, your plan or credits will update after Stripe confirms it.');
    }
    if (!home && new URLSearchParams(window.location.search).get('checkout') === 'cancelled') {
      setMessage('Checkout closed. You can choose a plan and try again.');
    }
    if(new URLSearchParams(location.search).get('auth')==='recovered')setMessage('You are already signed in. Choose a plan to continue; no payment was made by returning here.');
    function restore(event: PageTransitionEvent) {
      if (!event.persisted) return;
      checkoutRequest.current?.abort();
      checkoutRequest.current = null;
      setPending(null);
      setMessage('');
    }
    window.addEventListener('pageshow', restore);
    return () => {
      controller.abort();
      checkoutRequest.current?.abort();
      window.removeEventListener('pageshow', restore);
    };
  }, [home]);

  async function subscribe(plan: keyof typeof paidPlans | 'single' | 'creator', selectedAnnual=false, resume?: {attempt:string|null}) {
    if (checkoutRequest.current) return;
    const controller = new AbortController();
    checkoutRequest.current = controller;
    setPending(plan);
    const tier = (plan==='single'||plan==='creator')?plan:selectedAnnual ? `${plan}-annual` : plan;
    const metricPlan = (plan==='single'||plan==='creator')?plan:`${plan}_${selectedAnnual ? 'yearly' : 'monthly'}`;
    const measurement = (window as Window & {__shipsiteCheckout?: CheckoutMeasurement}).__shipsiteCheckout;
    const probe = measurement?.probe === true || navigator.webdriver === true;
    // A deliberate press counts even if draft saving fails. A continuation is
    // never a press, even if there was no measured attempt before sign-in.
    const attempt = resume
      ? (mayReport() && typeof resume.attempt==='string' && validCheckoutAttempt(resume.attempt) ? resume.attempt : '')
      : measurement?.begin(metricPlan) || '';
    try {await flushRemixDraft();} catch {checkoutRequest.current=null;setPending(null);setMessage('Your edit could not be saved locally. Keep the editor open or clear its draft before continuing.');return;}
    if(controller.signal.aborted)return;
    function requireLogin() {
      measurement?.report('checkout_login_required',attempt,metricPlan);
      setMessage('Sign in with Google to continue your purchase.');
      if (account.status === 'signed-in' || (account.status === 'signed-out' && account.signInReady)) {
        const query = new URLSearchParams({billing:tier});
        if (attempt) query.set('checkout_attempt',attempt);
        if (probe) query.set('shipsite_qa','1');
        window.location.assign(`/api/auth/google/start?${query}`);
      } else {checkoutRequest.current=null;setPending(null);setMessage('Sign-in is temporarily unavailable. Reload and try again.');}
    }
    if (account.status !== 'signed-in') {
      requireLogin();
      return;
    }
    setMessage('');
    try {
      if (resume && (plan==='single' || plan==='creator')) {
        // The visitor may have selected a pack while signed out and learned
        // only after OAuth that the current account already has access.
        const check=await fetch('/api/pay/access',{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
        if (check.status===401) { requireLogin(); return; }
        if (!check.ok) throw new Error('Check your existing credits in your account before buying more.');
        const access=await check.json();
        if ((access.singleCredits>0 || access.plan==='plus' || access.plan==='studio') &&
            !window.confirm(`You already have ${access.singleCredits} one-time credits and ${access.subscriptionWavRemaining} monthly WAV exports remaining.${access.plan!=='free'?' Your subscription includes premium MP3 exports.':''} Continue buying additional credits?`)) {
          checkoutRequest.current=null;
          setPending(null);
          setMessage('Checkout cancelled. Use your existing allowance in the editor.');
          return;
        }
      }
      const response = await fetch('/api/pay/checkout', {
        method: 'POST',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        headers: {'Content-Type': 'application/json', ...(probe ? {'x-shipsite-qa-visit':'browser'} : {})},
        body: JSON.stringify({choice: (plan==='single'||plan==='creator')?plan:`${plan}_${selectedAnnual ? 'year' : 'month'}`, checkout_attempt:attempt}),
      });
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        checkoutRequest.current = null;
        setPending(null);
        requireLogin();
        return;
      }
      const data = await response.json();
      if (!response.ok || typeof data.url !== 'string') {
        throw new Error(data.error === 'manage_existing_subscription'
          ? 'Manage your current subscription from the account menu.'
          : 'Checkout could not be opened. If you already have a checkout open, finish it or try again later.');
      }
      if (!controller.signal.aborted) {
        await Promise.race([measurement?.report('checkout_redirect',attempt,metricPlan),new Promise(resolve=>setTimeout(resolve,1000))]);
        window.location.assign(data.url);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      measurement?.report('checkout_error',attempt,metricPlan);
      checkoutRequest.current = null;
      setMessage(error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'Checkout could not be opened. Try again.');
      setPending(null);
    }
  }

 return {availability,ready:availability==='ready'&&account.status!=='loading',pending,message,subscribe};
}
