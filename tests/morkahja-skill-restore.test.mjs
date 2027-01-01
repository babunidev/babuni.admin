import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {spawn,spawnSync} from 'node:child_process'
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {
  REMOTE_RESTORE_COMMAND,buildRestoreSshArgs,interpretGameAnswer,localGameKey,
  restoreSkillCharges,runRestoreSsh,skillRestoreRequest,
} from '../local-service/morkahjaSkillRestore.mjs'
import {logAction} from '../local-service/actionLog.mjs'

const config={host:'example.test',sshUser:'admin-user',sshPort:22,sshIdentityFile:'/home/x/.ssh/id'}
const one={target:'live',scope:'avatar',playerId:'p_1',avatarId:'a-2'}
const all={target:'live',scope:'all'}

test('requests are one avatar with safe ids, or all; nothing else',()=>{
  assert.deepEqual(skillRestoreRequest({target:'live',playerId:'p_1',avatarId:'a-2'}),one)
  assert.deepEqual(skillRestoreRequest({target:'local'}),{target:'local',scope:'all'})
  for(const bad of [null,[],{},{target:'prod'},{target:'live',playerId:'x'},
    {target:'live',playerId:'../x',avatarId:'a'},{target:'live',playerId:'p',avatarId:'a b'},
    {target:'live',playerId:'p',avatarId:'a',extra:1},{target:'live',playerId:'p;rm',avatarId:'a'}])
    assert.throws(()=>skillRestoreRequest(bad),/RESTORE_INVALID_REQUEST/)
})

test('live runs only the fixed server command with checked ids',()=>{
  assert.equal(buildRestoreSshArgs(config,one).at(-1),REMOTE_RESTORE_COMMAND+' p_1 a-2')
  assert.equal(buildRestoreSshArgs(config,all).at(-1),REMOTE_RESTORE_COMMAND+' all')
  assert.equal(REMOTE_RESTORE_COMMAND,'sudo -n -u morkahja /usr/local/sbin/morkahja-restore-skills')
  assert.ok(buildRestoreSshArgs(config,all).includes('StrictHostKeyChecking=yes'))
})

test('game answers become checked results',()=>{
  const skills=[{solutionId:10446,name:'Performance',charges:5,maxCharges:5}]
  assert.deepEqual(interpretGameAnswer(one,200,{playerId:'p_1',avatarId:'a-2',restored:true,level:5,skills}),
    {ok:true,restored:true,level:5,skills})
  assert.deepEqual(interpretGameAnswer(one,200,{restored:false,reason:'SKILL_CHOICE_PENDING',level:3}),
    {ok:true,restored:false,reason:'SKILL_CHOICE_PENDING',level:3})
  assert.deepEqual(interpretGameAnswer(one,404,{restored:false,reason:'AVATAR_NOT_FOUND'}),{ok:false,code:'AVATAR_NOT_FOUND'})
  assert.deepEqual(interpretGameAnswer(one,404,null),{ok:false,code:'GAME_ENDPOINT_MISSING'})
  assert.deepEqual(interpretGameAnswer(all,200,{restored:4,pending:1,withoutSkills:2}),
    {ok:true,restored:4,pending:1,withoutSkills:2})
  assert.deepEqual(interpretGameAnswer(all,401,{error:'UNAUTHORIZED'}),{ok:false,code:'GAME_ADMIN_KEY_REJECTED'})
  assert.deepEqual(interpretGameAnswer(all,503,{}),{ok:false,code:'GAME_ADMIN_NOT_CONFIGURED'})
  assert.deepEqual(interpretGameAnswer(one,200,{restored:true,level:5,skills:[{name:'x'}]}),{ok:false,code:'GAME_INVALID_RESPONSE'})
})

function fakeSsh({stdout='',stderr='',code=0}) {
  return (bin,argv,options)=>{
    const child=new EventEmitter()
    child.stdout=new EventEmitter(); child.stderr=new EventEmitter(); child.kill=()=>{}
    assert.equal(options.shell,false)
    queueMicrotask(()=>{
      if(stdout)child.stdout.emit('data',Buffer.from(stdout))
      if(stderr)child.stderr.emit('data',Buffer.from(stderr))
      child.emit('close',code,null)
    })
    return child
  }
}

test('SSH outcomes become fixed codes',async()=>{
  assert.deepEqual(await runRestoreSsh(config,all,{start:fakeSsh({stdout:'{"ok":true,"status":200,"body":{"restored":1}}'})}),
    {ok:true,status:200,body:{restored:1}})
  assert.deepEqual(await runRestoreSsh(config,all,{start:fakeSsh({code:1,stderr:'sudo: a password is required'})}),
    {ok:false,code:'RESTORE_NOT_SET_UP'})
  assert.deepEqual(await runRestoreSsh(config,all,{start:fakeSsh({stdout:'{"ok":false,"code":"GAME_ADMIN_KEY_MISSING"}'})}),
    {ok:false,code:'GAME_ADMIN_KEY_MISSING'})
  assert.deepEqual(await runRestoreSsh(config,all,{start:fakeSsh({stdout:'{"ok":false,"code":"secret leak"}'})}),
    {ok:false,code:'RESTORE_INVALID_RESPONSE'})
})

test('local key is read only from the checkout\'s backend process',async()=>{
  const listeners=async()=>new Map([[3000,[42]]])
  const readEnviron=async()=>Buffer.from('PATH=/bin\0ADMIN_API_KEY=k3y\0')
  assert.deepEqual(await localGameKey({listeners,ownedChain:async()=>[42],readEnviron}),{ok:true,key:'k3y'})
  assert.deepEqual(await localGameKey({listeners,ownedChain:async()=>null,readEnviron}),{ok:false,code:'GAME_NOT_FROM_CHECKOUT'})
  assert.deepEqual(await localGameKey({listeners:async()=>new Map(),readEnviron}),{ok:false,code:'GAME_NOT_RUNNING'})
  assert.deepEqual(await localGameKey({listeners,ownedChain:async()=>[42],readEnviron:async()=>Buffer.from('PATH=/bin\0')}),
    {ok:false,code:'GAME_ADMIN_KEY_MISSING'})
})

test('every restore is written to the action log without the skills list',async()=>{
  const entries=[]
  const result=await restoreSkillCharges({},{target:'local',playerId:'p_1',avatarId:'a-2'},{
    runLocal:async()=>({ok:true,status:200,body:{restored:true,level:2,skills:[{solutionId:1,name:'A',charges:2,maxCharges:2}]}}),
    log:async entry=>entries.push(entry),
  })
  assert.equal(result.ok,true)
  assert.equal(result.skills.length,1)
  assert.equal(entries.length,1)
  assert.equal(entries[0].action,'restore-skill-charges')
  assert.equal(entries[0].target,'local')
  assert.equal(entries[0].avatar,'p_1/a-2')
  assert.equal(entries[0].skills,undefined)
  assert.equal(result.actionLog,undefined)
  const unlogged=await restoreSkillCharges({},{target:'local',playerId:'p_1',avatarId:'a-2'},{
    runLocal:async()=>({ok:true,status:200,body:{restored:true,level:2,skills:[]}}),
    log:async()=>{throw new Error('disk full')},
  })
  assert.equal(unlogged.ok,true)
  assert.equal(unlogged.actionLog,'failed')
  const denied=await restoreSkillCharges({},{target:'live'},{
    readConfig:async()=>({ok:false,code:'REMOTE_MODERATION_DISABLED'}),
    runLive:async()=>{throw new Error('must not run')},log:async()=>{}})
  assert.deepEqual(denied,{ok:false,code:'REMOTE_MODERATION_DISABLED'})

  const dir=await mkdtemp(join(tmpdir(),'babuni-actions-'))
  try {
    const path=join(dir,'s','log.jsonl')
    await logAction({a:1},{BABUNI_ADMIN_ACTION_LOG:path})
    await logAction({a:2},{BABUNI_ADMIN_ACTION_LOG:path})
    assert.equal((await readFile(path,'utf8')).trim().split('\n').length,2)
    assert.equal((await stat(path)).mode & 0o777,0o600)
  } finally {await rm(dir,{recursive:true,force:true})}
})

test('server command reads the key from the game process and calls only the fixed path',async()=>{
  const fake=String.raw`
import http.server,json,os,sys
class H(http.server.BaseHTTPRequestHandler):
  def do_POST(self):
    ok=self.headers.get('Authorization')=='Bearer '+os.environ['ADMIN_API_KEY']
    body={'path':self.path} if ok else {'error':'UNAUTHORIZED'}
    data=json.dumps(body).encode()
    self.send_response(200 if ok else 401);self.send_header('Content-Type','application/json')
    self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
  def log_message(self,*a):pass
s=http.server.HTTPServer(('127.0.0.1',0),H);print(s.server_port,flush=True);s.serve_forever()`
  const game=spawn('python3',['-c',fake],{env:{...process.env,ADMIN_API_KEY:'fake-key-123'},stdio:['ignore','pipe','inherit']})
  try {
    const port=await new Promise(resolve=>game.stdout.once('data',d=>resolve(Number(String(d).trim()))))
    const source=(await readFile('scripts/morkahja-restore-skills.py','utf8')).replace(/^PORT = .*$/m,'PORT = '+port)
    const run=args=>JSON.parse(spawnSync('python3',['-I','-','placeholder',...args].slice(0),{
      input:source.replace('args = sys.argv[1:]','args = sys.argv[2:]'),encoding:'utf8',timeout:10000}).stdout)
    await sleep(100)
    assert.deepEqual(run(['all']),{ok:true,status:200,body:{path:'/game-data/admin/avatars/restore-skills'}})
    assert.deepEqual(run(['p_1','a-2']),{ok:true,status:200,body:{path:'/game-data/admin/avatars/p_1/a-2/restore-skills'}})
    assert.deepEqual(run(['../x','a']),{ok:false,code:'RESTORE_INVALID_REQUEST'})
    assert.deepEqual(run(['p','a','extra']),{ok:false,code:'RESTORE_INVALID_REQUEST'})
    assert.deepEqual(run([]),{ok:false,code:'RESTORE_INVALID_REQUEST'})
    assert.ok(!JSON.stringify(run(['all'])).includes('fake-key-123'))
  } finally {game.kill('SIGKILL')}
  const setup=spawnSync('python3',['-c','import ast,sys;ast.parse(open(sys.argv[1]).read())',
    'scripts/morkahja-restore-skills-setup.py'],{encoding:'utf8'})
  assert.equal(setup.status,0,setup.stderr)
})
