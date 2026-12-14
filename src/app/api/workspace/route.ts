import { ApiError, apiFailure, privateHeaders, requireMember, requireIdentity, signEvidence } from '@/lib/server/workspace-api';
import { scopeSnapshotForMember } from '@/lib/workspace';
import {commitWorkspace} from '@/lib/server/workspace-commit';

export async function GET(request?: Request) {
  try {
    // Capture the token BEFORE the snapshot: a concurrent commit can only cause
    // an extra refresh, never an old snapshot tagged with a newer version.
    const identity = await requireIdentity();
    const identityClient = identity.supabase;
    const changed = await identityClient.rpc('agency_workspace_change_token');
    if (changed.error?.code === '42501') throw new ApiError(403, 'Sua conta precisa estar ativa e vinculada à equipe.');
    const token = typeof changed.data === 'string' && /^[a-f0-9]{32}$/.test(changed.data) ? '"' + changed.data + '"' : null;
    if (token && request?.headers.get('if-none-match') === token)
      return new Response(null, { status: 304, headers: { ...privateHeaders, ETag: token } });
    const { supabase, snapshot } = await requireMember({ identity, compact: true });
    const scoped = scopeSnapshotForMember(snapshot);
    return Response.json(await signEvidence(scoped, supabase), { headers: { ...privateHeaders, ...(token ? { ETag: token } : {}) } });
  } catch (error) {
    return apiFailure(error);
  }
}

export async function POST(request:Request){return commitWorkspace(request);}
