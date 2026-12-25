import { localConnectionApi } from '../../../shared/services/localConnectionClient'
import { describeSiteError } from './portfolioSite'

export type StatisticsRange = 'today' | '7d' | '30d' | '90d' | '365d' | 'all'
export const RANGE_LABELS: Record<StatisticsRange, string> = {
  today: 'Today', '7d': '7 days', '30d': '30 days', '90d': '90 days', '365d': '365 days', all: 'All time',
}

export interface BuildSettings { visitorStatistics: boolean }
export type DailyJob = 'none' | 'without-statistics' | 'with-statistics'
export interface RankedProject { project: string; label: string; count: number }
export interface RankedModule { project: string; module: string; label: string; projectLabel: string; count: number }
export interface ServerState {
  generatedAt: string
  service: 'active' | 'activating' | 'inactive' | 'failed' | 'deactivating' | 'missing' | 'unknown'
  endpoint: boolean
  siteSends: boolean | null
  database: boolean | 'unreadable'
  truncated: boolean
}
export interface Statistics {
  ok: boolean
  error?: string
  build?: BuildSettings
  dailyJob?: DailyJob
  fetchedAt?: string
  server?: ServerState
  range?: StatisticsRange
  from?: string | null
  to?: string
  firstDay?: string | null
  lastDay?: string | null
  headline?: { today: number; last7: number; last30: number; allTime: number }
  pageViews?: number
  about?: number
  daily?: { day: string; pageViews: number }[]
  projects?: RankedProject[]
  sections?: RankedModule[]
  readers?: RankedModule[]
}

export const loadStatistics = (range: StatisticsRange, refresh = false) =>
  localConnectionApi<Statistics>('POST', '/portfolio/statistics', { range, refresh })
export const saveBuildSettings = (visitorStatistics: boolean) =>
  localConnectionApi<BuildSettings>('POST', '/portfolio/build-settings', { visitorStatistics })
/** Opens the desktop's password window for the website deployment key; waits until it is answered. */
export const loadDeployKey = () =>
  localConnectionApi<{ ok: boolean; alreadyLoaded?: boolean; error?: string }>('POST', '/portfolio/deploy-key-load', {})

const MESSAGES: Record<string, string> = {
  STATISTICS_NOT_SET_UP: 'The report command is not installed on the server yet. Run scripts/babuni-statistics-report.py --install there once (see the steps below).',
  STATISTICS_TIMEOUT: 'The server did not answer in time.',
  STATISTICS_SSH_UNAVAILABLE: 'SSH could not be started.',
  STATISTICS_REPORT_FAILED: 'The report command on the server failed.',
  STATISTICS_INVALID_RESPONSE: 'The server gave an answer that is not a valid statistics report, so nothing is shown.',
  STATISTICS_BUSY: 'A statistics read is already running.',
  STATISTICS_FAILED: 'Reading the statistics failed unexpectedly.',
  SSH_AUTH_REJECTED: 'The server refused the website deployment key. It is probably not loaded in your SSH agent.',
  SSH_HOST_KEY_REJECTED: 'The server\'s host key does not match the pinned one, so nothing was read.',
  SSH_IDENTITY_UNAVAILABLE: 'The website deployment key could not be used.',
  SSH_HOST_UNREACHABLE: 'The website server could not be reached.',
  SSH_SESSION_FAILED: 'The SSH session to the website server failed.',
  DEPLOY_KEY_BUSY: 'The password window for the deployment key is already open.',
  DEPLOY_KEY_AGENT_UNAVAILABLE: 'Your desktop\'s SSH agent is not running, so the key could not be loaded.',
  DEPLOY_KEY_WINDOW_UNAVAILABLE: 'The desktop password window (ksshaskpass) could not be opened.',
  DEPLOY_KEY_TIMEOUT: 'The password window was not answered within three minutes, so it was closed.',
  DEPLOY_KEY_NOT_ADDED: 'The deployment key was not loaded: the window was cancelled or the passphrase was not accepted.',
  SETTING_INVALID: 'That setting is not valid.',
}
export const describeStatisticsError = (code: string) => MESSAGES[code] ?? describeSiteError(code)
