import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import sharp from 'sharp';
const require=createRequire(import.meta.url);require('./load-ts.cjs');const Module=require('node:module');
let evidence=null,receipt=null,downloads=0,bytes,auth=true;
const client={rpc:async(name)=>({data:name==='agency_attendance_evidence'?evidence:name==='agency_reimbursement_receipt'?receipt:name==='agency_receipt_upload_ready'?true:{total:1,records:[]}}),storage:{from:()=>({upload:async(_path,file)=>{bytes=file;return {};},download:async()=>{downloads++;return {data:new Blob([bytes],{type:'image/png'})};}})}};
const original=Module._load;
Module._load=function(name,...args){if(name==='@/lib/supabase/server')return {createClient:async()=>client};if(name==='@/lib/app-mode')return {IS_DEMO:false,HAS_CLOUD_CONFIG:true};if(name==='next/navigation')return {unstable_rethrow:()=>{}};return original.call(this,name,...args);};
client.auth={getUser:async()=>({data:{user:auth?{id:'user'}:null}})};
const upload=require('../src/app/api/reembolsos/upload/route.ts');const {prepareReceipt}=require('../src/lib/receipt-image.ts');
const photo=require('../src/app/api/ponto/[id]/photo/route.ts');const receipts=require('../src/app/api/reembolsos/[id]/receipt/route.ts');const history=require('../src/app/api/ponto/history/route.ts');const {canonical}=require('../src/lib/workspace.ts');Module._load=original;
const ctx=id=>({params:Promise.resolve({id})});
test('private thumbnails shrink images, preserve originals and authorize cached reads',async()=>{
 bytes=await sharp({create:{width:1200,height:900,channels:3,background:'#18aaba'}}).png().toBuffer();const originalBytes=Buffer.from(bytes);evidence={foto_url:'private:ponto-evidencias/user/unique-proof.png'};downloads=0;
 const response=await photo.GET(new Request('http://localhost/api/ponto/p1/photo?size=thumb'),ctx('p1'));assert.equal(response.status,200);const thumbnail=Buffer.from(await response.arrayBuffer());const meta=await sharp(thumbnail).metadata();assert.equal(meta.width,160);assert.equal(meta.height,160);assert(thumbnail.length<originalBytes.length);assert.deepEqual(bytes,originalBytes);
 evidence=null;const denied=await photo.GET(new Request('http://localhost/api/ponto/p1/photo?size=thumb'),ctx('p1'));assert.equal(denied.status,404);assert.equal(downloads,1);
});
test('external receipt is returned only with matching content hash',async()=>{
 bytes=Buffer.from('receipt');const hash=createHash('sha256').update(bytes).digest('hex');receipt={comprovante_storage_path:'r1/'+hash+'.pdf',comprovante_sha256:hash};
 const result=await receipts.GET(new Request('http://localhost'),ctx('r1'));assert.equal(result.status,200);assert.equal(Buffer.from(await result.arrayBuffer()).toString(),'receipt');
 bytes=Buffer.from('corrupted');assert.equal((await receipts.GET(new Request('http://localhost'),ctx('r1'))).status,503);
 receipt=null;assert.equal((await receipts.GET(new Request('http://localhost'),ctx('r1'))).status,404);
});
test('history rejects invalid periods, unbounded pages and anonymous access',async()=>{
 for(const query of ['start=2026-02-31','page=-1','page=100001','start=2026-12-14&end=2026-01-01'])assert.equal((await history.GET(new Request('http://localhost/api/ponto/history?'+query))).status,400);
 auth=false;assert.equal((await history.GET(new Request('http://localhost/api/ponto/history'))).status,401);auth=true;
});
test('thumbnail display URLs cannot produce writes to the shared workspace',()=>{
 assert.deepEqual(canonical({id:'p1',foto_url:'/api/ponto/p1/photo',photo_storage_path:'user/proof.jpg',thumbnail_url:'/api/ponto/p1/photo?size=thumb'}),canonical({id:'p1',foto_url:'private:ponto-evidencias/user/proof.jpg',photo_storage_path:'user/proof.jpg'}));
});

test('upload normalizes a large image, stores only a private file reference and rejects invalid input',async()=>{
 bytes=await sharp({create:{width:2200,height:1400,channels:3,background:'#ffaa22'}}).png().toBuffer();
 const request=(body,mime='image/png',origin='http://localhost')=>new Request('http://localhost/api/reembolsos/upload',{method:'POST',headers:{origin,'content-type':mime,'x-receipt-id':'desp-upload'},body});
 const response=await upload.POST(request(bytes));assert.equal(response.status,200);const data=await response.json();assert(!JSON.stringify(data).includes('base64'));assert(data.comprovante_storage_path.startsWith('user/desp-upload/'));assert.equal((await sharp(bytes).metadata()).width,1600);
 assert.equal((await upload.POST(request(Buffer.from('not an image')))).status,400);
 assert.equal((await upload.POST(request(Buffer.from('wrong pdf'),'application/pdf'))).status,400);
 assert.equal((await upload.POST(request(Buffer.from('x'),'image/png','https://foreign.test'))).status,403);
 assert.equal((await upload.POST(request(Buffer.alloc(5*1024*1024+1)))).status,413);
});
test('client compresses photos before sending, preserves PDFs and rejects oversized PDFs',async()=>{
 const bitmap={width:3200,height:2400,close(){this.closed=true;}};let canvas;const oldBitmap=globalThis.createImageBitmap,oldDocument=globalThis.document;
 globalThis.createImageBitmap=async()=>bitmap;globalThis.document={createElement:()=>canvas={width:0,height:0,getContext:()=>({fillRect(){},drawImage(){}}),toBlob:callback=>callback(new Blob(['jpeg'],{type:'image/jpeg'}))}};
 try{const compressed=await prepareReceipt(new File(['source-image'],'print.png',{type:'image/png'}));assert.equal(canvas.width,1600);assert.equal(canvas.height,1200);assert.equal(compressed.type,'image/jpeg');assert.equal(bitmap.closed,true);
 const pdf=new File(['%PDF-1.7'],'receipt.pdf',{type:'application/pdf'});assert.equal(await prepareReceipt(pdf),pdf);await assert.rejects(prepareReceipt(new File([Buffer.alloc(5*1024*1024+1)],'big.pdf',{type:'application/pdf'})),/4 MB/);
 }finally{globalThis.createImageBitmap=oldBitmap;globalThis.document=oldDocument;}
});
