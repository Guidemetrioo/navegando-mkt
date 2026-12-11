import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {summarizeTimeBankMonth,calculateEmployeeMonthlyTimeBank}=require('../src/lib/clt-roster-engine.ts');
const employee={id:'staff',nome:'Colaborador',funcao:'interno',regime:'interno',ativo:true,cor:1};
const punch=(date,tipo,time)=>({id:date+tipo,employee_id:'staff',tipo,fluxo_versao:2,data_hora:`${date}T${time}:00-03:00`});
const day=date=>[punch(date,'entrada','09:00'),punch(date,'almoco','12:00'),punch(date,'retorno_almoco','13:00'),punch(date,'saida','18:00')];
test('monthly work excludes neighboring months and keeps balance adjustments separate',()=>{
 const bank=calculateEmployeeMonthlyTimeBank({employee,year:2026,month:11,allEvents:[],allClients:[],allPontos:[...day('2026-11-30'),...day('2026-12-01'),...day('2026-12-31'),...day('2027-01-01')],manualAdjustments:[{id:'adjustment',employee_id:'staff',data:'2026-12-01',minutos:60,tipo:'abono_horas',motivo:'Teste'},{id:'outside',employee_id:'staff',data:'2026-11-30',minutos:120,tipo:'abono_horas',motivo:'Outro mes'}]});
 assert.deepEqual(summarizeTimeBankMonth(bank.weeks,2026,11),{workedMinutes:960,adjustmentMinutes:60,effectiveMinutes:1020});
 assert.equal(summarizeTimeBankMonth(bank.weeks,2027,0).workedMinutes,480);
});
test('empty month totals are zero and overlapping weeks do not count a day twice',()=>{
 assert.deepEqual(summarizeTimeBankMonth([],2026,11),{workedMinutes:0,adjustmentMinutes:0,effectiveMinutes:0});
 const week={dailyBreakdowns:[{dateIso:'2026-12-10',totalWorkedMinutes:90,manualAdjustmentMinutes:-30}]};
 assert.deepEqual(summarizeTimeBankMonth([week,week],2026,11),{workedMinutes:90,adjustmentMinutes:-30,effectiveMinutes:60});
});
