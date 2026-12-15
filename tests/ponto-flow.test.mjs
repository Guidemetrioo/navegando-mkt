import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {nextPonto,internalWorkPeriod,PONTO_LABELS}=require('../src/lib/ponto-flow.ts');
const {calculateDailyEmployeeBreakdown}=require('../src/lib/clt-roster-engine.ts');
const {validateChanges}=require('../src/lib/workspace.ts');
const employee={id:'staff',nome:'Colaborador',funcao:'interno',regime:'interno',ativo:true,cor:1};
const at=(tipo,time,extra={})=>({id:tipo,employee_id:'staff',fluxo_versao:2,tipo,data_hora:'2026-12-04T'+time+'-03:00',...extra});
test('next punch follows all four registrations, including early and late lunch',()=>{
 const now=new Date('2026-12-04T13:00:00-03:00');
 const rows=[];
 for(const tipo of ['entrada','almoco','retorno_almoco','saida']){
  assert.equal(nextPonto(employee,rows,now),tipo);
  rows.push(at(tipo,'10:00:00'));
 }
 assert.equal(nextPonto(employee,rows,now),null);
 assert.equal(nextPonto(employee,[],now),'entrada','a late arrival must never be mislabeled as lunch');
 assert.equal(nextPonto(employee,[at('entrada','05:00:00')],new Date('2026-12-04T08:00:00-03:00')),'almoco');
 assert.equal(PONTO_LABELS.retorno_almoco,'Término do almoço');
});
test('suggestion isolates employees and dates while continuing across restaurants',()=>{
 const now=new Date('2026-12-04T13:00:00-03:00');
 assert.equal(nextPonto(employee,[at('entrada','09:00:00',{employee_id:'other'})],now),'entrada');
 assert.equal(nextPonto(employee,[at('saida','18:00:00',{data_hora:'2026-12-04T01:00:00Z'})],now),'entrada');
 const field={...employee,funcao:'filmmaker',regime:'externo'};
 const rows=[at('entrada','09:00:00',{client_id:'rest-1'})];
 assert.equal(nextPonto(field,rows,now,'rest-1'),'almoco');
 assert.equal(nextPonto(field,[...rows,at('almoco','12:00:00',{client_id:'rest-1'})],now,'rest-1'),'retorno_almoco');
 assert.equal(nextPonto(field,[...rows,at('almoco','12:00:00',{client_id:'rest-1'}),at('retorno_almoco','13:00:00',{client_id:'rest-1'})],now,'rest-1'),'saida');
 assert.equal(nextPonto(field,rows,now,'rest-2'),'almoco');
 assert.equal(nextPonto(field,rows,now,null),'almoco');
 assert.equal(nextPonto(field,[...rows,at('almoco','12:00:00',{client_id:null})],now,'rest-2'),'retorno_almoco');
 assert.equal(nextPonto(field,[...rows,at('almoco','12:00:00',{client_id:null}),at('retorno_almoco','13:00:00',{client_id:'rest-2'})],now,null),'saida');
 assert.equal(nextPonto(field,[...rows,at('saida','10:00:00',{client_id:'rest-1'})],now,'rest-1'),'almoco');
});
test('four-punch work duration deducts the actual lunch, rather than one fixed hour',()=>{
 const rows=[at('entrada','09:00:00'),at('almoco','12:00:00'),at('retorno_almoco','13:20:00'),at('saida','18:00:00')];
 const before=structuredClone(rows);
 const period=internalWorkPeriod(rows);
 assert.equal(period.breakMinutes,80);
 assert.equal(period.workedMinutes,460);
 assert.equal(period.legacyEstimated,false);
 assert.deepEqual(rows,before);
 const daily=calculateDailyEmployeeBreakdown({employee,dateIso:'2026-12-04',allEvents:[],allPontos:rows,allClients:[]});
 assert.equal(daily.internalBreakMinutes,80);
 assert.equal(daily.totalWorkedMinutes,460);
});
test('open lunch never invents a return and historical three-punch days remain readable',()=>{
 const rows=[at('entrada','09:00:00'),at('almoco','12:00:00')];
 assert.equal(internalWorkPeriod(rows).workedMinutes,180);
 const legacy=internalWorkPeriod([...rows,at('saida','18:00:00')]);
 assert.equal(legacy.legacyEstimated,true);
 assert.equal(legacy.workedMinutes,480);
});
test('business day and displayed minutes use Sao Paulo regardless of device timezone',()=>{
 const records=[at('entrada','09:00:00',{data_hora:'2026-12-04T12:00:00Z'}),at('saida','18:00:00',{data_hora:'2026-12-04T21:00:00Z'})];
 assert.equal(internalWorkPeriod(records).start,540);
 assert.equal(internalWorkPeriod(records).end,1080);
});
test('workspace validation accepts the fourth punch only with valid photo and GPS',()=>{
 const data={id:'p-return',employee_id:'staff',tipo:'retorno_almoco',latitude:-23.5,longitude:-46.6,precisao_metros:5,foto_url:'data:image/jpeg;base64,aaaa'};
 assert.doesNotThrow(()=>validateChanges([{kind:'pontos',id:data.id,expected:0,data}]));
 assert.throws(()=>validateChanges([{kind:'pontos',id:data.id,expected:0,data:{...data,latitude:undefined}}]));
});

test('legacy records remain intact while the unified suggestion offers any missing type',()=>{
 const rows=[at('entrada','09:00:00',{fluxo_versao:undefined}),at('almoco','12:00:00')];
 assert.equal(nextPonto(employee,rows,new Date('2026-12-04T17:00:00-03:00')),'retorno_almoco');
});

test('a missing punch included manually completes the workday in the hours bank',()=>{
 const rows=[at('entrada','09:00:00'),at('almoco','12:00:00'),at('retorno_almoco','13:00:00')];
 const before=calculateDailyEmployeeBreakdown({employee,dateIso:'2026-12-04',allEvents:[],allPontos:rows,allClients:[]});
 const after=calculateDailyEmployeeBreakdown({employee,dateIso:'2026-12-04',allEvents:[],allPontos:[...rows,at('saida','18:00:00',{origem:'ajuste_manual',foto_url:'',latitude:undefined,longitude:undefined})],allClients:[]});
 assert.equal(after.totalWorkedMinutes,480);assert(after.totalWorkedMinutes>before.totalWorkedMinutes);
});
