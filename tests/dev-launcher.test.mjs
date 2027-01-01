import test from 'node:test'
import assert from 'node:assert/strict'
import { launcherEnv, serviceEnv } from '../scripts/devEnv.mjs'
import { childEnvironment } from '../local-service/childEnvironment.mjs'
import { readMorkahjaModerationConfig } from '../local-service/morkahjaModerationConfig.mjs'

const profile={projectId:'morkahja',kind:'postgres-ssh-moderation',target:'example.invalid'}

test('npm run dev turns Morkahja moderation on by default', () => {
  const env=launcherEnv({},5191,5180)
  assert.equal(env.BABUNI_MORKAHJA_REMOTE_MODERATION,'enabled')
  assert.equal(env.BABUNI_LOCAL_SERVICE_PORT,'5191')
  assert.equal(env.BABUNI_UI_PORT,'5180')
  assert.match(env.BABUNI_LOCAL_SERVICE_TOKEN,/^[0-9a-f]{64}$/)
  assert.notEqual(env.BABUNI_LOCAL_SERVICE_TOKEN,env.BABUNI_UI_SESSION_TOKEN)
})

test('the local service is started without the page session token', () => {
  const env=launcherEnv({PATH:'/bin'},5191,5180)
  const {BABUNI_UI_SESSION_TOKEN:session,...rest}=env
  assert.match(session,/^[0-9a-f]{64}$/)
  assert.deepEqual(serviceEnv(env),rest)
})

test('child programs get the desktop environment without private values', () => {
  const env=childEnvironment({GIT_TERMINAL_PROMPT:'0'},{PATH:'/bin',SSH_AUTH_SOCK:'/run/agent',BABUNI_LOCAL_SERVICE_TOKEN:'x',
    BABUNI_UI_SESSION_TOKEN:'x',ADMIN_API_KEY:'x',DATABASE_URL:'x',VITE_DATABASE_URL:'x',VITE_API_TOKEN:'x',BABUNI_DEV_CHECKOUT:'/site'})
  assert.deepEqual(env,{PATH:'/bin',SSH_AUTH_SOCK:'/run/agent',BABUNI_DEV_CHECKOUT:'/site',GIT_TERMINAL_PROMPT:'0'})
})

test('an explicit shell value still overrides the launcher default', () => {
  assert.equal(launcherEnv({BABUNI_MORKAHJA_REMOTE_MODERATION:'disabled'},5191,5180)
    .BABUNI_MORKAHJA_REMOTE_MODERATION,'disabled')
})

test('the launcher does not switch on other remote gates', () => {
  const env=launcherEnv({},5191,5180)
  assert.equal(env.BABUNI_MORKAHJA_REMOTE_CONTENT,undefined)
  assert.equal(env.BABUNI_MORKAHJA_REMOTE_PROBE,undefined)
})

test('the service still refuses moderation when started without the gate', async () => {
  assert.deepEqual(await readMorkahjaModerationConfig(profile,{}),
    {ok:false,code:'REMOTE_MODERATION_DISABLED'})
})
