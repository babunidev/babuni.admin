import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {spawnSync} from 'node:child_process'
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {
  REMOTE_BACKUP_COMMAND,backupFileName,backupMorkahjaDatabase,buildBackupSshArgs,
  readBackupStatus,runBackupSsh,
} from '../local-service/morkahjaDbBackup.mjs'

const config={host:'example.test',sshUser:'admin-user',sshPort:22,sshIdentityFile:'/home/x/.ssh/id'}

function fakeSsh({stdout=[],stderr='',code=0}) {
  const calls=[]
  const start=(bin,argv,options)=>{
    calls.push({bin,argv,options})
    const child=new EventEmitter()
    child.stdout=new EventEmitter()
    child.stderr=new EventEmitter()
    child.kill=()=>{queueMicrotask(()=>child.emit('close',null,'SIGKILL'))}
    queueMicrotask(()=>{
      for(const chunk of stdout)child.stdout.emit('data',Buffer.from(chunk))
      if(stderr)child.stderr.emit('data',Buffer.from(stderr))
      child.emit('close',code,null)
    })
    return child
  }
  return {start,calls}
}

test('backup runs only the fixed server command over the pinned SSH options',()=>{
  const argv=buildBackupSshArgs(config)
  assert.equal(argv.at(-1),REMOTE_BACKUP_COMMAND)
  assert.equal(argv.at(-2),'example.test')
  assert.ok(!argv.includes('/usr/bin/python3 -'))
  assert.ok(argv.includes('StrictHostKeyChecking=yes'))
  assert.equal(REMOTE_BACKUP_COMMAND,'sudo -n -u postgres /usr/local/sbin/morkahja-db-backup')
})

test('backup returns the pg_dump archive bytes and accepts only PGDMP output',async()=>{
  const ok=fakeSsh({stdout:['PGDMP','\x01\x0e rest']})
  const result=await runBackupSsh(config,{start:ok.start})
  assert.equal(result.ok,true)
  assert.equal(result.bytes.toString('latin1'),'PGDMP\x01\x0e rest')
  assert.equal(ok.calls[0].options.shell,false)
  assert.deepEqual(ok.calls[0].options.stdio,['ignore','pipe','pipe'])
  assert.equal(ok.calls[0].options.env.BABUNI_LOCAL_SERVICE_TOKEN,undefined)

  assert.deepEqual(await runBackupSsh(config,{start:fakeSsh({stdout:['<html>']}).start}),
    {ok:false,code:'BACKUP_INVALID_RESPONSE'})
  assert.deepEqual(await runBackupSsh(config,{start:fakeSsh({stdout:['PGDMP','xxxx']}).start,limit:6}),
    {ok:false,code:'BACKUP_TOO_LARGE'})
})

test('backup failures become fixed codes without server output',async()=>{
  const sudo=await runBackupSsh(config,{start:fakeSsh({code:1,
    stderr:'sudo: a password is required\n'}).start})
  assert.deepEqual(sudo,{ok:false,code:'BACKUP_NOT_SET_UP'})
  const dump=await runBackupSsh(config,{start:fakeSsh({code:1,
    stderr:'pg_dump: error: connection failed\n'}).start})
  assert.deepEqual(dump,{ok:false,code:'BACKUP_DUMP_FAILED'})
  const ssh=await runBackupSsh(config,{start:fakeSsh({code:255,
    stderr:'admin-user@example.test: Permission denied (publickey).\n'}).start})
  assert.deepEqual(ssh,{ok:false,code:'SSH_AUTH_REJECTED'})
})

test('a finished backup records its time for the weekly reminder, and gates are kept',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'babuni-backup-'))
  const env={BABUNI_MORKAHJA_BACKUP_STATUS:join(dir,'nested','status.json')}
  try {
    assert.deepEqual(await readBackupStatus(env),{lastBackupAt:null})
    const now=new Date(2026,11,4,9,5)
    let written
    const result=await backupMorkahjaDatabase({},{
      readConfig:async()=>({ok:true,config}),
      run:async()=>({ok:true,bytes:Buffer.from('PGDMPdata')}),
      now:()=>now,
      writeStatus:async record=>{written=record},
    })
    assert.equal(result.ok,true)
    assert.equal(result.fileName,'morkahja-db-2026-12-04-0905.dump')
    assert.equal(written.lastBackupAt,now.toISOString())
    assert.equal(written.size,9)
    assert.match(written.sha256,/^[0-9a-f]{64}$/)

    const denied=await backupMorkahjaDatabase({},{
      readConfig:async()=>({ok:false,code:'REMOTE_MODERATION_DISABLED'}),
      run:async()=>{throw new Error('must not run')},
    })
    assert.deepEqual(denied,{ok:false,code:'REMOTE_MODERATION_DISABLED'})
  } finally {await rm(dir,{recursive:true,force:true})}
})

test('the status file is private and survives a real write',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'babuni-backup-'))
  const path=join(dir,'cfg','status.json')
  const previous=process.env.BABUNI_MORKAHJA_BACKUP_STATUS
  process.env.BABUNI_MORKAHJA_BACKUP_STATUS=path
  try {
    const result=await backupMorkahjaDatabase({},{
      readConfig:async()=>({ok:true,config}),
      run:async()=>({ok:true,bytes:Buffer.from('PGDMPx')}),
    })
    assert.equal(result.ok,true)
    assert.equal((await stat(path)).mode & 0o777,0o600)
    const saved=JSON.parse(await readFile(path,'utf8'))
    assert.deepEqual(await readBackupStatus(),{lastBackupAt:saved.lastBackupAt,size:6,sha256:saved.sha256})
  } finally {
    if(previous===undefined)delete process.env.BABUNI_MORKAHJA_BACKUP_STATUS
    else process.env.BABUNI_MORKAHJA_BACKUP_STATUS=previous
    await rm(dir,{recursive:true,force:true})
  }
})

test('backup file names sort by date and setup script compiles',()=>{
  assert.equal(backupFileName(new Date(2027,0,9,23,59)),'morkahja-db-2027-01-09-2359.dump')
  const compiled=spawnSync('python3',['-c',
    'import ast,sys;ast.parse(open(sys.argv[1]).read())','scripts/morkahja-db-backup-setup.py'],{encoding:'utf8'})
  assert.equal(compiled.status,0,compiled.stderr)
})
