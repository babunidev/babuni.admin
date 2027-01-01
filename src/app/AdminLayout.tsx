import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { MorkahjaImageCacheController } from './MorkahjaImageCacheController'
import { TopBar as MorkahjaTopBar } from '../features/morkahja/components/MorkahjaTopBar'
import { BabuniDevTopBar } from './BabuniDevTopBar'
import { DatabaseBackupReminder } from '../features/morkahja/components/DatabaseBackup'
import { MetaTopBar } from './MetaTopBar'
import { LocalServiceBanner } from './LocalServiceBanner'
import { ActionLogBanner } from './ActionLogBanner'
import { isMetaPath, workspaceForPath } from './navigation'
import { useUiStore } from './uiStore'

export function AdminLayout() {
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen)
  const { pathname } = useLocation()
  const isBabuniDev = workspaceForPath(pathname).id === 'babuni-dev'
  const isProjects = pathname === '/projects' || pathname.startsWith('/projects/')
  const isMeta = isMetaPath(pathname)

  return (
    <div className="app-grain flex h-full min-h-0 flex-col bg-void">
      <LocalServiceBanner />
      <ActionLogBanner />
      <div className="flex min-h-0 min-w-0 flex-1">
        {!isBabuniDev && <MorkahjaImageCacheController />}
        {sidebarOpen && (
          <button
            type="button"
            className="fixed inset-0 z-40 bg-void/70 lg:hidden"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        <div
          className={`fixed inset-y-0 left-0 z-50 transition-transform duration-200 lg:static lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0 visible' : '-translate-x-full invisible lg:visible'
          }`}
        >
          <Sidebar />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          {isMeta
            ? <MetaTopBar title="Babuni Admin" subtitle={isProjects ? 'Project Manager · all projects' : pathname.startsWith('/sessions') ? 'Claude Sessions · session groups' : 'Connection · servers and credentials'} />
            : isBabuniDev ? <BabuniDevTopBar /> : <MorkahjaTopBar />}
          <main className="scrollbar-thin flex-1 overflow-y-auto p-4 lg:p-6">
            {!isMeta && !isBabuniDev && <DatabaseBackupReminder />}
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
