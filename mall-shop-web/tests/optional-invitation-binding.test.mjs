import test from 'node:test'
import assert from 'node:assert/strict'
import { invitationState, chooseInvitation, withoutInvitation, captureInvitation, pendingInvitation, bindPendingInvitation } from '../src/utils/invitationBinding.js'
const store=()=>{const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
test('share survives login redirect and expires after one day',()=>{
  const storage=store(),now=Date.now();captureInvitation({inviteCode:'abcd1234'},storage,now);
  assert.equal(captureInvitation({},storage,now),'ABCD1234');
  assert.equal(pendingInvitation(storage,now+24*3600000+1),'');
})
test('authenticated account binds received share once and clears only processed code',async()=>{
  const storage=store();captureInvitation({inviteCode:'ABCD1234'},storage);
  const calls=[];await bindPendingInvitation({storage,hasSession:()=>true,owner:()=>1,bind:async code=>{calls.push(code);return 'BOUND'}});
  assert.deepEqual(calls,['ABCD1234']);assert.equal(pendingInvitation(storage),'');
})
test('guest waits for authentication and binding failures do not block login',async()=>{
  const storage=store();captureInvitation({inviteCode:'ABCD1234'},storage);let called=0;
  await bindPendingInvitation({storage,hasSession:()=>false,restoreSession:async()=>false,owner:()=>0,bind:async()=>called++});
  assert.equal(called,0);assert.equal(pendingInvitation(storage),'ABCD1234');
  await bindPendingInvitation({storage,hasSession:()=>true,owner:()=>1,bind:async()=>{throw Error('offline')}});
  assert.equal(pendingInvitation(storage),'ABCD1234');
})
test('older binding response cannot clear a newer share or another account',async()=>{
  const storage=store();captureInvitation({inviteCode:'ABCD1234'},storage);let owner=1;
  await bindPendingInvitation({storage,hasSession:()=>true,owner:()=>owner,bind:async()=>{owner=2;captureInvitation({inviteCode:'EFGH5678'},storage,Date.now(),true)}});
  assert.equal(pendingInvitation(storage),'EFGH5678');
})

test('guest conflict must be resolved before binding and does not extend the first window', async () => {
  for (const [choice,expected] of [['keep','ABCD1234'],['new','EFGH5678'],['skip','']]) {
    const storage=store(), now=Date.now()
    captureInvitation({inviteCode:'abcd1234'},storage,now)
    captureInvitation({code:'ABCD1234'},storage,now+1)
    assert.equal(captureInvitation({inviteCode:'efgh5678'},storage,now+2),'')
    const current=invitationState(storage,now+3)
    assert.equal(current.expiresAt,now+86400000)
    const calls=[]
    const binding={storage,hasSession:()=>true,owner:()=>1,bind:async code=>calls.push(code)}
    await bindPendingInvitation(binding)
    assert.deepEqual(calls,[])
    assert.ok(chooseInvitation(current,choice,storage,now+4))
    assert.equal(pendingInvitation(storage,now+5),expected)
    assert.equal(chooseInvitation(current,'keep',storage,now+5),false)
    await bindPendingInvitation(binding)
    assert.deepEqual(calls,expected?[expected]:[])
  }
})
test('a stale choice cannot override a third link or resurrect an expired share',()=>{
  const storage=store(),now=Date.now()
  captureInvitation({code:'ABCD1234'},storage,now)
  captureInvitation({code:'EFGH5678'},storage,now+1)
  const old=invitationState(storage,now+2)
  captureInvitation({code:'IJKL9012'},storage,now+3)
  assert.equal(chooseInvitation(old,'new',storage,now+4),false)
  assert.equal(chooseInvitation(invitationState(storage,now+4),'new',storage,now+86400000),false)
  assert.equal(pendingInvitation(storage,now+86400000),'')
  assert.equal(withoutInvitation('/cart?id=9&inviteCode=EFGH5678&code=ABCD1234#sku'),'/cart?id=9#sku')
})

test('existing binding is final and does not retry the discarded invitation', async () => {
  const storage=store(), calls=[]
  captureInvitation({inviteCode:'ABCD1234'},storage)
  captureInvitation({inviteCode:'EFGH5678'},storage)
  chooseInvitation(invitationState(storage),'keep',storage)
  const binding={storage,hasSession:()=>true,owner:()=>42,bind:async code=>{calls.push(code);return 'ALREADY_BOUND'}}
  assert.equal(await bindPendingInvitation(binding),'ALREADY_BOUND')
  await bindPendingInvitation(binding)
  assert.deepEqual(calls,['ABCD1234'])
  assert.equal(pendingInvitation(storage),'')
})
