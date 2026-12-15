import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {pontoSyncAllowsSubmission,pontoSubmissionBlock,independentAttendanceStatus}=require('../src/lib/ponto-submission.ts');
const ready={hasPhoto:true,dayCompleted:false,status:'saved'};
test('captured exit can enter the serialized sync queue while another write is pending',()=>{
 assert.equal(pontoSyncAllowsSubmission('pending'),true);
 assert.equal(pontoSubmissionBlock({...ready,status:'pending'}),null);
 assert.equal(pontoSubmissionBlock(ready),null);
});
test('confirmation still requires a captured photo',()=>{
 for(const status of ['saved','pending'])assert.match(pontoSubmissionBlock({...ready,hasPhoto:false,status}),/foto/i);
});
test('failed sync cannot masquerade as a confirmed exit',()=>{
 for(const status of ['error','conflict','recovery','loading','signed-out','setup']){
  assert.equal(pontoSyncAllowsSubmission(status),false);
  assert.ok(pontoSubmissionBlock({...ready,status}));
 }
});
test('an optimistic local exit is explained as awaiting confirmation and cannot be repeated',()=>{
 assert.match(pontoSubmissionBlock({...ready,dayCompleted:true,status:'pending'}),/ainda precisa de confirmação/);
 assert.match(pontoSubmissionBlock({...ready,dayCompleted:true,status:'saved'}),/quatro tipos de ponto/);
});

test('workspace loading and recovery never block the independent attendance endpoint',()=>{
 for(const status of ['saved','pending','error','conflict','recovery','loading'])assert.equal(independentAttendanceStatus(status),'saved');
 for(const status of ['signed-out','setup'])assert.equal(independentAttendanceStatus(status),status);
});
