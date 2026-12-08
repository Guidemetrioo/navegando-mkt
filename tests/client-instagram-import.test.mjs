import test from 'node:test';
import assert from 'node:assert/strict';
import {parseInstagramClientList,normalizeClientName} from '../src/lib/client-instagram-import.ts';
test('extracts exact Instagram profile handles and discards tracking parameters',()=>{
 const rows=parseInstagramClientList('01 - Flor do Paraíso - https://www.instagram.com/flordoparaisooficial?bqrl=abc\n02 - Loja - https://instagram.com/lkbeauty.shop/');
 assert.equal(rows[0].handle,'flordoparaisooficial');assert.equal(rows[1].handle,'lkbeauty.shop');
});
test('missing profiles remain pending and duplicate source numbering loses no rows',()=>{
 const rows=parseInstagramClientList('19 - Restaurante A - ?\n19 - Restaurante B - https://instagram.com/teste_2');
 assert.equal(rows.length,2);assert.equal(rows[0].handle,null);assert.equal(rows[1].handle,'teste_2');
});
test('rejects posts, lookalike domains and multiple path segments',()=>{
 for(const url of ['https://instagram.com.evil.test/loja','https://instagram.com/p/abc','https://instagram.com/reel/abc','https://instagram.com/loja/abc'])assert.equal(parseInstagramClientList('01 - Loja - '+url)[0].handle,null);
});
test('normalizes accents and punctuation without conflating separate units',()=>{
 assert.equal(normalizeClientName('Flor do Paraíso'),'flor do paraiso');assert.equal(normalizeClientName("Hippo’s Burger"),'hippos burger');assert.notEqual(normalizeClientName('Low BBQ Brooklin'),normalizeClientName('Low BBQ Pinheiros'));
});
