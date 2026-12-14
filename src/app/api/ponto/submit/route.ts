import {commitWorkspace} from '@/lib/server/workspace-commit';
export async function POST(request:Request){
 const started=performance.now();const response=await commitWorkspace(request,true);
 const durationMs=Math.round(performance.now()-started);
 response.headers.set('Server-Timing',`attendance;dur=${durationMs}`);
 console.info(JSON.stringify({event:'attendance_submission',status:response.status,durationMs,at:new Date().toISOString()}));
 return response;
}
