import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
test('editing control: restricted team, leader writes, pagination, revisions and audit',async()=>{
 const db=new PGlite();try{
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

 const ids=['usr-guilherme-guimaraes','usr-matheus-malheiro','usr-carol','usr-guilherme','usr-alexandre'];const actors=[];
 for(const id of ids){const uid=randomUUID();actors.push(uid);await db.query('insert into auth.users values($1)',[uid]);await db.query("insert into agency_members(employee_id,user_id,role,employee) values($1,$2,'interno',$3)",[id,uid,JSON.stringify({id,nome:id})]);}
 const videos=Array.from({length:101},(_,i)=>({titulo:'Video '+i,roteiro:'Texto '+i}));
 await db.query("insert into agency_records(kind,id,data)values('events','edit-event',$1)",[JSON.stringify({id:'edit-event',tipo:'gravacao',status:'agendado',data:'2026-12-15',briefing_videos:videos})]);
 const login=async(i)=>{await db.exec('reset role');await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actors[i]]);};
 const board=async(after=null,filter='all')=>(await db.query("select agency_editing_board('2026-12-01',$1,100,$2) b",[after,filter])).rows[0].b;
 for(let i=0;i<3;i++){await login(i);assert.equal((await board()).can_edit,i===0);await assert.rejects(db.query('select * from agency_editing_tasks'),/permission denied/);}
 for(let i=3;i<5;i++){await login(i);await assert.rejects(board(),/equipe de/);}
 await db.exec('reset role');await db.query("update agency_members set role=case when employee_id=$1 then 'gerente' else 'dono' end where employee_id=any($2)",[ids[4],[ids[3],ids[4]]]);
 for(let i=3;i<5;i++){await login(i);assert.equal((await board()).can_edit,false);assert.equal((await db.query("select agency_editing_history('2026-12-01') h")).rows[0].h.rows.length,0);await assert.rejects(db.query("select agency_editing_update('2026-12-01','[]',$1)",[randomUUID()]),/Somente Guilherme/);}
 await login(0);let b=await board();assert.equal(b.summary.total,101);assert.equal(b.rows.length,100);assert.equal((await board(b.next_cursor)).rows.length,1);
 const row=b.rows[0],request=randomUUID();const changes=[{event_id:row.event_id,video_key:row.video_key,expected:0,editor_id:ids[1],deadline:'2026-01-01',status:'done',notes:'Teste',delivery_url:'https://example.com/video'}];
 const update=(payload=changes,key=request)=>db.query("select agency_editing_update('2026-12-01',$1,$2)",[JSON.stringify(payload),key]);
 await login(1);await assert.rejects(update(),/Somente Guilherme/);await login(0);
 await update();await update();b=await board();assert.equal(b.summary.done,1);assert.equal((await board(null,'done')).filtered_total,1);
 await assert.rejects(update(changes,randomUUID()),/outra sessão/);await assert.rejects(update([{...changes[0],notes:'Outro'}]),/outro conteúdo/);
 const audit=(await db.query("select agency_editing_history('2026-12-01') h")).rows[0].h.rows;assert.equal(audit.length,1);assert.equal(audit[0].actor_employee,ids[0]);assert.ok(audit[0].after_data.completed_at);

 await assert.rejects(update([{...changes[0],expected:1,status:'done',editor_id:null}],randomUUID()),/responsável|responsável|Confira/);
 const second=b.rows.find(x=>x.video_key!==row.video_key);const batch=[{...changes[0],event_id:second.event_id,video_key:second.video_key,expected:0,status:'editing'},{...changes[0],expected:0}];await assert.rejects(update(batch,randomUUID()),/outra sessão/);assert.equal((await board(null,'editing')).filtered_total,0);
 await db.exec('reset role');await db.exec('set role anon');await assert.rejects(board(),/permission denied/);await login(0);
 await db.exec('reset role');videos.reverse();await db.query("update agency_records set data=jsonb_set(data,'{briefing_videos}',$1) where id='edit-event'",[JSON.stringify(videos)]);await login(0);assert.equal((await board(null,'done')).rows[0].video_key,row.video_key);

 await db.exec('reset role');videos.find(v=>v.titulo===row.title).roteiro='Conteúdo revisado';await db.query("update agency_records set data=jsonb_set(data,'{briefing_videos}',$1) where id='edit-event'",[JSON.stringify(videos)]);await login(0);await assert.rejects(update([{...changes[0],expected:1}],randomUUID()),/briefing mudou/);assert.equal((await board(null,'done')).filtered_total,0);
 await db.exec('reset role');await db.query('update agency_members set active=false where employee_id=$1',[ids[0]]);await login(0);await assert.rejects(board(),/equipe de/);
 }finally{await db.close();}
});
