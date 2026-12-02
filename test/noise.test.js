import test from 'node:test';
import assert from 'node:assert/strict';
import {pickEvent, normalizeMix, defaultMix} from '../public/noise.js';
test('muted channels never enter the event schedule',()=>{
 assert.equal(pickEvent([100,0,0,0,0]),null);
 assert.equal(pickEvent([0,0,50,0,0]),'paper');
 assert.equal(pickEvent([0,5,0,5,0],()=>.99),'cough');
});
test('saved mixer settings are normalized safely',()=>{
 assert.deepEqual(normalizeMix({}),defaultMix());
 assert.deepEqual(normalizeMix({levels:[-1,250,33,0,4],volume:170,profile:'unknown'}),{levels:[0,100,33,0,4],volume:100,profile:'standard'});
});
