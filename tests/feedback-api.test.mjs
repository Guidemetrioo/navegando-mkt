import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import Module from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
let member,authFailure,rpcError,rpcCalls,queries,imageMode;
const image='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString('base64');
const input={id:'11111111-1111-4111-8111-111111111111',clientId:'client-real',description:'Erro',screenshot:{name:'print.png',dataUrl:image}};
class ApiError extends Error{constructor(status,message){super(message);this.status=status;}}
const headers={'Cache-Control':'private, no-store, max-age=0',Vary:'Cookie'};
const client={
 rpc:async(name,args)=>{rpcCalls.push({name,args});return {data:rpcError?null:input.id,error:rpcError};},
 from:()=>{queries++;const q={
  select:()=>q,order:()=>q,eq:()=>q,
  range:async()=>({data:[{id:input.id,description:'Erro'}],error:null}),
  maybeSingle:async()=>({data:imageMode?{screenshot_data_url:image}:null,error:null}),
 };return q;},
};
const original=Module._load;
Module._load=function(name,...rest){
 if(name==='@/lib/server/workspace-api')return {
  ApiError,privateHeaders:headers,
  requireMember:async()=>{if(authFailure)throw new ApiError(401,'Entre');return {supabase:client,snapshot:{member}};},
  checkOrigin:r=>{if(r.headers.get('origin')!==new URL(r.url).origin)throw new ApiError(403,'Origem invalida');},
  readJson:r=>r.json(),
  apiFailure:e=>Response.json({error:e.message},{status:e.status||500,headers}),
 };
 return original.call(this,name,...rest);
};
const route=require('../src/app/api/feedback/route.ts');
const screenshot=require('../src/app/api/feedback/[id]/screenshot/route.ts');
Module._load=original;
function reset(){member={employee_id:'usr-gi',role:'modelo'};authFailure=false;rpcError=null;rpcCalls=[];queries=0;imageMode=true;}
function request(body=input,origin='https://agency.test'){
 return new Request('https://agency.test/api/feedback',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
}
test('feedback and its screenshot are forbidden to all other managers and senders',async()=>{
 for(const id of ['usr-gi','usr-felipe','usr-alexandre']){
  reset();member={employee_id:id,role:'gerente'};
  assert.equal((await route.GET(new Request('https://agency.test/api/feedback'))).status,403);
  assert.equal((await screenshot.GET(new Request('https://agency.test'),{params:Promise.resolve({id:input.id})})).status,403);
  assert.equal(queries,0);
 }
});
test('reviewer receives no-store metadata and a protected image',async()=>{
 reset();member={employee_id:'usr-guilherme',role:'gerente'};
 const list=await route.GET(new Request('https://agency.test/api/feedback'));
 assert.equal(list.status,200);assert.match(list.headers.get('Cache-Control'),/no-store/);
 const img=await screenshot.GET(new Request('https://agency.test'),{params:Promise.resolve({id:input.id})});
 assert.equal(img.status,200);assert.equal(img.headers.get('Content-Type'),'image/png');
 assert.equal(img.headers.get('X-Content-Type-Options'),'nosniff');
 assert.equal((await img.arrayBuffer()).byteLength,12);
});
test('anonymous requests never access feedback, and cross-origin writes never call the database',async()=>{
 reset();authFailure=true;
 assert.equal((await route.POST(request())).status,401);
 assert.equal(queries,0);assert.equal(rpcCalls.length,0);
 reset();assert.equal((await route.POST(request(input,'https://evil.test'))).status,403);
 assert.equal(rpcCalls.length,0);
});
test('submission acknowledges only a confirmed RPC and never trusts a forged sender',async()=>{
 reset();
 assert.equal((await route.POST(request({...input,employee_id:'usr-guilherme',employee_name:'Guilherme'}))).status,200);
 assert.equal(rpcCalls.length,1);assert.equal(rpcCalls[0].args.employee_id,undefined);
 reset();rpcError={code:'08006'};
 const response=await route.POST(request());assert.equal(response.status,503);
 assert.equal((await response.json()).saved,undefined);
});
test('invalid screenshot contents cannot reach the feedback RPC',async()=>{
 reset();
 const r=await route.POST(request({...input,screenshot:{name:'fake.png',dataUrl:'data:image/png;base64,'+Buffer.from('<html>not image</html>').toString('base64')}}));
 assert.equal(r.status,400);assert.equal(rpcCalls.length,0);
});
