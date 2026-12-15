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
  if(name.startsWith('agency_editing_'))return {data:commitError?null:{saved:true,rows:[]},error:commitError};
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
const editing=require('../src/app/api/editing/route.ts');Module._load=original;
function req(origin='https://agency.test'){return new Request('https://agency.test/api/editing',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({month:'2026-12',requestId:'11111111-1111-4111-8111-111111111111',changes:[{}]})});}
test('editing uses dedicated RPC without loading a global snapshot',async()=>{calls=[];const r=await editing.GET(new Request('https://agency.test/api/editing?month=2026-12'));assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.deepEqual(calls.map(c=>c.name),['agency_editing_board']);assert.equal(calls[0].args.p_month,'2026-12-01');});
test('editing requires authenticated identity and database permission',async()=>{user=null;assert.equal((await editing.GET(new Request('https://agency.test/api/editing?month=2026-12'))).status,401);user={id:'user-real'};commitError={code:'42501'};assert.equal((await editing.POST(req())).status,403);commitError=null;});
test('editing write checks origin and preserves optimistic conflict',async()=>{assert.equal((await editing.POST(req('https://evil.test'))).status,403);commitError={code:'40001'};assert.equal((await editing.POST(req())).status,409);commitError=null;assert.equal((await editing.POST(req())).status,200);});
test('editing rejects invalid month and unavailable migration',async()=>{assert.equal((await editing.GET(new Request('https://agency.test/api/editing?month=2026-13'))).status,400);commitError={code:'PGRST202'};assert.equal((await editing.POST(req())).status,503);commitError=null;});
