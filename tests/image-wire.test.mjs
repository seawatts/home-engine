import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareImageRequest, parseImageResponse, submitImageFixture } from '../scripts/authoring/image-wire.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=','base64');
const jpeg = Buffer.from([255,216,255,217]);
const input = { model:'example/image',prompt:'Fictional room, view from doorway' };
const payload = { data:[{b64_json:png.toString('base64'),media_type:'image/png'}],usage:{cost:0.008} };

test('text and reference request identities are stable and distinguish ordered inputs',()=>{
  assert.equal(prepareImageRequest(input,[png]).key,prepareImageRequest(input,[Buffer.from(png)]).key);
  assert.notEqual(prepareImageRequest(input).key,prepareImageRequest(input,[png]).key);
  assert.notEqual(prepareImageRequest(input,[png,jpeg]).key,prepareImageRequest(input,[jpeg,png]).key);
});
test('reference body contains only inline screened bytes and strict routing',()=>{
  const {body}=prepareImageRequest(input,[png]);
  assert.deepEqual(body.provider,{allow_fallbacks:false,zdr:true,data_collection:'deny'});
  assert.deepEqual(body.input_references,[{type:'image_url',image_url:{url:'data:image/png;base64,'+png.toString('base64')}}]);
  assert.throws(()=>prepareImageRequest(input,['https://example.com/photo.jpg']));
  assert.throws(()=>prepareImageRequest(input,[Buffer.from('bad')]));
  assert.throws(()=>prepareImageRequest(input,Array(5).fill(png)));
});
test('inline bytes and billed usage preserved, absent receipt remains explicit',()=>{
  const r=parseImageResponse(payload,{reservedMicros:10000});
  assert.deepEqual(r.bytes,png);assert.equal(r.costMicros,8000);assert.equal(r.providerRequestId,null);assert.equal(r.withinReservation,true);
  assert.equal(parseImageResponse(payload,{reservedMicros:7000}).withinReservation,false);
  assert.equal(parseImageResponse(payload,{reservedMicros:10000,providerRequestId:'fixture-1'}).providerRequestId,'fixture-1');
});
test('missing costs, URL outputs, wrong mime and noncanonical base64 rejected',()=>{
  const options={reservedMicros:10000};
  for(const p of [{...payload,usage:undefined},{...payload,usage:{cost:-1}},{...payload,data:[{url:'https://example.com/image'}]},{...payload,data:[{...payload.data[0],media_type:'image/jpeg'}]},{...payload,data:[{b64_json:'!!!!'}]},{...payload,data:[payload.data[0],payload.data[0]]}]) assert.throws(()=>parseImageResponse(p,options));
});
test('injected fixture transport receives one request; zero reservation never submits',async()=>{
  let calls=0;
  const transport=async body=>{calls++;assert.equal(body.model,input.model);return {payload,providerRequestId:'fixture-1'};};
  await assert.rejects(submitImageFixture({input,transport,reservedMicros:0}));
  assert.equal(calls,0);
  const r=await submitImageFixture({input,references:[png],transport,reservedMicros:10000});
  assert.equal(calls,1);assert.equal(r.providerRequestId,'fixture-1');assert.deepEqual(r.bytes,png);
});
test('ambiguous transport failure does not retry',async()=>{
  let calls=0;await assert.rejects(submitImageFixture({input,reservedMicros:10000,transport:async()=>{calls++;throw Error('timeout');}}));assert.equal(calls,1);
});
