import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {getRemixAccess, parsePreset, quotaWindow, reserveWav, savePreset, settleWav, settleWavBatch} from '../backend/remix-entitlements.mjs';

test('WAV limits, reservation lifecycle, and saved presets use server-side allowances', async () => {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of ['0002_google_auth.sql','0004_billing.sql','0006_preset_volume.sql','0007_preset_styles.sql','0010_single_exports.sql','0012_creator_credits.sql']) {
    sqlite.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
  }
  const db = {
    prepare(sql) {
      return {bind(...params) {
        return {
          async first() { return sqlite.prepare(sql).get(...params); },
          async run() { return {meta:{changes:sqlite.prepare(sql).run(...params).changes}}; },
          results() { return {results:sqlite.prepare(sql).all(...params)}; },
        };
      }};
    },
    async batch(statements) { return statements.map(statement=>statement.results()); },
  };
  const now=Math.floor(Date.now()/1000);
  const initial=sqlite.prepare('INSERT INTO google_users VALUES (?, ?, ?, ?)');
  for (const user of ['owner','guest','studio']) initial.run(user,user+'@example.test',user,new Date().toISOString());
  const insert=sqlite.prepare(`INSERT INTO remix_billing_accounts
    (google_sub,customer_id,plan,cycle_anchor,paid_until,eligible) VALUES (?,?,?,?,?,1)`);
  insert.run('owner','cus_owner','plus',now-60,now+3600);
  insert.run('studio','cus_studio','studio',now-60,now+3600);

  assert.equal((await getRemixAccess(db,'guest')).plan,'free');
  assert.equal((await getRemixAccess(db,'studio')).wavRemaining,150);
  assert.equal((await getRemixAccess(db,'guest')).versionLimit,2);
  assert.equal((await getRemixAccess(db,'owner')).versionLimit,6);
  assert.equal((await getRemixAccess(db,'studio')).versionLimit,8);
  assert.equal((await getRemixAccess(db,'owner')).batchExport,false);
  assert.equal((await getRemixAccess(db,'studio')).batchExport,true);
  assert.equal(await settleWavBatch(db,'guest','batch',2,'reserve'),false);
  assert.equal(await settleWavBatch(db,'owner','batch',2,'reserve'),false);
  assert.equal(await settleWavBatch(db,'studio','batch',9,'reserve'),false);
  assert.equal(await settleWavBatch(db,'studio','batch',2,'commit'),false);
  assert.equal(await settleWavBatch(db,'studio','batch',2,'reserve'),true);
  assert.equal(await settleWavBatch(db,'studio','batch',2,'reserve'),true);
  assert.equal(await settleWavBatch(db,'owner','batch',2,'commit'),false);
  assert.equal((await getRemixAccess(db,'studio')).wavRemaining,148);
  assert.equal(await settleWavBatch(db,'studio','batch',2,'commit'),true);
  assert.equal(await settleWavBatch(db,'studio','batch',2,'commit'),true);
  assert.equal(await settleWavBatch(db,'studio','batch',2,'release'),true);
  assert.equal((await getRemixAccess(db,'studio')).wavRemaining,148);
  assert.equal(await settleWavBatch(db,'studio','release',3,'reserve'),true);
  assert.equal(await settleWavBatch(db,'studio','release',3,'release'),true);
  assert.equal(await settleWavBatch(db,'studio','release',3,'commit'),false);
  assert.equal((await getRemixAccess(db,'studio')).wavRemaining,148);
  assert.equal(await settleWavBatch(db,'studio','expired',2,'reserve'),true);
  sqlite.prepare("UPDATE remix_wav_exports SET expires_at = ? WHERE export_id = 'expired:2:0'").run(now-1);
  assert.equal(await settleWavBatch(db,'studio','expired',2,'commit'),false);
  assert.equal(sqlite.prepare("SELECT count(*) AS count FROM remix_wav_exports WHERE export_id GLOB 'expired:*' AND state='committed'").get().count,0);
  assert.equal(await settleWavBatch(db,'studio','expired',2,'release'),true);

  const studioSlots = await Promise.all(Array.from({length:147}, (_,index)=>reserveWav(db,'studio','studio'+index)));
  assert.equal(studioSlots.filter(Boolean).length,147);
  assert.equal(await settleWavBatch(db,'studio','over-quota',2,'reserve'),false);
  assert.equal((await getRemixAccess(db,'studio')).wavRemaining,1);

  assert.equal(await reserveWav(db,'guest','g0'),false);
  const reservations=await Promise.all(Array.from({length:55},(_, index)=>reserveWav(db,'owner','id'+index)));
  assert.equal(reservations.filter(Boolean).length,50);
  assert.equal(await settleWav(db,'guest','id0',true),false);
  assert.equal(await settleWav(db,'owner','id0',false),true);
  assert.equal(await reserveWav(db,'owner','new'),true);
  assert.equal(await settleWav(db,'owner','new',true),true);
  assert.equal(await settleWav(db,'owner','new',true),true);
  assert.equal(await settleWav(db,'owner','new',false),false);
  assert.equal((await getRemixAccess(db,'owner')).wavRemaining,0);

  const preset=parsePreset({name:' Gentle ',direction:'warm',tempo:94,dynamics:30});
  assert.equal(preset.name,'Gentle');
  assert.equal(preset.volume,100);
  assert.equal(parsePreset({...preset,volume:151}),null);
  assert.equal(parsePreset({...preset,reverb:101}),null);
  assert.equal(parsePreset({...preset,tempo:500}),null);
  assert.equal(await savePreset(db,'guest',preset),false);
  assert.equal(await savePreset(db,'owner',preset),true);
  for (let i=0;i<19;i++) assert.equal(await savePreset(db,'owner',{...preset,name:'preset'+i}),true);
  assert.equal(await savePreset(db,'owner',{...preset,name:'extra'}),false);
  assert.equal(await savePreset(db,'owner',{...preset,tempo:103,volume:75}),true);
  assert.equal((await getRemixAccess(db,'owner')).presets.find(p=>p.name==='Gentle').volume,75);
  assert.equal(parsePreset({...preset,bass:13}),null);
  assert.equal(parsePreset({...preset,keepPitch:'false'}),null);
  const style = {...preset, style:'slowed-reverb', reverb:62, bass:6, keepPitch:false};
  assert.equal(await savePreset(db,'owner',style),true);
  assert.deepEqual({...((await getRemixAccess(db,'owner')).presets.find(p=>p.name==='Gentle'))},style);

  sqlite.prepare("UPDATE remix_billing_accounts SET risk_hold=1 WHERE google_sub='owner'").run();
  assert.equal((await getRemixAccess(db,'owner')).plan,'free');
  assert.equal(await settleWav(db,'owner','id1',true),false);
  sqlite.close();
});

test('a January 31 monthly allowance resets on February’s last day and then March 31', () => {
  const ts = value => Date.parse(value)/1000;
  const anchor=ts('2026-01-31T18:00:00Z');
  assert.deepEqual(quotaWindow(anchor,ts('2026-02-27T10:00:00Z')), {start:anchor,resets:ts('2026-02-28T18:00:00Z')});
  assert.deepEqual(quotaWindow(anchor,ts('2026-03-05T12:00:00Z')), {start:ts('2026-02-28T18:00:00Z'),resets:ts('2026-03-31T18:00:00Z')});
});
