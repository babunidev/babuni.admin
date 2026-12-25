import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { PageHeader } from '../../../shared/components/PageHeader'
import { Spinner, WorkingBar } from '../../../shared/components/Working'
import {
  describeStatisticsError, loadDeployKey, loadStatistics, RANGE_LABELS, saveBuildSettings,
  type RankedModule, type RankedProject, type Statistics, type StatisticsRange,
} from '../services/portfolioStatistics'

const button = 'rounded border border-gold/30 px-3 py-1 text-sm text-fog disabled:opacity-50'
const panel = 'rounded-lg border border-gold/15 bg-slate/50 p-5'
const number = new Intl.NumberFormat('en-GB')
const time = (iso?: string) => iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '—'
const shortDay = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className={panel + ' p-4'}>
      <p className="text-xs uppercase tracking-wider text-fog/70">{label}</p>
      <p className="mt-1 text-2xl font-medium tabular-nums text-parchment">{number.format(value)}</p>
      <p className="text-xs text-fog/60">page views</p>
    </div>
  )
}

function DailyChart({ daily }: { daily: { day: string; pageViews: number }[] }) {
  if (daily.length === 0) return <p className="text-sm text-fog">Nothing counted in this range yet.</p>
  const max = Math.max(1, ...daily.map(d => d.pageViews))
  const width = daily.length * 10
  return (
    <div>
      <div className="flex gap-2">
        <div className="flex h-40 flex-col justify-between text-right text-[11px] tabular-nums text-fog/60">
          <span>{number.format(max)}</span><span>0</span>
        </div>
        <svg viewBox={`0 0 ${width} 100`} preserveAspectRatio="none" role="img"
          aria-label={`Daily page views, ${daily[0].day} to ${daily[daily.length - 1].day}`}
          className="h-40 w-full border-b border-l border-gold/20">
          {daily.map((d, i) => {
            const h = (d.pageViews / max) * 100
            return (
              <rect key={d.day} x={i * 10 + 1.5} y={100 - h} width={7} height={h}
                className="fill-gold/60 hover:fill-gold-bright">
                <title>{`${d.day}: ${number.format(d.pageViews)} page view${d.pageViews === 1 ? '' : 's'}`}</title>
              </rect>
            )
          })}
        </svg>
      </div>
      <div className="mt-1 flex justify-between pl-8 text-[11px] text-fog/60">
        <span>{shortDay(daily[0].day)}</span>
        {daily.length > 1 && <span>{shortDay(daily[daily.length - 1].day)}</span>}
      </div>
    </div>
  )
}

function Ranked({ title, unit, items }: {
  title: string; unit: string; items: (RankedProject | RankedModule)[]
}) {
  const max = Math.max(1, ...items.map(i => i.count))
  return (
    <section className={panel}>
      <h2 className="text-base font-medium text-gold-bright">{title}</h2>
      {items.length === 0 ? <p className="mt-3 text-sm text-fog">None in this range.</p> : (
        <ol className="mt-3 space-y-2 text-sm">
          {items.map(item => (
            <li key={'module' in item ? item.project + '/' + item.module : item.project}>
              <div className="flex items-baseline gap-2">
                <span className="flex-1 truncate text-parchment">
                  {item.label}
                  {'projectLabel' in item && <span className="text-fog/70"> · {item.projectLabel}</span>}
                </span>
                <span className="tabular-nums text-fog" title={`${item.count} ${unit}`}>{number.format(item.count)}</span>
              </div>
              <div className="mt-1 h-1 rounded bg-gold/10">
                <div className="h-1 rounded bg-gold/50" style={{ width: `${(item.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

type Check = 'ok' | 'warn' | 'off' | 'unknown'
function Row({ state, label, children }: { state: Check; label: string; children: ReactNode }) {
  const mark = { ok: '✓', warn: '!', off: '○', unknown: '?' }[state]
  const tone = { ok: 'text-gold-bright', warn: 'text-red-300', off: 'text-fog/60', unknown: 'text-fog/60' }[state]
  return (
    <li className="flex gap-3">
      <span aria-hidden className={'w-4 shrink-0 text-center ' + tone}>{mark}</span>
      <div><span className="text-parchment">{label}</span> <span className="text-fog">{children}</span></div>
    </li>
  )
}

function Collection({ data, onToggle, saving }: {
  data: Statistics; onToggle: (on: boolean) => void; saving: boolean
}) {
  const [confirm, setConfirm] = useState(false)
  const s = data.server
  const on = data.build?.visitorStatistics === true
  const service: Check = !s ? 'unknown' : s.service === 'active' ? 'ok' : s.service === 'missing' ? 'off' : 'warn'
  return (
    <section className={panel}>
      <h2 className="text-base font-medium text-gold-bright">Collection</h2>
      <ul className="mt-3 space-y-2 text-sm">
        <Row state={data.ok ? 'ok' : data.error === 'STATISTICS_NOT_SET_UP' ? 'off' : 'unknown'} label="Report command on the server:">
          {data.ok ? 'installed, read-only.' : data.error === 'STATISTICS_NOT_SET_UP' ? 'not installed yet.' : 'not reached this time.'}
        </Row>
        <Row state={service} label="Collector service:">
          {!s ? 'unknown.' : s.service === 'active' ? 'running.' : s.service === 'missing' ? 'not installed.' : `${s.service}.`}
        </Row>
        <Row state={!s ? 'unknown' : s.endpoint ? 'ok' : 'off'} label="Nginx event address:">
          {!s ? 'unknown.' : s.endpoint ? 'configured for babuni.dev.' : 'not configured.'}
        </Row>
        <Row state={!s ? 'unknown' : s.database === true ? 'ok' : s.database === 'unreadable' ? 'warn' : 'off'} label="Count database:">
          {!s ? 'unknown.' : s.database === true ? 'present.' : s.database === 'unreadable' ? 'present but could not be read.' : 'not created yet (nothing counted).'}
        </Row>
        <Row state={!s || s.siteSends === null ? 'unknown' : s.siteSends ? 'ok' : (on ? 'warn' : 'off')} label="Live website:">
          {!s || s.siteSends === null ? 'unknown.' : s.siteSends ? 'the live release sends events.' : 'the live release does not send events.'}
          {s && !s.siteSends && on && ' Publish once with the setting below to switch it on.'}
          {s?.siteSends && !on && ' The next publish from here will switch it off.'}
        </Row>
        <Row state={on ? 'ok' : 'off'} label="Builds from this admin:">
          {on ? 'built with statistics on.' : 'built with statistics off.'}
          {' '}Every check, publish and Publish everything uses this one setting; it changes the live site only at the next publish.
        </Row>
        {data.dailyJob === 'without-statistics' && (
          <Row state={on ? 'warn' : 'off'} label="Daily GitHub publish job:">
            builds with statistics off. {on ? 'When the daily rebuild publishes, it switches counting off again until the next publish from here.' : 'That matches the current setting.'}
          </Row>
        )}
        {data.dailyJob === 'with-statistics' && !on && (
          <Row state="warn" label="Daily GitHub publish job:">builds with statistics on, but this admin builds with it off.</Row>
        )}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        {!confirm ? (
          <button type="button" className={button} disabled={saving} onClick={() => setConfirm(true)}>
            {on ? 'Turn statistics off for future publishes…' : 'Turn statistics on for future publishes…'}
          </button>
        ) : (
          <>
            <span className="text-fog">
              {on ? 'Future publishes will build without statistics.' : 'Future publishes will build with statistics on. Only do this once the collector and Nginx address above are ready.'}
            </span>
            <button type="button" disabled={saving} onClick={() => { setConfirm(false); onToggle(!on) }}
              className="rounded border border-gold bg-gold/10 px-3 py-1 text-gold-bright disabled:opacity-50">
              {saving ? <><Spinner className="mr-1.5" />Saving…</> : on ? 'Turn off' : 'Turn on'}
            </button>
            <button type="button" className={button} onClick={() => setConfirm(false)}>Cancel</button>
          </>
        )}
      </div>
    </section>
  )
}

const RANGES = Object.keys(RANGE_LABELS) as StatisticsRange[]

export function StatisticsPage() {
  const [range, setRange] = useState<StatisticsRange>('30d')
  const [data, setData] = useState<Statistics | null>(null)
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [keyBusy, setKeyBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const read = useCallback((next: StatisticsRange, refresh: boolean) => loadStatistics(next, refresh)
    .then(result => {
      setData(result)
      setError(!result.ok && result.error ? describeStatisticsError(result.error) : null)
    })
    .catch((e: Error) => setError(describeStatisticsError(e.message)))
    .finally(() => setBusy(false)), [])
  useEffect(() => { void read('30d', false) }, [read])
  const load = (next: StatisticsRange, refresh: boolean) => { setBusy(true); setError(null); void read(next, refresh) }

  async function toggle(on: boolean) {
    setSaving(true)
    try {
      const build = await saveBuildSettings(on)
      setData(current => current ? { ...current, build } : current)
    } catch (e) { setError(describeStatisticsError((e as Error).message)) }
    finally { setSaving(false) }
  }

  async function loadKey() {
    setKeyBusy(true)
    setError(null)
    try {
      const result = await loadDeployKey()
      if (result.ok) load(range, true)
      else setError(describeStatisticsError(result.error ?? 'STATISTICS_FAILED'))
    } catch (e) { setError(describeStatisticsError((e as Error).message)) }
    finally { setKeyBusy(false) }
  }

  const ready = data?.ok === true && data.headline
  const empty = ready && data.firstDay === null
  return (
    <div aria-busy={busy}>
      <PageHeader title="Statistics"
        description="How often www.babuni.dev is visited and what people open there. Counts are page views and openings on Stockholm calendar days, not unique visitors, and nobody is followed."
        action={(
          <button type="button" className={button} disabled={busy} onClick={() => void load(range, true)}>
            {busy ? <><Spinner className="mr-1.5" />Reading…</> : 'Refresh'}
          </button>
        )}>
        {data?.ok && (
          <p className="text-xs text-fog/70">
            Read from the server at {time(data.fetchedAt)}
            {data.lastDay ? ` · last counted day ${data.lastDay}` : ''}
            {data.server?.truncated ? ' · the report was cut short; older days are missing' : ''}
          </p>
        )}
      </PageHeader>

      <div className="relative">
        <WorkingBar active={busy} />
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Range">
          {RANGES.map(r => (
            <button key={r} type="button" disabled={busy} aria-pressed={range === r}
              onClick={() => { setRange(r); void load(r, false) }}
              className={'rounded border px-3 py-1 text-sm disabled:opacity-50 ' +
                (range === r ? 'border-gold bg-gold/10 text-gold-bright' : 'border-gold/20 text-fog')}>
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>

        {error && <p role="alert" className="mb-5 max-w-3xl text-sm text-red-300/90">{error}</p>}
        {data?.error === 'SSH_AUTH_REJECTED' && (
          <div className="mb-5 max-w-3xl">
            <button type="button" className={button} disabled={busy || keyBusy} onClick={() => void loadKey()}>
              {keyBusy ? <><Spinner className="mr-1.5" />Waiting for the password window…</> : 'Load deployment key…'}
            </button>
            <p className="mt-2 text-xs text-fog/70">
              Opens your desktop's password window for the key's passphrase, then reads the statistics again.
              The key stays loaded until you log out or restart the PC.
            </p>
          </div>
        )}

        {ready && (
          <div className="space-y-5">
            {empty ? (
              <section className={panel}>
                <p className="text-sm text-fog">
                  Nothing has been counted yet. That is not zero visitors: the website only counts once it is
                  published with statistics on and the collector below is running.
                </p>
              </section>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Tile label="Today" value={data.headline!.today} />
                  <Tile label="Last 7 days" value={data.headline!.last7} />
                  <Tile label="Last 30 days" value={data.headline!.last30} />
                  <Tile label="All time" value={data.headline!.allTime} />
                </div>
                <section className={panel}>
                  <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
                    <h2 className="text-base font-medium text-gold-bright">Page views per day</h2>
                    <span className="text-xs text-fog/70">
                      {data.from === data.to ? data.to : `${data.from} – ${data.to}`}
                      {' · '}{number.format(data.pageViews ?? 0)} in this range
                      {data.firstDay && data.from === data.firstDay && range !== 'all' ? ' · counting started ' + data.firstDay : ''}
                    </span>
                  </div>
                  <DailyChart daily={data.daily ?? []} />
                </section>
                <div className="grid gap-5 lg:grid-cols-2">
                  <Ranked title="Projects opened" unit="openings" items={data.projects ?? []} />
                  <Ranked title="Sections opened" unit="openings" items={data.sections ?? []} />
                  <Ranked title="Readers opened" unit="openings" items={data.readers ?? []} />
                  <section className={panel}>
                    <h2 className="text-base font-medium text-gold-bright">About opened</h2>
                    <p className="mt-3 text-2xl font-medium tabular-nums text-parchment">{number.format(data.about ?? 0)}</p>
                    <p className="text-xs text-fog/60">openings in this range</p>
                  </section>
                </div>
                <p className="max-w-3xl text-xs text-fog/60">
                  Each kind is counted separately; do not add them up as visits. Reloads count again, bots can add to the
                  totals, and visitors with JavaScript off or a privacy signal (Do Not Track, Global Privacy Control) are not counted.
                </p>
              </>
            )}
          </div>
        )}

        {data && <div className="mt-5 max-w-4xl"><Collection data={data} onToggle={on => void toggle(on)} saving={saving} /></div>}

        {data?.error === 'STATISTICS_NOT_SET_UP' && (
          <section className={panel + ' mt-5 max-w-4xl text-sm text-fog'}>
            <h2 className="text-base font-medium text-gold-bright">Install the report command (once)</h2>
            <p className="mt-2">From this repository, in a terminal:</p>
            <pre className="mt-2 overflow-x-auto rounded bg-black/30 p-3 text-xs text-parchment">{`B64=$(base64 -w0 scripts/babuni-statistics-report.py)
ssh -t -i ~/.ssh/id_ed25519_babuni_server babuni@89.167.120.88 \\
  "echo $B64 | base64 -d > /tmp/babuni-statistics-report.py && sudo python3 /tmp/babuni-statistics-report.py --install"`}</pre>
            <p className="mt-2">It installs one read-only command and lets the website deploy login run only that command, with no arguments.</p>
          </section>
        )}
      </div>
    </div>
  )
}
