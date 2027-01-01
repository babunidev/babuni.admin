import { localAdminApiBase, useLocalPostgres } from '../../../config/constants'
import { useMockData } from '../../../config/api'
import type {
  ActivityFeedItem,
  BanPlayerRequest,
  DashboardStats,
  ModerationResult,
  Player,
  ServerStatus,
  TimeoutPlayerRequest,
} from '../../../types'
import type { PlayerDetail } from '../types/playerDetail'
import { getMockPlayerDetail } from './mockPlayerDetail'
import { apiGet, apiPost } from '../../../services/http'
import { localConnectionApi } from '../../../shared/services/localConnectionClient'
import { noteActionLog } from '../../../app/actionLogNotice'
import {
  getMockActivityFeed,
  getMockDashboardStats,
  getMockOnlinePlayers,
  getMockPlayers,
  mockBanPlayer,
  mockServerStatus,
  mockTimeoutPlayer,
  mockUnbanPlayer,
} from './mockState'

export const MODERATION_PROFILE_KEY = 'babuni-admin:morkahja:moderation-profile'

export function getModerationProfileId(): string | null {
  try {
    const value = window.localStorage.getItem(MODERATION_PROFILE_KEY)
    return value && /^[0-9a-f-]{36}$/i.test(value) ? value : null
  } catch { return null }
}

const PERMANENT_BAN = 'This player is permanently banned. Remove the ban first, then set a timeout.'

async function authorizedModeration<T>(operation: string, data: unknown = {}): Promise<T> {
  const id = getModerationProfileId()
  if (!id) throw new Error('MODERATION_PROFILE_REQUIRED')
  const result = await localConnectionApi<{ok:true;data:T}>(
    'POST', '/' + id + '/moderation-' + operation, data).catch((error: unknown) => {
    if (error instanceof Error && error.message === 'PLAYER_PERMANENTLY_BANNED') throw new Error(PERMANENT_BAN)
    throw error
  })
  return result.data
}

async function localGet<T>(path: string): Promise<T> {
  const response = await fetch(`${localAdminApiBase}${path}`)
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new Error(body || `PostgreSQL API failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

async function localPost<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${localAdminApiBase}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const text = await response.text().catch(() => '')
    const answer = parseAnswer(text)
    noteActionLog(answer)
    if (answer?.code === 'PLAYER_PERMANENTLY_BANNED') throw new Error(PERMANENT_BAN)
    throw new Error(text || `PostgreSQL API failed (${response.status})`)
  }
  const result = await response.json() as T
  noteActionLog(result)
  return result
}

function parseAnswer(text: string): { code?: string } | null {
  try { return JSON.parse(text) as { code?: string } | null } catch { return null }
}

async function fromPlayersSource<T>(
  path: string,
  mock: T | (() => T),
): Promise<T> {
  if (useLocalPostgres) {
    return localGet<T>(path)
  }
  if (useMockData) {
    return typeof mock === 'function' ? (mock as () => T)() : mock
  }
  return apiGet<T>(path)
}

export async function fetchServerStatus(): Promise<ServerStatus> {
  if (useLocalPostgres) {
    return localGet('/server')
  }
  if (useMockData) {
    return mockServerStatus
  }
  return apiGet('/server')
}

export async function fetchDashboardStats(): Promise<DashboardStats> {
  return fromPlayersSource('/dashboard', getMockDashboardStats)
}

function isConnectionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return (
    message.includes('ECONNREFUSED') ||
    message.includes('ENOTFOUND') ||
    message.includes('ETIMEDOUT') ||
    message.includes('password authentication failed') ||
    message.includes('LOCAL_ADMIN_ERROR') ||
    message.includes('PostgreSQL API failed')
  )
}

export type PlayersQueryResult = {
  players: Player[]
  isSample: boolean
  dbError?: string
}

export async function fetchPlayersWithMeta(): Promise<PlayersQueryResult> {
  if (getModerationProfileId()) return {
    players: await authorizedModeration<Player[]>('players'), isSample: false,
  }
  if (useLocalPostgres) {
    // A failed privileged source must never silently become mock or another API.
    return { players: await localGet<Player[]>('/players'), isSample: false }
  }

  if (useMockData) {
    return { players: getMockPlayers(), isSample: true }
  }

  const players = await apiGet<Player[]>('/players')
  return { players, isSample: false }
}

export async function fetchPlayers(): Promise<Player[]> {
  const result = await fetchPlayersWithMeta()
  return result.players
}

export async function fetchPlayerDetail(playerId: string): Promise<PlayerDetail> {
  if (getModerationProfileId()) return authorizedModeration<PlayerDetail>('detail', {playerId})
  if (useLocalPostgres) {
    return localGet<PlayerDetail>(`/players/${encodeURIComponent(playerId)}`)
  }

  if (useMockData) {
    const mock = getMockPlayerDetail(playerId)
    if (!mock) throw new Error('PLAYER_NOT_FOUND')
    return mock
  }

  return apiGet<PlayerDetail>(`/players/${encodeURIComponent(playerId)}`)
}

export function formatPlayersLoadError(error: unknown): {
  title: string
  message: string
  hint?: string
} {
  const raw = error instanceof Error ? error.message : String(error)

  if (raw.includes('ECONNREFUSED') && raw.includes('5433')) {
    return {
      title: 'Cannot reach PostgreSQL on port 5433',
      message:
        'The admin tool is configured for a local SSH tunnel, but nothing is listening on 127.0.0.1:5433.',
      hint: 'Open your SSH tunnel: ssh -L 5433:127.0.0.1:5432 <login>@<server>',
    }
  }

  if (isConnectionError(error)) {
    return {
      title: 'Database connection failed',
      message: raw,
      hint: 'Check VITE_DATABASE_URL in .env.local and keep the SSH tunnel open while npm run dev runs.',
    }
  }

  return {
    title: 'Failed to load players',
    message: raw,
  }
}

export async function fetchOnlinePlayers(): Promise<Player[]> {
  return fromPlayersSource('/players/online', getMockOnlinePlayers)
}

export async function fetchActivityFeed(): Promise<ActivityFeedItem[]> {
  if (useLocalPostgres) {
    return localGet('/activity')
  }
  if (useMockData) {
    return getMockActivityFeed()
  }
  return apiGet('/activity')
}

function ensureModerationSuccess(result: ModerationResult): ModerationResult {
  if (!result?.ok) throw new Error(result?.message || 'Moderation operation failed')
  return result
}

export async function timeoutPlayer(
  request: TimeoutPlayerRequest,
): Promise<ModerationResult> {
  if (getModerationProfileId()) return ensureModerationSuccess(
    await authorizedModeration<ModerationResult>('timeout', request))
  if (useLocalPostgres) {
    return ensureModerationSuccess(await localPost<ModerationResult>('/players/timeout', request))
  }
  if (useMockData) {
    if (getMockPlayers().some((p) => p.id === request.playerId && p.status === 'banned')) {
      throw new Error(PERMANENT_BAN)
    }
    const player = mockTimeoutPlayer(
      request.playerId,
      request.durationMinutes,
      request.reason,
    )
    return ensureModerationSuccess({
      ok: Boolean(player),
      playerId: request.playerId,
      message: player
        ? `${player.name} timed out for ${request.durationMinutes}m`
        : 'Player not found',
    })
  }
  return ensureModerationSuccess(await apiPost<ModerationResult>('/players/timeout', request))
}

export async function banPlayer(request: BanPlayerRequest): Promise<ModerationResult> {
  if (getModerationProfileId()) return ensureModerationSuccess(
    await authorizedModeration<ModerationResult>('ban', request))
  if (useLocalPostgres) {
    return ensureModerationSuccess(await localPost<ModerationResult>('/players/ban', request))
  }
  if (useMockData) {
    const player = mockBanPlayer(request.playerId, request.reason)
    return ensureModerationSuccess({
      ok: Boolean(player),
      playerId: request.playerId,
      message: player ? `${player.name} banned` : 'Player not found',
    })
  }
  return ensureModerationSuccess(await apiPost<ModerationResult>('/players/ban', request))
}

export async function unbanPlayer(playerId: string): Promise<ModerationResult> {
  if (getModerationProfileId()) return ensureModerationSuccess(
    await authorizedModeration<ModerationResult>('unban', {playerId}))
  if (useLocalPostgres) {
    return ensureModerationSuccess(await localPost<ModerationResult>('/players/unban', { playerId }))
  }
  if (useMockData) {
    const player = mockUnbanPlayer(playerId)
    return ensureModerationSuccess({
      ok: Boolean(player),
      playerId,
      message: player ? `${player.name} unbanned` : 'Player not found',
    })
  }
  return ensureModerationSuccess(await apiPost<ModerationResult>('/players/unban', { playerId }))
}

export async function pingPlayersApi(): Promise<boolean> {
  if (useLocalPostgres) {
    try {
      await localGet('/dashboard')
      return true
    } catch {
      return false
    }
  }
  try {
    await apiGet('/server')
    return true
  } catch {
    return false
  }
}
