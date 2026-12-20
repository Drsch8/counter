import { useState, useEffect, useCallback, useRef } from 'react'
import type { GameState, Player, Round } from './types'
import { calculateRound } from './scoring'
import { applyRoundToGlobal, undoRoundFromGlobal } from './globalStats'
import { newCode, pull, push, validCode } from './sync'

const DEFAULT_PLAYERS: Player[] = [
  { id: 1, name: 'Player 1' },
  { id: 2, name: 'Player 2' },
  { id: 3, name: 'Player 3' },
  { id: 4, name: 'Player 4' },
]

function initialState(): GameState {
  return {
    players: DEFAULT_PLAYERS,
    rounds: [],
    scores: { 1: 0, 2: 0, 3: 0, 4: 0 },
    bockRoundsRemaining: 0,
    started: false,
  }
}

// ── This device ───────────────────────────────────────────────────────────
// The game is saved on the phone after every change, so closing the app or
// losing the connection never loses it.
const STATE_KEY = 'doppelkopf-state-v1'
const TABLE_KEY = 'doppelkopf-table-v1' // { code, rev } of the joined live table
const ARCHIVE_KEY = 'doppelkopf-archive-v1'

function loadLocal(): GameState {
  try {
    const s = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null')
    if (s && Array.isArray(s.players)) return { ...initialState(), ...s }
  } catch { /* fresh start */ }
  return initialState()
}
const saveLocal = (s: GameState) => localStorage.setItem(STATE_KEY, JSON.stringify(s))

function loadTable(): { code: string; rev: number } | null {
  const fromLink = new URLSearchParams(location.search).get('t')?.toUpperCase()
  if (fromLink && validCode(fromLink)) return { code: fromLink, rev: -1 }
  try { return JSON.parse(localStorage.getItem(TABLE_KEY) ?? 'null') } catch { return null }
}

/** Finished games, kept so "New game" never throws an evening away. */
export function archiveGame(s: GameState) {
  if (!s.rounds.length) return
  const list = JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? '[]') as unknown[]
  list.push({ endedAt: new Date().toISOString(), ...s })
  localStorage.setItem(ARCHIVE_KEY, JSON.stringify(list.slice(-50)))
}
export const loadArchive = (): (GameState & { endedAt: string })[] => {
  try { return JSON.parse(localStorage.getItem(ARCHIVE_KEY) ?? '[]') } catch { return [] }
}

export type SyncStatus = 'local' | 'syncing' | 'live' | 'offline'

export function useGameState() {
  const [state, setState] = useState<GameState>(loadLocal)
  const [table, setTable] = useState(loadTable)
  const [status, setStatus] = useState<SyncStatus>(table ? 'syncing' : 'local')
  const rev = useRef(table?.rev ?? -1)
  const dirty = useRef(false)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => { saveLocal(state) }, [state])
  useEffect(() => {
    if (table) localStorage.setItem(TABLE_KEY, JSON.stringify({ code: table.code, rev: rev.current }))
    else localStorage.removeItem(TABLE_KEY)
    if (new URLSearchParams(location.search).has('t')) history.replaceState(null, '', location.pathname)
  }, [table])

  // ── Live table: send local changes, fetch others' every few seconds ──
  const flush = useCallback(async () => {
    if (!table || !dirty.current) return
    dirty.current = false
    try {
      const r = await push(table.code, stateRef.current, rev.current)
      rev.current = r.remote.rev
      if (!r.ok && r.remote.state) setState({ ...initialState(), ...r.remote.state })
      setStatus('live')
    } catch {
      dirty.current = true
      setStatus('offline')
    }
  }, [table])

  const poll = useCallback(async () => {
    if (!table || document.visibilityState !== 'visible') return
    if (dirty.current) return flush()
    try {
      const r = await pull(table.code)
      if (r.state && r.rev !== rev.current) {
        rev.current = r.rev
        setState({ ...initialState(), ...r.state })
      } else if (!r.state && rev.current === -1) {
        // A new table: put this phone's game on it.
        dirty.current = true
        await flush()
      }
      setStatus('live')
    } catch {
      setStatus('offline')
    }
  }, [table, flush])

  useEffect(() => {
    if (!table) { setStatus('local'); return }
    poll()
    const id = setInterval(poll, 3000)
    const onVis = () => poll()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', onVis)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', onVis) }
  }, [table, poll])

  /** Every edit goes through here: save on the phone, then to the table. */
  const update = useCallback((fn: (s: GameState) => GameState) => {
    setState(s => {
      const next = fn(s)
      if (next !== s) dirty.current = true
      return next
    })
    setTimeout(flush, 0)
  }, [flush])

  const setPlayerName = useCallback((id: number, name: string) => {
    update(s => ({ ...s, players: s.players.map(p => p.id === id ? { ...p, name } : p) }))
  }, [update])

  const startGame = useCallback(() => update(s => ({ ...s, started: true })), [update])

  const addRound = useCallback((round: Omit<Round, 'id' | 'result' | 'bock' | 'bockTriggered'>, addBock: boolean) => {
    update(s => {
      const id = s.rounds.length + 1
      const isBock = s.bockRoundsRemaining > 0
      const bockTriggered = addBock ? 4 : 0
      const fullRound: Round = { ...round, id, bock: isBock, bockTriggered }
      const result = calculateRound(fullRound, s.players, isBock)
      fullRound.result = result

      applyRoundToGlobal(s.players, fullRound)

      const scores = { ...s.scores }
      for (const [idStr, delta] of Object.entries(result.scoreDeltas)) {
        scores[Number(idStr)] = (scores[Number(idStr)] ?? 0) + delta
      }

      const bockRoundsRemaining = Math.max(0, s.bockRoundsRemaining - (isBock ? 1 : 0)) + bockTriggered
      return { ...s, rounds: [...s.rounds, fullRound], scores, bockRoundsRemaining }
    })
  }, [update])

  const removeLastRound = useCallback(() => {
    update(s => {
      if (s.rounds.length === 0) return s
      const removed = s.rounds[s.rounds.length - 1]
      undoRoundFromGlobal(s.players, removed)

      const rounds = s.rounds.slice(0, -1)
      const scores: Record<number, number> = {}
      for (const p of s.players) scores[p.id] = 0
      for (const r of rounds) {
        if (!r.result) continue
        for (const [idStr, delta] of Object.entries(r.result.scoreDeltas)) {
          scores[Number(idStr)] = (scores[Number(idStr)] ?? 0) + delta
        }
      }
      const bockRoundsRemaining = s.bockRoundsRemaining
        + (removed.bock ? 1 : 0)
        - (removed.bockTriggered ?? 0)
      return { ...s, rounds, scores, bockRoundsRemaining }
    })
  }, [update])

  const reset = useCallback(() => {
    archiveGame(stateRef.current)
    // Keep the names for the next game.
    update(s => ({ ...initialState(), players: s.players }))
  }, [update])

  // ── Table controls ──
  const openTable = useCallback(() => {
    rev.current = -1
    dirty.current = true
    setTable({ code: newCode(), rev: -1 })
    setStatus('syncing')
  }, [])
  const joinTable = useCallback((code: string) => {
    rev.current = -1
    dirty.current = false
    setTable({ code: code.toUpperCase(), rev: -1 })
    setStatus('syncing')
  }, [])
  const leaveTable = useCallback(() => setTable(null), [])

  return {
    state, status, table: table?.code ?? null,
    setPlayerName, startGame, addRound, removeLastRound, reset,
    openTable, joinTable, leaveTable,
  }
}
