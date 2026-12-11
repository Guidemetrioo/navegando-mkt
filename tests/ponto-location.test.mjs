import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);require('./load-ts.cjs');
const {pontoLocationBlock, LOCATION_OPTIONS}=require('../src/lib/ponto-location.ts');
const {pontoDateRange}=require('../src/lib/ponto-date-range.ts');
const now=Date.now();
const valid={latitude:-23.5,longitude:-46.6,accuracy:0.4,timestamp:now};
test('GPS must be granted, recognized and recent even after a photo was captured',()=>{
 assert.equal(pontoLocationBlock(valid,'granted',false,now),null);
 for(const state of ['prompt','denied','unsupported']) assert.ok(pontoLocationBlock(valid,state,false,now));
 assert.ok(pontoLocationBlock(valid,'granted',true,now));
 for(const patch of [{latitude:null},{longitude:NaN},{latitude:91},{accuracy:0},{accuracy:Infinity},{timestamp:null},{timestamp:now-120001},{timestamp:now+6000}]) assert.ok(pontoLocationBlock({...valid,...patch},'granted',false,now));
 assert.equal(LOCATION_OPTIONS.maximumAge,0);
});
test('GPS recognition is independent of reverse geocoding or restaurant selection',()=>{
 assert.equal(pontoLocationBlock(valid,'granted',false,now),null);
});
test('date presets handle year changes, leap years and month boundaries',()=>{
 assert.deepEqual(pontoDateRange('last-month','2026-01-10'),{start:'2025-12-01',end:'2025-12-31'});
 assert.deepEqual(pontoDateRange('last-month','2024-03-01'),{start:'2024-02-01',end:'2024-02-29'});
 assert.deepEqual(pontoDateRange('three-months','2026-01-10'),{start:'2025-11-01',end:'2026-01-10'});
 assert.deepEqual(pontoDateRange('month','2026-12-10'),{start:'2026-12-01',end:'2026-12-10'});
});
