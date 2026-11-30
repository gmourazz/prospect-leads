import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'

export function AppShell() {
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* No desktop a busca, o tema e o usuário moram na sidebar. */}
        <div className="sticky top-0 z-10 md:hidden">
          <Topbar />
        </div>
        <main className="scrollbar-thin flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1400px] px-[26px] pt-[22px] pb-[60px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
