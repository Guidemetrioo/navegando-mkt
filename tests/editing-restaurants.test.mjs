import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir}from 'node:fs/promises';import{randomUUID}from 'node:crypto';import{PGlite}from '@electric-sql/pglite';import{drillBackup}from '../scripts/recovery-drill.mjs';import{verifyBundle}from '../scripts/backup-codec.mjs';
test('restaurant grouping, monthly portfolios, permissions, preserved briefings and retry safety',async()=>{const db=new PGlite();try{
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


 const users=['usr-guilherme-guimaraes','usr-carol','usr-matheus-malheiro','usr-alexandre','fixture-model'],uids=[];
 for(const [i,id]of users.entries()){const uid=randomUUID();uids.push(uid);await db.query('insert into auth.users values($1)',[uid]);await db.query('insert into agency_members(employee_id,user_id,role,employee)values($1,$2,$3,$4)',[id,uid,i===3?'gerente':i===4?'modelo':'interno',JSON.stringify({id,nome:id})]);}
 for(const id of ['burger','other-unit'])await db.query("insert into agency_records(kind,id,data)values('clients',$1,$2)",[id,JSON.stringify({id,nome:'Hamburgueria'})]);
 for(const [id,client,date,count]of [['event-a','burger','2026-12-01',7],['event-b','burger','2026-12-15',5],['event-c','other-unit','2026-12-03',3],['event-next','burger','2027-01-01',1]])await db.query("insert into agency_records(kind,id,data)values('events',$1,$2)",[id,JSON.stringify({id,client_id:client,data:date,tipo:'gravacao',status:'agendado',briefing_videos:Array.from({length:count},(_,i)=>({titulo:'Vídeo '+i,roteiro:'Roteiro '+i}))})]);
 const legacy=(await db.query("select s from agency_editing_source('2026-12-01')s where s->>'event_id'='event-a'limit 1")).rows[0].s;
 await db.query("insert into agency_editing_tasks(event_id,video_key,editor_id,status,notes)values($1,$2,$3,'done','Existing progress')",[legacy.event_id,legacy.video_key,users[0]]);
 const login=async i=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uids[i]]);await db.exec('set role authenticated');};
 const board=async(month='2026-12-01')=>(await db.query('select agency_editing_restaurants_board($1)b',[month])).rows[0].b;
 await login(0);let b=await board();assert.equal(b.rows.length,2);assert.equal(b.rows.find(r=>r.client_id==='burger').videos,12);assert.equal(b.rows.find(r=>r.client_id==='burger').events,2);assert.equal(b.summary.videos,15);assert.equal(b.summary.done,1);
 const req=randomUUID();const assign=(editor=users[1],expected=0,key=req,month='2026-12-01')=>db.query('select agency_assign_editing_restaurant($1,$2,$3,$4,$5)',[month,'burger',editor,expected,key]);
 await assign();await assign();assert.equal((await board()).summary.by_editor.find(e=>e.id===users[1]).restaurants,1);
 const list=(await db.query("select agency_editing_restaurant_briefings('2026-12-01','burger')b")).rows[0].b;assert.equal(list.rows.length,12);assert(list.rows.every(v=>v.editor_id===users[1]));assert.equal((await board('2027-01-01')).rows[0].editor_id,null);
 await assert.rejects(assign(users[2],0,randomUUID()),/distribuição mudou/);await assert.rejects(assign(users[2],1,req),/reutilizado/);
 await assign(users[2],1,randomUUID());assert((await db.query("select agency_editing_restaurant_briefings('2026-12-01','burger')b")).rows[0].b.rows.every(v=>v.editor_id===users[2]));
 assert.equal((await db.query("select agency_editing_restaurant_history('2026-12-01')h")).rows[0].h.rows.length,2);
 for(const i of [1,2,3]){await login(i);assert.equal((await board()).can_edit,false);await assert.rejects(assign(users[1],2,randomUUID()),/Somente Guilherme/);await assert.rejects(db.query('select *from agency_editing_restaurants'),/permission denied/);}
 await login(4);await assert.rejects(board(),/edição e gestão/);await db.exec('reset role');assert.equal((await db.query("select jsonb_array_length(data->'briefing_videos')n from agency_records where id='event-a'")).rows[0].n,7);assert.equal((await db.query('select count(*)::int n from agency_editing_tasks')).rows[0].n,1);assert.equal((await db.query('select notes from agency_editing_tasks')).rows[0].notes,'Existing progress');
 const snapshot=(await db.query('select agency_backup_snapshot()b')).rows[0].b;const bundle={version:1,...snapshot,files:[]};assert.equal((await drillBackup(bundle)).restored,true);const incomplete=structuredClone(bundle);delete incomplete.tables.agency_editing_restaurants;assert.throws(()=>verifyBundle(incomplete),/ausente/);
 await db.exec('set role anon');await assert.rejects(board(),/permission denied/);
 }finally{await db.close();}});
