import { useEffect, useState } from 'react'
import { AlertTriangle, Zap } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useTemplates } from '@/features/templates/hooks/useTemplates'
import { useEnqueueWhatsApp, useWhatsAppQueue } from '../hooks/useWhatsAppQueue'
import type { Lead } from '@/types/domain'

/**
 * Enfileira os leads selecionados para envio automático. Diferente do
 * BulkWhatsAppDialog (que abre uma conversa por vez), aqui ninguém fica
 * olhando: o bridge local envia sozinho, no ritmo que o backend permitir.
 *
 * Por isso a tela mostra quanto tempo a fila deve levar antes de confirmar —
 * "20 leads" soa instantâneo e na prática são horas.
 *
 * Dá para escolher um segundo template: os leads se revezam (A, B, A, B…),
 * então metade recebe cada texto e duas mensagens seguidas nunca são iguais.
 *
 * Em modo remarketing a mensagem é a segunda para quem já recebeu a primeira e
 * não respondeu: só aparecem templates com o momento "Remarketing", e o
 * backend reconfere quem ainda é elegível na hora de enfileirar.
 */
export function EnqueueWhatsAppDialog({
  leads,
  open,
  onOpenChange,
  remarketing = false,
}: {
  leads: Lead[]
  open: boolean
  onOpenChange: (open: boolean) => void
  remarketing?: boolean
}) {
  const { data: templates } = useTemplates()
  const { data: queue } = useWhatsAppQueue()
  const enqueue = useEnqueueWhatsApp()
  const [templateId, setTemplateId] = useState('')
  const [alternateId, setAlternateId] = useState(NONE)

  const wantedPurpose = remarketing ? 'remarketing' : 'first_contact'
  const list = (templates?.data ?? []).filter(
    (t) => t.channel === 'whatsapp' && t.is_active && t.purpose === wantedPurpose,
  )
  const selected = list.find((t) => t.id === templateId)
  const alternate = alternateId === NONE ? undefined : list.find((t) => t.id === alternateId)
  const rules = queue?.rules

  // Com dois ou mais templates de WhatsApp, o revezamento já vem montado com
  // os dois primeiros: é o jeito recomendado de mandar, não um extra.
  useEffect(() => {
    if (!open || templateId || list.length === 0) return
    setTemplateId(list[0].id)
    if (list.length > 1) setAlternateId(list[1].id)
  }, [open, templateId, list])

  const versionIds = [selected?.version_id, alternate?.version_id].filter((id): id is string => Boolean(id))
  const split = alternate && selected ? Math.ceil(leads.length / 2) : 0

  const estimate = estimateDuration(leads.length, rules)
  const overDailyLimit = rules ? leads.length > rules.wa_daily_limit : false

  function handleConfirm() {
    if (!selected?.version_id) return
    enqueue.mutate(
      { leadIds: leads.map((l) => l.id), templateVersionIds: versionIds, remarketing },
      {
        onSuccess: () => {
          setTemplateId('')
          setAlternateId(NONE)
          onOpenChange(false)
        },
      },
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {remarketing ? 'Remarketing' : 'Enviar automático'} · {leads.length} lead(s)
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 px-6 pb-2">
          <p className="text-[12.5px] text-muted-foreground">
            {remarketing
              ? 'Segunda mensagem para quem já recebeu o WhatsApp e não respondeu. Quem respondeu, pediu para não ser contatado ou já está nessa etapa fica de fora automaticamente.'
              : 'As mensagens entram numa fila e saem sozinhas pelo bridge do WhatsApp. Você não precisa ficar na tela.'}
          </p>

          {list.length === 0 ? (
            <p className="rounded-md border border-dashed border-border p-3 text-[12.5px] text-muted-foreground">
              {remarketing
                ? 'Nenhum template de WhatsApp com o momento "Remarketing" ainda. Crie um em Templates.'
                : 'Nenhum template de WhatsApp para primeiro contato ainda. Crie um em Templates.'}
            </p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Template</Label>
                <Select
                  value={templateId}
                  onValueChange={(id) => {
                    setTemplateId(id)
                    if (id === alternateId) setAlternateId(NONE)
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Escolha o template" /></SelectTrigger>
                  <SelectContent>
                    {list.map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {list.length > 1 && (
                <div className="space-y-1.5">
                  <Label>Alternar com</Label>
                  <Select value={alternateId} onValueChange={setAlternateId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não alternar (só um template)</SelectItem>
                      {list
                        .filter((t) => t.id !== templateId)
                        .map((t) => (
                          <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  {split > 0 && (
                    <p className="text-[11.5px] text-muted-foreground">
                      Os leads se revezam entre os dois: {split} com o primeiro e{' '}
                      {leads.length - split} com o segundo, intercalados.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {rules && (
            <div className="space-y-1.5 rounded-md border border-border bg-surface p-3 text-[12.5px]">
              <p className="flex items-center gap-1.5 font-medium">
                <Zap className="size-3.5 text-primary" />
                Ritmo configurado
              </p>
              <p className="text-muted-foreground">
                Uma mensagem a cada {rules.wa_min_interval_sec}–{rules.wa_max_interval_sec}s, pausa de{' '}
                {rules.wa_burst_pause_min} min a cada {rules.wa_burst_size}, no máximo{' '}
                {rules.wa_daily_limit} por dia, das {rules.wa_hour_start}h às {rules.wa_hour_end}h.
              </p>
              <p className="text-muted-foreground">
                Nesse ritmo, {leads.length} mensagem(ns) leva(m) cerca de <strong>{estimate}</strong>.
              </p>
            </div>
          )}

          {overDailyLimit && (
            <p className="flex items-start gap-1.5 rounded-md bg-warning-subtle px-3 py-2 text-[12px] text-warning">
              <AlertTriangle className="mt-px size-3.5 shrink-0" />
              <span>
                A seleção passa do teto diário ({rules?.wa_daily_limit}). O resto fica na fila e sai
                nos próximos dias — nada é descartado.
              </span>
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={!selected?.version_id}
            loading={enqueue.isPending}
          >
            Colocar na fila
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const NONE = '__none__'

/** Tempo aproximado de envio, contando o intervalo médio e as pausas longas. */
function estimateDuration(count: number, rules?: { wa_min_interval_sec: number; wa_max_interval_sec: number; wa_burst_size: number; wa_burst_pause_min: number }) {
  if (!rules || count === 0) return '—'
  const averageInterval = (rules.wa_min_interval_sec + rules.wa_max_interval_sec) / 2
  const pauses = Math.floor(count / rules.wa_burst_size) * rules.wa_burst_pause_min * 60
  const totalMinutes = Math.round((count * averageInterval + pauses) / 60)
  if (totalMinutes < 60) return `${totalMinutes} min`
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return minutes === 0 ? `${hours}h` : `${hours}h${String(minutes).padStart(2, '0')}`
}
