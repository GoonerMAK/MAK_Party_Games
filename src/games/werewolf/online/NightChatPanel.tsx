import { Send } from 'lucide-react'
import { useState } from 'react'
import { describeChat, nameOf, QUICK_LABELS } from '../nightText'
import type { Roster } from '../nightText'
import styles from '../Werewolf.module.css'
import { CHAT_MAX_LENGTH, QUICK, QUICK_WITH_TARGET } from './nightChat'
import type { ChatMessage, ChatRoom, ChatSend, Quick } from './nightChat'

const ROOM_NAMES: Record<ChatRoom, string> = { wolves: 'Wolves', lovers: 'Lovers' }

type NightChatProps = {
  players: Roster
  chats: { room: ChatRoom; messages: ChatMessage[] }[]
  onSend: (send: ChatSend) => void
}

export function NightChat({ players, chats, onSend }: NightChatProps) {
  const [picked, setPicked] = useState<ChatRoom | null>(null)
  const [text, setText] = useState('')
  const [pending, setPending] = useState<Quick | null>(null)
  const current = chats.find((chat) => chat.room === picked) ?? chats[0]
  if (!current) return null
  const room = current.room

  function sendText() {
    if (!text.trim()) return
    onSend({ room, body: { kind: 'text', text } })
    setText('')
  }

  function tapQuick(quick: Quick) {
    if (QUICK_WITH_TARGET.includes(quick)) return setPending(pending === quick ? null : quick)
    onSend({ room, body: { kind: 'quick', quick } })
  }

  return (
    <section className={styles.notes} data-testid={`chat-${room}`}>
      {chats.length > 1 && (
        <div className={styles.row}>
          {chats.map((chat) => (
            <button
              key={chat.room}
              type="button"
              aria-pressed={chat.room === room}
              className={chat.room === room ? styles.selected : undefined}
              data-testid={`chat-tab-${chat.room}`}
              onClick={() => {
                setPicked(chat.room)
                setPending(null)
              }}
            >
              {ROOM_NAMES[chat.room]}
            </button>
          ))}
        </div>
      )}
      <h3>{ROOM_NAMES[room]}’ chat</h3>
      <ul className={styles.info} data-testid="chat-messages">
        {current.messages.length === 0 && <li className={styles.muted}>No messages yet.</li>}
        {current.messages.map((message, i) => (
          <li key={i}>
            <span className={styles.muted}>N{message.night} </span>
            {nameOf(players, message.from)}: {describeChat(players, message.body)}
          </li>
        ))}
      </ul>
      <div className={styles.row}>
        {QUICK[room].map((quick) => (
          <button
            key={quick}
            type="button"
            aria-pressed={pending === quick}
            className={pending === quick ? styles.selected : undefined}
            data-testid={`chat-quick-${quick}`}
            onClick={() => tapQuick(quick)}
          >
            {QUICK_LABELS[quick]}
          </button>
        ))}
      </div>
      {pending && (
        <div className={styles.targets}>
          {players
            .filter((player) => player.alive)
            .map((player) => (
              <button
                key={player.id}
                type="button"
                data-testid={`chat-target-${player.id}`}
                onClick={() => {
                  onSend({ room, body: { kind: 'quick', quick: pending, targetId: player.id } })
                  setPending(null)
                }}
              >
                {player.name}
              </button>
            ))}
        </div>
      )}
      <form
        className="grid grid-cols-[1fr_auto] gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          sendText()
        }}
      >
        <input
          aria-label={`Message to the ${ROOM_NAMES[room].toLowerCase()}`}
          placeholder="Message"
          maxLength={CHAT_MAX_LENGTH}
          value={text}
          data-testid="chat-input"
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className={styles.primary} aria-label="Send" data-testid="chat-send" disabled={!text.trim()}>
          <Send className="size-4" aria-hidden />
        </button>
      </form>
    </section>
  )
}
