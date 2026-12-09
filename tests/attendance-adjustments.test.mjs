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
 for (const id of ['usr-alexandre','usr-felipe','usr-vitinho','usr-carol','usr-mi','usr-larissa']) {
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
 await t.test('only Larissa and Alexandre edit even when another member has the legacy RH flag',async()=>{
  await db.exec('reset role');await db.query("update public.agency_members set employee=employee||'{\"attendance_adjustment_access\":\"rh\"}'::jsonb where employee_id='usr-carol'");
  await as('usr-carol');assert.equal((await db.query('select public.agency_can_adjust_ponto() as allowed')).rows[0].allowed,false);
  await assert.rejects(adjust(2,'2026-12-08T22:30:00Z','Unauthorized RH',randomUUID()),/restrito/);
  await as('usr-larissa');assert.equal((await db.query('select public.agency_can_adjust_ponto() as allowed')).rows[0].allowed,true);
  assert.equal((await adjust(2,'2026-12-08T22:30:00Z','Correção pela Larissa',randomUUID())).rows[0].result.saved,true);
 });
 await t.test('manual missing punches are audited, retry-safe and never invent evidence',async()=>{
  await as('usr-larissa');const req=randomUUID();
  const create=(requestId=req,type='entrada',when='2026-12-08T12:00:00Z',reason='Funcionária não conseguiu registrar a entrada')=>db.query('select public.agency_create_manual_ponto($1,$2,$3,$4,$5,$6) as result',['usr-mi',null,when,type,reason,requestId]);
  await assert.rejects(create(req,'entrada',undefined,' '),/motivo/);
  const saved=(await create()).rows[0].result;assert(saved.saved);
  assert.equal((await create()).rows[0].result.already_applied,true);
  await assert.rejects(create(randomUUID()),/Ja existe/);
  await assert.rejects(create(randomUUID(),'almoco','2026-12-08T11:00:00Z'),/ordem/);
  await db.exec('reset role');const manual=(await db.query("select data from public.agency_records where kind='pontos' and id=$1",[saved.id])).rows[0].data;
  assert.equal(manual.origem,'ajuste_manual');assert.equal(manual.foto_url,'');assert.equal(manual.latitude,undefined);assert.equal(manual.ajustes[0].antes,null);assert.equal(manual.ajustes[0].autor_id,'usr-larissa');
  assert.equal((await db.query('select count(*)::int as n from public.agency_audit where record_id=$1',[saved.id])).rows[0].n,1);
  for(const actor of ['usr-felipe','usr-carol','usr-mi']){await as(actor);await assert.rejects(create(randomUUID(),'almoco','2026-12-08T15:00:00Z'),/restrito/);}
 });
 await t.test('history visibility is team-wide for management and editors, personal for other staff',async()=>{
  for(const actor of ['usr-felipe','usr-alexandre','usr-larissa']){
   await as(actor);const list=(await db.query("select public.agency_attendance_adjustment_records(true,null,null,null,0) as result")).rows[0].result;
   assert(list.all_read);assert(list.records.some(p=>p.id===original.id));assert.equal(list.records.find(p=>p.id===original.id).ajustes.length,2);assert(!('foto_url' in list.records[0]));
  }
  await as('usr-mi');assert((await db.query("select public.agency_attendance_adjustment_records(true,null,null,null,0) as result")).rows[0].result.records.length>0);
  await as('usr-carol');assert.equal((await db.query("select public.agency_attendance_adjustment_records(true,'usr-mi',null,null,0) as result")).rows[0].result.records.length,0);
  await assert.rejects(db.query("select public.agency_attendance_adjustment_records(false,null,null,null,0)"),/restrito/);
 });
 await t.test('v2 changes the restaurant with history, keeps device evidence and checks revision',async()=>{
  await db.exec('reset role');await db.query("insert into public.agency_records(kind,id,data) values('clients','new-site','{\"id\":\"new-site\",\"nome\":\"Local de teste\"}')");
  await as('usr-alexandre');
  const result=await db.query('select public.agency_adjust_ponto_v2($1,$2,$3,$4,$5,$6,$7) as result',[original.id,3,'2026-12-08T22:30:00Z','saida','Restaurante vinculado incorretamente',randomUUID(),'new-site']);assert(result.rows[0].result.saved);
  await db.exec('reset role');const row=(await db.query("select data from public.agency_records where id=$1",[original.id])).rows[0].data;
  assert.equal(row.client_id,'new-site');assert.equal(row.foto_url,original.foto_url);assert.equal(row.latitude,original.latitude);assert.equal(row.status_localizacao,'manual');assert.equal(row.ajustes.at(-1).depois.client_id,'new-site');assert.equal(row.ajustes.at(-1).antes.client_id,null);
  await as('usr-alexandre');await assert.rejects(db.query('select public.agency_adjust_ponto_v2($1,$2,$3,$4,$5,$6,$7)',[original.id,3,'2026-12-08T23:30:00Z','saida','Ajuste obsoleto',randomUUID(),null]),/versao atual/);
  await db.exec('reset role');await db.query("update public.agency_members set active=false where employee_id='usr-larissa'");
  await as('usr-larissa');assert.equal((await db.query('select public.agency_can_adjust_ponto() as allowed')).rows[0].allowed,false);
 });
 await t.test('finance member reads all points and finances, writes finance only and cannot correct attendance',async()=>{
  await db.exec('reset role');actors['usr-bruna-financeiro']=randomUUID();
  await db.query('insert into auth.users(id) values($1)',[actors['usr-bruna-financeiro']]);
  await db.query("insert into public.agency_members(employee_id,user_id,role,employee,active) select 'usr-bruna-financeiro',$1,'interno',(employee-'attendance_adjustment_access')||'{\"id\":\"usr-bruna-financeiro\",\"nome\":\"Bruna Financeiro\",\"funcao\":\"interno\"}'::jsonb,true from public.agency_members where employee_id='usr-carol'",[actors['usr-bruna-financeiro']]);
  await db.query("insert into public.agency_records(kind,id,data) values('events','private-event','{\"id\":\"private-event\",\"secret\":true}'),('salarios','payroll-test','{\"id\":\"payroll-test\",\"employee_id\":\"usr-mi\",\"valor_base\":2000}')");
  await as('usr-bruna-financeiro');
  const snap=(await db.query('select public.agency_snapshot() as result')).rows[0].result;
  assert(!snap.records.some(r=>r.kind==='events'));assert(snap.records.some(r=>r.id===original.id));assert(snap.records.some(r=>r.id==='payroll-test'));
  assert.equal((await db.query('select public.agency_can_adjust_ponto() as allowed')).rows[0].allowed,false);
  await assert.rejects(adjust(4,'2026-12-08T23:00:00Z','Finance cannot edit points',randomUUID()),/restrito/);
  await assert.rejects(db.query("select public.agency_create_manual_ponto('usr-mi',null,'2026-12-01T12:00:00Z','entrada','Finance cannot add punches',$1)",[randomUUID()]),/restrito/);
  assert((await db.query("select public.agency_attendance_adjustment_records(true,null,null,null,0) as result")).rows[0].result.all_read);
  const transaction={kind:'transacoes',id:'finance-test',expected:0,data:{id:'finance-test',tipo:'receita',categoria:'mensalidade_cliente',descricao:'Receita de teste',valor:100,status:'pendente'}};
  await db.query('select public.agency_commit($1,$2)',[JSON.stringify([transaction]),randomUUID()]);
  for(const kind of ['events','clients','banco_horas','deliverables'])await assert.rejects(db.query('select public.agency_commit($1,$2)',[JSON.stringify([{kind,id:'blocked',expected:0,data:{id:'blocked'}}]),randomUUID()]),/restrito/);
 });
 }finally{await db.close();}
});
