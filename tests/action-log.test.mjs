import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {chmodSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:net'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {logAction,recordAction} from '../local-service/actionLog.mjs'

const lines=path=>readFileSync(path,'utf8').trim().split('\n').map(line=>JSON.parse(line))

test('entries hold time, action, target and result only, in an owner-only file',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'babuni-action-log-'))
  const path=join(dir,'state','log.jsonl')
  const write=entry=>logAction(entry,{BABUNI_ADMIN_ACTION_LOG:path})
  try {
    assert.equal(await recordAction('moderation-ban','player_1',{ok:true,data:{message:'secret'}},
      {durationMinutes:5,commit:'abc1234',note:'free text with spaces',object:{a:1}},write),true)
    assert.equal(await recordAction('content-write','line\nbreak {"x":1}',{ok:false,error:'free text: password'},{},write),true)
    const [first,second]=lines(path)
    assert.deepEqual(Object.keys(first),['at','operator','action','target','ok','durationMinutes','commit'])
    assert.ok(!Number.isNaN(Date.parse(first.at)))
    assert.deepEqual([second.target,second.ok,second.code],['invalid',false,'FAILED'])
    assert.equal(statSync(path).mode&0o777,0o600)
    assert.equal(statSync(join(dir,'state')).mode&0o777,0o700)
    chmodSync(path,0o644)
    await write({again:true})
    assert.equal(statSync(path).mode&0o777,0o600)
    const other=join(dir,'other'); writeFileSync(other,'')
    symlinkSync(other,join(dir,'link'))
    await assert.rejects(logAction({a:1},{BABUNI_ADMIN_ACTION_LOG:join(dir,'link')}))
    assert.equal(readFileSync(other,'utf8'),'')
  } finally {rmSync(dir,{recursive:true,force:true})}
})

test('a log that cannot be written is reported, not thrown',async()=>{
  assert.equal(await recordAction('database-backup','morkahja',{ok:true},{},async()=>{throw new Error('ENOSPC')}),false)
})

async function service(dir,env) {
  const probe=createServer()
  await new Promise(r=>probe.listen(0,'127.0.0.1',r))
  const port=probe.address().port
  await new Promise(r=>probe.close(r))
  const key=randomBytes(32).toString('hex')
  const child=spawn(process.execPath,['--experimental-strip-types','local-service/server.mjs'],{stdio:'ignore',
    // An empty home and no remote gate: nothing here can reach a real server, key or keyring.
    env:{PATH:process.env.PATH,HOME:dir,BABUNI_LOCAL_SERVICE_PORT:String(port),BABUNI_LOCAL_SERVICE_TOKEN:key,
      BABUNI_UI_PORT:'5180',BABUNI_TEST_PROFILE_FILE:join(dir,'profiles.json'),BABUNI_SECRET_TOOL_BIN:'/bin/false',
      BABUNI_DEV_CHECKOUT:join(dir,'site'),BABUNI_UI_SESSION_TOKEN:'ui-session-token-fixture',ADMIN_API_KEY:'fixture-key',...env}})
  const post=async(path,body={})=>{
    const response=await fetch('http://127.0.0.1:'+port+'/local-connections-api'+path,{method:'POST',body:JSON.stringify(body),
      headers:{'X-Babuni-Local':'1','X-Babuni-Service-Key':key,Origin:'http://127.0.0.1:5180','Content-Type':'application/json'}})
    return {status:response.status,body:await response.json()}
  }
  for(let i=0;i<60;i++) {
    try{await fetch('http://127.0.0.1:'+port);break}catch{await new Promise(r=>setTimeout(r,100))}
  }
  return {post,stop:()=>new Promise(r=>{child.once('exit',r);child.kill('SIGTERM')})}
}
function fixture() {
  const dir=mkdtempSync(join(tmpdir(),'babuni-action-service-'))
  mkdirSync(join(dir,'site','scripts'),{recursive:true})
  // Stands in for the website's publish script; it notes which tokens it was given.
  writeFileSync(join(dir,'site','scripts','publish-document.sh'),['#!/bin/sh',
    'env | grep -cE "BABUNI_LOCAL_SERVICE_TOKEN|BABUNI_UI_SESSION_TOKEN|ADMIN_API_KEY" > "$HOME/tokens-seen"',
    'echo "CHANGED README.md"','echo "Published and verified: 20270101-000000-abc1234-doc"'].join('\n')+'\n',{mode:0o700})
  return dir
}

test('the service records every moderation, content, backup and publishing attempt',async()=>{
  const dir=fixture(),log=join(dir,'actions.jsonl')
  const s=await service(dir,{BABUNI_ADMIN_ACTION_LOG:log})
  try {
    const profile=(await s.post('/',{projectId:'morkahja',kind:'postgres-ssh-moderation',
      displayName:'Fixture',target:'example.invalid'})).body.profile
    const at='/'+profile.id+'/'
    const webp=Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP'),Buffer.alloc(8)]).toString('base64')
    const refused={error:'REMOTE_MODERATION_DISABLED'}
    for(const [action,body] of [
      ['moderation-ban',{playerId:'player_1',reason:'private reason'}],
      ['moderation-timeout',{playerId:'player_1',durationMinutes:15,reason:'private reason'}],
      ['moderation-unban',{playerId:'player_1'}],
      ['content-write',{kind:'encounters',key:'7',expectedRevision:'0'.repeat(64),data:{mEncounterTitle:'private text'}}],
      ['content-image-upload',{kind:'encounter',name:'gate',mode:'exact',base64:webp}],
      ['database-backup',{}],
    ]) assert.deepEqual((await s.post(at+action,body)).body,refused,action)
    // Reading is not an action.
    await s.post(at+'moderation-players')
    await s.post(at+'content-read',{kind:'encounters'})
    await s.post('/portfolio/document-check',{path:'README.md'})
    assert.equal((await s.post('/portfolio/document-publish',{path:'README.md'})).body.published,true)
    assert.equal((await s.post('/portfolio/site-publish')).status,409)
    assert.equal((await s.post('/portfolio/releases-cleanup')).status,409)
    const entries=lines(log)
    const off='REMOTE_MODERATION_DISABLED'
    assert.deepEqual(entries.map(e=>[e.action,e.target,e.ok,e.code]),[
      ['moderation-ban','player_1',false,off],['moderation-timeout','player_1',false,off],
      ['moderation-unban','player_1',false,off],['content-write','encounters/7',false,off],
      ['content-image-upload','encounter/gate',false,off],['database-backup','morkahja',false,off],
      ['website-publish-document','README.md',true,undefined],
      ['website-publish','babuni.dev',false,'CHECKOUT_UNAVAILABLE'],
      ['website-releases-cleanup','babuni.dev',false,'CHECK_REQUIRED'],
    ])
    assert.equal(entries[6].release,'20270101-000000-abc1234-doc')
    assert.doesNotMatch(readFileSync(log,'utf8'),/private|RIFF|UklGR/)
    assert.equal(statSync(log).mode&0o777,0o600)
  } finally {await s.stop();rmSync(dir,{recursive:true,force:true})}
})

test('a failing log is shown on the answer while the action keeps its own result',async()=>{
  const dir=fixture()
  const s=await service(dir,{BABUNI_ADMIN_ACTION_LOG:dir}) // a folder cannot be appended to
  try {
    const done=await s.post('/portfolio/document-publish',{path:'README.md'})
    assert.equal(done.status,200)
    assert.equal(done.body.ok,true)
    assert.equal(done.body.published,true)
    assert.equal(done.body.actionLog,'failed')
    assert.equal((await s.post('/portfolio/document-check',{path:'README.md'})).body.actionLog,undefined)
    assert.equal(readFileSync(join(dir,'tokens-seen'),'utf8').trim(),'0','the publish script got no service token')
  } finally {await s.stop();rmSync(dir,{recursive:true,force:true})}
})
