import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const fs=require('node:fs'),Module=require('node:module'),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
Module._extensions['.tsx']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,filename);
let context;const original=Module._load;Module._load=function(name,...rest){if(name==='@/context/AgendaContext')return {useAgenda:()=>context};return original.call(this,name,...rest);};
const {ReembolsosView}=require('../src/components/reembolsos/ReembolsosView.tsx');const {FinancialControlView}=require('../src/components/financial/FinancialControlView.tsx');Module._load=original;
const employees=[{id:'usr-bruna-financeiro',nome:'Bruna Financeiro',funcao:'interno',ativo:true},{id:'usr-alexandre',nome:'Alexandre',funcao:'gerente',ativo:true},{id:'usr-mi',nome:'Mi',funcao:'modelo',ativo:true}];
const expense={id:'expense',employee_id:'usr-mi',employee_nome:'Mi',descricao:'Transporte',valor:16,data:'2026-12-12',status:'pendente',categoria:'outros'};
function setup(id){context={loggedEmployeeId:id,canManage:id==='usr-alexandre',canManageFinance:id!=='usr-mi',isViewerOnly:false,employees,clients:[],transacoes:[],salarios:[],allDespesasGravacao:[expense],currentDate:new Date('2026-12-12T12:00:00Z')};}
function buttons(component,id){setup(id);const html=renderToStaticMarkup(React.createElement(component));return {html,labels:[...html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)].map(m=>m[1].replace(/<[^>]+>/g,'').trim())};}
test('Bruna Financeiro sees exactly the same reimbursement actions as Alexandre',()=>{
 const ale=buttons(ReembolsosView,'usr-alexandre'),bruna=buttons(ReembolsosView,'usr-bruna-financeiro');assert.deepEqual(bruna.labels,ale.labels);
 for(const action of ['Aprovar','Pagar / Reembolsar','Recusar reembolso','Editar reembolso','Excluir reembolso'])assert(bruna.labels.includes(action),action);
 assert(bruna.html.includes('Todos os Reembolsos da Equipe'));assert(bruna.html.includes('Todos os Funcionários'));
});
test('Bruna Financeiro sees the same financial controls as Alexandre',()=>{assert.deepEqual(buttons(FinancialControlView,'usr-bruna-financeiro').labels,buttons(FinancialControlView,'usr-alexandre').labels);});
test('ordinary employees do not gain approval, payment or team filters',()=>{const staff=buttons(ReembolsosView,'usr-mi');for(const action of ['Aprovar','Pagar / Reembolsar','Recusar reembolso'])assert(!staff.labels.includes(action));assert(!staff.html.includes('Todos os Funcionários'));});
