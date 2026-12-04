import { useMutation } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Spinner } from '../../../shared/components/Working'
import {
  restoreAllSkills,
  restoreAvatarSkills,
  restoreErrorMessage,
  type AllRestoreResult,
  type AvatarRestoreResult,
  type RestoreTarget,
} from '../services/skillRestoreApi'

const smallButton = 'rounded border border-gold/25 px-2 py-1 text-xs text-gold-bright transition hover:border-gold/50 hover:bg-gold/10 active:translate-y-px disabled:opacity-50'
const gameName = (target: RestoreTarget) => (target === 'live' ? 'live game' : 'local game')

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  // Rendered at the end of <body>, above the player panel as well.
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-void/80 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        className="w-full max-w-md rounded-lg border border-gold/20 bg-slate p-5 text-left shadow-xl">
        <h3 className="text-lg text-parchment">{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  )
}

function Actions({ busy, confirm, label, disabled, onCancel, onConfirm }: {
  busy: boolean; confirm: boolean; label: string; disabled?: boolean; onCancel: () => void; onConfirm: () => void
}) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <button type="button" onClick={onCancel} className="rounded border border-mist/40 px-3 py-1.5 text-sm text-fog">
        {confirm ? 'Cancel' : 'Close'}
      </button>
      {confirm && (
        <button type="button" disabled={busy || disabled} onClick={onConfirm}
          className="flex items-center gap-2 rounded border border-gold/30 bg-gold/15 px-3 py-1.5 text-sm text-gold-bright disabled:opacity-50">
          {busy && <Spinner />}{busy ? 'Restoring…' : label}
        </button>
      )}
    </div>
  )
}

function AvatarResult({ result }: { result: AvatarRestoreResult }) {
  if (!result.restored) {
    return (
      <p className="mt-3 text-sm text-gold-bright" role="status">
        {result.reason === 'SKILL_CHOICE_PENDING'
          ? 'Skill choice still pending. The player has to choose skills first; nothing was changed.'
          : 'This avatar has no learned skills; nothing was changed.'}
      </p>
    )
  }
  return (
    <div className="mt-3 text-sm" role="status">
      <p className="text-parchment">Restored at level {result.level}.</p>
      <ul className="mt-2 space-y-1 text-fog">
        {result.skills?.map((skill) => (
          <li key={skill.solutionId} className="flex justify-between gap-4">
            <span>{skill.name}</span>
            <span className="tabular-nums text-parchment">{skill.charges} / {skill.maxCharges}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "Restore skill charges" for one avatar, with a confirmation step. */
export function RestoreAvatarSkillsButton({ target, playerId, avatarId, avatarName }: {
  target: RestoreTarget; playerId: string; avatarId: string; avatarName: string
}) {
  const [open, setOpen] = useState(false)
  const restore = useMutation({ mutationFn: () => restoreAvatarSkills(target, playerId, avatarId) })
  const close = () => { setOpen(false); restore.reset() }
  return (
    <>
      <button type="button" className={smallButton} onClick={() => setOpen(true)}>Restore skill charges</button>
      {open && (
        <Dialog title={'Restore skill charges · ' + avatarName} onClose={close}>
          {!restore.data && (
            <p className="mt-1 text-sm text-fog">
              The {gameName(target)} fills every learned racial and role skill of this avatar to its level now.
              Neutral skills stay as they are, and the daily 03:00 restoration continues as usual.
            </p>
          )}
          {restore.data && <AvatarResult result={restore.data} />}
          {restore.isError && <p className="mt-3 text-sm text-red-300" role="alert">{restoreErrorMessage(restore.error)}</p>}
          <Actions busy={restore.isPending} confirm={!restore.data} label="Restore now"
            onCancel={close} onConfirm={() => restore.mutate()} />
        </Dialog>
      )}
    </>
  )
}

/** "Restore skill charges for all avatars", confirmed by typing "all". */
export function RestoreAllSkillsButton({ target }: { target: RestoreTarget }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const restore = useMutation<AllRestoreResult>({ mutationFn: () => restoreAllSkills(target) })
  const close = () => { setOpen(false); setTyped(''); restore.reset() }
  const data = restore.data
  return (
    <>
      <button type="button" className={smallButton} onClick={() => setOpen(true)}>
        Restore skill charges for all avatars{target === 'local' ? ' (local game)' : ''}
      </button>
      {open && (
        <Dialog title={'Restore skill charges · all avatars · ' + gameName(target)} onClose={close}>
          {!data && (
            <>
              <p className="mt-1 text-sm text-fog">
                The {gameName(target)} fills the learned racial and role skills of <strong className="text-parchment">every living avatar</strong> to
                its level now, without waiting for 03:00. Avatars still choosing their skills are left alone.
              </p>
              <label className="mt-4 block text-sm text-fog">
                Type <span className="text-parchment">all</span> to confirm
                <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus
                  className="mt-1 w-full rounded border border-gold/20 bg-ash px-3 py-2 text-parchment" />
              </label>
            </>
          )}
          {data && (
            <p className="mt-3 text-sm text-parchment" role="status">
              Restored {data.restored} avatar{data.restored === 1 ? '' : 's'}.
              {data.pending > 0 && ` ${data.pending} still choosing skills, left alone.`}
              {data.withoutSkills > 0 && ` ${data.withoutSkills} without learned skills.`}
            </p>
          )}
          {restore.isError && <p className="mt-3 text-sm text-red-300" role="alert">{restoreErrorMessage(restore.error)}</p>}
          <Actions busy={restore.isPending} confirm={!data} label="Restore all" disabled={typed.trim().toLowerCase() !== 'all'}
            onCancel={close} onConfirm={() => restore.mutate()} />
        </Dialog>
      )}
    </>
  )
}
