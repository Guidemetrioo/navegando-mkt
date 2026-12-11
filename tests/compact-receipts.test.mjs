import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {compactWorkspaceReceipts,receiptSource,receiptIsImage}=require('../src/lib/reimbursement-receipt.ts');
const {diffWorkspace,workspaceFrom}=require('../src/lib/workspace.ts');
const {createStreetLookup}=require('../src/lib/street-lookup.ts');
test('compact receipts cut transfer size without mutating originals or producing false edits',()=>{
 const proof='data:image/jpeg;base64,'+'a'.repeat(1000000);
 const s={member:{user_id:'user',employee_id:'staff',role:'gerente'},records:[{kind:'despesas',id:'receipt',revision:1,data:{id:'receipt',comprovante_arquivo:proof}}]};
 const compact=compactWorkspaceReceipts(s);
 assert.equal(s.records[0].data.comprovante_arquivo,proof);
 assert.ok(JSON.stringify(compact).length<JSON.stringify(s).length/1000);
 assert.deepEqual(diffWorkspace(compact,workspaceFrom(compact)),[]);
 assert.equal(receiptSource(compact.records[0].data),'/api/reembolsos/receipt/receipt');
 assert.equal(receiptIsImage(compact.records[0].data),true);
});
test('historical street requests are deduplicated and restricted to two at a time',async()=>{
 let active=0,max=0,count=0;const releases=[];
 const lookup=createStreetLookup(async()=>{count++;active++;max=Math.max(max,active);await new Promise(resolve=>releases.push(resolve));active--;return Response.json({street:'Rua de teste'});});
 const requests=Array.from({length:12},(_,i)=>lookup(-23.5+i/1000,-46.6));
 const same=lookup(-23.5,-46.6);
 assert.equal(count,2);
 while(releases.length){releases.shift()();await new Promise(resolve=>setImmediate(resolve));}
 await Promise.all([...requests,same]);assert.equal(max,2);assert.equal(count,12);
 await lookup(-23.5,-46.6);assert.equal(count,12);
});
test('missing geocoding configuration stops the remaining page-wide request burst',async()=>{
 let calls=0;const lookup=createStreetLookup(async()=>{calls++;return Response.json({geocoding:'not_configured'});});
 await Promise.all(Array.from({length:40},(_,i)=>lookup(-23.5+i/1000,-46.6)));
 assert.ok(calls<=2);
});
test('compact SQL inherits current membership and receipt ownership without changing stored evidence',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text unique);alter table storage.objects enable row level security;create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
 const directory=new URL('../supabase/migrations/',import.meta.url);
 for(const file of (await readdir(directory)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(file,directory),'utf8'));
 const user=randomUUID(),other=randomUUID();
 for(const [id,employee] of [[user,'usr-mi'],[other,'usr-carol']]){await db.query('insert into auth.users(id) values($1)',[id]);await db.query('update public.agency_members set user_id=$1 where employee_id=$2',[id,employee]);}
 const proof='data:application/pdf;base64,aGVsbG8=';
 await db.query("insert into public.agency_records(kind,id,data) values('despesas','receipt',$1)",[JSON.stringify({id:'receipt',employee_id:'usr-mi',comprovante_arquivo:proof})]);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);await db.exec('set role authenticated');
 const compact=(await db.query('select public.agency_snapshot_compact() as value')).rows[0].value;
 assert.equal(compact.records.find(r=>r.id==='receipt').data.comprovante_arquivo,'private:reembolso-evidencias/receipt/application/pdf');
 assert.equal((await db.query("select public.agency_reimbursement_receipt('receipt') as value")).rows[0].value.comprovante_arquivo,proof);
 await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[other]);await db.exec('set role authenticated');
 assert.equal((await db.query("select public.agency_reimbursement_receipt('receipt') as value")).rows[0].value,null);
 await db.exec('reset role');await db.query('update public.agency_members set active=false where user_id=$1',[other]);await db.exec('set role authenticated');
 await assert.rejects(db.query('select public.agency_snapshot_compact()'),/vinculada/);
 await db.exec('reset role');assert.equal((await db.query("select data->>'comprovante_arquivo' as value from public.agency_records where id='receipt'")).rows[0].value,proof);
 }finally{await db.close();}
});
