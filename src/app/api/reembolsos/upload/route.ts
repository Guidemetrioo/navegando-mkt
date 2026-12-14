import sharp from 'sharp';

import {createHash} from 'node:crypto';

import {ApiError,apiFailure,checkOrigin,privateHeaders,requireActiveIdentity} from '@/lib/server/workspace-api';

const LIMIT=4*1024*1024;

export async function POST(request:Request){try{

 checkOrigin(request);const {supabase,user}=await requireActiveIdentity();

 const id=request.headers.get('x-receipt-id')||'',mime=request.headers.get('content-type')||'';

 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id)||!['image/jpeg','image/png','image/webp','application/pdf'].includes(mime))throw new ApiError(400,'Comprovante inválido.');

 const ready=await supabase.rpc('agency_receipt_upload_ready');if(ready.error||ready.data!==true)throw new ApiError(503,'Os anexos precisam ser ativados na base de testes. O formulário foi preservado.');

 if(Number(request.headers.get('content-length')||0)>LIMIT)throw new ApiError(413,'O arquivo deve ter até 4 MB.');

 const reader=request.body?.getReader();if(!reader)throw new ApiError(400,'Selecione um arquivo.');const chunks:Uint8Array[]=[];let size=0;

 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>LIMIT){await reader.cancel();throw new ApiError(413,'O arquivo deve ter até 4 MB.');}chunks.push(value);}

 if(!size)throw new ApiError(400,'Arquivo vazio.');let bytes:Buffer=Buffer.concat(chunks);let storedMime=mime,ext='pdf';

 if(mime==='application/pdf'){if(bytes.subarray(0,5).toString()!=='%PDF-')throw new ApiError(400,'PDF inválido.');}

 else{try{bytes=await sharp(bytes,{limitInputPixels:24000000}).rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:82}).toBuffer();storedMime='image/jpeg';ext='jpg';}catch{throw new ApiError(400,'A imagem não pôde ser lida. Selecione outra foto.');}}

 if(bytes.length>LIMIT)throw new ApiError(413,'O arquivo deve ter até 4 MB.');
 const sha=createHash('sha256').update(bytes).digest('hex'),path=user.id+'/'+id+'/'+sha+'.'+ext;const bucket=supabase.storage.from('reembolso-evidencias');

 const uploaded=await bucket.upload(path,bytes,{contentType:storedMime,upsert:false});if(uploaded.error&&!/already exists|duplicate/i.test(uploaded.error.message))throw new ApiError(503,'Não foi possível salvar o arquivo. Tente novamente.');

 const verified=await bucket.download(path);if(verified.error||!verified.data||createHash('sha256').update(Buffer.from(await verified.data.arrayBuffer())).digest('hex')!==sha)throw new ApiError(503,'Não foi possível confirmar o arquivo. Tente novamente.');

 return Response.json({comprovante_arquivo:'private:reembolso-evidencias/'+id+'/'+storedMime,comprovante_storage_path:path,comprovante_sha256:sha,comprovante_size:bytes.length},{headers:privateHeaders});

}catch(error){return apiFailure(error);}}
