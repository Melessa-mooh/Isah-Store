import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json')
  const csrf = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/)?.[1]
  if (csrf) headers.set('X-XSRF-TOKEN', decodeURIComponent(csrf))
  let response: Response
  try {
    response = await fetch('/api/v1' + path, { ...options, headers, credentials: 'same-origin' })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new ApiError('The store service is unavailable. Try again in a moment.', 0)
  }
  if (path !== '/me' && response.status === 401) window.dispatchEvent(new Event('session-ended'))
  if (path.startsWith('/owner/') && response.status === 403) window.dispatchEvent(new Event('session-check'))
  if (response.status === 204) return undefined as T
  if (!response.headers.get('content-type')?.includes('json')) {
    throw new ApiError('The store service is unavailable. Try again in a moment.', response.status)
  }
  const payload = await response.json()
  if (!response.ok) throw new ApiError(payload.message || 'The request could not be completed.', response.status)
  return payload as T
}

export function useApi<T>(path: string, enabled = true) {
  return useQuery({ queryKey: [path], queryFn: ({signal}) => api<T>(path, {signal}), enabled })
}

export type Collection<T> = T[] | { content: T[]; totalPages?: number }
export function items<T>(value?: Collection<T>) {
  return Array.isArray(value) ? value : value?.content ?? []
}

export function usePaged<T>(path: string,enabled=true) {
  const [location,setLocation]=useState({path,index:0})
  const index=location.path===path?location.index:0
  const url=index?path+(path.includes('?')?'&':'?')+'page='+index:path
  const result=useApi<Collection<T>>(url,enabled)
  const total=Array.isArray(result.data)?1:result.data?.totalPages??0
  return {...result,paging:{index,total,go:(index:number)=>setLocation({path,index})}}
}

export const post = (body: object, key?: string): RequestInit => ({
  method: 'POST', body: JSON.stringify(body), headers: key ? { 'Idempotency-Key': key } : undefined,
})
export const patch = (body: object): RequestInit => ({ method: 'PATCH', body: JSON.stringify(body) })
export function query(values: Record<string, string | number | undefined>) {
  const entries = Object.entries(values).filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== '')
  const params = new URLSearchParams(entries.map(([key, value]) => [key, String(value)]))
  return params.size ? '?' + params.toString() : ''
}

export const money = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
export const date = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })
export function dateLabel(value: string) {
  const parsed = new Date(value)
  return Number.isNaN(parsed.valueOf()) ? value : date.format(parsed)
}
export function label(value: string) {
  return value.toLowerCase().replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
}
export type Account = { expiresAt?: number; id: string; legalName: string; role: 'CUSTOMER' | 'OWNER'; email?: string; phone?: string }

