import type { GameState } from './types'

/**
 * The live table: the game is stored under a 6-character code on a small API
 * (hosted by the Zeitkonto app). Everyone who opens the table link sees the
 * same scores and can enter rounds. Conflicts: the newer save wins and the
 * other phone takes it over.
 */
const BASE = (import.meta.env.VITE_SYNC_URL as string | undefined) ?? 'https://arbeitszeit-alpha.vercel.app/api/dk'

export interface Remote {
  rev: number
  updatedAt: number
  state: GameState | null
}

export function newCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => chars[b % chars.length]).join('')
}

export const validCode = (c: string) => /^[A-Z0-9]{6}$/.test(c)

export async function pull(code: string): Promise<Remote> {
  const res = await fetch(`${BASE}/${code}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

/** Saves; on a conflict returns the newer remote copy instead. */
export async function push(code: string, state: GameState, baseRev: number): Promise<{ ok: boolean; remote: Remote }> {
  const res = await fetch(`${BASE}/${code}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ baseRev, state }),
  })
  if (res.status === 409) return { ok: false, remote: await res.json() }
  if (!res.ok) throw new Error(String(res.status))
  return { ok: true, remote: await res.json() }
}

export const tableLink = (code: string) => `${location.origin}/?t=${code}`
