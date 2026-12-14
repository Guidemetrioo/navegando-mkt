import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createClient} from '@supabase/supabase-js';
const hash=(bytes,algorithm='sha256')=>createHash(algorithm).update(bytes).digest('hex');
export async function migrateReceipts(client,{apply=false}={}){
 const report={scanned:0,candidates:0,migrated:0,alreadyExternal:0,bytes:0};
 // Keyset pagination: revisions may change, IDs do not. Includes retained soft-deleted rows.
 let after='';
 for(;;){let query=client.from('agency_records').select('id,data,revision').eq('kind','despesas').order('id').limit(100);if(after)query=query.gt('id',after);const {data,error}=await query;if(error)throw error;
  for(const row of data){report.scanned++;if(row.data.comprovante_storage_path){report.alreadyExternal++;continue;}
   const inline=row.data.comprovante_arquivo;const match=typeof inline==='string'&&/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(inline);if(!match)continue;
   const bytes=Buffer.from(match[3],'base64');if(!bytes.length||bytes.length>5242880)throw new Error('Comprovante inválido: '+row.id);
   const sha=hash(bytes),ext=match[1]==='application/pdf'?'pdf':match[2]==='jpeg'?'jpg':match[2];const path=row.id+'/'+sha+'.'+ext;
   report.candidates++;report.bytes+=bytes.length;if(!apply)continue;
   const bucket=client.storage.from('reembolso-evidencias');const uploaded=await bucket.upload(path,bytes,{contentType:match[1],upsert:false});if(uploaded.error&&!/already exists|duplicate/i.test(uploaded.error.message))throw new Error('Upload falhou; banco preservado: '+row.id);
   const downloaded=await bucket.download(path);if(downloaded.error||!downloaded.data||hash(Buffer.from(await downloaded.data.arrayBuffer()))!==sha)throw new Error('Verificação do arquivo falhou; banco preservado: '+row.id);
   const saved=await client.rpc('agency_externalize_receipt',{p_id:row.id,p_expected:row.revision,p_original_hash:hash(inline,'md5'),p_path:path,p_sha256:sha,p_size:bytes.length});if(saved.error)throw new Error('Banco não alterado para '+row.id+': '+saved.error.message);
   report.migrated++;
  }
  if(data.length<100)break;after=data.at(-1).id;
 }
 return {...report,dryRun:!apply};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const url=process.env.SUPABASE_URL;const key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)throw new Error('Configure explicitamente o ambiente de destino.');
 const apply=process.argv.includes('--apply');const host=new URL(url).hostname;
 if(apply&&!['localhost','127.0.0.1','::1'].includes(host))throw new Error('Esta versão de testes só migra arquivos em Supabase local. Nenhum arquivo foi alterado.');
 console.log(JSON.stringify(await migrateReceipts(createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}),{apply}),null,2));
}
