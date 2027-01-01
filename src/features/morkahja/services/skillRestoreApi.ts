import { localConnectionApi } from '../../../shared/services/localConnectionClient'
import { getModerationProfileId } from './adminApi'

export type RestoreTarget = 'live' | 'local'
export type RestoredSkill = { solutionId: number; name: string; charges: number; maxCharges: number }
export type AvatarRestoreResult = {
  restored: boolean
  reason?: 'SKILL_CHOICE_PENDING' | 'NO_LEARNED_SKILLS'
  level?: number | null
  skills?: RestoredSkill[]
}
export type AllRestoreResult = { restored: number; pending: number; withoutSkills: number }

function profileId(): string {
  const id = getModerationProfileId()
  if (!id) throw new Error('ADMIN_CONNECTION_MISSING')
  return id
}

/** Asks the game to fill one avatar's permanent skills to its level now. */
export function restoreAvatarSkills(target: RestoreTarget, playerId: string, avatarId: string) {
  return localConnectionApi<AvatarRestoreResult>('POST', '/' + profileId() + '/skill-restore', { target, playerId, avatarId })
}

/** Asks the game to fill every living avatar's permanent skills now. */
export function restoreAllSkills(target: RestoreTarget) {
  return localConnectionApi<AllRestoreResult>('POST', '/' + profileId() + '/skill-restore', { target })
}

const messages: Record<string, string> = {
  RESTORE_NOT_SET_UP: 'The server is not set up for this yet (node scripts/server-setup.mjs restore-skills).',
  GAME_ENDPOINT_MISSING: 'This game build has no skill restore yet. It arrives with the permanent skills release.',
  GAME_ADMIN_KEY_MISSING: 'The running game has no ADMIN_API_KEY. Locally: restart the backend from the Overview.',
  GAME_ADMIN_NOT_CONFIGURED: 'The game has no ADMIN_API_KEY configured.',
  GAME_ADMIN_KEY_REJECTED: 'The game refused the admin key.',
  GAME_NOT_RUNNING: 'The game backend is not running on port 3000.',
  GAME_NOT_FROM_CHECKOUT: 'Port 3000 is used by a program outside the game checkout.',
  GAME_UNREACHABLE: 'The game backend did not answer.',
  GAME_INVALID_RESPONSE: 'The game answered in an unexpected way. Nothing is known to have changed.',
  AVATAR_NOT_FOUND: 'The game does not know this avatar.',
  RESTORE_BUSY: 'A restore is already running.',
  RESTORE_TIMEOUT: 'The game took too long to answer.',
  REMOTE_MODERATION_DISABLED: 'The administrator connection is turned off. Start Babuni Admin with npm run dev.',
  ADMIN_CONNECTION_MISSING: 'No Morkahja administrator connection. Set it up on the Connection page.',
  SSH_AUTH_REJECTED: 'The server refused the SSH key. Load it into the SSH agent and try again.',
  NOT_FOUND: 'The local service is older than this page. Stop npm run dev with Ctrl+C and start it again.',
}
export function restoreErrorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : 'RESTORE_FAILED'
  return messages[code] ?? 'Restoring failed (' + code + ').'
}
