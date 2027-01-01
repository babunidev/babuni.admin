import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {chmodSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {TASKS,remoteCommand,setupSshArgs} from '../scripts/server-setup.mjs'
import {readWebsiteDeployConfig} from '../local-service/websiteDeployConfig.mjs'

test('setup scripts run isolated from a private folder that is removed afterwards',()=>{
  const dir=mkdtempSync(join(tmpdir(),'babuni-server-setup-'))
  try {
    const shared=join(dir,'shared'),bin=join(dir,'bin')
    mkdirSync(shared); chmodSync(shared,0o1777); mkdirSync(bin)
    // A module someone else left in the shared folder, and one on PYTHONPATH.
    writeFileSync(join(shared,'tempfile.py'),'print("FOREIGN MODULE")\n')
    writeFileSync(join(bin,'sudo'),'#!/bin/sh\nexec "$@"\n',{mode:0o700})
    const script=['import os, sys, tempfile','here = os.path.dirname(os.path.abspath(__file__))',
      'print(oct(os.stat(here).st_mode & 0o777), sys.flags.isolated, here not in sys.path, os.path.exists(here + "/second.py"), sys.argv[1:])',
      'sys.exit(3)'].join('\n')
    const command=remoteCommand([{name:'first.py',source:script},{name:'second.py',source:''}],{sudo:true,args:['--install','deploy-user']})
    const run=spawnSync('sh',['-c',command],{cwd:shared,encoding:'utf8',
      env:{PATH:bin+':'+process.env.PATH,TMPDIR:shared,PYTHONPATH:shared}})
    assert.equal(run.stdout,"0o700 1 True True ['--install', 'deploy-user']\n",run.stderr)
    assert.equal(run.status,3,'the script exit code is passed on')
    assert.deepEqual(readdirSync(shared),['tempfile.py'])
  } finally {rmSync(dir,{recursive:true,force:true})}
})

test('every task pins the host, and refuses text that could change the command',()=>{
  const config={host:'203.0.113.10',sshUser:'admin-user',sshPort:22,sshIdentityFile:'/home/operator/.ssh/key'}
  const args=setupSshArgs(config,'true',true)
  for(const part of ['StrictHostKeyChecking=yes','GlobalKnownHostsFile=/dev/null','ForwardAgent=no','-t'])assert.ok(args.includes(part),part)
  assert.throws(()=>remoteCommand([{name:'a.py',source:''}],{sudo:true,args:['x; id']}),/UNSAFE_ARGUMENT/)
  assert.match(remoteCommand([{name:'a.py',source:''}],{sudo:true,passwordStdin:true}),/sudo -S -p '' python3 -I/)
  for(const {files,sudo} of Object.values(TASKS)) {
    const command=remoteCommand(files.map(name=>({name,source:readFileSync('scripts/'+name)})),{sudo})
    assert.match(command,/python3 -I "\$d\//)
    assert.ok(command.length<120000,'fits one SSH argument')
  }
})

test('deployment settings must be complete and private; the committed example has the right shape',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'babuni-deploy-config-'))
  const path=join(dir,'website-deploy.json')
  const read=()=>readWebsiteDeployConfig({BABUNI_WEBSITE_DEPLOY_CONFIG:path})
  try {
    assert.equal((await read()).code,'PORTFOLIO_DEPLOY_CONFIG_MISSING')
    const example=readFileSync('config/website-deploy.example.json','utf8')
    writeFileSync(path,example,{mode:0o600})
    assert.deepEqual(await read(),{ok:true,config:JSON.parse(example)})
    chmodSync(path,0o644)
    assert.equal((await read()).code,'PORTFOLIO_DEPLOY_CONFIG_INVALID')
    chmodSync(path,0o600)
    for(const bad of ['{','{}','{"sshUser":"-oX","sshIdentityFile":"/k"}','{"sshUser":"a","sshIdentityFile":"~/k"}']) {
      writeFileSync(path,bad)
      assert.equal((await read()).code,'PORTFOLIO_DEPLOY_CONFIG_INVALID',bad)
    }
  } finally {rmSync(dir,{recursive:true,force:true})}
})

test('tracked files name no real server address or private key file',()=>{
  const files=execFileSync('git',['ls-files'],{encoding:'utf8'}).trim().split('\n')
    .filter(f=>!/\.(svg|png|webp)$|^package-lock\.json$/.test(f))
  const found=[]
  for(const file of files) {
    const text=readFileSync(file,'utf8')
    for(const [ip] of text.matchAll(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g)) {
      // Loopback, "any" and the addresses reserved for documentation.
      if(!/^(127\.|0\.0\.0\.0$|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(ip))found.push(file+': '+ip)
    }
    for(const [key] of text.matchAll(/\bid_(?:ed25519|rsa|ecdsa)_\w+/g))found.push(file+': '+key)
  }
  assert.deepEqual(found,[])
})
