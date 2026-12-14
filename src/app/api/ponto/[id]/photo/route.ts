import sharp from 'sharp';
import {ApiError,apiFailure,privateHeaders,requireIdentity,requireMember} from '@/lib/server/workspace-api';
import {scopeSnapshotForMember} from '@/lib/workspace';
const thumbnails=new Map<string,Uint8Array>();
export async function GET(request:Request,context:{params:Promise<{id:string}>}){try{
 const {id}=await context.params;if(!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw new ApiError(400,'Foto inválida.');
 const identity=await requireIdentity();const result=await identity.supabase.rpc('agency_attendance_evidence',{p_id:id});let evidence=result.data;
 if(['PGRST202','42883'].includes(result.error?.code||'')){const {snapshot}=await requireMember({identity,compact:true});evidence=scopeSnapshotForMember(snapshot).records.find(r=>r.kind==='pontos'&&r.id===id)?.data;}
 else if(result.error)throw new ApiError(result.error.code==='42501'?403:503,'Não foi possível consultar a foto.');
 if(!evidence)throw new ApiError(404,'Foto não encontrada ou sem acesso.');
 const path=typeof evidence.foto_url==='string'&&evidence.foto_url.startsWith('private:ponto-evidencias/')?evidence.foto_url.slice('private:ponto-evidencias/'.length):evidence.photo_storage_path;
 if(typeof path!=='string'||path.includes('..')||path.startsWith('/'))throw new ApiError(404,'Foto não disponível.');
 const thumb=new URL(request.url).searchParams.get('size')==='thumb';const key=path+':'+(evidence.evidence_sha256||'');
 // Authorize every request before consulting the bounded private image cache.
 let bytes=thumb?thumbnails.get(key):undefined;let mime='image/jpeg';
 if(!bytes){const file=await identity.supabase.storage.from('ponto-evidencias').download(path);if(file.error||!file.data)throw new ApiError(503,'Não foi possível carregar a foto.');if(file.data.size>5242880)throw new ApiError(413,'Foto acima do limite.');
 const original=Buffer.from(await file.data.arrayBuffer());mime=file.data.type||'image/jpeg';bytes=thumb?await sharp(original,{limitInputPixels:16000000}).rotate().resize(160,160,{fit:'cover',withoutEnlargement:true}).jpeg({quality:65}).toBuffer():original;
 if(thumb){mime='image/jpeg';if(thumbnails.size>=64)thumbnails.delete(thumbnails.keys().next().value!);thumbnails.set(key,bytes);}}
 return new Response(new Uint8Array(bytes),{headers:{...privateHeaders,'Content-Type':mime,'X-Content-Type-Options':'nosniff','Content-Disposition':'inline'}});
}catch(error){return apiFailure(error);}}
