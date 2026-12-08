import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeClientContent,
  normalizeInstagramHandle,
  summarizePortfolioContent,
} from '../src/lib/content-analytics.ts';

test('normalizeInstagramHandle accepts handles and profile URLs consistently', () => {
  assert.equal(normalizeInstagramHandle('@LeBife.Oficial'), 'lebife.oficial');
  assert.equal(normalizeInstagramHandle('https://www.instagram.com/legadoparrilla/?hl=pt'), 'legadoparrilla');
  assert.equal(normalizeInstagramHandle('   '), '');
});

test('analyzeClientContent computes avg views, percent delta, and critical engagement status', () => {
  const criticalClient = { id: 'c1', nome: 'Restaurante Critico', instagram_handle: '@critico', meta_views_video: 20000 };
  const okClient = { id: 'c2', nome: 'Restaurante Forte', instagram_handle: '@forte', meta_views_video: 10000 };
  const attentionClient = { id: 'c3', nome: 'Restaurante Atencao', instagram_handle: '@atencao', meta_views_video: 10000 };
  const emptyClient = { id: 'c4', nome: 'Sem Reels' };

  const reels = [
    { id: 'r1', client_id: 'c1', instagram_media_id: 'm1', permalink: '', caption: '', published_at: '2026-12-01T12:00:00Z', plays: 6000, reach: 6000, likes: 100, comments: 5, shares: 0, saved: 0, engagement_rate: 1.75 },
    { id: 'r2', client_id: 'c1', instagram_media_id: 'm2', permalink: '', caption: '', published_at: '2026-12-03T12:00:00Z', plays: 10000, reach: 10000, likes: 200, comments: 15, shares: 0, saved: 0, engagement_rate: 2.15 },
    { id: 'r3', client_id: 'c2', instagram_media_id: 'm3', permalink: '', caption: '', published_at: '2026-12-04T12:00:00Z', plays: 15000, reach: 15000, likes: 500, comments: 30, shares: 0, saved: 0, engagement_rate: 3.53 },
    { id: 'r4', client_id: 'c3', instagram_media_id: 'm4', permalink: '', caption: '', published_at: '2026-12-04T12:00:00Z', plays: 8000, reach: 8000, likes: 150, comments: 10, shares: 0, saved: 0, engagement_rate: 2 },
  ];

  const c1 = analyzeClientContent(criticalClient, reels);
  assert.equal(c1.avgViews, 8000);
  assert.equal(c1.deltaPercent, -60);
  assert.equal(c1.status, 'critico');

  const c2 = analyzeClientContent(okClient, reels);
  assert.equal(c2.avgViews, 15000);
  assert.equal(c2.deltaPercent, 50);
  assert.equal(c2.status, 'na_meta');

  const c3 = analyzeClientContent(attentionClient, reels);
  assert.equal(c3.avgViews, 8000);
  assert.equal(c3.deltaPercent, -20);
  assert.equal(c3.status, 'atencao');

  const c4 = analyzeClientContent(emptyClient, reels);
  assert.equal(c4.status, 'sem_dados');

  const summary = summarizePortfolioContent([c1, c2, c3, c4]);
  assert.equal(summary.totalClients, 4);
  assert.equal(summary.withHandle, 3);
  assert.equal(summary.criticos, 1);
  assert.equal(summary.atencao, 1);
  assert.equal(summary.naMeta, 1);
  assert.equal(summary.semDados, 1);
});
