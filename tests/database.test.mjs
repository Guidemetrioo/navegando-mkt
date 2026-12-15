import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {drillBackup} from '../scripts/recovery-drill.mjs';
import {PGlite} from '@electric-sql/pglite';

test('database migrations, authorization and atomic commits',async(t)=>{
  const db=new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth,public to authenticated,anon;
    create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text unique);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1]$$;
    grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
  const dir=new URL('../supabase/migrations/',import.meta.url);
  for(const file of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file,dir),'utf8'));
  const actors={owner:'00000000-0000-4000-8000-000000000001',manager:'00000000-0000-4000-8000-000000000002',film:'00000000-0000-4000-8000-000000000003',model:'00000000-0000-4000-8000-000000000004',internal:'00000000-0000-4000-8000-000000000005',model2:'00000000-0000-4000-8000-000000000006',reviewer:'00000000-0000-4000-8000-000000000007',viewer:'00000000-0000-4000-8000-000000000008'};
  const people={owner:'usr-felipe',manager:'usr-alexandre',film:'usr-victor',model:'usr-isa',internal:'usr-carol',model2:'usr-gi',reviewer:'usr-guilherme',viewer:'usr-lucas'};
  for(const [key,id] of Object.entries(actors)) {
    await db.query('insert into auth.users(id) values($1)',[id]);
    await db.query('update public.agency_members set user_id=$1 where employee_id=$2',[id,people[key]]);
  }
  async function as(role){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actors[role] || '']);await db.exec(`set role ${role==='anon'?'anon':'authenticated'}`);}
  async function snapshot(){return (await db.query('select public.agency_snapshot() as result')).rows[0].result;}
  async function commit(changes,id=randomUUID()){return (await db.query('select public.agency_commit($1::jsonb,$2::uuid) as result',[JSON.stringify(changes),id])).rows[0].result;}
  const change=(kind,id,data,expected=0)=>({kind,id,data:data ? {...data,id}:null,expected});
  const client=change('clients','c-real',{nome:'Restaurante de teste',latitude:-23.55,longitude:-46.63,valor_mensalidade:4500,contato:'Restrito'});
  const event=change('events','e-real',{client_id:'c-real',tipo:'gravacao',status:'agendado',data:'2026-11-05',hora_inicio:'09:00',hora_fim:'12:00',assigned_employee_ids:['usr-victor','usr-isa']});
  await t.test('roster has 19 people and the production workspace has no fake clients',async()=>{await as('owner');const s=await snapshot();assert.equal(s.records.filter(r=>r.kind==='employees').length,19);assert.equal(s.records.filter(r=>r.kind==='clients').length,0);});
  await t.test('anonymous cannot query the RPC',async()=>{await as('anon');await assert.rejects(snapshot,/permission denied/);});
  await t.test('authenticated cannot read raw tables',async()=>{await as('owner');await assert.rejects(db.query('select * from public.agency_records'),/permission denied/);});
  await t.test('manager can create customer and schedule in a transaction',async()=>{await as('manager');const s=await commit([client,event]);assert(s.records.some(r=>r.id==='e-real'));});
  await t.test('model does not receive contracts or customer contact data',async()=>{await as('model');const c=(await snapshot()).records.find(r=>r.id==='c-real');assert.equal(c.data.valor_mensalidade,undefined);assert.equal(c.data.contato,undefined);assert.equal(c.data.nome,'Restaurante de teste');});
  await t.test('staff cannot create customers',async()=>{await as('film');await assert.rejects(commit([change('clients','forbidden',{nome:'Não permitido'})]),/gestão/);});
  await t.test('staff cannot promote itself through the RPC',async()=>{await as('model');await assert.rejects(commit([change('employees','usr-isa',{funcao:'dono'})]),/inválido/);});
  await t.test('assigned filmmaker may submit only the recording report',async()=>{await as('film');const e=(await snapshot()).records.find(r=>r.id==='e-real');const s=await commit([change('events',e.id,{...e.data,relatorio_filmmaker:{preenchido:true,preenchido_por_id:'usr-felipe',takes_gravados_qtd:5}},e.revision)]);const r=s.records.find(r=>r.id===e.id);assert.equal(r.data.relatorio_filmmaker.preenchido_por_id,'usr-victor');});
  await t.test('filmmaker cannot change event schedule through a report',async()=>{await as('film');const e=(await snapshot()).records.find(r=>r.id==='e-real');await assert.rejects(commit([change('events',e.id,{...e.data,hora_inicio:'10:00'},e.revision)]),/permissão/);});
  await t.test('model cannot read technical recording reports',async()=>{await as('model');assert.equal((await snapshot()).records.find(r=>r.id==='e-real').data.relatorio_filmmaker,undefined);});
  await t.test('every model scheduled on a multi-model shoot can edit briefing_edicao while schedule fields stay locked',async()=>{
    await as('owner');
    const multi=change('events','e-multi-model',{client_id:'c-real',tipo:'gravacao',status:'agendado',data:'2026-11-08',hora_inicio:'14:00',hora_fim:'17:00',assigned_employee_ids:['usr-victor','usr-ju','usr-gi'],modelo_editora_id:'usr-ju'});
    await commit([multi]);
    await as('model2');
    const giSnap=(await snapshot()).records.find(r=>r.id==='e-multi-model');
    const saved=await commit([change('events',giSnap.id,{...giSnap.data,briefing_edicao:'1 - Cortes dinamicos da Gi',briefing_edicao_videos:[{titulo:'Reel 1',formato:'Automático',roteiro:'Cortes dinamicos da Gi',refRotulo:'Referência',refUrl:''}]},giSnap.revision)]);
    assert.equal(saved.records.find(r=>r.id==='e-multi-model').data.briefing_edicao,'1 - Cortes dinamicos da Gi');
    const updatedSnap=(await snapshot()).records.find(r=>r.id==='e-multi-model');
    await assert.rejects(commit([change('events',updatedSnap.id,{...updatedSnap.data,hora_inicio:'15:00'},updatedSnap.revision)]),/permissão/);
    await as('model');
    const unscheduled=(await snapshot()).records.find(r=>r.id==='e-multi-model');
    const edited=await commit([change('events',unscheduled.id,{...unscheduled.data,briefing_edicao:'Edicao fora da escala'},unscheduled.revision)]);
    assert.equal(edited.records.find(r=>r.id===unscheduled.id).data.briefing_edicao,'Edicao fora da escala');
  });

  await t.test('unassigned models and filmmakers can save both video and editing briefings without changing hidden teams or reports',async()=>{
    await as('model');
    const ev=(await snapshot()).records.find(r=>r.id==='e-multi-model');
    const redacted={...ev.data,assigned_employee_ids:[],briefing_gravacao:'Roteiro pela modelo',briefing_edicao:'Edicao colaborativa',briefing_edicao_videos:[{titulo:'Video',roteiro:'Novo corte'}]};
    delete redacted.modelo_editora_id;
    const result=await commit([change('events',ev.id,redacted,ev.revision)]);
    assert.equal(result.records.find(r=>r.id===ev.id).data.briefing_gravacao,'Roteiro pela modelo');
    assert.equal(result.records.find(r=>r.id===ev.id).data.briefing_edicao,'Edicao colaborativa');
    await as('owner');const raw=(await snapshot()).records.find(r=>r.id===ev.id);
    assert.deepEqual(raw.data.assigned_employee_ids,['usr-victor','usr-ju','usr-gi']);
    assert.equal(raw.data.modelo_editora_id,'usr-ju');
    await as('model');const latest=(await snapshot()).records.find(r=>r.id===ev.id);
    for(const patch of [{briefing_aprovado:true},{status:'realizado'},{assigned_employee_ids:['usr-isa']},{modelo_editora_id:'usr-isa'}])
      await assert.rejects(commit([change('events',ev.id,{...latest.data,...patch},latest.revision)]),/(permissão|validar)/);
    await assert.rejects(commit([change('events','model-created',{...latest.data})]),/permissão/);
    await assert.rejects(commit([change('events',ev.id,null,latest.revision)]),/permissão/);
    await as('film');
    const filmEv=(await snapshot()).records.find(r=>r.id==='e-multi-model');
    const filmSaved=await commit([change('events',filmEv.id,{...filmEv.data,briefing_gravacao:'Roteiro pelo filmmaker',briefing_edicao:'Edicao pelo filmmaker'},filmEv.revision)]);
    assert.equal(filmSaved.records.find(r=>r.id===filmEv.id).data.briefing_gravacao,'Roteiro pelo filmmaker');
  });

  await t.test('internal editing/social members edit both briefings without changing schedules, and usr-lucas is full read-only',async()=>{
    await as('internal');
    const ev=(await snapshot()).records.find(r=>r.id==='e-multi-model');
    const saved=await commit([change('events',ev.id,{...ev.data,briefing_gravacao:'Roteiro social',briefing_edicao:'Edicao social'},ev.revision)]);
    const after=saved.records.find(r=>r.id==='e-multi-model');
    assert.equal(after.data.briefing_gravacao,'Roteiro social');
    assert.equal(after.data.briefing_edicao,'Edicao social');
    await assert.rejects(commit([change('events',after.id,{...after.data,hora_inicio:'16:00'},after.revision)]),/permissão/);
    await as('viewer');
    const vSnap=await snapshot();
    assert.equal(vSnap.records.find(r=>r.id==='c-real').data.valor_mensalidade,4500);
    const vEv=vSnap.records.find(r=>r.id==='e-multi-model');
    await assert.rejects(commit([change('events',vEv.id,{...vEv.data,briefing_edicao:'Bloqueado'},vEv.revision)]),/visualização/);
  });
  // Guilherme is provisioned in production outside the static official roster.
  await db.exec('reset role');
  await db.query("insert into public.agency_members(employee_id,user_id,role,active,employee) values($1,$2,'gerente',true,$3::jsonb)",['usr-guilherme',actors.reviewer,JSON.stringify({id:'usr-guilherme',nome:'Guilherme',funcao:'gerente',ativo:true})]);
  const feedbackId=randomUUID();
  const screenshot='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString('base64');
  const submitFeedback=(id=feedbackId,description='Falha ao salvar',image=screenshot)=>db.query(
    'select public.agency_feedback_submit($1::uuid,$2,$3,$4,$5) as id',[id,'c-real',description,'print.png',image]);
  await t.test('feedback is centrally saved once and invisible to the sender, managers and owners',async()=>{
    await as('model2');await submitFeedback();await submitFeedback();
    assert.deepEqual((await db.query('select * from public.agency_feedback')).rows,[]);
    assert(!(await snapshot()).records.some(r=>r.kind==='feedback'));
    await assert.rejects(submitFeedback(feedbackId,'Conteudo diferente'),/reutilizado/);
    await as('manager');assert.deepEqual((await db.query('select * from public.agency_feedback')).rows,[]);
    await as('owner');assert.deepEqual((await db.query('select * from public.agency_feedback')).rows,[]);
    await assert.rejects(db.query("delete from public.agency_feedback"),/permission denied/);
    await assert.rejects(db.query("update public.agency_feedback set description='alterado'"),/permission denied/);
  });
  await t.test('only the linked active Guilherme can read submissions and screenshots',async()=>{
    await as('reviewer');
    const rows=(await db.query('select * from public.agency_feedback')).rows;
    assert.equal(rows.length,1);
    assert.equal(rows[0].employee_id,'usr-gi');
    assert.equal(rows[0].employee_name,'Gi');
    assert.equal(rows[0].screenshot_data_url,screenshot);
    assert.equal(rows[0].client_name,'Restaurante de teste');
    await db.exec('reset role');await db.query('update public.agency_members set active=false where employee_id=$1',['usr-guilherme']);
    await as('reviewer');assert.deepEqual((await db.query('select * from public.agency_feedback')).rows,[]);
    await db.exec('reset role');await db.query('update public.agency_members set active=true where employee_id=$1',['usr-guilherme']);
  });
  await t.test('feedback rejects anonymous, unlinked, oversized and disguised image submissions',async()=>{
    await as('anon');await assert.rejects(submitFeedback(),/permission denied/);
    await as('model2');
    await assert.rejects(submitFeedback(randomUUID(),'','data:image/png;base64,aaaa'),/Preencha/);
    await assert.rejects(submitFeedback(randomUUID(),'Teste','data:image/png;base64,'+Buffer.from('not-an-image-at-all').toString('base64')),/print valido/);
    await assert.rejects(submitFeedback(randomUUID(),'Teste','data:image/png;base64,'+'a'.repeat(1400000)),/Print invalido/);
    await db.exec('reset role');
    const audits=(await db.query("select * from public.agency_audit where kind='feedback'")).rows;
    assert.equal(audits.length,1);
    assert.equal(audits[0].after_data.screenshot_data_url,undefined);
  });

  await t.test('database rejects overlapping employee assignments',async()=>{await as('owner');await assert.rejects(commit([change('events','overlap',{...event.data,hora_inicio:'11:00',hora_fim:'13:00'})]),/Conflito/);});
  await t.test('stale version cannot overwrite another person',async()=>{await as('owner');await assert.rejects(commit([change('clients','c-real',{...client.data,nome:'Sobrescrito'},0)]),/outra pessoa/);});
  await t.test('whole batch rolls back if a later mutation fails',async()=>{await as('owner');await assert.rejects(commit([change('clients','rollback',{nome:'Temporário'}),change('events','invalid',{...event.data,client_id:'missing',assigned_employee_ids:[]})]));assert(!(await snapshot()).records.some(r=>r.id==='rollback'));});
  await t.test('retry after a lost response does not duplicate a commit',async()=>{await as('owner');const id=randomUUID();const payload=[change('clients','deduplicated',{nome:'Uma vez'})];await commit(payload,id);const s=await commit(payload,id);assert.equal(s.records.find(r=>r.id==='deduplicated').revision,1);await assert.rejects(commit([change('clients','other',{nome:'Outro'})],id),/reutilizado/);});
  await t.test('deletion preserves a tombstone and cannot reuse an ID',async()=>{await as('owner');await commit([change('clients','deduplicated',null,1)]);await assert.rejects(commit([change('clients','deduplicated',{nome:'Recriado'})]),/outra pessoa/);});
  await t.test('customer with history cannot be deleted',async()=>{await as('owner');await assert.rejects(commit([change('clients','c-real',null,1)]),/histórico/);});
  await t.test('staff cannot approve deliverables',async()=>{await as('internal');await assert.rejects(commit([change('deliverables','d-no',{titulo:'Reel',client_id:'c-real',status:'aprovado'})]),/Aprovação/);});
  await t.test('filmmaker cannot register someone else attendance',async()=>{await as('film');await assert.rejects(commit([change('pontos','p-no',{employee_id:'usr-isa'})]),/pessoal/);});
  await t.test('attendance timestamp and radius are established by the database',async()=>{
    await db.exec('reset role');await db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['ponto-evidencias',`${actors.film}/proof.jpg`]);await as('film');
    const s=await commit([change('pontos','p-real',{employee_id:'usr-victor',client_id:'c-real',tipo:'entrada',foto_url:`private:ponto-evidencias/${actors.film}/proof.jpg`,latitude:-23.55,longitude:-46.63,precisao_metros:8,data_hora:'1999-01-01T00:00:00Z',status_localizacao:'fora_do_raio'})]);
    const p=s.records.find(r=>r.id==='p-real');assert(!p.data.data_hora.startsWith('1999'));assert.equal(p.data.status_localizacao,'no_local');
  });
  await t.test('external attendance without restaurant keeps real GPS and duplicate protections',async()=>{
    await as('film');
    const evidence={employee_id:'usr-victor',client_id:null,event_id:'stale-event',tipo:'almoco',foto_url:`private:ponto-evidencias/${actors.film}/proof.jpg`,latitude:-23.55,longitude:-46.63,precisao_metros:8,status_localizacao:'no_local',distancia_metros:0};
    assert((await snapshot()).records.some(r=>r.id==='p-real'&&r.data.tipo==='entrada'&&r.data.client_id==='c-real'),'a confirmed entry already exists at another location');
    const saved=await commit([change('pontos','optional-entry',evidence)]);
    const row=saved.records.find(r=>r.id==='optional-entry').data;
    assert.equal(row.client_id,null);assert.equal(row.event_id,null);
    assert.equal(row.status_localizacao,'manual');assert.equal(row.distancia_metros,undefined);
    assert.equal(row.latitude,-23.55);assert.equal(row.longitude,-46.63);
    await assert.rejects(commit([change('pontos','optional-duplicate',evidence)]),/registrado hoje/);
    await assert.rejects(commit([change('pontos','optional-no-gps',{...evidence,tipo:'saida',latitude:undefined})]),/Evidências/);
    await commit([change('pontos','optional-out',{...evidence,tipo:'saida'})]);
  });
  await t.test('Gimenez and Gustavo can complete all punches with GPS at restaurants missing usable coordinates',async()=>{
    await as('owner');
    for(const [id,extra] of [['no-coords',{}],['invalid-coords',{latitude:'unknown',longitude:200}],['outside-coords',{latitude:91,longitude:0}]])
      await commit([change('clients',id,{nome:id,...extra})]);
    for(const [index,employee] of ['usr-gimenez','usr-gustavo-correia'].entries()) {
      const uid=`00000000-0000-4000-8000-00000000002${index}`;
      await db.exec('reset role');
      await db.query('insert into auth.users(id) values($1)',[uid]);
      await db.query(`insert into public.agency_members(employee_id,user_id,role,active,employee) values($1,$2,'filmmaker',true,$3::jsonb) on conflict(employee_id) do update set user_id=excluded.user_id,active=true`,[employee,uid,JSON.stringify({id:employee,nome:employee,regime:'externo'})]);
      await db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['ponto-evidencias',`${uid}/proof.jpg`]);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await db.exec('set role authenticated');
      const evidence={employee_id:employee,client_id:'no-coords',foto_url:`private:ponto-evidencias/${uid}/proof.jpg`,latitude:-23.55,longitude:-46.63,precisao_metros:8,distancia_metros:0,status_localizacao:'no_local'};
      await assert.rejects(commit([change('pontos',`${employee}-no-gps`,{...evidence,tipo:'entrada',latitude:undefined})]),/Evidências/);
      await assert.rejects(commit([change('pontos',`${employee}-no-photo`,{...evidence,tipo:'entrada',foto_url:''})]));
      for(const tipo of ['entrada','almoco','retorno_almoco','saida']) {
        const result=await commit([change('pontos',`${employee}-${tipo}`,{...evidence,tipo})]);
        const point=result.records.find(r=>r.id===`${employee}-${tipo}`).data;
        assert.equal(point.status_localizacao,'manual');assert.equal(point.distancia_metros,undefined);
        assert.equal(point.latitude,evidence.latitude);assert.equal(point.client_id,'no-coords');
      }
      await assert.rejects(commit([change('pontos',`${employee}-duplicate`,{...evidence,tipo:'saida'})]),/registrado hoje/);
      const asFreshCoordinateActor=async suffix=>{
        await db.exec('reset role');const freshUid=randomUUID(),freshId=employee+'-'+suffix;
        await db.query('insert into auth.users(id) values($1)',[freshUid]);await db.query("insert into public.agency_members(employee_id,user_id,role,active,employee) values($1,$2,'filmmaker',true,$3)",[freshId,freshUid,JSON.stringify({id:freshId,nome:'Fixture',regime:'externo'})]);
        await db.query("insert into storage.objects(bucket_id,name) values('ponto-evidencias',$1)",[freshUid+'/proof.jpg']);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[freshUid]);await db.exec('set role authenticated');return {...evidence,employee_id:freshId,foto_url:`private:ponto-evidencias/${freshUid}/proof.jpg`};
      };
      const unknownProof=await asFreshCoordinateActor('unknown');
      const unlinked=await commit([change('pontos',`${employee}-unknown`,{...unknownProof,tipo:'entrada',client_id:'missing-client'})]);
      const unlinkedPoint=unlinked.records.find(r=>r.id===`${employee}-unknown`).data;assert.equal(unlinkedPoint.client_id,null);assert.equal(unlinkedPoint.status_localizacao,'manual');assert.equal(unlinkedPoint.latitude,unknownProof.latitude);
      const farProof=await asFreshCoordinateActor('far');
      const far=await commit([change('pontos',`${employee}-valid-coordinates`,{...farProof,client_id:'c-real',tipo:'entrada',latitude:-23.65})]);
      const measured=far.records.find(r=>r.id===`${employee}-valid-coordinates`).data;
      assert.equal(measured.status_localizacao,'fora_do_raio');assert(measured.distancia_metros>10000);

      for(const client_id of ['invalid-coords','outside-coords']) {
        const freshProof=await asFreshCoordinateActor(client_id);
        const result=await commit([change('pontos',`${employee}-${client_id}`,{...freshProof,client_id,tipo:'entrada'})]);
        assert.equal(result.records.find(r=>r.id===`${employee}-${client_id}`).data.status_localizacao,'manual');
      }
    }
  });
  await t.test('attendance evidence cannot be edited or deleted',async()=>{await as('owner');await assert.rejects(commit([change('pontos','p-real',null,1)]),/pessoal/);});
  await t.test('other employees cannot read a coworker attendance',async()=>{await as('model');assert(!(await snapshot()).records.some(r=>r.id==='p-real'));});
  await t.test('managers can audit the team attendance',async()=>{await as('manager');assert((await snapshot()).records.some(r=>r.id==='p-real'));});
  await t.test('internal routine requires entry, lunch departure, lunch return and exit without duplicates',async()=>{
    await db.exec('reset role');await db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['ponto-evidencias',`${actors.internal}/proof.jpg`]);await as('internal');
    const evidence={employee_id:'usr-carol',tipo:'saida',foto_url:`private:ponto-evidencias/${actors.internal}/proof.jpg`,latitude:-23.55,longitude:-46.63,precisao_metros:8};
    await commit([change('pontos','out-before-entry',evidence)]);
    await commit([change('pontos','internal-entry',{...evidence,tipo:'entrada'})]);
    await assert.rejects(commit([change('pontos','out-before-lunch',evidence)]),/registrado hoje/);
    await commit([change('pontos','internal-lunch',{...evidence,tipo:'almoco'})]);
    await assert.rejects(commit([change('pontos','out-before-return',evidence)]),/registrado hoje/);
    await commit([change('pontos','internal-return',{...evidence,tipo:'retorno_almoco'})]);
    await assert.rejects(commit([change('pontos','duplicate-return',{...evidence,tipo:'retorno_almoco'})]),/registrado hoje/);
    await assert.rejects(commit([change('pontos','internal-out',evidence)]),/registrado hoje/);
    await assert.rejects(commit([change('pontos','duplicate-out',evidence)]),/registrado hoje/);
  });
  await t.test('filmmakers and models use the same missing-stage and daily duplicate rules',async()=>{
    await db.exec('reset role');await db.query('insert into storage.objects(bucket_id,name) values($1,$2)',['ponto-evidencias',`${actors.model}/lunch.jpg`]);await as('model');
    const evidence={employee_id:'usr-isa',client_id:'c-real',foto_url:`private:ponto-evidencias/${actors.model}/lunch.jpg`,latitude:-23.55,longitude:-46.63,precisao_metros:8};
    await commit([change('pontos','ext-entry',{...evidence,tipo:'entrada',origem:'ajuste_manual',ajustes:[{autor_nome:'Forged',motivo:'Forged'}]})]);
    const recorded=(await snapshot()).records.find(r=>r.id==='ext-entry');assert.equal(recorded.data.ajustes,undefined);assert.equal(recorded.data.origem,undefined);
    await commit([change('pontos','ext-return-before-lunch',{...evidence,tipo:'retorno_almoco'})]);
    await commit([change('pontos','ext-lunch',{...evidence,tipo:'almoco'})]);
    await assert.rejects(commit([change('pontos','ext-return',{...evidence,tipo:'retorno_almoco'})]),/registrado hoje/);
    await commit([change('pontos','ext-out',{...evidence,tipo:'saida'})]);
  });
  await t.test('reimbursement and its finance entry are centrally visible with staff isolation',async()=>{
    await as('model');
    const receipt={correcoes:[{autor_nome:'Forged',motivo:'Forged'}],employee_id:'usr-isa',employee_nome:'Forged',event_id:'reembolso-direto',tipo:'outros',categoria:'outros',descricao:'Transporte de teste',valor:49.9,data:'2026-10-29',comprovante_arquivo:'data:image/png;base64,aGVsbG8=',status:'pendente'};
    await commit([change('despesas','expense-own',receipt),change('transacoes','transaction-own',{employee_id:'usr-isa',tipo:'despesa',categoria:'custo_gravacao',descricao:'Reembolso de teste',valor:49.9,status:'pendente',despesa_gravacao_id:'expense-own'})]);
    for (const [suffix,proof] of [['missing',undefined],['empty',''],['null',null]]) {
      const saved=await commit([change('despesas',`optional-${suffix}`,{...receipt,comprovante_arquivo:proof})]);
      assert(saved.records.some(r=>r.id===`optional-${suffix}`));
    }
    await assert.rejects(commit([change('despesas','invalid-proof',{...receipt,comprovante_arquivo:'not-a-file'})]),/comprovante/);
    const own=(await snapshot()).records.find(r=>r.id==='expense-own');assert.equal(own.data.employee_nome,'Isa');assert.equal(own.data.correcoes,undefined);
    await assert.rejects(commit([change('despesas','forged-owner',{...receipt,employee_id:'usr-carol'})]),/pessoal/);
    await assert.rejects(commit([change('despesas',own.id,{...own.data,status:'reembolsado'},own.revision)]),/gestão/);
    await as('film');assert(!(await snapshot()).records.some(r=>r.id==='expense-own'||r.id==='transaction-own'));
    await as('manager');const e=(await snapshot()).records.find(r=>r.id==='expense-own');assert(e.data.comprovante_arquivo);
    await commit([change('despesas',e.id,{...e.data,status:'aprovado'},e.revision)]);
    await assert.rejects(commit([change('despesas',e.id,{...e.data,status:'recusado'},e.revision)]),/alterado/);
    await as('model');assert.equal((await snapshot()).records.find(r=>r.id==='expense-own').data.status,'aprovado');
  });
  await t.test('payroll is visible only to management',async()=>{
    await as('owner');await commit([change('salarios','usr-carol',{employee_id:'usr-carol',valor_base:1000})]);
    await as('internal');assert(!(await snapshot()).records.some(r=>r.kind==='salarios'));
    await assert.rejects(commit([change('salarios','usr-victor',{employee_id:'usr-victor',valor_base:999})]),/gestão/);
  });
  await t.test('direct RPC cannot omit mandatory event fields',async()=>{await as('owner');await assert.rejects(commit([change('events','missing',{client_id:'c-real',hora_inicio:'09:00',hora_fim:'12:00',assigned_employee_ids:[]})]),/obrigatórios/);});
  await t.test('lightweight token is stable for unchanged data, scoped by identity and changes after a write',async()=>{
    await as('owner');
    const token=async()=> (await db.query('select public.agency_workspace_change_token() as token')).rows[0].token;
    const first=await token();assert.equal(first,await token());
    await commit([change('clients','token-change',{nome:'Token test'})]);
    assert.notEqual(first,await token());
    const ownerToken=await token();await as('model');assert.notEqual(ownerToken,await token());
  });
  await t.test('deactivating an account revokes access even with an existing session',async()=>{await db.exec('reset role');await db.query('update public.agency_members set active=false where employee_id=$1',['usr-isa']);await as('model');await assert.rejects(snapshot,/vinculada/);});
  await t.test('every successful business mutation has a protected audit record',async()=>{await db.exec('reset role');const {rows}=await db.query('select count(*)::integer as count from public.agency_audit');assert(rows[0].count>=6);await as('film');await assert.rejects(db.query('select * from public.agency_audit'),/permission denied/);});
  await t.test('audit RPC denies staff and returns only metadata to management',async()=>{await as('film');await assert.rejects(db.query('select public.agency_audit_page()'),/gestão/);await as('manager');const {rows}=await db.query('select public.agency_audit_page() as result');assert(rows[0].result.length>0);assert.equal(rows[0].result[0].before_data,undefined);});
  await t.test('public health check reveals availability, not business data',async()=>{await as('anon');const {rows}=await db.query('select public.agency_health() as ok');assert.equal(rows[0].ok,true);});
  await t.test('original payload fingerprint makes retries safe despite changed enrichment',async()=>{
    await as('manager');const id=randomUUID(),hash='a'.repeat(64);
    const first=[change('clients','safe-retry',{nome:'Original',endereco:'Resolved on first request'})];
    const result=await db.query('select public.agency_commit_checked($1::jsonb,$2::uuid,$3) as result',[JSON.stringify(first),id,hash]);
    assert(result.rows[0].result.records.some(row=>row.id==='safe-retry'));
    const second=[change('clients','safe-retry',{nome:'Original',endereco:'Provider changed during retry'})];
    const replay=(await db.query('select public.agency_commit_checked($1::jsonb,$2::uuid,$3) as result',[JSON.stringify(second),id,hash])).rows[0].result;
    assert.equal(replay.records.find(row=>row.id==='safe-retry').revision,1);
    assert.equal(replay.records.find(row=>row.id==='safe-retry').data.endereco,'Resolved on first request');
    await assert.rejects(db.query('select public.agency_request_result($1::uuid,$2)',[id,'b'.repeat(64)]),/outro conteúdo/);
  });
  await t.test('bank of hours persists centrally, enforces roles and rejects stale writes',async()=>{
    await as('manager');await commit([change('banco_horas','hours-test',{employee_id:'usr-carol',data:'2026-11-11',tipo:'abono_horas',minutos:30,motivo:'Ajuste de teste',registrado_por:'forged'})]);
    await as('internal');const own=(await snapshot()).records.find(row=>row.id==='hours-test');assert.equal(own.data.registrado_por,'usr-alexandre');
    await assert.rejects(commit([change('banco_horas','hours-forged',{...own.data,id:'hours-forged'})]),/gestão/);
    await as('film');assert(!(await snapshot()).records.some(row=>row.id==='hours-test'));
    await as('manager');await assert.rejects(commit([change('banco_horas','hours-test',{...own.data,minutos:50},0)]),/alterado/);
  });
  await t.test('attendance pages enforce personal scope, stable boundaries and bounded sizes',async()=>{
    await db.exec('reset role');await db.query('update public.agency_members set active=true where employee_id=$1',['usr-isa']);await as('manager');const now=(await db.query("select (now() at time zone 'America/Sao_Paulo')::date::text as day")).rows[0].day;
    const get=async(role,employee=null,page=0,size=1)=>{await as(role);return (await db.query('select public.agency_attendance_page($1::date,$1::date,$2,null,null,$3,$4) as result',[now,employee,page,size])).rows[0].result;};
    const first=await get('manager');const next=await get('manager',null,1);assert(first.total>1);assert.equal(first.records.length,1);assert.notEqual(first.records[0].id,next.records[0].id);
    const own=await get('model',null,0,100);assert(own.records.every(r=>r.data.employee_id==='usr-isa'));
    assert.equal((await get('model','usr-victor')).total,0);
    await assert.rejects(get('manager',null,0,1000),/inválidos/);await assert.rejects(get('manager',null,0,null),/inválidos/);
    await as('model');assert.equal((await db.query("select public.agency_attendance_evidence('p-real') as result")).rows[0].result,null);
    await as('manager');assert((await db.query("select public.agency_attendance_evidence('p-real') as result")).rows[0].result.foto_url);
    await as('viewer');assert.equal((await db.query('select public.agency_evidence_access($1) as allowed',[actors.film])).rows[0].allowed,true);
  });
  await t.test('receipt relocation is service-only, verified, versioned, idempotent and storage stays private',async()=>{
    await db.exec('reset role');const id='receipt-external';const before={id,employee_id:'usr-isa',comprovante_arquivo:'data:image/png;base64,aGVsbG8='};
    await db.query("insert into public.agency_records(kind,id,data) values('despesas',$1,$2::jsonb)",[id,JSON.stringify(before)]);
    const {sha256}=await import('../scripts/backup-codec.mjs');const sha=sha256(Buffer.from('hello')),path=id+'/'+sha+'.png';const md5=(await db.query("select md5($1) as hash",[before.comprovante_arquivo])).rows[0].hash;
    const relocate=()=>db.query('select public.agency_externalize_receipt($1,1,$2,$3,$4,5) as result',[id,md5,path,sha]);
    await as('model');await assert.rejects(relocate,/permission denied/);
    await db.exec('reset role');await assert.rejects(relocate,/ainda não armazenado/);
    await db.query("insert into storage.objects(bucket_id,name) values('reembolso-evidencias',$1)",[path]);
    await db.exec('set role service_role');assert.equal((await relocate()).rows[0].result.saved,true);assert.equal((await relocate()).rows[0].result.already_applied,true);
    await as('model');assert.equal((await db.query('select public.agency_can_read_receipt_file($1) as allowed',[path])).rows[0].allowed,true);
    await as('film');assert.equal((await db.query('select public.agency_can_read_receipt_file($1) as allowed',[path])).rows[0].allowed,false);
    await db.exec('reset role');const stored=(await db.query("select data from public.agency_records where id=$1",[id])).rows[0].data;assert.equal(stored.comprovante_storage_path,path);assert(!stored.comprovante_arquivo.startsWith('data:'));

  });
  await t.test('new optional uploads are owned, immutable and do not embed file bytes',async()=>{
    const {sha256}=await import('../scripts/backup-codec.mjs');const sha=sha256(Buffer.from('hello'));const id='expense-upload';const path=actors.model+'/'+id+'/'+sha+'.jpg';
    await db.exec('reset role');await db.query("insert into storage.objects(bucket_id,name) values('reembolso-evidencias',$1)",[path]);
    const payload={employee_id:'usr-isa',event_id:'reembolso-direto',valor:16,descricao:'Transporte',data:'2026-12-14',categoria:'outros',status:'pendente',comprovante_arquivo:'private:reembolso-evidencias/'+id+'/image/jpeg',comprovante_storage_path:path,comprovante_sha256:sha,comprovante_size:5};
    await as('model');const saved=await commit([change('despesas',id,payload)]);assert.equal(saved.records.find(r=>r.id===id).data.comprovante_storage_path,path);
    await assert.rejects(commit([change('despesas','expense-other-id',{...payload,comprovante_arquivo:'private:reembolso-evidencias/expense-other-id/image/jpeg'})]),/Arquivo privado/);
    await as('model2');await assert.rejects(commit([change('despesas','expense-stolen',{...payload,employee_id:'usr-gi',comprovante_arquivo:'private:reembolso-evidencias/expense-stolen/image/jpeg'})]),/Arquivo privado/);
    await as('manager');const row=(await snapshot()).records.find(r=>r.id===id);await commit([change('despesas',id,{...row.data,status:'aprovado'},row.revision)]);
    await db.exec('reset role');const stored=(await db.query("select data from public.agency_records where id=$1",[id])).rows[0].data;assert(!JSON.stringify(stored).includes('base64,'));
  });
  await t.test('backup snapshot is private and encrypted export can be restored offline',async()=>{
    await as('manager');await assert.rejects(db.query('select public.agency_backup_snapshot()'),/permission denied/);
    await db.exec('reset role');const tables=(await db.query('select public.agency_backup_snapshot() as backup')).rows[0].backup.tables;
    const {sha256}=await import('../scripts/backup-codec.mjs');
    const paths=new Set(tables.agency_records.filter(row=>row.kind==='pontos').map(row=>row.data.foto_url.slice('private:ponto-evidencias/'.length)));
    const files=[...paths].map(path=>{const bytes=Buffer.from('evidence-fixture');return {path,base64:bytes.toString('base64'),sha256:sha256(bytes)};});
    for(const row of tables.agency_records.filter(r=>r.kind==='despesas'&&r.data.comprovante_storage_path)){const bytes=Buffer.from('hello');files.push({bucket:'reembolso-evidencias',path:row.data.comprovante_storage_path,base64:bytes.toString('base64'),sha256:sha256(bytes)});}
    const report=await drillBackup({version:1,schemaVersion:3,createdAt:new Date().toISOString(),tables,files});assert.equal(report.restored,true);
  });
  await t.test('restoring a database snapshot recovers records and access rules',async()=>{
    await db.exec('reset role');await db.query('update public.agency_members set active=false where employee_id=$1',['usr-isa']);
    await db.exec('reset role');
    const image=await db.dumpDataDir();
    const recovered=new PGlite({loadDataDir:image});
    const original=(await db.query('select kind,id,data,revision,deleted_at from public.agency_records order by kind,id')).rows;
    const restored=(await recovered.query('select kind,id,data,revision,deleted_at from public.agency_records order by kind,id')).rows;
    assert.deepEqual(restored,original);
    await recovered.query("select set_config('request.jwt.claim.sub',$1,false)",[actors.model]);await recovered.exec('set role authenticated');
    await assert.rejects(recovered.query('select public.agency_snapshot()'),/vinculada/);
    await recovered.close();
  });
  await db.close();
});
