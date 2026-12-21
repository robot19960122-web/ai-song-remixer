import test from 'node:test';import assert from 'node:assert/strict';
import {exportRequirement} from '../lib/remix-export-policy.mjs';
test('only current premium modes gate MP3; active subscriptions unlock them',()=>{
 for(const style of ['nightcore','slowed-reverb']){assert.equal(exportRequirement('mp3',style,null),'mode');assert.equal(exportRequirement('mp3',style,{plan:'free',wavRemaining:1}),'mode');for(const plan of ['plus','studio'])assert.equal(exportRequirement('mp3',style,{plan}),null);}
 for(const style of [undefined,'classic','punch','warm','clear'])assert.equal(exportRequirement('mp3',style,null),null);
});
test('WAV requires a usable allowance and preserves legacy credits',()=>{
 assert.equal(exportRequirement('wav','nightcore',null),'wav');assert.equal(exportRequirement('wav','nightcore',{plan:'free',wavRemaining:1}),null);assert.equal(exportRequirement('wav','classic',{plan:'plus',wavRemaining:0}),'quota');assert.equal(exportRequirement('wav','nightcore',{plan:'studio',wavRemaining:5}),null);
});
