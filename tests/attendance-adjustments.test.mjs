import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

test('attendance corrections are individually authorized, versioned, audited and retry-safe',async t=>{
 const db=new PGlite();
 try {
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,public to authenticated,anon;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text unique);
 alter table storage.objects enable row level security;
 create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
 grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
 const directory=new URL('../supabase/migrations/',import.meta.url);
 for(const file of (await readdir(directory)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(file,directory),'utf8'));

 const actors={};
 for (const id of ['usr-alexandre','usr-felipe','usr-vitinho','usr-carol','usr-mi']) {
  actors[id]=randomUUID();await db.query('insert into auth.users(id) values($1)',[actors[id]]);
  const binding=await db.query('update public.agency_members set user_id=$1 where employee_id=$2 returning employee_id',[actors[id],id]);assert.equal(binding.rows.length,1);
 }
 const original={id:'correction-fixture',employee_id:'usr-mi',client_id:null,tipo:'saida',data_hora:'2026-12-08T21:00:00Z',created_at:'2026-12-08T21:00:00Z',foto_url:'private:ponto-evidencias/original/proof.jpg',latitude:-23.55,longitude:-46.63,precisao_metros:8};
 await db.query("insert into public.agency_records(kind,id,data) values('pontos',$1,$2)",[original.id,JSON.stringify(original)]);
 async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actors[id]]);await db.exec('set role authenticated');}
 const request=randomUUID();
 const adjust=(expected=1,time='2026-12-08T22:00:00Z',reason='Correction requested by the employee',requestId=request,type='saida')=>db.query('select public.agency_adjust_ponto($1,$2,$3,$4,$5,$6) as result',[original.id,expected,time,type,reason,requestId]);
 await t.test('other owners, managers, staff and the point owner cannot read or correct points',async()=>{
  for(const id of ['usr-felipe','usr-vitinho','usr-carol','usr-mi']){
   await as(id);assert.equal((await db.query('select public.agency_can_adjust_ponto() as allowed')).rows[0].allowed,false);
   await assert.rejects(adjust(),/restrito/);await assert.rejects(db.query('select public.agency_ponto_for_adjustment($1)',[original.id]),/restrito/);
   await assert.rejects(db.query("update public.agency_members set employee=employee||'{\"attendance_adjustment_access\":\"rh\"}'::jsonb where employee_id=$1",[id]),/permission denied/);
  }
 });
 await t.test('Alexandre must provide a reason and the current revision',async()=>{
  await as('usr-alexandre');await assert.rejects(adjust(1,undefined,' '),/motivo/);
  await assert.rejects(adjust(9),/versao atual/);
 });
 await t.test('Alexandre corrects time while preserving identity, GPS and photo',async()=>{
  await as('usr-alexandre');assert.equal((await adjust()).rows[0].result.saved,true);
  await db.exec('reset role');const row=(await db.query("select * from public.agency_records where kind='pontos' and id=$1",[original.id])).rows[0];
  assert.equal(row.revision,2);assert.equal(Date.parse(row.data.data_hora),Date.parse('2026-12-08T22:00:00Z'));
  for(const key of ['employee_id','client_id','created_at','foto_url','latitude','longitude','precisao_metros'])assert.equal(row.data[key],original[key]);
  assert.equal(row.data.ajustes.length,1);assert.equal(row.data.ajustes[0].autor_id,'usr-alexandre');assert.equal(row.data.ajustes[0].antes.data_hora,original.data_hora);
  const audit=(await db.query('select * from public.agency_audit where record_id=$1',[original.id])).rows;assert.equal(audit.length,1);assert.deepEqual(audit[0].before_data,original);
 });
 await t.test('retry acknowledges the same correction without a second edit; changed payload is rejected',async()=>{
  await as('usr-alexandre');assert.equal((await adjust()).rows[0].result.already_applied,true);
  await assert.rejects(adjust(1,'2026-12-08T23:00:00Z'),/reutilizado/);
  await db.exec('reset role');assert.equal((await db.query('select count(*)::int as total from public.agency_audit where record_id=$1',[original.id])).rows[0].total,1);
 });
 await t.test('a specifically designated RH account can adjust, and only one RH account can be active',async()=>{
  await db.exec('reset role');await db.query("update public.agency_members set employee=employee||'{\"attendance_adjustment_access\":\"rh\"}'::jsonb where employee_id='usr-carol'");
  await assert.rejects(db.query("update public.agency_members set employee=employee||'{\"attendance_adjustment_access\":\"rh\"}'::jsonb where employee_id='usr-vitinho'"),/duplicate key/);
  await as('usr-carol');assert.equal((await db.query('select public.agency_can_adjust_ponto() as allowed')).rows[0].allowed,true);
  assert.equal((await adjust(2,'2026-12-08T22:30:00Z','Authorized RH correction',randomUUID())).rows[0].result.saved,true);
  await db.exec('reset role');await db.query("update public.agency_members set active=false where employee_id='usr-carol'");
  await as('usr-carol');await assert.rejects(adjust(3,'2026-12-08T23:00:00Z','Inactive account',randomUUID()),/restrito/);
 });
 }finally{await db.close();}
});
