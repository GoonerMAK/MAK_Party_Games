import { useState } from 'react'
import type { FormEvent } from 'react'
import { NAME_MAX_LENGTH } from './protocol'
import styles from './Room.module.css'

type Props = {
  submitLabel: string
  error?: string
  onSubmit: (name: string) => void
  testId: string
}

export function NameForm({ submitLabel, error, onSubmit, testId }: Props) {
  const [name, setName] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) onSubmit(name.trim())
  }

  return (
    <form className={styles.form} onSubmit={submit} data-testid={testId}>
      <label className={styles.field}>
        Your name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={NAME_MAX_LENGTH}
          autoComplete="nickname"
          enterKeyHint="go"
          data-testid={`${testId}-name`}
        />
      </label>
      {error && (
        <p className={styles.error} role="alert" data-testid={`${testId}-error`}>
          {error}
        </p>
      )}
      <button type="submit" className={styles.primary} disabled={!name.trim()} data-testid={`${testId}-submit`}>
        {submitLabel}
      </button>
    </form>
  )
}
