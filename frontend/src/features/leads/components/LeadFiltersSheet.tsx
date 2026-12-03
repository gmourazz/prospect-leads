import {
  type LucideIcon,
  CalendarClock,
  Check,
  Globe,
  GlobeLock,
  Mail,
  MailX,
  MapPin,
  MessageCircle,
  MessageCircleOff,
  MessageCircleQuestion,
  Tag,
  Tags,
  Timer,
} from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useSegments } from '@/features/segments/hooks/useSegments'
import { useStates } from '@/features/sourcing/hooks/useCities'
import { useCities } from '../hooks/useLeads'
import { formatNumber } from '@/lib/format'
import { segmentColorHex } from '@/lib/segment-colors'
import type { LeadFilters } from '@/types/domain'

const NONE = '__all__'

const SITE_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'has_website', label: 'Tem site', icon: Globe },
  { value: 'no_website', label: 'Sem site', icon: GlobeLock },
] as const

const EMAIL_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'true', label: 'Com email', icon: Mail },
  { value: 'false', label: 'Sem email', icon: MailX },
] as const

// O veredito vem da fila automática: o WhatsApp responde se o número existe
// quando a primeira mensagem é enviada. Quem nunca entrou na fila é "não verificado".
const WHATSAPP_OPTIONS = [
  { value: 'all', label: 'Todos' },
  { value: 'yes', label: 'Tem WhatsApp', icon: MessageCircle },
  { value: 'no', label: 'Não tem WhatsApp', icon: MessageCircleOff },
  { value: 'unknown', label: 'Não verificado', icon: MessageCircleQuestion },
] as const

// Este campo e os atalhos de cima (QuickFilters) gravam o mesmo parâmetro,
// contact_state. Toda opção dos atalhos precisa existir aqui, senão o seletor
// fica em branco quando um deles está ativo. "Já contatados" é o mais próximo
// de "em espera" que o backend sabe distinguir.
const WINDOW_OPTIONS = [
  { value: 'all', label: 'Todas' },
  { value: 'available', label: 'Disponível', icon: Check },
  { value: 'never', label: 'Não contatados' },
  { value: 'contacted', label: 'Já contatados (em espera)', icon: Timer },
  { value: 'replied', label: 'Responderam' },
  { value: 'remarketing', label: 'Remarketing (sem resposta há 3+ dias)' },
  { value: 'failed', label: 'Falharam' },
  { value: 'suppressed', label: 'Bloqueados' },
] as const

export function LeadFiltersSheet({
  filters,
  onApply,
}: {
  filters: LeadFilters
  onApply: (patch: Partial<LeadFilters>) => void
}) {
  const { data: segments } = useSegments()
  const { data: cities } = useCities()
  const { data: states } = useStates()

  const activeSegments = segments?.data.filter((s) => s.is_active) ?? []

  return (
    <div className="border-t border-border px-6 py-5">
      <div className="grid grid-cols-2 gap-x-8 gap-y-4 lg:grid-cols-3">
        <Field label="UF" icon={MapPin}>
          <Select
            value={filters.state ?? NONE}
            onValueChange={(v) => onApply({ state: v === NONE ? undefined : v })}
          >
            <SelectTrigger className="h-10 rounded-xl border-transparent bg-muted">
              <SelectValue placeholder="Todas" />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value={NONE}>Todas</SelectItem>
              {states?.map((uf) => (
                <SelectItem key={uf.sigla} value={uf.sigla}>{uf.sigla}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Cidade" icon={MapPin}>
          <Select
            value={filters.city ?? NONE}
            onValueChange={(v) => onApply({ city: v === NONE ? undefined : v })}
          >
            <SelectTrigger className="h-10 rounded-xl border-transparent bg-muted">
              <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="Todas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Todas</SelectItem>
              {cities?.data.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Segmento" icon={Tags}>
          <Select
            value={filters.segment_id ?? NONE}
            onValueChange={(v) => onApply({ segment_id: v === NONE ? undefined : v })}
          >
            <SelectTrigger className="h-10 rounded-xl border-transparent bg-muted">
              <SelectValue placeholder="Todos" />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value={NONE}>Todos</SelectItem>
              {activeSegments.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  <span className="flex items-center gap-2">
                    <Tag className="size-3.5" style={{ color: segmentColorHex(s.color) }} />
                    {s.name}
                    <span className="tabular text-muted-foreground">{formatNumber(s.lead_count)}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-4 lg:grid-cols-4">
        <Field label="Site" icon={Globe}>
          <Select
            value={filters.website_status ?? 'all'}
            onValueChange={(v) => onApply({ website_status: v === 'all' ? undefined : v })}
          >
            <SelectTrigger className="h-10 rounded-xl border-transparent bg-muted">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SITE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Email" icon={Mail}>
          <Select
            value={filters.has_email ?? 'all'}
            onValueChange={(v) => onApply({ has_email: v === 'all' ? undefined : (v as 'true' | 'false') })}
          >
            <SelectTrigger className="h-10 rounded-xl border-transparent bg-muted">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EMAIL_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="WhatsApp" icon={MessageCircle}>
          <Select
            value={filters.whatsapp ?? 'all'}
            onValueChange={(v) => onApply({ whatsapp: v === 'all' ? undefined : (v as 'yes' | 'no' | 'unknown') })}
          >
            <SelectTrigger className="h-10 rounded-xl border-transparent bg-muted">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WHATSAPP_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field label="Janela de contato" icon={CalendarClock}>
          <Select
            value={filters.contact_state ?? 'all'}
            onValueChange={(v) => onApply({ contact_state: v === 'all' ? undefined : v })}
          >
            <SelectTrigger className="h-10 rounded-xl border-transparent bg-muted">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WINDOW_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <p className="mt-5 border-t border-border pt-4 text-[12.5px] text-muted-foreground">
        Combine filtros e salve como visão para reusar na próxima campanha.
      </p>
    </div>
  )
}

function Field({
  label,
  icon: Icon,
  children,
}: {
  label: string
  icon: LucideIcon
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0 space-y-2">
      <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        <Icon className="size-3" />
        {label}
      </p>
      {children}
    </div>
  )
}
