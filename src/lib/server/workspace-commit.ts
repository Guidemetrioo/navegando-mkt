import {todayInSaoPaulo} from '@/lib/date-utils';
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
  requireActiveIdentity,
  signEvidence,
} from '@/lib/server/workspace-api';
import { scopeSnapshotForMember, validateChanges } from '@/lib/workspace';
import type { CloudSnapshot } from '@/lib/workspace';

export async function commitWorkspace(request: Request, attendanceOnly = false) {
  try {
    checkOrigin(request);
    const context = attendanceOnly ? await (async()=>{
      const identity=await requireActiveIdentity();
      const version=await identity.supabase.rpc('agency_workspace_version');
      if(version.error || version.data!==3)throw new ApiError(503,'Não foi possível verificar a base para registrar o ponto.');
      // The commit RPC enforces identity, permissions, sequence, GPS and evidence.
      // Attendance does not need the full workspace as a prerequisite to submission.
      return {...identity,schemaVersion:3,snapshot:{member:{user_id:identity.user.id,employee_id:'',role:'interno'},records:[]} as CloudSnapshot};
    })() : await requireMember({ compact: true });
    const {supabase,user,snapshot:currentSnapshot,schemaVersion}=context;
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

    if (attendanceOnly && (body.changes.length !== 1 || body.changes[0].kind !== 'pontos' || body.changes[0].expected !== 0 || !body.changes[0].data)) throw new ApiError(400, 'Esta rota aceita somente uma nova batida de ponto.');
    const attendanceId=body.changes[0]?.id;
    const responseSnapshot = (snapshot: CloudSnapshot) => attendanceOnly ? {...snapshot, records:snapshot.records.filter(row=>row.kind==='pontos' && row.id===attendanceId)} : snapshot;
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
        return Response.json(await signEvidence(responseSnapshot(scopedPrevious), supabase), {
          headers: privateHeaders,
        });
      }
    }

    // A previously committed request was returned above. Never silently move an
    // unsent old-day punch to today's server timestamp during draft recovery.
    if(attendanceOnly){const captured=body.changes[0].data?.data_hora;const time=new Date(typeof captured==='string'?captured:'');if(!Number.isFinite(time.getTime())||todayInSaoPaulo(time)!==todayInSaoPaulo())throw new ApiError(422,'Esta tentativa é de outro dia. Preserve-a e solicite um ajuste de ponto à pessoa responsável.');}

    // Restore unchanged protected attachments only after checking the original retry hash.
    // Never persist the UI reference or let it refer to another reimbursement.
    for (const row of body.changes) {
      if (row.kind !== 'despesas' || !row.data) continue;
      const reference = receiptReference(row.data.comprovante_arquivo);
      if (!reference) continue;
      // Database verifies the uploader and immutable Storage object for new attachments.
      if(row.expected===0 && reference.id===row.id && row.data.comprovante_storage_path)continue;
      const original = currentSnapshot.records.find(record => record.kind === 'despesas' && record.id === row.id);
      if (reference.id !== row.id || !original || original.revision !== row.expected) throw new ApiError(409, 'O comprovante mudou. Atualize os dados antes de tentar novamente.');
      if(typeof original.data.comprovante_storage_path==='string'){
        row.data.comprovante_arquivo=original.data.comprovante_arquivo;
        row.data.comprovante_storage_path=original.data.comprovante_storage_path;
        row.data.comprovante_sha256=original.data.comprovante_sha256;
        row.data.comprovante_size=original.data.comprovante_size;
        continue;
      }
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
      const address = attendanceOnly ? null : await reverseStreet(Number(row.data.latitude), Number(row.data.longitude));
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
    return Response.json(await signEvidence(responseSnapshot(scopedResult), supabase), {
      headers: privateHeaders,
    });
  } catch (error) {
    return apiFailure(error);
  }
}
