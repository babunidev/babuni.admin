import type { ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { recordAction } from '../local-service/actionLog.mjs'
import { readLimitedBody, rejectNonLocalRequest } from './localRequestGuard.ts'

import {
  banPlayerInPostgres,
  getDashboardFromPostgres,
  getPostgresServerStatus,
  listActivityFromPostgres,
  listOnlinePlayersFromPostgres,
  getPlayerDetailFromPostgres,
  listPlayersFromPostgres,
  timeoutPlayerInPostgres,
  unbanPlayerInPostgres,
} from './postgresAdmin.ts'

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

// Optional injected operations allow isolated HTTP tests without a PostgreSQL connection.
// Production defaults remain the existing PostgreSQL adapter functions.
export interface AdminOperations {
  listPlayers: typeof listPlayersFromPostgres
  listOnlinePlayers: typeof listOnlinePlayersFromPostgres
  getPlayerDetail: typeof getPlayerDetailFromPostgres
  getDashboard: typeof getDashboardFromPostgres
  getActivity: typeof listActivityFromPostgres
  timeout: typeof timeoutPlayerInPostgres
  ban: typeof banPlayerInPostgres
  unban: typeof unbanPlayerInPostgres
}
const postgresOperations: AdminOperations = {
  listPlayers: listPlayersFromPostgres,
  listOnlinePlayers: listOnlinePlayersFromPostgres,
  getPlayerDetail: getPlayerDetailFromPostgres,
  getDashboard: getDashboardFromPostgres,
  getActivity: listActivityFromPostgres,
  timeout: timeoutPlayerInPostgres,
  ban: banPlayerInPostgres,
  unban: unbanPlayerInPostgres,
}

type Outcome = { ok: boolean; message: string; code?: string }
/** Runs one moderation write and records it; a log failure is reported next to the result. */
async function recorded(action: string, playerId: string, run: (playerId: string) => Promise<Outcome>) {
  let result: Outcome
  try { result = await run(playerId) }
  catch (error) { await recordAction(action, playerId, { ok: false }); throw error }
  const written = await recordAction(action, playerId,
    result.ok ? { ok: true } : { ok: false, code: result.code ?? 'PLAYER_NOT_FOUND' })
  return { result, logged: written ? {} : { actionLog: 'failed' } }
}

export function morkahjaLocalAdminPlugin(
  connectionString: string,
  operations: AdminOperations = postgresOperations,
): Plugin {
  const apiPrefix = '/local-admin-api'

  return {
    name: 'morkahja-local-admin',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? ''
        if (!url.startsWith(apiPrefix)) {
          next()
          return
        }

        if (rejectNonLocalRequest(req, res)) return

        const route = url.slice(apiPrefix.length).split('?')[0] ?? ''
        const segment = route.replace(/^\//, '')

        void (async () => {
          try {
            if (req.method === 'GET' && segment === 'health') {
              try {
                await operations.listPlayers(connectionString)
                sendJson(res, 200, { ok: true })
              } catch (error) {
                const message =
                  error instanceof Error ? error.message : 'LOCAL_ADMIN_ERROR'
                sendJson(res, 503, { ok: false, error: message })
              }
              return
            }

            if (req.method === 'GET' && segment === 'server') {
              sendJson(res, 200, getPostgresServerStatus())
              return
            }

            if (req.method === 'GET' && segment === 'dashboard') {
              sendJson(res, 200, await operations.getDashboard(connectionString))
              return
            }

            if (req.method === 'GET' && segment === 'players') {
              sendJson(res, 200, await operations.listPlayers(connectionString))
              return
            }

            if (req.method === 'GET' && segment === 'players/online') {
              sendJson(res, 200, await operations.listOnlinePlayers(connectionString))
              return
            }

            if (
              req.method === 'GET' &&
              segment.startsWith('players/') &&
              segment !== 'players/online'
            ) {
              const playerId = decodeURIComponent(segment.slice('players/'.length))
              const detail = await operations.getPlayerDetail(
                connectionString,
                playerId,
              )
              if (!detail) {
                sendJson(res, 404, { error: 'PLAYER_NOT_FOUND' })
                return
              }
              sendJson(res, 200, detail)
              return
            }

            if (req.method === 'GET' && segment === 'activity') {
              sendJson(res, 200, await operations.getActivity(connectionString))
              return
            }

            if (req.method === 'POST' && segment === 'players/timeout') {
              const body = JSON.parse(await readLimitedBody(req)) as {
                playerId?: string
                durationMinutes?: number
                reason?: string
              }
              const { durationMinutes } = body
              if (!body.playerId || !durationMinutes) {
                sendJson(res, 400, { error: 'INVALID_BODY' })
                return
              }
              const { result, logged } = await recorded('moderation-timeout', body.playerId, playerId => operations.timeout(
                connectionString,
                playerId,
                durationMinutes,
                body.reason,
              ))
              sendJson(res, result.ok ? 200 : result.code ? 409 : 404, {
                ...logged,
                ok: result.ok,
                playerId: body.playerId,
                message: result.message,
                ...(result.code ? { code: result.code } : {}),
              })
              return
            }

            if (req.method === 'POST' && segment === 'players/ban') {
              const body = JSON.parse(await readLimitedBody(req)) as {
                playerId?: string
                reason?: string
              }
              if (!body.playerId) {
                sendJson(res, 400, { error: 'INVALID_BODY' })
                return
              }
              const { result, logged } = await recorded('moderation-ban', body.playerId, playerId => operations.ban(
                connectionString,
                playerId,
                body.reason,
              ))
              sendJson(res, result.ok ? 200 : result.code ? 409 : 404, {
                ...logged,
                ok: result.ok,
                playerId: body.playerId,
                message: result.message,
                ...(result.code ? { code: result.code } : {}),
              })
              return
            }

            if (req.method === 'POST' && segment === 'players/unban') {
              const body = JSON.parse(await readLimitedBody(req)) as { playerId?: string }
              if (!body.playerId) {
                sendJson(res, 400, { error: 'INVALID_BODY' })
                return
              }
              const { result, logged } = await recorded('moderation-unban', body.playerId, playerId => operations.unban(
                connectionString,
                playerId,
              ))
              sendJson(res, result.ok ? 200 : result.code ? 409 : 404, {
                ...logged,
                ok: result.ok,
                playerId: body.playerId,
                message: result.message,
                ...(result.code ? { code: result.code } : {}),
              })
              return
            }

            sendJson(res, 404, { error: 'NOT_FOUND' })
          } catch (error) {
            const message =
              error instanceof Error ? error.message : 'LOCAL_ADMIN_ERROR'
            sendJson(res, error && typeof error === 'object' && 'status' in error && error.status === 413 ? 413 : 500, { error: message })
          }
        })()
      })
    },
  }
}
