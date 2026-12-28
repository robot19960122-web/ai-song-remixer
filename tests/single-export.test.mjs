import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {singleRemaining,reserveSingle,settleSingle} from '../backend/single-export.mjs';
test('one-time credit reservations cannot overspend, expire safely, and respect ownership and revocation',async t=>{
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 for(const f of ['0002_google_auth.sql','0004_billing.sql','0010_single_exports.sql','0012_creator_credits.sql'])sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
 sql.exec("INSERT INTO google_users VALUES('user','a@example.test','A','2026-12-18');INSERT INTO remix_billing_accounts(google_sub,customer_id) VALUES('user','cus_a');INSERT INTO remix_export_credits(session_id,google_sub,payment_intent,revoked,created_at) VALUES('cs_one','user','pi_one',0,1)");
 const db={prepare(q){return{bind(...v){return{async first(){return sql.prepare(q).get(...v)},async run(){return{meta:{changes:sql.prepare(q).run(...v).changes}}}}}}}};
 assert.equal(await singleRemaining(db,'user'),1);
 const r=await Promise.all([reserveSingle(db,'user','one'),reserveSingle(db,'user','two')]);assert.equal(r.filter(Boolean).length,1);
 assert.equal(await settleSingle(db,'other','one',true),false);
 sql.exec("UPDATE remix_wav_exports SET expires_at=1 WHERE export_id='one'");assert.equal(await settleSingle(db,'user','one',true),false);
 assert.equal(await reserveSingle(db,'user','three'),true);assert.equal(await settleSingle(db,'user','three',false),true);
 assert.equal(await reserveSingle(db,'user','four'),true);assert.equal(await settleSingle(db,'user','four',true),true);
 assert.equal(await settleSingle(db,'user','four',true),true);assert.equal(await singleRemaining(db,'user'),0);assert.equal(await reserveSingle(db,'user','five'),false);
 sql.exec("INSERT INTO remix_export_credits(session_id,google_sub,payment_intent,revoked,created_at) VALUES('cs_two','user','pi_two',1,2)");assert.equal(await reserveSingle(db,'user','six'),false);
});

test('migration keeps old credits, settled uses, reservations, and revoked payments intact',async t=>{
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  const migrate=f=>sql.exec(readFileSync(new URL('../migrations/'+f,import.meta.url),'utf8'));
  for(const f of ['0002_google_auth.sql','0004_billing.sql','0010_single_exports.sql'])migrate(f);
  sql.exec(`
    INSERT INTO google_users VALUES ('user','fixture@example.test','User','2026-12-18');
    INSERT INTO remix_billing_accounts(google_sub,customer_id) VALUES ('user','cus');
    INSERT INTO remix_export_credits VALUES
      ('cs_ready','user','pi_ready',0,1),('cs_used','user','pi_used',0,2),
      ('cs_hold','user','pi_hold',0,3),('cs_revoked','user','pi_revoked',1,4);
    INSERT INTO remix_wav_exports VALUES
      ('done','user',0,1,'committed','cs_used'),
      ('open','user',0,unixepoch()+300,'reserved','cs_hold');
  `);
  migrate('0012_creator_credits.sql');
  const db={prepare(q){return{bind(...v){return{async first(){return sql.prepare(q).get(...v)},async run(){return sql.prepare(q).run(...v)}}}}}};
  assert.equal(await singleRemaining(db,'user'),1);
  assert.equal(await settleSingle(db,'user','open',true),true);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM remix_wav_exports WHERE format='wav' AND state='committed'").get().n,2);
  assert.equal(await reserveSingle(db,'user','cross','mp3'),true);
  assert.equal(await settleSingle(db,'user','cross',true,undefined,'mp3'),true);
  assert.equal(await singleRemaining(db,'user'),0);
});
