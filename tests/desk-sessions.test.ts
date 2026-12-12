import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Desk} from '../src/model';
import {DeskSessions} from '../src/desk-sessions';

test('switching live sessions preserves separate documents, history, selections, paths and cameras even with identical object IDs',()=>{
  const first=new Desk(),second=new Desk(),sessions=new DeskSessions(first),a=sessions.active,b=sessions.add(second);
  for(const [desk,text,path] of [[first,'First','/a.tabletop'],[second,'Second','/b.tabletop']] as const){
    desk.execute({operations:[{kind:'add',object:{id:'same-id',type:'text',text}}]});desk.select(['same-id']);desk.filePath=path;
  }
  first.markSaved(first.revision);a.camera.zoom=.4;b.camera.x=-400;
  sessions.activate(second.sessionId);second.execute({operations:[{kind:'update',id:'same-id',patch:{text:'Second edited'}}]});
  sessions.activate(first.sessionId);
  assert.equal(sessions.active.desk,first);assert.equal(first.get('same-id').text,'First');
  assert.equal(first.hasUnsavedChanges(),false);assert.equal(second.hasUnsavedChanges(),true);
  assert.equal(first.filePath,'/a.tabletop');assert.equal(second.filePath,'/b.tabletop');assert.equal(a.camera.zoom,.4);assert.equal(b.camera.x,-400);
  assert.deepEqual(first.selected(),['same-id']);assert.deepEqual(second.selected(),['same-id']);
  first.undo();assert.equal(first.summary().count,0);assert.equal(second.get('same-id').text,'Second edited');
  second.undo();assert.equal(second.get('same-id').text,'Second');first.redo();assert.equal(first.get('same-id').text,'First');
  assert.throws(()=>sessions.remove(first.sessionId),/different desk/);
  sessions.activate(second.sessionId);sessions.remove(first.sessionId);assert.equal(sessions.all().length,1);assert.throws(()=>sessions.get(first.sessionId),/not open/);
});
