import { localConnectionApi } from '../../../shared/services/localConnectionClient'

export interface ClaudeSession {
  id: string
  cwd: string
  project: string
  /** Name given with /rename or a named agent; null when unnamed. */
  name: string | null
  /** Title Claude Code generated for the conversation. */
  title: string | null
  lastPrompt: string | null
  updatedAt: string
  /** When Claude Code's cleanup deletes the transcript, unless used again. */
  expiresAt: string | null
  open: boolean
  status: string | null
}
export interface SessionGroup { id: string; name: string; sessions: string[] }
export interface SessionOverview {
  sessions: ClaudeSession[]
  groups: SessionGroup[]
  groupsError?: string
  cleanupDays: number
  konsole: boolean
  claude: boolean
}
export interface OpenResult { opened: string[]; skipped: { id: string; reason: string }[] }

export const GROUP_LIMIT = 12

export const loadSessions = () => localConnectionApi<SessionOverview>('GET', '/claude-sessions')
export const saveGroups = (groups: SessionGroup[]) =>
  localConnectionApi<{ groups: SessionGroup[] }>('POST', '/claude-sessions/groups', { groups })
export const openSessions = (sessions: string[]) =>
  localConnectionApi<OpenResult>('POST', '/claude-sessions/open', { sessions })

export const sessionLabel = (s: ClaudeSession) => s.name ?? s.title ?? s.lastPrompt ?? s.id.slice(0, 8)

const MESSAGES: Record<string, string> = {
  GROUPS_INVALID: 'The groups could not be saved.',
  GROUP_NAME_INVALID: 'Give the group a name (up to 60 characters).',
  GROUP_SESSIONS_INVALID: `A group holds up to ${GROUP_LIMIT} different sessions.`,
  GROUPS_FILE_INVALID: 'The saved groups file (~/.config/babuni-admin/session-groups.json) is damaged, so groups are read-only until it is fixed or removed.',
  SESSIONS_INVALID: 'Those sessions cannot be opened.',
  KONSOLE_MISSING: 'Konsole was not found on this PC.',
  CLAUDE_MISSING: 'The claude command was not found on this PC.',
}
export const describeSessionError = (code: string) => MESSAGES[code] ?? `Something went wrong (${code}).`

export const SKIP_REASONS: Record<string, string> = {
  ALREADY_OPEN: 'already open',
  NOT_FOUND: 'transcript gone',
  FOLDER_MISSING: 'project folder missing',
}
