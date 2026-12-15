import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {nextPonto}=require('../src/lib/ponto-flow.ts');

test('all active employees can complete their own four-punch journey in an isolated database',async t=>{
 const db=new PGlite();const report=[];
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
 let people;
 if(process.env.ATTENDANCE_MEMBERS_FILE)people=JSON.parse(await readFile(process.env.ATTENDANCE_MEMBERS_FILE,'utf8'));
 else people=(await db.query('select employee_id,employee,role from public.agency_members where active')).rows.map(row=>({...row.employee,id:row.employee_id,funcao:row.role,ativo:true}));
 await db.query("insert into public.agency_records(kind,id,data) values('clients','attendance-test-client',$1)",[JSON.stringify({id:'attendance-test-client',nome:'Restaurante de teste isolado',latitude:-23.55,longitude:-46.63})]);
 for(const person of people){
  await t.test(`${person.nome} (${person.id})`,async()=>{
   const audit={id:person.id,nome:person.nome,role:person.funcao,cases:[],ok:false};report.push(audit);
   try {
    const uid=randomUUID();await db.exec('reset role');
    await db.query('insert into auth.users(id) values($1)',[uid]);
    await db.query('insert into public.agency_members(employee_id,user_id,role,employee,active) values($1,$2,$3,$4,true) on conflict(employee_id) do update set user_id=excluded.user_id,role=excluded.role,employee=excluded.employee,active=true',[person.id,uid,person.funcao,JSON.stringify(person)]);
    await db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['ponto-evidencias',`${uid}/proof.jpg`]);
    const asSelf=async()=>{await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);};
    const commit=async(id,data)=>{const result=await db.query('select public.agency_commit($1::jsonb,$2::uuid) as snapshot',[JSON.stringify([{kind:'pontos',id,expected:0,data:{...data,id}}]),randomUUID()]);return result.rows[0].snapshot;};
    await asSelf();
    for(const clientId of [null]){
      const localPoints=[];
      const proof={employee_id:person.id,client_id:clientId,fluxo_versao:2,foto_url:`private:ponto-evidencias/${uid}/proof.jpg`,latitude:-23.55,longitude:-46.63,precisao_metros:8};
      await assert.rejects(commit(randomUUID(),{...proof,tipo:'entrada',employee_id:'other-person'}),/pessoal|visualização/);
      await assert.rejects(commit(randomUUID(),{...proof,tipo:'entrada',latitude:undefined}),/Evidências|visualização/);
      for(const tipo of ['entrada','almoco','retorno_almoco','saida']){
       assert.equal(nextPonto(person,localPoints,new Date(),clientId),tipo);
       const actualClient=['entrada','retorno_almoco'].includes(tipo)?'attendance-test-client':clientId;
       const id=randomUUID();const snapshot=await commit(id,{...proof,tipo,client_id:actualClient});
       const saved=snapshot.records.find(row=>row.id===id)?.data;assert.equal(saved?.tipo,tipo);localPoints.push(saved);
       await assert.rejects(commit(randomUUID(),{...proof,tipo,client_id:actualClient?'': 'attendance-test-client'}),/registrado hoje/);
       audit.cases.push(`${clientId?'restaurante':'sem restaurante'}:${tipo}`);
      }
      assert.equal(nextPonto(person,localPoints,new Date(),clientId),null);
    }
    audit.ok=true;
   }catch(error){audit.error=error.message;throw error;}finally{await db.exec('reset role');}
  });
 }
 } finally {
  if(process.env.ATTENDANCE_AUDIT_OUT)await writeFile(process.env.ATTENDANCE_AUDIT_OUT,JSON.stringify({isolatedDatabase:true,createdAt:new Date().toISOString(),members:report},null,2));
  await db.close();
 }
});
