import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {validateFeedbackInput,canReadFeedback}=require('../src/lib/feedback.ts');
const {decodeFeedbackImage}=require('../src/lib/server/feedback-image.ts');
const image='data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString('base64');
const valid={id:'11111111-1111-4111-8111-111111111111',clientId:'client-real',description:'Problema ao salvar',screenshot:{name:'print.png',dataUrl:image}};
test('feedback reviewer is determined by immutable membership, never management role or display name',()=>{
 assert.equal(canReadFeedback({employee_id:'usr-guilherme'}),true);
 for(const m of [{employee_id:'usr-felipe',role:'dono'},{employee_id:'usr-gi',nome:'Guilherme'},null,undefined])
   assert.equal(canReadFeedback(m),false);
});
test('feedback requires a real restaurant identifier, description and screenshot',()=>{
 assert.deepEqual(validateFeedbackInput(valid),valid);
 for(const patch of [{clientId:''},{description:' '},{description:'a'.repeat(10001)},{screenshot:null},{id:'../test'},{screenshot:{name:'x',dataUrl:'data:image/svg+xml;base64,aaaa'}}])
   assert.throws(()=>validateFeedbackInput({...valid,...patch}));
});
test('image validation rejects renamed executable/html files and excessive uploads',()=>{
 assert.equal(decodeFeedbackImage(image).contentType,'image/png');
 assert.throws(()=>decodeFeedbackImage('data:image/png;base64,'+Buffer.from('<html>fake image</html>').toString('base64')));
 const big=Buffer.alloc(1048577);big.set([137,80,78,71,13,10,26,10]);
 assert.throws(()=>decodeFeedbackImage('data:image/png;base64,'+big.toString('base64')));
 assert.throws(()=>decodeFeedbackImage('data:image/svg+xml;base64,'+Buffer.from('<svg/>').toString('base64')));
});
