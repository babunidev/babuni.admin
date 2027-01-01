import {constants} from 'node:fs'
import {mkdir,open} from 'node:fs/promises'
import {homedir,userInfo} from 'node:os'
import {dirname,join} from 'node:path'

// The private record of actions that change the live game, the website or that
// export its data: one JSON line with time, action, target and result. Reasons,
// record contents, images, tokens and player data never go in.

export function actionLogPath(env=process.env) {
  return env.BABUNI_ADMIN_ACTION_LOG ||
    join(env.XDG_STATE_HOME||join(homedir(),'.local','state'),'babuni-admin','morkahja-actions.jsonl')
}

/** Appends one line to the owner-only log file; throws if it cannot. */
export async function logAction(entry,env=process.env) {
  const path=actionLogPath(env)
  await mkdir(dirname(path),{recursive:true,mode:0o700})
  const file=await open(path,constants.O_WRONLY|constants.O_APPEND|constants.O_CREAT|constants.O_NOFOLLOW,0o600)
  try {
    const info=await file.stat()
    if(!info.isFile())throw new Error('ACTION_LOG_UNSAFE')
    if(info.mode&0o077)await file.chmod(0o600)
    await file.appendFile(JSON.stringify(entry)+'\n')
  } finally {await file.close()}
}

const CODE=/^[A-Z][A-Z0-9_]{1,59}$/
const TARGET=/^[A-Za-z0-9][A-Za-z0-9_./-]{0,159}$/
/** Only identifier-like text is kept, so request contents cannot reach the log. */
export const safeTarget=value=>{
  const text=typeof value==='number'?String(value):value
  return typeof text==='string'&&TARGET.test(text)?text:'invalid'
}
export const safeCode=value=>typeof value==='string'&&CODE.test(value)?value:'FAILED'

/**
 * Records a finished action. Never throws and never changes the action's own
 * outcome: resolves false when the log could not be written, for the caller to show.
 * `extra` takes fixed facts only (booleans, counts, commit and release names).
 */
export async function recordAction(action,target,result,extra={},write=logAction) {
  const ok=result?.ok===true
  const facts=Object.fromEntries(Object.entries(extra).filter(([,value])=>
    typeof value==='boolean'||Number.isSafeInteger(value)||
    (typeof value==='string'&&TARGET.test(value))))
  try {
    await write({at:new Date().toISOString(),operator:userInfo().username,action,
      target:safeTarget(target),ok,...(ok?{}:{code:safeCode(result?.code??result?.error)}),...facts})
    return true
  } catch(error) {
    console.error('Action log could not be written for '+action+':',error?.code||error?.message||'UNKNOWN')
    return false
  }
}
