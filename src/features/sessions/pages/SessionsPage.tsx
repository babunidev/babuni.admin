import { useEffect, useMemo, useState } from 'react'
import { PageHeader } from '../../../shared/components/PageHeader'
import { Spinner } from '../../../shared/components/Working'
import {
  GROUP_LIMIT, SKIP_REASONS, describeSessionError, loadSessions, openSessions, saveGroups, sessionLabel,
  type ClaudeSession, type OpenResult, type SessionGroup, type SessionOverview,
} from '../services/claudeSessions'

const button = 'rounded border border-gold/30 px-3 py-1 text-sm text-fog transition hover:border-gold/50 hover:text-parchment disabled:opacity-50'
const primary = 'rounded border border-gold bg-gold/10 px-3 py-1 text-sm text-gold-bright transition hover:bg-gold/20 disabled:opacity-50'
const panel = 'rounded-lg border border-gold/15 bg-slate/50 p-5'
const DAY = 86_400_000

function ago(iso: string) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000)
  if (minutes < 2) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return days === 1 ? 'yesterday' : `${days} days ago`
}
const daysLeft = (s: ClaudeSession) => s.expiresAt ? Math.ceil((Date.parse(s.expiresAt) - Date.now()) / DAY) : null

function SessionFacts({ session }: { session: ClaudeSession }) {
  const left = daysLeft(session)
  return (
    <span className="flex flex-wrap items-center gap-x-2 text-xs text-fog/70">
      <span className="font-mono">{session.project}</span>
      <span>· {ago(session.updatedAt)}</span>
      {session.open && <span className="rounded bg-emerald-500/15 px-1.5 text-emerald-300">open{session.status ? ` · ${session.status}` : ''}</span>}
      {left !== null && left <= 7 && <span className="rounded bg-amber-500/15 px-1.5 text-amber-300">
        {left <= 0 ? 'deleted at next cleanup' : `deleted in ${left} ${left === 1 ? 'day' : 'days'} unless used`}</span>}
    </span>
  )
}

function SessionLine({ session }: { session: ClaudeSession }) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-sm text-parchment">
        {session.name && <span className="text-gold-bright">{session.name}</span>}
        {session.name && session.title && <span className="text-fog"> · </span>}
        {session.title ?? (!session.name ? sessionLabel(session) : '')}
      </span>
      <SessionFacts session={session} />
    </span>
  )
}

function GroupEditor({ draft, sessions, onCancel, onSave, saving }: {
  draft: SessionGroup; sessions: ClaudeSession[]; saving: boolean
  onCancel: () => void; onSave: (group: SessionGroup) => void
}) {
  const [name, setName] = useState(draft.name)
  const [chosen, setChosen] = useState<string[]>(draft.sessions)
  const [filter, setFilter] = useState('')
  const byId = useMemo(() => new Map(sessions.map(s => [s.id, s])), [sessions])
  const shown = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean)
    return sessions.filter(s => words.every(w =>
      [s.name, s.title, s.project, s.lastPrompt, s.id].some(v => v?.toLowerCase().includes(w))))
  }, [sessions, filter])
  const toggle = (id: string) => setChosen(c => c.includes(id) ? c.filter(x => x !== id) : c.length < GROUP_LIMIT ? [...c, id] : c)
  const move = (index: number, by: number) => setChosen(c => {
    const next = [...c]; const [item] = next.splice(index, 1); next.splice(index + by, 0, item); return next
  })

  return (
    <section className={panel + ' space-y-4'}>
      <label className="block">
        <span className="block text-xs uppercase tracking-wider text-fog/70">Group name</span>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={60} autoFocus
          placeholder="e.g. Analubia team"
          className="mt-1 w-full max-w-md rounded border border-gold/20 bg-void/60 px-3 py-1.5 text-sm text-parchment outline-none focus:border-gold/50" />
      </label>
      <div>
        <p className="text-xs uppercase tracking-wider text-fog/70">In this group, in tab order ({chosen.length}/{GROUP_LIMIT})</p>
        {chosen.length === 0 && <p className="mt-1 text-sm text-fog">Pick sessions below.</p>}
        <ol className="mt-1 space-y-1">
          {chosen.map((id, i) => {
            const s = byId.get(id)
            return (
              <li key={id} className="flex items-center gap-2 rounded border border-gold/10 bg-void/40 px-2 py-1">
                <span className="w-5 text-right text-xs text-fog/60">{i + 1}</span>
                {s ? <SessionLine session={s} /> : <span className="text-sm text-fog">Transcript gone ({id.slice(0, 8)})</span>}
                <span className="ml-auto flex shrink-0 gap-1">
                  <button type="button" className={button} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                  <button type="button" className={button} disabled={i === chosen.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                  <button type="button" className={button} onClick={() => toggle(id)}>Remove</button>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
      <div>
        <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search sessions by name, title, project…"
          className="w-full max-w-md rounded border border-gold/20 bg-void/60 px-3 py-1.5 text-sm text-parchment outline-none focus:border-gold/50" />
        <ul className="scrollbar-thin mt-2 max-h-80 space-y-1 overflow-y-auto pr-1">
          {shown.map(s => (
            <li key={s.id}>
              <label className="flex cursor-pointer items-center gap-3 rounded px-2 py-1 hover:bg-ash/60">
                <input type="checkbox" checked={chosen.includes(s.id)} onChange={() => toggle(s.id)}
                  disabled={!chosen.includes(s.id) && chosen.length >= GROUP_LIMIT} className="accent-[#c9a45c]" />
                <SessionLine session={s} />
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="px-2 text-sm text-fog">No session matches.</li>}
        </ul>
      </div>
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={saving || !name.trim()}
          onClick={() => onSave({ ...draft, name: name.trim(), sessions: chosen })}>
          {saving ? 'Saving…' : 'Save group'}
        </button>
        <button type="button" className={button} onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </section>
  )
}

export function SessionsPage() {
  const [overview, setOverview] = useState<SessionOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState<SessionGroup | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  function load(isActive: () => boolean = () => true) {
    return loadSessions()
      .then(value => { if (isActive()) { setOverview(value); setError(null) } })
      .catch((e: Error) => { if (isActive()) setError(describeSessionError(e.message)) })
      .finally(() => { if (isActive()) setLoading(false) })
  }
  useEffect(() => {
    let active = true
    void load(() => active)
    return () => { active = false }
  }, [])

  const sessions = useMemo(() => overview?.sessions ?? [], [overview])
  const byId = useMemo(() => new Map(sessions.map(s => [s.id, s])), [sessions])
  const groups = overview?.groups ?? []
  const readOnly = Boolean(overview?.groupsError)
  const canOpen = Boolean(overview?.konsole && overview.claude)

  function store(next: SessionGroup[], done: string) {
    setBusy('save')
    return saveGroups(next)
      .then(saved => { setOverview(o => o && { ...o, groups: saved.groups }); setDraft(null); setDeleting(null); setNotice(done); setError(null) })
      .catch((e: Error) => setError(describeSessionError(e.message)))
      .finally(() => setBusy(null))
  }
  function saveDraft(group: SessionGroup) {
    const exists = groups.some(g => g.id === group.id)
    void store(exists ? groups.map(g => g.id === group.id ? group : g) : [...groups, group], `Saved “${group.name}”.`)
  }
  function open(ids: string[], key: string) {
    setBusy(key); setNotice(null)
    openSessions(ids)
      .then((result: OpenResult) => {
        const label = (id: string) => byId.get(id) ? sessionLabel(byId.get(id)!) : id.slice(0, 8)
        const parts = []
        if (result.opened.length) parts.push(`Opened ${result.opened.length} ${result.opened.length === 1 ? 'tab' : 'tabs'} in Konsole.`)
        if (result.skipped.length) parts.push('Skipped: ' + result.skipped.map(s => `${label(s.id)} (${SKIP_REASONS[s.reason] ?? s.reason})`).join(', ') + '.')
        setNotice(parts.join(' ') || 'Nothing to open.')
        setError(null)
        // Claude Code registers a resumed session after a moment; read the open state again.
        setTimeout(() => { void load() }, 4000)
      })
      .catch((e: Error) => setError(describeSessionError(e.message)))
      .finally(() => setBusy(null))
  }
  const newGroup = () => setDraft({ id: crypto.randomUUID(), name: '', sessions: [] })
  const recent = showAll ? sessions : sessions.slice(0, 15)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Claude Sessions"
        description="Groups of Claude Code sessions that open together, one Konsole tab each, every tab resuming its session in its own project folder."
        action={
          <div className="flex gap-2">
            <button type="button" className={button} disabled={loading} onClick={() => { setLoading(true); void load() }}>
              {loading ? <Spinner /> : 'Refresh'}
            </button>
            <button type="button" className={primary} disabled={!overview || readOnly || draft !== null} onClick={newGroup}>New group</button>
          </div>
        }
      />
      {error && <p className="rounded border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-200">{error}</p>}
      {overview?.groupsError && <p className="rounded border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200">{describeSessionError(overview.groupsError)}</p>}
      {overview && !canOpen && <p className="rounded border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-200">
        {describeSessionError(overview.konsole ? 'CLAUDE_MISSING' : 'KONSOLE_MISSING')} Groups can be edited but not opened.</p>}
      {notice && <p className="rounded border border-gold/20 bg-gold/5 px-4 py-2 text-sm text-parchment">{notice}</p>}

      {draft && overview && <GroupEditor key={draft.id} draft={draft} sessions={sessions} saving={busy === 'save'}
        onCancel={() => setDraft(null)} onSave={saveDraft} />}

      {loading && !overview ? <p className="flex items-center gap-2 text-sm text-fog"><Spinner /> Reading sessions…</p> : (
        <section className="space-y-3">
          <h2 className="text-xs uppercase tracking-widest text-fog">Groups</h2>
          {groups.length === 0 && !draft && <p className="text-sm text-fog">No groups yet. Use <span className="text-parchment">New group</span> to put sessions together.</p>}
          <div className="grid gap-4 xl:grid-cols-2">
            {groups.map(group => {
              const members = group.sessions.map(id => byId.get(id))
              const closed = members.filter((s): s is ClaudeSession => Boolean(s && !s.open))
              return (
                <article key={group.id} className={panel}>
                  <header className="flex flex-wrap items-center gap-2">
                    <h3 className="mr-auto text-base text-parchment">{group.name}</h3>
                    <button type="button" className={primary} disabled={!canOpen || busy !== null || closed.length === 0}
                      title={closed.length === 0 ? 'Every session in this group is already open or gone' : undefined}
                      onClick={() => open(closed.map(s => s.id), group.id)}>
                      {busy === group.id ? 'Opening…' : closed.length === group.sessions.length ? 'Open group' : `Open ${closed.length} closed`}
                    </button>
                    <button type="button" className={button} disabled={readOnly || draft !== null} onClick={() => setDraft(group)}>Edit</button>
                    {deleting === group.id ? (
                      <>
                        <button type="button" className="rounded border border-red-400/60 px-3 py-1 text-sm text-red-200" disabled={busy !== null}
                          onClick={() => void store(groups.filter(g => g.id !== group.id), `Deleted “${group.name}”. The sessions themselves are untouched.`)}>Delete</button>
                        <button type="button" className={button} onClick={() => setDeleting(null)}>Keep</button>
                      </>
                    ) : <button type="button" className={button} disabled={readOnly || draft !== null} onClick={() => setDeleting(group.id)}>Delete…</button>}
                  </header>
                  <ol className="mt-3 space-y-2">
                    {group.sessions.map((id, i) => {
                      const s = members[i]
                      return (
                        <li key={id} className="flex items-center gap-2">
                          <span className="w-5 shrink-0 text-right text-xs text-fog/60">{i + 1}</span>
                          {s ? <SessionLine session={s} />
                            : <span className="text-sm text-fog/70">Transcript gone ({id.slice(0, 8)}); Claude Code deleted it or it was moved.</span>}
                        </li>
                      )
                    })}
                    {group.sessions.length === 0 && <li className="text-sm text-fog">Empty group.</li>}
                  </ol>
                </article>
              )
            })}
          </div>
        </section>
      )}

      {overview && (
        <section className="space-y-3">
          <h2 className="text-xs uppercase tracking-widest text-fog">
            Recent sessions <span className="normal-case tracking-normal text-fog/60">· {sessions.length} saved, unused ones are deleted by Claude Code after {overview.cleanupDays} days</span>
          </h2>
          <ul className={panel + ' space-y-1 p-3'}>
            {recent.map(s => (
              <li key={s.id} className="flex items-center gap-3 rounded px-2 py-1 hover:bg-ash/40">
                <SessionLine session={s} />
                <button type="button" className={button + ' ml-auto shrink-0'} disabled={!canOpen || busy !== null || s.open}
                  onClick={() => open([s.id], s.id)}>{busy === s.id ? 'Opening…' : s.open ? 'Is open' : 'Open'}</button>
              </li>
            ))}
            {sessions.length === 0 && <li className="px-2 text-sm text-fog">No saved Claude Code sessions found in ~/.claude/projects.</li>}
          </ul>
          {sessions.length > 15 && <button type="button" className={button} onClick={() => setShowAll(v => !v)}>
            {showAll ? 'Show fewer' : `Show all ${sessions.length}`}</button>}
        </section>
      )}
    </div>
  )
}
