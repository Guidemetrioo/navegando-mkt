export const RECEIPT_LIMIT=4*1024*1024;

export async function prepareReceipt(file:File):Promise<File>{

 if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type))throw new Error('Selecione uma foto JPG, PNG, WebP ou um PDF.');

 if(file.type==='application/pdf'){if(file.size>RECEIPT_LIMIT)throw new Error('O PDF deve ter até 4 MB.');return file;}

 if(file.size>20*1024*1024)throw new Error('A imagem deve ter até 20 MB antes da compressão.');

 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});

 try{const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Não foi possível preparar a imagem.');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);

 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Não foi possível comprimir a imagem.')),'image/jpeg',0.82));

 if(blob.size>RECEIPT_LIMIT)throw new Error('A imagem comprimida deve ter até 4 MB.');return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});

 }finally{bitmap.close();}

}

export function uploadReceipt(file:File,id:string,onProgress:(progress:number)=>void):Promise<Record<string,string|number>>{

 return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/reembolsos/upload');xhr.timeout=60000;xhr.setRequestHeader('Content-Type',file.type);xhr.setRequestHeader('X-Receipt-Id',id);xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100));};xhr.onerror=()=>reject(new Error('Falha de conexão. O formulário foi preservado.'));xhr.ontimeout=()=>reject(new Error('O envio demorou. Tente novamente.'));xhr.onload=()=>{let result;try{result=JSON.parse(xhr.responseText);}catch{reject(new Error('Não foi possível confirmar o arquivo.'));return;}if(xhr.status>=200&&xhr.status<300)resolve(result);else reject(new Error(result.error||'Não foi possível enviar o comprovante.'));};xhr.send(file);});

}
