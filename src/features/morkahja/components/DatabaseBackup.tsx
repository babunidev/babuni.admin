import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Spinner } from '../../../shared/components/Working'
import {
  BACKUP_REMINDER_DAYS,
  backupErrorMessage,
  backupIsDue,
  downloadDatabaseBackup,
  fetchBackupStatus,
} from '../services/databaseBackupApi'
import { getModerationProfileId } from '../services/adminApi'

const STATUS_KEY = ['databaseBackupStatus']

function useDatabaseBackup() {
  const queryClient = useQueryClient()
  const status = useQuery({
    queryKey: STATUS_KEY,
    queryFn: fetchBackupStatus,
    // Checked again every hour, so a reminder appears even if the page stays open.
    refetchInterval: 60 * 60 * 1000,
    retry: 1,
  })
  const backup = useMutation({
    mutationKey: ['databaseBackup'],
    mutationFn: downloadDatabaseBackup,
    onSettled: () => queryClient.invalidateQueries({ queryKey: STATUS_KEY }),
  })
  return { status, backup }
}

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'
}

function lastLabel(at: string | null | undefined): string {
  if (!at) return 'No backup yet'
  const days = Math.floor((Date.now() - Date.parse(at)) / 86_400_000)
  return 'Last backup ' + (days <= 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago')
}

/** One click: dump the live Morkahja database and download it. */
export function DatabaseBackupButton() {
  const { status, backup } = useDatabaseBackup()
  const error = backup.error instanceof Error ? backupErrorMessage(backup.error.message) : null
  const title = backup.isPending
    ? 'Downloading the Morkahja database…'
    : error ?? (backup.data
      ? 'Downloaded ' + backup.data.fileName + ' (' + sizeLabel(backup.data.size) + ')'
      : lastLabel(status.data?.lastBackupAt))
  return (
    <span className="flex items-center gap-2">
      {error && <span role="alert" className="hidden max-w-[16rem] truncate text-red-300 xl:inline" title={error}>{error}</span>}
      <button
        type="button"
        onClick={() => backup.mutate()}
        disabled={backup.isPending}
        title={title}
        className="flex items-center gap-1.5 rounded border border-gold/25 px-2.5 py-1 text-fog transition hover:border-gold/50 hover:text-parchment active:translate-y-px disabled:cursor-wait disabled:opacity-70"
      >
        {backup.isPending ? <Spinner /> : <span aria-hidden="true">⤓</span>}
        {backup.isPending ? 'Backing up…' : 'Back up database'}
      </button>
    </span>
  )
}

/** Shown on Morkahja pages when the last backup is a week old or missing. */
export function DatabaseBackupReminder() {
  const { status, backup } = useDatabaseBackup()
  if (!getModerationProfileId() || !backupIsDue(status.data) || backup.isSuccess) return null
  const error = backup.error instanceof Error ? backupErrorMessage(backup.error.message) : null
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded border border-ember/60 bg-ember/15 px-4 py-3 text-sm">
      <div>
        <p className="font-medium text-parchment">Time for the weekly database backup</p>
        <p className="mt-0.5 text-fog">
          {status.data?.lastBackupAt
            ? lastLabel(status.data.lastBackupAt) + '. This reminder returns ' + BACKUP_REMINDER_DAYS + ' days after each backup.'
            : 'There is no Morkahja database backup from Babuni Admin yet.'}
        </p>
        {error && <p role="alert" className="mt-1 text-red-300">{error}</p>}
      </div>
      <button
        type="button"
        onClick={() => backup.mutate()}
        disabled={backup.isPending}
        className="flex items-center gap-2 rounded border border-gold/40 bg-gold/10 px-3 py-1.5 text-parchment transition hover:border-gold-bright hover:bg-gold/20 active:translate-y-px disabled:cursor-wait disabled:opacity-70"
      >
        {backup.isPending && <Spinner />}
        {backup.isPending ? 'Backing up…' : 'Back up now'}
      </button>
    </div>
  )
}
