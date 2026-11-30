import { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  Ban,
  Clock,
  FileText,
  Gauge,
  LayoutGrid,
  LogOut,
  MessageCircle,
  Moon,
  Search,
  Send,
  SlidersHorizontal,
  Star,
  Sun,
  Tag,
  Upload,
  Users,
  type LucideIcon,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { useTheme } from '@/lib/theme'
import { useAuth } from '@/features/auth/useAuth'
import { useSettings } from '@/features/settings/hooks/useSettings'
import { useSearchUsage } from '@/features/sourcing/hooks/useSourcing'
import { useWhatsAppQueue } from '@/features/whatsapp/hooks/useWhatsAppQueue'
import type { WhatsAppConnection } from '@/features/whatsapp/api/whatsapp.api'

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean; count?: string }

const WA_LABEL: Record<WhatsAppConnection, string> = {
  connected: 'conectado',
  connecting: 'conectando',
  qr_required: 'pede QR',
  offline: 'desligado',
  logged_out: 'desconectado',
  blocked: 'bloqueado',
}

export function Sidebar() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const { data: settings } = useSettings()
  const { data: wa } = useWhatsAppQueue()
  const { data: usage } = useSearchUsage()

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const queued = wa?.counts.queued
  const groups: { label: string; items: Item[] }[] = [
    { label: '', items: [{ to: '/', label: 'Dashboard', icon: LayoutGrid, end: true }] },
    {
      label: 'Prospectar',
      items: [
        { to: '/buscar', label: 'Buscar leads', icon: Search },
        { to: '/importar', label: 'Importar', icon: Upload },
        { to: '/leads', label: 'Leads', icon: Users },
      ],
    },
    {
      label: 'Contato',
      items: [
        { to: '/campanhas', label: 'Campanhas', icon: Send },
        {
          to: '/fila-whatsapp',
          label: 'Fila do WhatsApp',
          icon: MessageCircle,
          count: queued ? formatNumber(queued) : undefined,
        },
        { to: '/aguardando', label: 'Aguardando resposta', icon: Clock },
      ],
    },
    { label: 'Negócios', items: [{ to: '/interessados', label: 'Interessados', icon: Star }] },
    {
      label: 'Configurar',
      items: [
        { to: '/templates', label: 'Templates', icon: FileText },
        { to: '/segmentos', label: 'Segmentos', icon: Tag },
        { to: '/bloqueios', label: 'Não contatar', icon: Ban },
        { to: '/cota-busca', label: 'Cota de busca', icon: Gauge },
        { to: '/configuracoes', label: 'Configurações', icon: SlidersHorizontal },
      ],
    },
  ]

  const gmailOn = Boolean(settings?.sender_email)
  const waState = wa?.state
  const waOn = waState?.connection === 'connected' && !waState.paused
  const waText = !waState
    ? '—'
    : waState.connection === 'connected'
      ? waState.paused
        ? 'pausado'
        : `${wa.counts.sent_today} / ${wa.rules.wa_daily_limit} hoje`
      : WA_LABEL[waState.connection]
  const quotaPct = usage?.is_billed ? Math.min((usage.call_count / usage.free_quota) * 100, 100) : 0

  return (
    <aside className="sidebar-dark hidden w-[232px] shrink-0 flex-col gap-3.5 bg-background px-2.5 pb-3 pt-[18px] text-[12.5px] text-muted-foreground md:flex">
      <div className="flex flex-col gap-[3px] px-1.5">
        <span className="font-display text-[19px] font-medium leading-none tracking-[0.22em] text-foreground">
          PROSPECT
        </span>
        <span className="text-[8.5px] font-semibold tracking-[0.32em] text-[#6E7076]">PROSPECÇÃO</span>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (query.trim()) navigate(`/leads?q=${encodeURIComponent(query.trim())}`)
        }}
        className="flex h-[34px] items-center gap-2 rounded-sm border border-border bg-surface px-2.5 text-[11.5px] focus-within:border-[#4A4A4E]"
      >
        <Search className="size-3.5 shrink-0 text-[#6E7076]" />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar"
          aria-label="Buscar leads"
          className="min-w-0 flex-1 bg-transparent tracking-[0.04em] text-foreground outline-none placeholder:text-[#6E7076]"
        />
        <kbd className="rounded-sm border border-[#333336] px-[5px] py-px font-sans text-[10px] text-[#6E7076]">⌘K</kbd>
      </form>

      <nav className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none]">
        {groups.map((group) => (
          <div key={group.label || 'inicio'} className="flex flex-col gap-px">
            {group.label && (
              <span className="px-2 pb-[5px] text-[9.5px] font-semibold uppercase tracking-[0.18em] text-[#5E6066]">
                {group.label}
              </span>
            )}
            {group.items.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </div>
        ))}
      </nav>

      <div className="flex flex-none flex-col gap-2 border-t border-border px-2 pt-3 text-[11px]">
        <StatusRow on={gmailOn} label="Gmail" value={settings ? (gmailOn ? 'conectado' : 'desconectado') : '—'} />
        <StatusRow on={waOn} label="WhatsApp" value={waText} />
        {usage && (
          <div className="mt-0.5 flex flex-col gap-1.5">
            <div className="flex justify-between tracking-[0.04em] text-[#6E7076]">
              <span>Cota de busca</span>
              <span className="tabular">
                {usage.is_billed
                  ? `${formatNumber(usage.call_count)} / ${formatNumber(usage.free_quota)}`
                  : `${formatNumber(usage.call_count)} · grátis`}
              </span>
            </div>
            <div className="h-0.5 bg-[#29292C]">
              <div className="h-full bg-foreground" style={{ width: `${quotaPct}%` }} />
            </div>
          </div>
        )}
        <UserRow />
      </div>
    </aside>
  )
}

function NavItem({ to, label, icon: Icon, end, count }: Item) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex h-[31px] items-center gap-2.5 rounded-sm border-l-2 pl-2 pr-1.5 transition-colors',
          isActive
            ? 'border-foreground bg-[#1E1E20] font-semibold text-foreground'
            : 'border-transparent font-medium text-muted-foreground hover:text-foreground',
        )
      }
    >
      <Icon className="size-[15px] shrink-0" strokeWidth={1.6} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count && <span className="text-[10.5px] tabular text-[#5E6066]">{count}</span>}
    </NavLink>
  )
}

function StatusRow({ on, label, value }: { on: boolean; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn('size-1.5 shrink-0 rounded-full border-[1.5px] border-foreground', on ? 'bg-foreground' : 'bg-transparent')}
      />
      <span className="flex-1 tracking-[0.04em]">{label}</span>
      <span className="truncate text-[#6E7076]">{value}</span>
    </div>
  )
}

function UserRow() {
  const { user, logout } = useAuth()
  const [theme, setTheme] = useTheme()
  const name = user?.name ?? user?.email ?? ''
  const initials = (name || '?')
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <div className="mt-1.5 flex items-center gap-1.5 border-t border-border pt-2.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="flex min-w-0 flex-1 items-center gap-2 rounded-sm py-1 text-left transition-colors hover:text-foreground"
            aria-label="Menu do usuário"
          >
            <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-[#232326] text-[10px] font-semibold text-foreground">
              {initials}
            </span>
            <span className="truncate text-[11.5px]">{name.split(' ')[0]}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top">
          <DropdownMenuLabel>{user?.name}</DropdownMenuLabel>
          <p className="-mt-1 truncate px-2 pb-1.5 text-[11px] text-muted-foreground">{user?.email}</p>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={logout}>
            <LogOut />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label="Alternar tema"
        title={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
        className="flex size-[26px] shrink-0 items-center justify-center rounded-sm text-[#6E7076] transition-colors hover:bg-[#232326] hover:text-foreground"
      >
        {theme === 'dark' ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
      </button>
    </div>
  )
}
