'use client';
import {useEffect,useRef,useState} from 'react';
import {useAccount} from '@/components/AccountArea';
import {flushRemixDraft} from '@/lib/remix-session';
import {paidPlans} from '@/lib/remix-plans.mjs';
type CheckoutMeasurement = {
  probe: boolean;
  begin: (plan: string) => string;
  report: (name: 'checkout_login_required' | 'checkout_error', attempt: string, plan: string) => void;
};
type CheckoutIntent = {trusted: boolean} | {resume: string | null};
const checkoutAttemptPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function useRemixCheckout(home=false){
  const account=useAccount();
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [pending, setPending] = useState<keyof typeof paidPlans | 'single' | null>(null);
  const [message, setMessage] = useState('');
  const checkoutRequest = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/pay/config', {cache: 'no-store', signal: controller.signal})
      .then(response => response.ok ? response.json() : null)
      .then(data => setAvailability(data?.enabled === true ? 'ready' : 'unavailable'))
      .catch(() => { if (!controller.signal.aborted) setAvailability('unavailable'); });
    if (!home && new URLSearchParams(window.location.search).get('checkout') === 'returned') {
      setMessage('If you completed payment, your plan will update after Stripe confirms it.');
    }
    if (!home && new URLSearchParams(window.location.search).get('checkout') === 'cancelled') {
      setMessage('Checkout closed. You can choose a plan and try again.');
    }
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

  async function subscribe(plan: keyof typeof paidPlans | 'single', selectedAnnual: boolean, intent: CheckoutIntent) {
    if (checkoutRequest.current) return;
    const controller = new AbortController();
    checkoutRequest.current = controller;
    setPending(plan);
    const tier = plan==='single'?'single':selectedAnnual ? `${plan}-annual` : plan;
    const metricPlan = plan==='single'?'single':`${plan}_${selectedAnnual ? 'yearly' : 'monthly'}`;
    const measurement = (window as Window & {__shipsiteCheckout?: CheckoutMeasurement}).__shipsiteCheckout;
    const probe = measurement?.probe === true || navigator.webdriver === true;
    // Only a new press starts a measured attempt. A return without a valid
    // token can still continue checkout, but cannot create a click.
    const attempt = 'resume' in intent
      ? (intent.resume && checkoutAttemptPattern.test(intent.resume) ? intent.resume : '')
      : (intent.trusted ? measurement?.begin(metricPlan) || '' : '');
    try {await flushRemixDraft();} catch {
      if (controller.signal.aborted) return;
      measurement?.report('checkout_error',attempt,metricPlan);
      checkoutRequest.current=null;setPending(null);setMessage('Your edit could not be saved locally. Keep the editor open or clear its draft before continuing.');return;
    }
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
      const response = await fetch('/api/pay/checkout', {
        method: 'POST',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
        headers: {'Content-Type': 'application/json', ...(probe ? {'x-shipsite-qa-visit':'browser'} : {})},
        body: JSON.stringify({choice: plan==='single'?'single':`${plan}_${selectedAnnual ? 'year' : 'month'}`, checkout_attempt:attempt}),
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
      if (!controller.signal.aborted) window.location.assign(data.url);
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
