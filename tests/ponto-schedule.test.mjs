import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url); require('./load-ts.cjs');
const {suggestedPontoEvent}=require('../src/lib/ponto-schedule.ts');
const {pontoLocationBlock}=require('../src/lib/ponto-location.ts');
const employee={id:'model',funcao:'modelo',regime:'externo'};
const event=(id,start,end,extra={})=>({id,client_id:id,tipo:'gravacao',data:'2026-12-10',hora_inicio:start,hora_fim:end,status:'agendado',assigned_employee_ids:['model'],...extra});
const morning=event('morning','08:00','10:00');
const afternoon=event('afternoon','14:00','16:00');
const evening=event('evening','18:00','20:00');
const at=time=>new Date(`2026-12-10T${time}:00-03:00`);
test('restaurant suggestion selects the current assigned interval rather than the first event',()=>{
 for(const list of [[morning,evening,afternoon],[afternoon,morning,evening]]) assert.equal(suggestedPontoEvent(employee,list,[],at('15:00')).id,'afternoon');
});
test('closest visit before, between and after visits uses Sao Paulo time',()=>{
 const list=[morning,afternoon,evening];
 assert.equal(suggestedPontoEvent(employee,list,[],at('07:00')).id,'morning');
 assert.equal(suggestedPontoEvent(employee,list,[],at('13:00')).id,'afternoon');
 assert.equal(suggestedPontoEvent(employee,list,[],at('21:00')).id,'evening');
 assert.equal(suggestedPontoEvent(employee,list,[],new Date('2026-12-11T01:00:00Z')).id,'evening');
});
test('canceled, unassigned, unrelated dates, office tasks and invalid times never suggest a restaurant',()=>{
 const list=[event('cancel','14:00','16:00',{status:'cancelado'}),event('other','14:00','16:00',{assigned_employee_ids:['other']}),event('tomorrow','14:00','16:00',{data:'2026-12-11'}),event('edit','14:00','16:00',{tipo:'edicao'}),event('bad','99:00','16:00')];
 assert.equal(suggestedPontoEvent(employee,list,[],at('15:00')),null);
 assert.equal(suggestedPontoEvent({...employee,regime:'interno'},[afternoon],[],at('15:00')).id,'afternoon');
 assert.equal(suggestedPontoEvent(undefined,[afternoon],[],at('15:00')),null);
});
test('completed restaurant is excluded only for that employee and business day',()=>{
 const point={employee_id:'model',client_id:'afternoon',tipo:'saida',data_hora:at('14:30').toISOString()};
 assert.equal(suggestedPontoEvent(employee,[afternoon,evening],[point],at('15:00')).id,'evening');
 assert.equal(suggestedPontoEvent(employee,[afternoon],[{...point,employee_id:'other'}],at('15:00')).id,'afternoon');
 assert.equal(suggestedPontoEvent(employee,[afternoon],[{...point,data_hora:'2026-12-09T18:00:00Z'}],at('15:00')).id,'afternoon');
});
test('missing or unrecognized location uses the requested instruction',()=>{
 const location={latitude:null,longitude:null,accuracy:null,timestamp:null};
 for(const permission of ['prompt','denied','granted']) assert.equal(pontoLocationBlock(location,permission),'Registre sua localização para bater o ponto.');
});
