import { localConnectionApi, localConnectionDownload } from '../../../shared/services/localConnectionClient'
import { getModerationProfileId } from './adminApi'

/** A reminder appears when the last backup is this old, or there is none. */
export const BACKUP_REMINDER_DAYS = 7

export type BackupStatus = { lastBackupAt: string | null; size?: number | null }

export function fetchBackupStatus(): Promise<BackupStatus> {
  return localConnectionApi<BackupStatus>('GET', '/morkahja/database-backup-status')
}

export function backupIsDue(status: BackupStatus | undefined, now = Date.now()): boolean {
  if (!status) return false
  if (!status.lastBackupAt) return true
  return now - Date.parse(status.lastBackupAt) >= BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000
}

/** Dumps the live Morkahja database and hands the file to the browser's downloads. */
export async function downloadDatabaseBackup(): Promise<{ fileName: string; size: number }> {
  const id = getModerationProfileId()
  if (!id) throw new Error('ADMIN_CONNECTION_MISSING')
  const { blob, fileName } = await localConnectionDownload('/' + id + '/database-backup')
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  return { fileName, size: blob.size }
}

const messages: Record<string, string> = {
  BACKUP_NOT_SET_UP: 'The server is not set up for backups yet. Run scripts/morkahja-db-backup-setup.py once with sudo.',
  BACKUP_BUSY: 'A backup is already running.',
  BACKUP_TIMEOUT: 'The server took longer than 10 minutes. Nothing was downloaded.',
  BACKUP_TOO_LARGE: 'The backup is larger than 512 MB, the limit for this button.',
  BACKUP_DUMP_FAILED: 'pg_dump failed on the server. Nothing was downloaded.',
  BACKUP_INVALID_RESPONSE: 'The server did not send a PostgreSQL backup file.',
  REMOTE_MODERATION_DISABLED: 'The administrator connection is turned off. Start Babuni Admin with npm run dev.',
  ADMIN_CONNECTION_MISSING: 'No Morkahja administrator connection. Set it up on the Connection page.',
  SSH_AUTH_REJECTED: 'The server refused the SSH key. Load it into the SSH agent and try again.',
  SSH_HOST_UNREACHABLE: 'The server could not be reached.',
  NOT_FOUND: 'The local service is older than this page. Stop npm run dev with Ctrl+C and start it again.',
  LOCAL_SERVICE_UNAVAILABLE: 'Babuni Admin is offline. Start it again.',
}
export function backupErrorMessage(code: string): string {
  return messages[code] ?? 'The backup failed (' + code + '). Nothing was downloaded.'
}
