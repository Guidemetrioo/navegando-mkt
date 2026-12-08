import {createClient} from '@supabase/supabase-js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {parseInstagramClientList,normalizeClientName} from '../src/lib/client-instagram-import.ts';
import {encryptBackup,decryptBackup} from './backup-codec.mjs';
const value=flag=>{const i=process.argv.indexOf(flag);return i>=0?process.argv[i+1]:null;};
if(!value('--input')||!value('--out'))throw new Error('Use --input lista.txt --out pasta; --apply apenas depois de conferir o plano.');
const apply=process.argv.includes('--apply');
const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url?.startsWith('https://')||!key)throw new Error('Configure o ambiente administrativo local.');
const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const {data:records,error}=await client.from('agency_records').select('id,data,revision').eq('kind','clients').is('deleted_at',null);
if(error)throw new Error('Não foi possível consultar os restaurantes: '+error.code);
const rows=parseInstagramClientList(await readFile(value('--input'),'utf8'));
const aliases={
 'sloop burguer':'Sloop Burger','mineiro prime':'O Mineiro Prime','pecatto':'Pecatto Bar e Restaurante',
 'hippos pizza':"Hippo's Pizzaria",'a casinha':'A casinha bar','lk beauty':'Lk',
 'mr cheney':'Mr. Cheney Shopping Eldorado','sampa':'Sampa Burger','franco':'Franco Gastrobar',
 'pousada sdesign':'Hotel SDesign Paraty','oue sushi':'OUE','portinha':'Portinha Hambúrgueria',
 'varandas espeto':'Varandas','bela paulista':'Padaria Bella Paulista','central do hamburguer':'Central',
 'red rose motel':'Red Rose','pontremoli':'Restaurante Pontremoli','five burguer':'Five Burger',
 'momo poke':'Pokes Momo','milionnaires':'Millionnaire Sports Bar','padavi':'Padaví Boulangerie',
 'delicias do parque':'Padaria Delícias do Parque',
};
// User explicitly asked to leave multi-unit brands and Real unresolved.
const deferred=new Set(['la braciera','low bbq','santo mar','spolpas','crepefy','real']);
const plan=[],seen=new Map();
for(const row of rows){
 const nameKey=normalizeClientName(row.name);
 if(!row.handle){plan.push({...row,status:'pending'});continue;}
 if(deferred.has(nameKey)){plan.push({...row,status:'pending',reason:'Aguardando indicação da unidade pelo usuário'});continue;}
 const lookup=normalizeClientName(aliases[nameKey]||row.name);
 const matches=records.filter(record=>normalizeClientName(record.data.nome||'')===lookup);
 if(matches.length!==1){plan.push({...row,status:'pending',reason:matches.length?'Mais de um cadastro correspondente':'Sem correspondência segura no cadastro'});continue;}
 const record=matches[0],old=String(record.data.instagram_handle||'').replace(/^@/,'').toLowerCase();
 if(seen.has(record.id)&&seen.get(record.id)!==row.handle){throw new Error('Dois perfis diferentes para o mesmo restaurante. Nenhuma alteração aplicada.');}
 seen.set(record.id,row.handle);
 const status=old===row.handle?'unchanged':old?'conflict':'ready';
 plan.push({...row,id:record.id,registeredName:record.data.nome,previousHandle:old,revision:record.revision,status});
}
const out=resolve(value('--out'));await mkdir(out,{recursive:true});
const report={createdAt:new Date().toISOString(),sourceRows:rows.length,apply,plan,updated:[],conflicts:[]};
await writeFile(join(out,'plano-instagram.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({rows:rows.length,ready:plan.filter(r=>r.status==='ready').length,unchanged:plan.filter(r=>r.status==='unchanged').length,pending:plan.filter(r=>r.status==='pending').map(r=>({name:r.name,reason:r.reason})),conflicts:plan.filter(r=>r.status==='conflict')},null,2));
if(apply) {
if(!process.env.BACKUP_ENCRYPTION_KEY)throw new Error('Configure a chave de backup antes de aplicar.');
const ready=plan.filter(r=>r.status==='ready');
const before=records.filter(r=>ready.some(p=>p.id===r.id));
const backup=encryptBackup({scope:'clients-before-instagram-import',createdAt:report.createdAt,records:before},process.env.BACKUP_ENCRYPTION_KEY);
if(decryptBackup(backup,process.env.BACKUP_ENCRYPTION_KEY).records.length!==before.length)throw new Error('Verificação do backup falhou.');
await writeFile(join(out,'clientes-antes-instagram.backup'),backup,{flag:'wx'});
try {
 for(const entry of ready){
  const previous=records.find(r=>r.id===entry.id);
  const {data,error}=await client.from('agency_records').update({data:{...previous.data,instagram_handle:'@'+entry.handle},revision:previous.revision+1,updated_at:new Date().toISOString()}).eq('kind','clients').eq('id',entry.id).eq('revision',previous.revision).is('deleted_at',null).select('id');
  if(error)throw new Error('Atualização interrompida: '+error.code);
  if(data?.length!==1){report.conflicts.push(entry.registeredName);continue;}
  report.updated.push({id:entry.id,name:entry.registeredName,handle:'@'+entry.handle});
 }
 const {data:verified,error}=await client.from('agency_records').select('id,data,revision').eq('kind','clients').is('deleted_at',null);
 if(error||report.updated.some(entry=>verified.find(row=>row.id===entry.id)?.data.instagram_handle!==entry.handle))throw new Error('Conferência final pendente; consulte o relatório.');
 console.log('Perfis gravados e conferidos: '+report.updated.length);
} finally {await writeFile(join(out,'resultado-instagram.json'),JSON.stringify(report,null,2));}

}
