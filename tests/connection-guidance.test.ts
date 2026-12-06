import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectionGuidance } from '../src/connection-guidance';

test('closed acceptance asks about intent instead of unconditionally opening or presenting a URL', () => {
  const guidance = connectionGuidance(false, 'waiting-for-AI');
  assert.equal(guidance.bootstrapReady, false);
  assert.deepEqual(guidance.nextAction, { kind: 'ask-user', topic: 'new-or-manual-pairing-vs-recovery' });
  assert.match(guidance.message, /Do not present the URL/);
  assert.match(guidance.message, /obtain user approval/);
  assert.match(guidance.message, /desk_pairing_restore/);
  assert.match(guidance.message, /record is lost/);
});

test('open acceptance directs browser connection and verification, not claims of success', () => {
  const guidance = connectionGuidance(false, 'new-pairing-open');
  assert.equal(guidance.bootstrapReady, true);
  assert.deepEqual(guidance.nextAction, { kind: 'browser-connect', verifyWith: 'desk_connection_info' });
  assert.match(guidance.message, /additional endpoint/);
  assert.match(guidance.message, /browserConnected:true/);
});

test('registered credentials without a browser wait for reconnection without automatic replacement', () => {
  const guidance = connectionGuidance(false, 'paired');
  assert.equal(guidance.bootstrapReady, false);
  assert.deepEqual(guidance.nextAction, { kind: 'wait-for-browser', verifyWith: 'desk_connection_info' });
  assert.match(guidance.message, /Do not open new acceptance automatically/);
});

test('a connected browser directs listing targets and retaining records by ID', () => {
  const guidance = connectionGuidance(true, 'paired');
  assert.equal(guidance.bootstrapReady, false);
  assert.deepEqual(guidance.nextAction, { kind: 'call-tool', tool: 'desk_connections' });
  assert.match(guidance.message, /privately/);
  assert.match(guidance.message, /desk_connections/);
});

test('offline and changing listeners never advertise pairing readiness or browser actions',()=>{
 for(const state of ['waiting-for-AI','new-pairing-open','paired'] as const){
  const offline=connectionGuidance(false,state,false);
  assert.equal(offline.bootstrapReady,false);assert.equal(offline.nextAction.topic,'listener-recovery');
  assert.match(offline.message,/desk_port_set/);assert.match(offline.message,/original host\/port/);
  const changing=connectionGuidance(true,state,true,true);
  assert.equal(changing.bootstrapReady,false);assert.equal(changing.nextAction.kind,'wait-for-server');
 }
});
