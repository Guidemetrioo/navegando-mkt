import { receiptReference } from '@/lib/reimbursement-receipt';
import { reverseStreet } from '@/lib/server/geocoding';
import { createHash } from 'node:crypto';
import {
  ApiError,
  apiFailure,
  checkOrigin,
  privateHeaders,
  readJson,
  requireMember,
  requireIdentity,
  signEvidence,
} from '@/lib/server/workspace-api';
import { scopeSnapshotForMember, validateChanges } from '@/lib/workspace';
import type { CloudSnapshot } from '@/lib/workspace';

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

export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const { supabase, user, snapshot: currentSnapshot, schemaVersion } = await requireMember({ compact: true });
    const body = (await readJson(request)) as { changes?: unknown; requestId?: unknown };
    if (
      typeof body?.requestId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId)
    )
      throw new ApiError(400, 'Identificador da operação inválido.');
    try {
      validateChanges(body.changes);
    } catch (error) {
      throw new ApiError(400, error instanceof Error ? error.message : 'Dados inválidos.');
    }

    // Reject the complete batch before uploading evidence; never acknowledge discarded rows.
    if (schemaVersion < 3 && body.changes.some(row => row.kind === 'banco_horas')) {
      throw new ApiError(503, 'Banco de horas ainda não foi atualizado na base central. Execute a migração 007; nenhuma alteração deste lote foi confirmada.');
    }

    const inputHash = createHash('sha256').update(JSON.stringify(body.changes)).digest('hex');
    if (schemaVersion >= 3) {
      const previous = await supabase.rpc('agency_request_result', {
        p_request: body.requestId,
        p_input_hash: inputHash,
      });
      if (previous.error) {
        if (previous.error.code === '22023')
          throw new ApiError(
            409,
            'Esta operação já foi utilizada com outro conteúdo. Preserve o rascunho e confira os registros.'
          );
        throw new ApiError(
          503,
          'Não foi possível conferir a confirmação anterior. Tente novamente sem duplicar o cadastro.'
        );
      }
      if (previous.data) {
        const scopedPrevious = scopeSnapshotForMember(previous.data as CloudSnapshot);
        return Response.json(await signEvidence(scopedPrevious, supabase), {
          headers: privateHeaders,
        });
      }
    }

    // Restore unchanged protected attachments only after checking the original retry hash.
    // Never persist the UI reference or let it refer to another reimbursement.
    for (const row of body.changes) {
      if (row.kind !== 'despesas' || !row.data) continue;
      const reference = receiptReference(row.data.comprovante_arquivo);
      if (!reference) continue;
      const original = currentSnapshot.records.find(record => record.kind === 'despesas' && record.id === row.id);
      if (reference.id !== row.id || !original || original.revision !== row.expected) throw new ApiError(409, 'O comprovante mudou. Atualize os dados antes de tentar novamente.');
      let proof = original.data.comprovante_arquivo;
      if (typeof proof !== 'string' || !proof.startsWith('data:')) {
        const attachment = await supabase.rpc('agency_reimbursement_receipt', { p_id: row.id });
        if (attachment.error) throw new ApiError(503, 'Não foi possível conferir o comprovante. Nenhuma alteração foi salva.');
        proof = attachment.data?.comprovante_arquivo;
      }
      if (typeof proof !== 'string' || !proof.startsWith('data:')) throw new ApiError(409, 'O comprovante mudou. Atualize os dados antes de tentar novamente.');
      row.data.comprovante_arquivo = proof;
    }

    for (const row of body.changes) {
      if (row.kind !== 'pontos' || !row.data) continue;
      const photo = String(row.data.foto_url || '');
      const match = /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(photo);
      if (!match || row.data.employee_id === undefined)
        throw new ApiError(400, 'Foto real obrigatória.');
      const bytes = Buffer.from(match[2], 'base64');
      if (bytes.length < 100 || bytes.length > 1_048_576)
        throw new ApiError(400, 'A foto deve ter até 1 MB.');
      const isImage =
        match[1] === 'jpeg'
          ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
          : match[1] === 'png'
            ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
            : bytes.toString('ascii', 0, 4) === 'RIFF' &&
              bytes.toString('ascii', 8, 12) === 'WEBP';
      if (!isImage) throw new ApiError(400, 'Formato da foto inválido.');
      const path = `${user.id}/${body.requestId}/${row.id}.${match[1]}`;
      const upload = await supabase.storage
        .from('ponto-evidencias')
        .upload(path, bytes, { contentType: `image/${match[1]}`, upsert: false });
      if (upload.error && !/already exists|duplicate/i.test(upload.error.message))
        throw new ApiError(503, 'A foto não foi armazenada. O ponto ainda não foi confirmado.');
      row.data.foto_url = `private:ponto-evidencias/${path}`;
      row.data.photo_storage_path = path;
      const address = await reverseStreet(Number(row.data.latitude), Number(row.data.longitude));
      delete row.data.rua;
      delete row.data.endereco;
      delete row.data.endereco_fonte;
      if (address) {
        row.data.rua = address.street;
        row.data.endereco = address.address;
        row.data.endereco_fonte = address.provider;
      }
      row.data.evidence_sha256 = createHash('sha256').update(bytes).digest('hex');
    }

    const result =
      schemaVersion >= 3
        ? await supabase.rpc('agency_commit_checked', {
            p_changes: body.changes,
            p_request: body.requestId,
            p_input_hash: inputHash,
          })
        : await supabase.rpc('agency_commit', {
            p_changes: body.changes,
            p_request: body.requestId,
          });

    if (result.error) {
      const conflict = ['40001', '23505', '23514', '22023'].includes(result.error.code);
      if (result.error.code === '42501')
        throw new ApiError(403, 'Você não tem permissão para esta alteração.');
      if (conflict) throw new ApiError(409, result.error.message);
      if (result.error.code === 'P0001') throw new ApiError(422, result.error.message);
      throw new ApiError(503, 'Falha na base central. A operação não foi confirmada.');
    }

    const scopedResult = scopeSnapshotForMember(result.data as CloudSnapshot);
    return Response.json(await signEvidence(scopedResult, supabase), {
      headers: privateHeaders,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
