import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {readPendingDrafts,archivePendingDrafts,makePendingDraft}=require('../src/lib/pending-drafts.ts');
function storage(){const map=new Map();return {get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
test('tabs retain independent drafts and another user cannot see them',()=>{
 const s=storage();s.setItem('navegando-pending:u:tab1','first');s.setItem('navegando-pending:u:tab2','second');s.setItem('navegando-pending:other:tab1','private');s.setItem('navegando-pending:u','legacy');
 assert.equal(readPendingDrafts(s,'u').length,3);assert.equal(readPendingDrafts(s,'u','navegando-pending:u:tab1').length,2);
 s.removeItem('navegando-pending:u:tab1');assert.equal(s.getItem('navegando-pending:u:tab2'),'second');
});
test('reload archives originals rather than discarding them',()=>{
 const s=storage();s.setItem('navegando-pending:u:a','contents');archivePendingDrafts(s,readPendingDrafts(s,'u'));assert.equal(s.getItem('navegando-archived:u:a'),'contents');assert.equal(readPendingDrafts(s,'u').length,0);
});
test('quota failure during archival leaves original recoverable',()=>{
 const s=storage();s.setItem('navegando-pending:u:a','contents');s.setItem=()=>{throw new Error('quota');};assert.throws(()=>archivePendingDrafts(s,readPendingDrafts(s,'u')));assert.equal(s.getItem('navegando-pending:u:a'),'contents');
});

test('recovery payload retains changed evidence and request ID without copying unchanged history',()=>{
 const {emptyWorkspace}=require('../src/lib/workspace.ts');const base={member:{user_id:'u'},records:[{kind:'clients',id:'old',revision:1,data:{id:'old',nome:'Old',large:'x'.repeat(100000)}}]};
 const latest=emptyWorkspace();latest.clients.push(base.records[0].data);latest.pontos.push({id:'photo',foto_url:'data:image/jpeg;base64,evidence'});
 const batch={requestId:'stable-id',changes:[{kind:'pontos',id:'photo',expected:0,data:latest.pontos[0]}],sent:latest};
 const draft=makePendingDraft(base,latest,batch);assert.equal(draft.changes[0].data.foto_url,latest.pontos[0].foto_url);assert.equal(draft.request.requestId,'stable-id');assert(!JSON.stringify(draft).includes('xxxxx'));assert.equal(draft.request.sent,undefined);
});

test('clean sign-out must not create a draft that blocks the next login',()=>{
 const {emptyWorkspace}=require('../src/lib/workspace.ts');
 const base={member:{user_id:'u'},records:[]};
 assert.equal(makePendingDraft(base,emptyWorkspace(),null),null);
});
test('legacy empty v2 drafts do not demand recovery but remain stored',()=>{
 const s=storage(),key='navegando-pending:u:empty';
 const raw=JSON.stringify({version:2,userId:'u',changes:[],request:null});s.setItem(key,raw);
 assert.equal(readPendingDrafts(s,'u').length,0);assert.equal(s.getItem(key),raw);
});
test('uncertain requests, real evidence and unknown draft formats are never ignored',()=>{
 const s=storage();
 for(const [id,value]of [['request',{version:2,userId:'u',changes:[],request:{requestId:'same-request',changes:[]}}],['photo',{version:2,userId:'u',changes:[{kind:'pontos',data:{foto_url:'original-photo'}}],request:null}],['unknown',{version:1,data:[]}],['mismatch',{version:2,userId:'other',changes:[],request:null}]])s.setItem('navegando-pending:u:'+id,JSON.stringify(value));
 assert.equal(readPendingDrafts(s,'u').length,4);
});

const {resumableDraft}=require('../src/lib/pending-drafts.ts');
const baseForResume={member:{user_id:'u',employee_id:'owner',role:'dono'},records:[{kind:'employees',id:'owner',revision:1,data:{id:'owner',nome:'Owner'}},{kind:'clients',id:'c',revision:3,data:{id:'c',nome:'Central'}}]};
const draftChange={kind:'clients',id:'c',expected:3,data:{id:'c',nome:'Continued'}};
const rawDraft=(changes=[draftChange],request=null,userId='u')=>({key:'navegando-pending:u:slot',raw:JSON.stringify({version:2,userId,changes,request})});
test('compatible saved task resumes against its exact base without changing unrelated rows',()=>{const result=resumableDraft(baseForResume,[rawDraft()]);assert.equal(result.workspace.clients[0].nome,'Continued');assert.equal(result.workspace.employees[0].nome,'Owner');assert.equal(result.request,null);});
test('uncertain submission resumes with the same immutable request ID and changes',()=>{const request={requestId:'11111111-1111-4111-8111-111111111111',changes:[draftChange]};const result=resumableDraft(baseForResume,[rawDraft([draftChange],request)]);assert.equal(result.request.requestId,request.requestId);assert.deepEqual(result.request.changes,request.changes);assert.equal(result.request.sent.clients[0].nome,'Continued');});
test('stale, foreign, broken and attendance drafts cannot overwrite the current base',()=>{for(const draft of [rawDraft([{...draftChange,expected:2}]),rawDraft([draftChange],null,'other'),{key:'x',raw:'broken'},rawDraft([{kind:'pontos',id:'p',expected:0,data:{id:'p'}}])])assert.equal(resumableDraft(baseForResume,[draft]),null);});
test('a conflicting task does not stop another compatible task from resuming',()=>{const result=resumableDraft(baseForResume,[rawDraft([{...draftChange,expected:1}]),rawDraft()]);assert.equal(result.workspace.clients[0].nome,'Continued');});
test('restored task keeps edits made while the initial fetch was in flight',()=>{const {emptyWorkspace,mergeWorkspace}=require('../src/lib/workspace.ts');const before=emptyWorkspace(),during=emptyWorkspace();during.clients.push({id:'new',nome:'Typed while loading'});const restored=resumableDraft(baseForResume,[rawDraft()]);const merged=mergeWorkspace(before,during,restored.workspace);assert.equal(merged.clients.find(c=>c.id==='c').nome,'Continued');assert.equal(merged.clients.find(c=>c.id==='new').nome,'Typed while loading');});
