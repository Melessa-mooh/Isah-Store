import { useRef, useState, type ReactNode, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, post } from './api'
import { Failure } from './ui'

type Props = {
  path: string
  submit: string
  children?: ReactNode
  multipart?: boolean
  payload?: (data: FormData) => object
  after?: (response: unknown) => void
  notice?: string
}

export function ActionForm({
  path,
  submit,
  children,
  multipart,
  payload,
  after,
  notice = 'Saved.',
}: Props) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [saved, setSaved] = useState(false)
  const attempt = useRef({ fingerprint: '', key: '' })
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    setError(undefined)
    setBusy(true)
    setSaved(false)
    try {
      const body = payload ? payload(data) : Object.fromEntries(data)
      const fingerprint = path + JSON.stringify(body)
      if (fingerprint !== attempt.current.fingerprint)
        attempt.current = { fingerprint, key: crypto.randomUUID() }
      const response = await api(
        path,
        multipart
          ? { method: 'POST', body: data }
          : post(body, attempt.current.key),
      )
      attempt.current = { fingerprint: '', key: '' }
      form.reset()
      setSaved(true)
      after?.(response)
      await client.invalidateQueries()
    } catch (problem) {
      setError(problem)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="form-stack"
      onSubmit={send}
      onChange={() => setSaved(false)}
    >
      <fieldset disabled={busy} className="form-stack action-fields">
        {children}
        <button className="button primary">
          {busy ? 'Saving...' : submit}
        </button>
      </fieldset>
      {Boolean(error) && <Failure error={error} />}
      {saved && <p role="status">{notice}</p>}
    </form>
  )
}
