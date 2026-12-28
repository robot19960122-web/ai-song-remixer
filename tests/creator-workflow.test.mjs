import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptSetup, initialDrafts, outputName, targetClip} from '../lib/creator-workflow.ts';

test('each tool loads its own edit and an independent comparison slot', () => {
  const tools = [
    ['nightcore-maker', 'nightcore', 127, false, 0, 0],
    ['slowed-reverb', 'slowed-reverb', 82, true, 0, 62],
    ['sped-up-song-maker', 'classic', 115, true, 0, 0],
    ['audio-speed-changer', 'classic', 100, true, 0, 0],
    ['bass-booster', 'classic', 100, true, 6, 0],
    ['song-clip-maker', 'classic', 100, true, 0, 0],
  ];
  for (const [slug, ...expected] of tools) {
    const {a,b} = initialDrafts(slug);
    assert.notEqual(a, b);
    const s = a.settings;
    assert.deepEqual([s.style ?? 'classic', s.tempo, s.keepPitch ?? s.style !== 'nightcore', s.bass ?? 0, s.reverb ?? 0], expected);
    assert.equal(b.settings.tempo, 100);
  }
});

test('clip targets use the current rate and retain the start and fades', () => {
  const previous = {start:4, end:6, fadeIn:.25, fadeOut:.5};
  for (const tempo of [50,82,100,115,127,200]) {
    for (const seconds of [1.5,15,30,60]) {
      const clip = targetClip(130,tempo,seconds,previous);
      assert.deepEqual(clip,{...previous,end:4+seconds*tempo/100});
      assert.ok(Math.abs((clip.end - clip.start)*100/tempo - seconds)<1e-6);
    }
    assert.equal(targetClip(6,tempo,30,previous).end,6);
  }
});

test('a template fitted to a shorter recording never writes past EOF', () => {
  const setup = {variant:'a',drafts:initialDrafts(),scope:'clip',clip:{start:8,end:12,fadeIn:0,fadeOut:1}};
  assert.equal(adaptSetup(setup,15),setup);
  assert.deepEqual(adaptSetup(setup,10).clip,{...setup.clip,start:6,end:10});
  assert.deepEqual(adaptSetup(setup,2).clip,{...setup.clip,start:0,end:2});
  assert.equal(setup.clip.end,12);
});

test('batch names contain the chosen mode and cannot introduce ZIP paths', () => {
  assert.equal(outputName('Voice',127,initialDrafts('nightcore-maker').a.settings),'Voice-nightcore-127pct');
  assert.doesNotMatch(outputName('../../draft\\test',100,initialDrafts().a.settings),/[\\/]/);
});

import {trialClip,trialAvailable,claimTrial,spendCredit} from '../lib/export-access.ts';

test('trial bounds are relative to the selected start and final playback speed',()=>{
  assert.equal(trialClip(70,127).end,25.4);
  assert.equal(trialClip(30,82,{start:6,end:29,fadeIn:1,fadeOut:2}).end,22.4);
  assert.equal(trialClip(9,82).end,9);
  assert.equal(trialClip(90,110,{start:1,end:2,fadeIn:0,fadeOut:0}).end,2);
});

test('a browser claim is consumed once and unavailable storage fails closed',()=>{
  const data=new Map();
  global.window={localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}};
  global.localStorage=window.localStorage;
  try{
    assert.equal(trialAvailable(),true);assert.equal(claimTrial(),true);
    assert.equal(claimTrial(),false);
    window.localStorage.getItem=()=>{throw Error('blocked')};
    assert.equal(trialAvailable(),false);
  }finally{delete global.window;delete global.localStorage}
});

test('a lost credit confirmation retries the same export id',async t=>{
  const refs=[];
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    refs.push([url,JSON.parse(init.body).exportId]);
    if(refs.length===1)throw Error('transport');
    return Response.json({ok:true});
  });
  assert.equal(await spendCredit('test-ref','commit'),true);
  assert.deepEqual(refs,[['/api/pay/credit/commit','test-ref'],['/api/pay/credit/commit','test-ref']]);
});
