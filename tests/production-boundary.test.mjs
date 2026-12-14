import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url); require('./load-ts.cjs');
const Module=require('node:module');
let version=2, authError=null, user={id:'user-real'}, snapshotError=null, commitError=null;
let calls=[],uploads=0;
const defaultSnapshot={member:{user_id:'user-real',employee_id:'staff-real',role:'gerente'},records:[]};
let snapshot=defaultSnapshot;
let attachmentData=null;
const client={auth:{getUser:async()=>({data:{user},error:authError})},rpc:async(name,args)=>{
  calls.push({name,args});
  if(name==='agency_workspace_change_token') return {data:versionToken,error:tokenError};
  if(name==='agency_workspace_version') return {data:version};
  if(name==='agency_snapshot' || name==='agency_snapshot_compact') return {data:snapshot,error:snapshotError};
  if(name==='agency_reimbursement_receipt') return {data:attachmentData};
  if(name==='agency_request_result') return {data:null};
  return {data:commitError?null:snapshot,error:commitError};
},storage:{from:()=>({upload:async()=>{uploads++;return {};}})}};
let versionToken=null,tokenError=null;
const original=Module._load;
Module._load=function(name,...rest){
  if(name==='@/lib/supabase/server') return {createClient:async()=>client};
  if(name==='@/lib/app-mode') return {IS_DEMO:false,HAS_CLOUD_CONFIG:true};
  if(name==='next/navigation') return {unstable_rethrow:()=>{}};
  if(name==='@/lib/server/geocoding') return {reverseStreet:async()=>null};
  if(name==='next/headers') return {cookies:async()=>({delete:()=>{}})};
  return original.call(this,name,...rest);
};
const {requireMember,requireActiveIdentity}=require('../src/lib/server/workspace-api.ts');
const workspace=require('../src/app/api/workspace/route.ts');
const attendance=require('../src/app/api/ponto/submit/route.ts');
const legacy=require('../src/app/api/auth/team-session/route.ts');
Module._load=original;
function reset(){version=2;authError=null;user={id:'user-real'};snapshotError=null;commitError=null;snapshot=defaultSnapshot;calls=[];uploads=0;}
function request(changes,origin='https://agency.test'){return new Request('https://agency.test/api/workspace',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({requestId:'11111111-1111-4111-8111-111111111111',changes})});}
const clientChange={kind:'clients',id:'c-real',expected:0,data:{id:'c-real',nome:'Real'}};
test('production requires Supabase identity even if an old team cookie exists',async()=>{reset();user=null;await assert.rejects(requireMember(),e=>e.status===401);assert.equal(calls.length,0);});
test('an unlinked authenticated user receives 403, never a mock workspace',async()=>{reset();snapshotError={code:'42501'};await assert.rejects(requireMember(),e=>e.status===403);});
test('database outage never becomes a successful in-memory write',async()=>{reset();snapshotError={code:'08006'};const response=await workspace.POST(request([clientChange]));assert.equal(response.status,503);assert(!calls.some(c=>c.name.startsWith('agency_commit')));});
test('v2 rejects whole mixed batch containing bank hours instead of silently dropping it',async()=>{reset();const r=await workspace.POST(request([clientChange,{kind:'banco_horas',id:'b-real',expected:0,data:{id:'b-real',employee_id:'staff-real',data:'2026-11-13',tipo:'acrescimo_horas',minutos:30,motivo:'Ajuste conferido'}}]));assert.equal(r.status,503);assert.equal(uploads,0);assert(!calls.some(c=>c.name.startsWith('agency_commit')));});
test('v2 continues to persist supported records in the real database',async()=>{reset();const r=await workspace.POST(request([clientChange]));assert.equal(r.status,200);assert(calls.some(c=>c.name==='agency_commit'&&c.args.p_changes[0].id==='c-real'));});
test('v3 checks original request and commits through the fingerprint-protected RPC',async()=>{reset();version=3;const r=await workspace.POST(request([clientChange]));assert.equal(r.status,200);const checked=calls.find(c=>c.name==='agency_commit_checked');assert.match(checked.args.p_input_hash,/^[a-f0-9]{64}$/);assert(calls.some(c=>c.name==='agency_request_result'));});
test('failed database commit is never acknowledged as saved',async()=>{reset();commitError={code:'08006'};assert.equal((await workspace.POST(request([clientChange]))).status,503);});
test('cross-origin writes are rejected before database access',async()=>{reset();assert.equal((await workspace.POST(request([clientChange],'https://other.test'))).status,403);assert.equal(calls.length,0);});
test('legacy predictable-password endpoint cannot create a session',async()=>{reset();const r=await legacy.POST();assert.equal(r.status,410);assert.equal(r.headers.get('set-cookie'),null);});
test('GET /api/workspace scopes filmmakers and models to their own employee and event records',async()=>{
  reset();
  snapshot={
    member:{user_id:'user-real',employee_id:'emp-model',role:'modelo'},
    records:[
      {kind:'employees',id:'emp-model',revision:1,data:{id:'emp-model',nome:'Isa',funcao:'modelo'}},
      {kind:'employees',id:'emp-other',revision:1,data:{id:'emp-other',nome:'Victor',funcao:'filmmaker'}},
      {kind:'events',id:'ev-own',revision:1,data:{id:'ev-own',assigned_employee_ids:['emp-model','emp-other']}},
      {kind:'events',id:'ev-other',revision:1,data:{id:'ev-other',assigned_employee_ids:['emp-other']}},
    ],
  };
  const r=await workspace.GET();
  assert.equal(r.status,200);
  const body=await r.json();
  const evOwn=body.records.find(x=>x.kind==='events'&&x.id==='ev-own');
  const evOther=body.records.find(x=>x.kind==='events'&&x.id==='ev-other');
  assert.deepEqual(evOwn.data.assigned_employee_ids,['emp-model','emp-other']);
  assert.deepEqual(evOther.data.assigned_employee_ids,[]);
});


test('unchanged authenticated workspace returns 304 without downloading a full database snapshot',async()=>{
 reset();versionToken='a'.repeat(32);
 try {
  const response=await workspace.GET(new Request('https://agency.test/api/workspace',{headers:{'If-None-Match':'"'+versionToken+'"'}}));
  assert.equal(response.status,304);
  assert.equal(await response.text(),'');
  assert(!calls.some(c=>c.name==='agency_snapshot'));
  assert.match(response.headers.get('Cache-Control'),/no-store/);
 } finally {versionToken=null;}
});
test('changed workspace returns complete data with a new ETag',async()=>{
 reset();versionToken='b'.repeat(32);
 try {
  const response=await workspace.GET(new Request('https://agency.test/api/workspace',{headers:{'If-None-Match':'"old"'}}));
  assert.equal(response.status,200);
  assert.equal(response.headers.get('ETag'),'"'+versionToken+'"');
  assert(calls.some(c=>c.name==='agency_snapshot_compact'));
  assert(!calls.some(c=>c.name==='agency_snapshot'));
 } finally {versionToken=null;}
});


test('protected receipt references round-trip without removing the original attachment',async()=>{
 reset();version=3;
 const proof='data:image/png;base64,aGVsbG8=';
 const receipt={id:'receipt-1',employee_id:'staff-real',valor:16,descricao:'Transporte',status:'pendente',comprovante_arquivo:proof};
 snapshot={...defaultSnapshot,records:[{kind:'despesas',id:receipt.id,revision:1,data:receipt}]};
 const change={kind:'despesas',id:receipt.id,expected:1,data:{...receipt,descricao:'Descrição corrigida',comprovante_arquivo:'private:reembolso-evidencias/receipt-1/image/png'}};
 const response=await workspace.POST(request([change]));
 assert.equal(response.status,200);
 const sent=calls.find(c=>c.name==='agency_commit_checked').args.p_changes[0];
 assert.equal(sent.data.comprovante_arquivo,proof);
 const body=await response.json();assert.equal(body.records[0].data.comprovante_arquivo,'private:reembolso-evidencias/receipt-1/image/png');
});

test('receipt references cannot import another record or create a new reimbursement without a real file',async()=>{
 for(const expected of [0,1]){
  reset();version=3;
  const response=await workspace.POST(request([{kind:'despesas',id:'receipt-1',expected,data:{id:'receipt-1',employee_id:'staff-real',valor:16,descricao:'Teste',status:'pendente',comprovante_arquivo:'private:reembolso-evidencias/other-receipt/image/png'}}]));
  assert.equal(response.status,400);assert(!calls.some(c=>c.name==='agency_commit_checked'));
 }
});


test('lightweight identity still rejects inactive membership and outages before protected operations',async()=>{
 reset();
 try{
  tokenError={code:'42501'};await assert.rejects(requireActiveIdentity(),error=>error.status===403);
  tokenError={code:'08006'};await assert.rejects(requireActiveIdentity(),error=>error.status===503);
  tokenError=null;await requireActiveIdentity();
  assert(!calls.some(call=>['agency_snapshot','agency_snapshot_compact'].includes(call.name)));
 }finally{tokenError=null;}
});


test('compact baseline fetches only the referenced attachment before updating reimbursement metadata',async()=>{
 reset();version=3;
 const proof='data:image/png;base64,aGVsbG8=';
 const receipt={id:'receipt-small',employee_id:'staff-real',valor:16,descricao:'Transporte',status:'pendente',comprovante_arquivo:'private:reembolso-evidencias/receipt-small/image/png'};
 snapshot={...defaultSnapshot,records:[{kind:'despesas',id:receipt.id,revision:1,data:receipt}]};
 attachmentData={...receipt,comprovante_arquivo:proof};
 const response=await workspace.POST(request([{kind:'despesas',id:receipt.id,expected:1,data:{...receipt,descricao:'Atualizado'}}]));
 assert.equal(response.status,200);
 assert(calls.some(call=>call.name==='agency_snapshot_compact'));
 assert(calls.some(call=>call.name==='agency_reimbursement_receipt'));
 assert(!calls.some(call=>call.name==='agency_snapshot'));
 assert.equal(calls.find(call=>call.name==='agency_commit_checked').args.p_changes[0].data.comprovante_arquivo,proof);
 attachmentData=null;
});

test('dedicated attendance endpoint rejects unrelated mutations before any upload or commit',async()=>{reset();version=3;const response=await attendance.POST(request([clientChange]));assert.equal(response.status,400);assert.equal(uploads,0);assert(!calls.some(c=>c.name.startsWith('agency_commit')));});
test('dedicated attendance endpoint still requires an authenticated member',async()=>{reset();user=null;const response=await attendance.POST(request([]));assert.equal(response.status,401);assert.equal(uploads,0);});

test('a workspace snapshot failure does not block the dedicated attendance preflight',async()=>{reset();version=3;snapshotError={code:'08006'};const response=await attendance.POST(request([clientChange]));assert.equal(response.status,400);assert(!calls.some(c=>c.name==='agency_snapshot'||c.name==='agency_snapshot_compact'));});
