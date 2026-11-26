import {
  makeWASocket,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'
import { rmSync } from 'node:fs'
import pino from 'pino'
import qrcode from 'qrcode-terminal'
import { config } from './config.js'
import { randomBetween, readingPause, sleep, typingDuration } from './human.js'

// The WhatsApp side of the bridge: one ordinary WhatsApp Web session, paired
// once by QR code and kept alive. Credentials live in ./auth so that
// restarting reuses the same registered device — repairing from scratch over
// and over is itself suspicious.

const logger = pino({ level: 'silent' })

// Disconnects that mean "stop", not "try again". Reconnecting through any of
// these is how a temporary problem becomes a permanent one: 401/403 are
// WhatsApp saying no, and 440 means another WhatsApp Web session took over
// (fighting it would just flap the connection).
const FATAL = {
  [DisconnectReason.loggedOut]: 'logged_out',
  [DisconnectReason.forbidden]: 'blocked',
  [DisconnectReason.connectionReplaced]: 'logged_out',
  [DisconnectReason.multideviceMismatch]: 'logged_out',
  [DisconnectReason.badSession]: 'logged_out',
}

// Chats that are not one person writing to us: groups, status, channels.
const NOT_A_PERSON = ['@g.us', '@broadcast', '@newsletter']

// Message types that are housekeeping, not something the person wrote.
const NOT_A_REPLY = ['protocolMessage', 'senderKeyDistributionMessage', 'messageContextInfo']

export function createSession({ onState, onIncoming = () => {} }) {
  let sock = null
  // WhatsApp increasingly addresses people by an opaque id (…@lid) instead of
  // their number. The raw stanza still carries the number as sender_pn, so it
  // is remembered here before the decoded message reaches messages.upsert.
  const lidToPhone = new Map()
  let ready = false
  let stopped = false
  let reconnectDelay = 2000

  async function connect() {
    const { state, saveCreds } = await useMultiFileAuthState(config.authDir)
    const { version } = await fetchLatestBaileysVersion()

    sock = makeWASocket({
      version,
      auth: state,
      logger,
      // Presence is announced explicitly per message instead of broadcasting
      // "online" for the whole session, so the account does not look like it
      // is sitting in WhatsApp Web all day.
      markOnlineOnConnect: false,
      syncFullHistory: false,
    })

    sock.ev.on('creds.update', saveCreds)

    sock.ws.on('CB:message', (node) => {
      const { from, sender_pn: senderPn } = node?.attrs ?? {}
      if (from?.endsWith('@lid') && senderPn) lidToPhone.set(from, senderPn)
    })

    // Someone wrote to the number. The backend decides whether it is a
    // business the queue contacted; everyone else is ignored there.
    sock.ev.on('messages.upsert', ({ messages }) => {
      for (const msg of messages ?? []) {
        const jid = msg.key?.remoteJid ?? ''
        if (msg.key?.fromMe || !msg.message) continue
        if (NOT_A_PERSON.some((suffix) => jid.endsWith(suffix))) continue
        if (Object.keys(msg.message).every((type) => NOT_A_REPLY.includes(type))) continue

        const pnJid = jid.endsWith('@lid') ? lidToPhone.get(jid) : jid
        const phone = pnJid?.endsWith('@s.whatsapp.net') ? pnJid.split('@')[0].split(':')[0] : ''
        if (!phone) {
          console.warn('[resposta] mensagem de contato sem numero visivel, ignorada')
          continue
        }
        const seconds = Number(msg.messageTimestamp ?? 0)
        onIncoming({ phone, receivedAt: seconds > 0 ? new Date(seconds * 1000) : new Date() })
      }
    })

    sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update

      if (qr) {
        ready = false
        console.log('\n[whatsapp] escaneie o QR code abaixo no celular:')
        console.log('           WhatsApp > Aparelhos conectados > Conectar aparelho\n')
        qrcode.generate(qr, { small: true })
        onState('qr_required', '', qr)
        return
      }

      if (connection === 'connecting') {
        onState('connecting')
        return
      }

      if (connection === 'open') {
        ready = true
        reconnectDelay = 2000
        console.log('[whatsapp] conectado')
        onState('connected')
        return
      }

      if (connection === 'close') {
        ready = false
        const status = lastDisconnect?.error?.output?.statusCode
        const fatal = FATAL[status]

        if (fatal) {
          console.error(`[whatsapp] sessao encerrada pelo WhatsApp (${status}).`)
          onState(fatal, `statusCode ${status}`)

          // Logged out from the phone (or a corrupt session): the saved
          // credentials are dead, so clear them and ask for a fresh QR, which
          // the site shows. The queue stays paused — the backend tripped its
          // kill switch on 'logged_out' — until the owner resumes it.
          if (status === DisconnectReason.loggedOut || status === DisconnectReason.badSession) {
            console.warn('[whatsapp] sessao invalida — limpando auth/ e pedindo novo QR code no site.')
            rmSync(config.authDir, { recursive: true, force: true })
            setTimeout(connect, 2000)
            return
          }

          console.error('           o bridge nao vai reconectar sozinho.')
          stopped = true
          return
        }

        if (stopped) return
        console.warn(`[whatsapp] conexao caiu (${status ?? 'sem status'}), reconectando…`)
        onState('connecting', `statusCode ${status ?? ''}`)
        setTimeout(connect, reconnectDelay)
        reconnectDelay = Math.min(reconnectDelay * 2, 60000)
      }
    })
  }

  return {
    connect,
    isReady: () => ready && !stopped,
    isStopped: () => stopped,

    /**
     * Sends one message — a short sequence of text and image bubbles — with
     * the announce-then-type choreography a real client produces. Resolves to
     * the provider id of the first bubble; throws a tagged error the caller
     * maps onto a failure code.
     */
    async send(phoneE164, parts) {
      const digits = phoneE164.replace(/\D/g, '')

      // Images are downloaded before anything goes out, so a broken image
      // fails the whole message cleanly instead of leaving half of it sent.
      const bubbles = await Promise.all(
        parts.map(async (part) =>
          part.type === 'image' ? { ...part, buffer: await downloadImage(part.url) } : part,
        ),
      )

      // Asking WhatsApp whether a number exists is also the only reliable way
      // to get its canonical JID. Brazilian mobiles are registered with or
      // without the extra 9 depending on when the line was created, so a JID
      // built by string concatenation reaches the wrong person or nobody.
      const [contact] = await sock.onWhatsApp(digits)
      if (!contact?.exists) {
        const error = new Error('numero nao tem WhatsApp')
        error.code = 'not_on_whatsapp'
        throw error
      }
      const jid = contact.jid

      await sock.presenceSubscribe(jid)
      await sleep(readingPause())

      let firstId = ''
      for (const [i, bubble] of bubbles.entries()) {
        try {
          if (i > 0) await sleep(randomBetween(900, 2200))
          let sent
          if (bubble.type === 'image') {
            // Picking a file from the gallery takes a moment; no typing shown.
            await sleep(randomBetween(1500, 3500))
            sent = await sock.sendMessage(jid, { image: bubble.buffer })
          } else {
            await sock.sendPresenceUpdate('composing', jid)
            await sleep(typingDuration(bubble.text))
            await sock.sendPresenceUpdate('paused', jid)
            await sleep(randomBetween(200, 700))
            sent = await sock.sendMessage(jid, { text: bubble.text })
          }
          if (i === 0) firstId = sent?.key?.id ?? ''
        } catch (error) {
          // Nothing went out yet: an ordinary failure. Once the first bubble
          // landed, though, the business already got the message — report it
          // as delivered so it is never queued again, unless the session
          // itself died, which must still reach the backend's kill switch.
          const code = classifyError(error)
          if (i === 0 || code === 'logged_out' || code === 'blocked') throw error
          console.warn(`[envio] parte ${i + 1}/${bubbles.length} falhou, resto descartado: ${String(error)}`)
          break
        }
      }
      return firstId
    },
  }
}

// Template images are served by the backend at /uploads/..., a path relative
// to the API host.
async function downloadImage(path) {
  const url = new URL(path, config.apiUrl)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`imagem ${url.pathname} indisponivel (${response.status})`)
  return Buffer.from(await response.arrayBuffer())
}

// Maps whatever went wrong onto the small vocabulary the backend understands.
// Only the three codes it treats as fatal stop the queue, so anything
// ambiguous stays a plain per-message failure.
export function classifyError(error) {
  if (error?.code === 'not_on_whatsapp') return 'not_on_whatsapp'
  const status = error?.output?.statusCode ?? error?.status
  if (status === 401) return 'logged_out'
  if (status === 403) return 'blocked'
  if (status === 429) return 'rate_limited'
  return 'provider_unavailable'
}
