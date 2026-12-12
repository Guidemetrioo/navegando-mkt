import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {createSyncRetry,isTransientSyncStatus}=require('../src/lib/sync-retry.ts');
function harness(){let id=0;const timers=new Map(),delays=[];const retry=createSyncRetry((callback,delay)=>{delays.push(delay);timers.set(++id,callback);return id;},timer=>timers.delete(timer));return {retry,delays,timers,fire(){const [key,callback]=timers.entries().next().value;timers.delete(key);callback();}};}
test('network recovery is bounded and keeps the exact original request and evidence',()=>{
 const h=harness();const request={requestId:'original-operation',changes:[{kind:'pontos',data:{foto_url:'original-photo'}}]};const sent=[];
 const attempt=()=>{sent.push(request);h.retry.schedule(request.requestId,attempt);};attempt();h.fire();h.fire();h.fire();
 assert.deepEqual(h.delays,[2000,5000,10000]);assert.equal(sent.length,4);assert(sent.every(row=>row===request));assert.equal(h.timers.size,0);assert.equal(request.changes[0].data.foto_url,'original-photo');
});
test('focus or online events do not create parallel retries',()=>{const h=harness();assert(h.retry.schedule('operation',()=>{}));assert.equal(h.retry.schedule('operation',()=>{}),false);assert.equal(h.timers.size,1);});
test('logout or successful confirmation cancels the queued retry',()=>{const h=harness();let count=0;h.retry.schedule('old-user',()=>count++);h.retry.clear();assert.equal(h.timers.size,0);assert.equal(count,0);assert(h.retry.schedule('new-user',()=>count++));assert.deepEqual(h.delays,[2000,2000]);});
test('manual attempts preserve or reset the retry budget explicitly',()=>{const h=harness();h.retry.schedule('operation',()=>{});h.retry.clear(false);h.retry.schedule('operation',()=>{});assert.deepEqual(h.delays,[2000,5000]);h.retry.clear();h.retry.schedule('operation',()=>{});assert.equal(h.delays.at(-1),2000);});
test('validation errors, conflicts, expired sessions and denied permissions are never retried automatically',()=>{for(const code of [400,401,403,404,409,413,422])assert.equal(isTransientSyncStatus(code),false);for(const code of [408,429,500,502,503,504])assert.equal(isTransientSyncStatus(code),true);});

test('unmount cancels timers and late network failures cannot start a retry',()=>{const h=harness();h.retry.schedule('old',()=>{});h.retry.stop();assert.equal(h.timers.size,0);assert.equal(h.retry.schedule('late-response',()=>{}),false);h.retry.start();assert(h.retry.schedule('new-mount',()=>{}));});
