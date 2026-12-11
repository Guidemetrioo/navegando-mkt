import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {restoreFinancialFields}=require('../src/lib/financial-undo.ts');
test('undo restores reimbursement status without overwriting later description or amount edits',()=>{
 const before={id:'expense',status:'pendente',valor:13.9};
 const after={...before,status:'reembolsado',observacao_gestor:undefined};
 const restored=restoreFinancialFields({...after,valor:16,descricao:'Corrigida'},before,after,['status','observacao_gestor']);
 assert.equal(restored.status,'pendente');assert.equal(restored.valor,16);assert.equal(restored.descricao,'Corrigida');assert(!Object.hasOwn(restored,'observacao_gestor'));
 assert.equal(after.status,'reembolsado');
});
test('undo restores exact previous payment date and keeps unrelated ledger fields',()=>{
 for(const date of [null,'2026-12-01']){
 const before={id:'ledger',status:'pendente',data_pagamento:date};const after={...before,status:'pago',data_pagamento:'2026-12-11'};
 assert.deepEqual(restoreFinancialFields({...after,descricao:'Updated'},before,after,['status','data_pagamento']),{...before,descricao:'Updated'});
 }
});
test('undo rejects removed records, another identity and subsequent status or payment changes',()=>{
 const before={id:'ledger',status:'pendente',data_pagamento:null},after={...before,status:'pago',data_pagamento:'2026-12-11'};
 for(const current of [undefined,{...after,id:'other'},{...after,status:'cancelado'},{...after,data_pagamento:'2026-12-12'}])assert.throws(()=>restoreFinancialFields(current,before,after,['status','data_pagamento']),/mudou/);
});
