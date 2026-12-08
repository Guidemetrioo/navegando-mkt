import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleCalendarDay, compareOperationalDates } from '../src/lib/calendar-focus.ts';
test('calendar opens on today in the visible current month', () => {
 assert.equal(visibleCalendarDay(2026,11,undefined,'2026-12-07'),'2026-12-07');
});
test('navigating to another month never keeps an invisible selected date', () => {
 assert.equal(visibleCalendarDay(2026,10,'2026-12-07','2026-12-07'),'2026-11-01');
 assert.equal(visibleCalendarDay(2027,0,'2026-12-31','2026-12-07'),'2027-01-01');
});
test('explicit choices in the visible month win over today', () => {
 assert.equal(visibleCalendarDay(2026,11,'2026-12-18','2026-12-07'),'2026-12-18');
});
test('priorities show today, upcoming, then recent past without dropping any dates', () => {
 const days=['2026-12-01','2026-12-09','2026-12-07','2026-12-06','2026-12-08'];
 assert.deepEqual(days.sort((a,b)=>compareOperationalDates(a,b,'2026-12-07')),['2026-12-07','2026-12-08','2026-12-09','2026-12-06','2026-12-01']);
});

import { reportCompletionGradient } from '../src/lib/calendar-focus.ts';
test('completion colors distinguish none, all and no scheduled recordings', () => {
 assert.equal(reportCompletionGradient(0,0),undefined);
 assert.match(reportCompletionGradient(0,3),/244, 63, 94/);
 assert.doesNotMatch(reportCompletionGradient(0,3),/16, 185, 129/);
 assert.match(reportCompletionGradient(3,3),/16, 185, 129/);
 assert.doesNotMatch(reportCompletionGradient(3,3),/244, 63, 94/);
});
test('mixed gradients have their exact midpoint at half, one third and two thirds', () => {
 for (const [done,total] of [[1,2],[1,3],[2,3],[1,200]]) {
  const gradient=reportCompletionGradient(done,total);
  const stops=[...gradient.matchAll(/([\d.]+)%/g)].map(match=>Number(match[1]));
  assert.ok(Math.abs((stops[1]+stops[2])/2-done/total*100)<1e-12);
  assert.ok(stops.every(stop=>stop>=0&&stop<=100));
 }
});
test('completion fill rejects non-finite data and clamps counts to safe colors', () => {
 assert.equal(reportCompletionGradient(NaN,3),undefined);
 assert.equal(reportCompletionGradient(1,Infinity),undefined);
 assert.equal(reportCompletionGradient(-1,3),reportCompletionGradient(0,3));
 assert.equal(reportCompletionGradient(4,3),reportCompletionGradient(3,3));
});
