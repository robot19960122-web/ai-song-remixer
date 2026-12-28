import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {test} from 'node:test';
import {generateKeyPair, exportJWK, SignJWT} from 'jose';
import {handleGoogleAuth} from '../backend/google-auth.mjs';

test('Google sign-in verifies FedCM and OAuth, checks PKCE, and restores checkout intent', async ({mock}) => {
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const jwk={...await exportJWK(publicKey),kid:'test',alg:'RS256',use:'sig'};
  let exchange;
  mock.method(globalThis, 'fetch', async (request, options) => {
    if (String(request.url??request)==='https://oauth2.googleapis.com/token') return exchange(options);
    assert.equal(String(request.url??request),'https://www.googleapis.com/oauth2/v3/certs');
    return Response.json({keys:[jwk]});
  });
  const db=new DatabaseSync(':memory:');
  for (const file of ['0002_google_auth.sql','0003_google_fedcm.sql']) db.exec(readFileSync(new URL('../migrations/'+file, import.meta.url),'utf8'));
  const env={SHIPSITE_ENVIRONMENT:'production',NEXT_PUBLIC_SITE_URL:'https://ai-song-remixer.com',GOOGLE_CLIENT_SECRET:'test-secret',GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',DB:{
    prepare(sql){ return {bind(...params){ return {
      first:async()=>db.prepare(sql).get(...params),
      run:async()=>db.prepare(sql).run(...params),
      execute:()=>db.prepare(sql).run(...params),
    }; }}; },
    async batch(statements){
      db.exec('BEGIN');
      try { const result=statements.map(statement=>statement.execute()); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  }};
  const origin='https://ai-song-remixer.com';
  const send=(path,{method='GET',cookie,body,at=origin}={})=>{
   const url=new URL(path,origin);
   return handleGoogleAuth(new Request(url,{method,headers:{...(method==='POST'?{Origin:at}:{}),...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}),env,url);
  };
  const issue=async (nonce,audience=env.GOOGLE_CLIENT_ID,emailVerified=true)=>new SignJWT({nonce,email_verified:emailVerified,email:'fixture@example.test',name:'Fixture'})
   .setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer('https://accounts.google.com').setAudience(audience).setSubject('synthetic-sub').setIssuedAt().setExpirationTime('5m').sign(privateKey);
  assert.equal((await send('/api/auth/me')).status,200);
  assert.deepEqual(await (await send('/api/auth/me')).json(),{signedIn:false});
  assert.equal((await send('/api/auth/google/challenge',{method:'POST',at:'https://other.example'})).status,403);
  const challenge=await send('/api/auth/google/challenge',{method:'POST'});
  const nonceCookie=challenge.headers.getSetCookie()[0].split(';')[0];
  const {nonce}=await challenge.json();
  const submit=(credential,cookie=nonceCookie)=>send('/api/auth/google/credential',{method:'POST',cookie,body:{credential}});
  assert.equal((await submit(await issue('invalid'))).status,400);
  assert.equal((await submit(await issue(nonce,'another-client'))).status,400);
  const credential=await issue(nonce);
  const [first,replay]=await Promise.all([submit(credential),submit(credential)]);
  assert.deepEqual([first.status,replay.status].sort(),[200,409]);
  const signed=first.ok?first:replay;
  const session=signed.headers.getSetCookie().find(line=>line.startsWith('__Host-site_session=')).split(';')[0];
  assert.deepEqual(await (await send('/api/auth/me',{cookie:session})).json(),{signedIn:true,user:{email:'fixture@example.test',name:'Fixture'},plan:'free',subscription:false});
  assert.equal((await send('/api/auth/logout',{method:'POST',cookie:session,at:'https://other.example'})).status,403);
  assert.equal((await send('/api/auth/logout',{method:'POST',cookie:session})).status,200);
  assert.deepEqual(await (await send('/api/auth/me',{cookie:session})).json(),{signedIn:false});
  const start=await send('/api/auth/google/start?billing=plus');
  assert.equal(start.status,302);
  const authorization=new URL(start.headers.get('Location'));
  const oauthCookie=start.headers.getSetCookie()[0].split(';')[0];
  const oauthNonce=authorization.searchParams.get('nonce');
  const callback=()=>send('/api/auth/google/callback?code=fixture-code&state='+authorization.searchParams.get('state'),{cookie:oauthCookie});
  exchange=async()=>{throw new Error('upstream timeout');};
  const unavailable=await callback();
  assert.equal(unavailable.status,502);
  assert.deepEqual(await unavailable.json(),{error:'google_code_exchange_unavailable'});
  exchange=async options=>{
    assert.equal(options.redirect,'manual');
    return new Response(null,{status:302,headers:{Location:'https://other.example'}});
  };
  assert.deepEqual(await (await callback()).json(),{error:'google_code_exchange_failed'});
  exchange=async()=>Response.json({});
  assert.deepEqual(await (await callback()).json(),{error:'google_token_response_invalid'});
  exchange=async()=>Response.json({id_token:await issue(oauthNonce,env.GOOGLE_CLIENT_ID,'false')});
  assert.deepEqual(await (await callback()).json(),{error:'google_identity_verification_failed',reason:'email_unverified'});
  exchange=async()=>Response.json({id_token:await issue('wrong-nonce',env.GOOGLE_CLIENT_ID,'true')});
  assert.deepEqual(await (await callback()).json(),{error:'google_identity_verification_failed',reason:'nonce_mismatch'});
  exchange=async ({body,redirect})=>{
    assert.equal(redirect,'manual');
    assert.equal(body.get('code'),'fixture-code');
    assert.equal(body.get('redirect_uri'),origin+'/api/auth/google/callback');
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.get('code_verifier')));
    assert.equal(Buffer.from(hash).toString('base64url'),authorization.searchParams.get('code_challenge'));
    return Response.json({id_token:await issue(oauthNonce,env.GOOGLE_CLIENT_ID,'true')});
  };
  const redirected=await callback();
  assert.equal(redirected.status,303);
  assert.equal(redirected.headers.get('Location'),'/pricing?resume_checkout=plus');
  const oauthSession=redirected.headers.getSetCookie().find(line=>line.startsWith('__Host-site_session=')).split(';')[0];
  assert.equal((await (await send('/api/auth/me',{cookie:oauthSession})).json()).signedIn,true);
  const stale=await send('/api/auth/google/callback?code=used&state=stale');
  assert.equal(stale.status,400);
  assert.match(stale.headers.get('Content-Type'),/text\/html/);
  assert.match(await stale.text(),/Continue with Google/);
  const recoveredCallback=await send('/api/auth/google/callback?code=used&state=stale',{cookie:oauthSession});
  assert.equal(recoveredCallback.status,303);
  assert.equal(recoveredCallback.headers.get('Location'),'/pricing?auth=recovered');
  assert.equal((await (await send('/api/auth/me',{cookie:oauthSession})).json()).signedIn,true);
  for (const tier of ['single','creator','plus-annual','studio','studio-annual']) {
    const attempt=crypto.randomUUID();
    const next=await send('/api/auth/google/start?billing='+tier+'&checkout_attempt='+attempt);
    const query=new URL(next.headers.get('Location')).searchParams;
    const cookie=next.headers.getSetCookie()[0].split(';')[0];
    exchange=async()=>Response.json({id_token:await issue(query.get('nonce'),env.GOOGLE_CLIENT_ID,'true')});
    const restored=await send('/api/auth/google/callback?code=test&state='+query.get('state'),{cookie});
    assert.equal(restored.status,303);
    assert.equal(restored.headers.get('Location'),'/pricing?resume_checkout='+tier+'&checkout_attempt='+attempt);
  }
  db.close();
});
