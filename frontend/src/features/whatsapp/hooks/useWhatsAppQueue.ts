import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-error'
import { SKIP_REASONS, whatsappApi } from '../api/whatsapp.api'

const KEY = ['whatsapp', 'queue'] as const

/** A fila anda sozinha no bridge local, então a tela precisa se atualizar
 *  sem interação — daí o refetch periódico em vez de invalidação manual. */
export function useWhatsAppQueue(range?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: [...KEY, range?.from ?? null, range?.to ?? null] as const,
    queryFn: () => whatsappApi.status(range),
    // O QR do WhatsApp gira a cada ~20s; no ritmo normal ele chegaria velho.
    refetchInterval: (query) =>
      query.state.data?.state.connection === 'qr_required' ? 3_000 : 10_000,
  })
}

export function useEnqueueWhatsApp() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      leadIds,
      templateVersionIds,
      remarketing,
    }: {
      leadIds: string[]
      templateVersionIds: string[]
      remarketing?: boolean
    }) => whatsappApi.enqueue(leadIds, templateVersionIds, remarketing),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: KEY })
      queryClient.invalidateQueries({ queryKey: ['leads'] })

      const skipped = Object.entries(result.skipped)
      const detail = skipped
        .map(([reason, count]) => `${count} ${SKIP_REASONS[reason] ?? reason}`)
        .join(', ')
      if (result.queued === 0) {
        toast.error('Nenhum lead entrou na fila.', detail ? { description: `Motivo: ${detail}.` } : undefined)
      } else if (skipped.length > 0) {
        toast.success(`${result.queued} na fila`, { description: `Fora: ${detail}.` })
      } else {
        toast.success(`${result.queued} lead(s) na fila do WhatsApp`)
      }
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}

export function usePauseWhatsApp() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (paused: boolean) => (paused ? whatsappApi.pause() : whatsappApi.resume()),
    onSuccess: (_data, paused) => {
      queryClient.invalidateQueries({ queryKey: KEY })
      toast.success(paused ? 'Fila pausada' : 'Fila liberada')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}

export function useClearWhatsAppQueue() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => whatsappApi.clear(),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: KEY })
      queryClient.invalidateQueries({ queryKey: ['leads'] })
      toast.success(`${result.canceled} mensagem(ns) removida(s) da fila`)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
}

function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.userMessage : 'Algo deu errado.'
}
