import { AlertTriangle, Ban, CheckCheck, Clock, MessageCircleReply, Repeat, Users } from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import type { LeadCounts } from '@/types/domain'

const FILTERS = [
  { value: '', label: 'Todos', icon: Users },
  { value: 'never', label: 'Não contatados', icon: Clock },
  { value: 'contacted', label: 'Já contatados', icon: CheckCheck },
  { value: 'replied', label: 'Responderam', icon: MessageCircleReply },
  { value: 'remarketing', label: 'Remarketing', icon: Repeat },
  { value: 'failed', label: 'Falharam', icon: AlertTriangle },
  { value: 'suppressed', label: 'Bloqueados', icon: Ban },
] as const

export function QuickFilters({
  value,
  counts,
  onChange,
}: {
  value: string | undefined
  counts: LeadCounts | undefined
  onChange: (value: string | undefined) => void
}) {
  const countFor = (filterValue: string): number | undefined => {
    if (!counts) return undefined
    switch (filterValue) {
      case '':
        return counts.total
      case 'never':
        return Math.max(counts.total - counts.contacted - counts.replied - counts.suppressed, 0)
      case 'contacted':
        return counts.contacted
      case 'replied':
        return counts.replied
      case 'failed':
        return counts.failed
      case 'remarketing':
        return counts.remarketing
      case 'suppressed':
        return counts.suppressed
      default:
        return undefined
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {FILTERS.map((f) => {
        const active = (value ?? '') === f.value
        const count = countFor(f.value)
        return (
          <button
            key={f.value}
            onClick={() => onChange(f.value || undefined)}
            className={cn(
              'flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[12.5px] font-semibold transition-colors [&_svg]:size-3 [&_svg]:shrink-0',
              active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-transparent bg-muted text-muted-foreground hover:text-foreground',
            )}
          >
            <f.icon />
            {f.label}
            {count !== undefined && <span className="tabular">{formatNumber(count)}</span>}
          </button>
        )
      })}
    </div>
  )
}
