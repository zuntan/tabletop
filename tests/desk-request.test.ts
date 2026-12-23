import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Desk, dispatch, type Request} from '../src/model';
import {DeskSessions} from '../src/desk-sessions';
import {executeDeskRequest, type RequestEditor} from '../src/desk-request';

function fixture() {
  const sessions = new DeskSessions(new Desk());
  const editor: RequestEditor = {
    active: () => sessions.active,
    prepare() {}, bridges: [], changed() {}, saveFonts() {}, fit() {},
    canAnimate: () => false, animate: async () => 'completed', refresh() {},
    report(error) { throw error; },
  };
  return {sessions, editor};
}

const add: Request = {method:'execute', expectedRevision:0, operations:[
  {kind:'add', object:{type:'text', id:'card', text:'Original'}},
  {kind:'update', id:'card', patch:{text:'Updated'}},
]};

test('session requests preserve dispatch results, revisions and batch history', async () => {
  const {sessions,editor} = fixture();
  const target = sessions.active;
  const baseline = new Desk();
  baseline.deskId = target.desk.deskId;
  const requests: Request[] = [add, {method:'summary'}, {method:'get',id:'card'}, {method:'undo'}, {method:'redo'}];
  for (const request of requests) {
    const expected = dispatch(baseline,request);
    const result = await executeDeskRequest(target,request,editor);
    if (result && typeof result === "object" && "sessionId" in result) {
      assert.equal(result.sessionId,target.desk.sessionId);
      assert.deepEqual({...result,sessionId:baseline.sessionId},expected);
    } else assert.deepEqual(result,expected);
    assert.equal(target.desk.revision,baseline.revision);
    assert.deepEqual(target.desk.snapshot(),baseline.snapshot());
  }
  await assert.rejects(executeDeskRequest(target,add,editor),/revision conflict/i);
  assert.equal(target.desk.revision,3);
});

test('a stale target cannot operate shared controls or change either desk', async () => {
  const {sessions,editor} = fixture();
  const first = sessions.active;
  const second = sessions.add(new Desk());
  sessions.activate(second.desk.sessionId);
  let prepared = 0;
  editor.prepare = () => { prepared++; };
  await assert.rejects(executeDeskRequest(first,add,editor),/not active/);
  assert.equal(prepared,0);
  assert.equal(first.desk.revision,0);
  assert.equal(second.desk.revision,0);
  await executeDeskRequest(second,add,editor);
  sessions.activate(first.desk.sessionId);
  await executeDeskRequest(first,add,editor);
  await executeDeskRequest(first,{method:'undo'},editor);
  assert.equal(first.desk.summary().count,0);
  assert.equal(second.desk.get('card').text,'Updated');
});

test('background reads never touch foreground controls, camera, selection or history',async()=>{
  const {sessions,editor}=fixture();
  const foreground=sessions.active;
  const other=sessions.add(new Desk());
  other.desk.execute({operations:[{kind:'add',object:{type:'text',id:'only',text:'Background'}}]});
  other.desk.select(['only']);
  editor.prepare=editor.refresh=()=>assert.fail('foreground editor used');
  const reads:Request[]=[{method:'summary'},{method:'list'},{method:'get',id:'only'},{method:'context'},
    {method:'state'},{method:'settings'},{method:'selection'},{method:'changes',sinceRevision:0}];
  for(const read of reads)assert.deepEqual(await executeDeskRequest(other,read,editor),dispatch(other.desk,read));
  const blocked:Request[]=[{method:'select',ids:[]},{method:'point',ids:[]},{method:'undo'},
    {method:'camera_move',zoom:2},{method:'text_select',action:'clear'},{method:'text_list_get'}];
  for(const request of blocked)await assert.rejects(executeDeskRequest(other,request,editor),/not active/);
  assert.equal(sessions.active,foreground);
  assert.equal(foreground.desk.revision,0);
  assert.equal(other.desk.revision,1);
  assert.deepEqual(other.desk.selected(),['only']);
});
