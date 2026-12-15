import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
test('cross-location punches retain day, identity, evidence, duplicate and audit guards',async()=>{
 const db=new PGlite();
 try{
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
 for(const name of (await readdir(directory)).filter(n=>n.endsWith('.sql')&&!n.startsWith('005_')).sort())await db.exec(await readFile(new URL(name,directory),'utf8'));
 const migration=await readFile(new URL('028_unified_attendance_day.sql',directory),'utf8');await db.exec(migration);
 const uid=randomUUID();await db.query('insert into auth.users(id) values($1)',[uid]);
 await db.query("insert into public.agency_members(employee_id,user_id,role,employee) values('fixture-model',$1,'modelo',$2)",[uid,JSON.stringify({id:'fixture-model',nome:'Modelo Teste',regime:'externo',funcao:'modelo'})]);
 for(const id of ['fixture-a','fixture-b'])await db.query("insert into public.agency_records(kind,id,data) values('clients',$1,$2)",[id,JSON.stringify({id,nome:id,latitude:-23.55,longitude:-46.63})]);
 await db.query("insert into storage.objects(bucket_id,name) values('ponto-evidencias',$1)",[uid+'/proof.jpg']);
 const proof={employee_id:'fixture-model',fluxo_versao:2,foto_url:`private:ponto-evidencias/${uid}/proof.jpg`,latitude:-23.55,longitude:-46.63,precisao_metros:8};
 const old={...proof,id:'old-entry',tipo:'entrada',client_id:'fixture-a',data_hora:new Date(Date.now()-86400000).toISOString()};await db.query("insert into public.agency_records(kind,id,data) values('pontos',$1,$2)",[old.id,JSON.stringify(old)]);
 await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
 const commit=async(tipo,client_id,patch={})=>{const id=randomUUID();return db.query('select public.agency_commit($1::jsonb,$2::uuid) as snapshot',[JSON.stringify([{kind:'pontos',id,expected:0,data:{...proof,tipo,client_id,id,...patch}}]),randomUUID()]);};
 await commit('saida',null);
 await assert.rejects(commit('entrada','fixture-a',{employee_id:'other'}),/pessoal|visualização/);
 await assert.rejects(commit('entrada','fixture-a',{latitude:null}),/Foto e coordenadas|Evidências/);
 await commit('entrada','fixture-a');
 await commit('retorno_almoco','fixture-b');
 await commit('almoco',null);await assert.rejects(commit('retorno_almoco','fixture-a'),/registrado hoje/);await assert.rejects(commit('saida','fixture-b'),/registrado hoje/);
 await assert.rejects(commit('saida',null),/registrado hoje/);
 await db.exec('reset role');
 const rows=(await db.query("select data from public.agency_records where kind='pontos' and id<>'old-entry' order by data->>'created_at'")).rows.map(r=>r.data);
 assert.deepEqual(rows.map(p=>p.tipo),['saida','entrada','retorno_almoco','almoco']);assert.deepEqual(rows.map(p=>p.client_id),[null,'fixture-a','fixture-b',null]);
 assert.equal((await db.query("select count(*)::int n from public.agency_audit where kind='pontos'")).rows[0].n,4);
 assert.deepEqual((await db.query("select data from public.agency_records where kind='pontos' and id='old-entry'")).rows[0].data,old);
 // Every punch can be the first observed type, for both regimes, without sequence blocks.
 for(const regime of ['interno','externo'])for(const first of ['entrada','almoco','retorno_almoco','saida']){
   await db.exec('reset role');const actor=randomUUID(),employee='fixture-'+regime+'-'+first;
   await db.query('insert into auth.users(id) values($1)',[actor]);await db.query("insert into public.agency_members(employee_id,user_id,role,employee) values($1,$2,$3,$4)",[employee,actor,regime==='interno'?'interno':'modelo',JSON.stringify({id:employee,nome:'Teste',regime})]);await db.query("insert into storage.objects(bucket_id,name) values('ponto-evidencias',$1)",[actor+'/proof.jpg']);await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor]);
   const own={employee_id:employee,foto_url:`private:ponto-evidencias/${actor}/proof.jpg`};
   for(const type of [first,...['entrada','almoco','retorno_almoco','saida'].filter(t=>t!==first)]){
     const result=await commit(type,'fixture-a',own);assert.ok(result.rows[0].snapshot.records.some(r=>r.kind==='pontos'&&r.data.employee_id===employee&&r.data.tipo===type&&r.data.client_id==='fixture-a'));
     await assert.rejects(commit(type,'fixture-b',own),/registrado hoje/);await assert.rejects(commit(type,null,own),/registrado hoje/);
   }
 }
 // Audited event removal must preserve attendance linked to the event.
 await db.exec('reset role');const manager=randomUUID();await db.query('insert into auth.users values($1)',[manager]);
 await db.query("insert into public.agency_members(employee_id,user_id,role,employee) values('fixture-manager',$1,'gerente',$2)",[manager,JSON.stringify({id:'fixture-manager',nome:'Gestao'})]);
 const event={id:'linked-event',client_id:'fixture-a',tipo:'gravacao',status:'agendado',data:'2026-12-17',hora_inicio:'14:30',hora_fim:'15:30',assigned_employee_ids:[]};
 const linked={id:'linked-proof',employee_id:'fixture-model',event_id:event.id,tipo:'entrada',data_hora:'2026-12-15T11:00:00Z'};
 await db.query("insert into public.agency_records(kind,id,data) values('events',$1,$2),('pontos',$3,$4)",[event.id,JSON.stringify(event),linked.id,JSON.stringify(linked)]);
 await db.query("insert into storage.objects(bucket_id,name) values('ponto-evidencias',$1)",[manager+'/proof.jpg']);
 await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[manager]);
 const missing=await commit('entrada','no-longer-existing-client',{employee_id:'fixture-manager',foto_url:'private:ponto-evidencias/'+manager+'/proof.jpg'});const missingRow=missing.rows[0].snapshot.records.find(r=>r.data.employee_id==='fixture-manager'&&r.kind==='pontos');assert.equal(missingRow.data.client_id,null);assert.equal(missingRow.data.event_id,null);
 const deletion=JSON.stringify([{kind:'events',id:event.id,expected:1,data:null}]),request=randomUUID();
 const deleted=await db.query('select public.agency_commit($1,$2) as snapshot',[deletion,request]);assert(!deleted.rows[0].snapshot.records.some(r=>r.kind==='events'&&r.id===event.id));
 await db.query('select public.agency_commit($1,$2)',[deletion,request]);
 await db.exec('reset role');assert.deepEqual((await db.query("select data from public.agency_records where kind='pontos' and id=$1",[linked.id])).rows[0].data,linked);
 assert.ok((await db.query("select deleted_at from public.agency_records where kind='events' and id=$1",[event.id])).rows[0].deleted_at);
 assert.equal((await db.query("select count(*)::int n from public.agency_audit where kind='events' and record_id=$1 and action='delete'",[event.id])).rows[0].n,1);
 await db.exec(await readFile(new URL('../supabase/migrations/034_optional_attendance_attribution_and_event_delete.sql',import.meta.url),'utf8'));
 }finally{await db.close();}
});
