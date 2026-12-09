import test from 'node:test';
import assert from 'node:assert/strict';
import { isEventOverdue } from '../src/lib/operational-deadline.ts';

test('overdue starts only after the scheduled end in Sao Paulo, including a recording later today', () => {
  const event = { data: '2026-12-09', hora_fim: '12:00', status: 'agendado' };
  assert.equal(isEventOverdue(event, Date.parse('2026-12-09T14:59:59Z')), false);
  assert.equal(isEventOverdue(event, Date.parse('2026-12-09T15:00:00Z')), false);
  assert.equal(isEventOverdue(event, Date.parse('2026-12-09T15:00:01Z')), true);
});

test('cancelled, future and invalid appointments are never overdue', () => {
  const now = Date.parse('2026-12-09T15:00:01Z');
  assert.equal(isEventOverdue({data:'2026-12-08',hora_fim:'12:00',status:'cancelado'}, now), false);
  assert.equal(isEventOverdue({data:'2026-12-10',hora_fim:'12:00:00',status:'agendado'}, now), false);
  assert.equal(isEventOverdue({data:'invalid',hora_fim:'12:00',status:'agendado'}, now), false);
});
