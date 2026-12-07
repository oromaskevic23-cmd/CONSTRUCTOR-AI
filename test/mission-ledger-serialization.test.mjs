import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createMissionLedger} from '../engineering/mission-ledger.mjs';

async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'constructor-ledger-'));
 const options={root,missionId:'enterprise-test',missionSha:'a'.repeat(64),requestedOutputTokens:100,model:'local-test'};
 const ledger=await createMissionLedger(options);
 t.after(async()=>{try{await ledger.close();}finally{await rm(root,{recursive:true,force:true});}});
 return {ledger,options};
}
const event=(code='TEST_EVENT')=>({event:'STARTED',outcome_code:code});
async function records(ledger){
 const rows=(await readFile(ledger.path,'utf8')).trim().split('\n').map(JSON.parse);
 let previous=null;
 for(const [i,{record_sha256,...body}] of rows.entries()){
  assert.equal(body.sequence,i+1);
  assert.equal(body.previous_sha256,previous);
  assert.equal(record_sha256,createHash('sha256').update(JSON.stringify(body)).digest('hex'));
  previous=record_sha256;
 }
 return rows;
}
test('parallel append maintains ordered and linked durable evidence',async t=>{
 const {ledger}=await fixture(t);
 const hashes=await Promise.all(Array.from({length:32},(_,i)=>ledger.append(event('EVENT_'+i))));
 await ledger.close();
 const rows=await records(ledger);
 assert.equal(rows.length,32);
 assert.deepEqual(rows.map(x=>x.record_sha256),hashes);
 assert.deepEqual(rows.map(x=>x.outcome_code),Array.from({length:32},(_,i)=>'EVENT_'+i));
});
test('close drains admitted writes and rejects later requests',async t=>{
 const {ledger}=await fixture(t);
 const work=ledger.append(event());
 const close=ledger.close();
 assert.equal(ledger.close(),close);
 await assert.rejects(ledger.append(event()),/LEDGER_CLOSED/);
 await Promise.all([work,close]);
 assert.equal((await records(ledger)).length,1);
});
test('invalid event does not poison queue or consume a sequence',async t=>{
 const {ledger}=await fixture(t);
 const one=ledger.append(event('FIRST'));
 const invalid=assert.rejects(ledger.append({event:'UNKNOWN',outcome_code:'INVALID'}),/LEDGER_EVENT_INVALID/);
 const two=ledger.append(event('SECOND'));
 await Promise.all([one,invalid,two]);
 await ledger.close();
 assert.deepEqual((await records(ledger)).map(x=>x.outcome_code),['FIRST','SECOND']);
});
test('queued event is snapshotted before caller mutation',async t=>{
 const {ledger}=await fixture(t);
 const input=event('ORIGINAL');
 const pending=ledger.append(input);
 input.outcome_code='MUTATED';
 await pending;
 await ledger.close();
 assert.equal((await records(ledger))[0].outcome_code,'ORIGINAL');
});
test('a second instance cannot overwrite an existing mission ledger',async t=>{
 const {ledger,options}=await fixture(t);
 await assert.rejects(createMissionLedger(options),{code:'EEXIST'});
 await ledger.append(event());
 await ledger.close();
 assert.equal((await records(ledger)).length,1);
});
