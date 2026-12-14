import type { NavItem } from '../morkahja/navigation'

// Additional links appear only when corresponding Babuni Dev features exist.
export const babuniDevNavItems: NavItem[] = [
  { to: '/babuni-dev', label: 'Overview', icon: '◈' },
  { to: '/babuni-dev/documents', label: 'Documents', icon: '❏' },
  { to: '/babuni-dev/repositories', label: 'Repositories', icon: '⇄' },
  { to: '/babuni-dev/statistics', label: 'Statistics', icon: '▥' },
]
