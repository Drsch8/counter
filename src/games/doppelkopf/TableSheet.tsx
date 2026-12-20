import { useRef, useState } from 'react'
import type { SyncStatus } from './useGameState'
import { tableLink, validCode } from './sync'
import styles from './TableSheet.module.css'

interface Props {
  code: string | null
  status: SyncStatus
  onOpen: () => void
  onJoin: (code: string) => void
  onLeave: () => void
  onClose: () => void
}

const STATUS: Record<SyncStatus, string> = {
  local: 'Nur auf diesem Handy',
  syncing: 'Verbinde …',
  live: 'Live verbunden',
  offline: 'Offline – wird nachgeholt',
}

/** Live table (share code / link) and backup of everything on this phone. */
export default function TableSheet({ code, status, onOpen, onJoin, onLeave, onClose }: Props) {
  const [input, setInput] = useState('')
  const [copied, setCopied] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  async function share() {
    const url = tableLink(code!)
    if (navigator.share) {
      try { await navigator.share({ title: 'Doppelkopf', text: `Live-Tisch ${code}`, url }) } catch { /* cancelled */ }
    } else {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    }
  }

  function exportAll() {
    const data: Record<string, unknown> = { app: 'doppelkopf', version: 1, exportedAt: new Date().toISOString() }
    for (const k of Object.keys(localStorage)) if (k.startsWith('doppelkopf-')) data[k] = JSON.parse(localStorage.getItem(k)!)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
    a.download = `doppelkopf-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
  }
  async function importAll(f: File) {
    try {
      const data = JSON.parse(await f.text())
      if (data.app !== 'doppelkopf') throw new Error()
      if (!confirm('Das aktuelle Spiel und die Statistik auf diesem Handy durch die Sicherung ersetzen?')) return
      for (const [k, v] of Object.entries(data)) if (k.startsWith('doppelkopf-')) localStorage.setItem(k, JSON.stringify(v))
      location.reload()
    } catch {
      setMsg('Das ist keine Doppelkopf-Sicherung.')
    }
  }

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div className={styles.sheet} onClick={e => e.stopPropagation()} role="dialog" aria-label="Live-Tisch">
        <div className={styles.head}>
          <h2>Live-Tisch</h2>
          <button className={styles.close} onClick={onClose}>Schließen</button>
        </div>

        <p className={styles.status} data-status={status}>● {STATUS[status]}</p>

        {code ? (
          <>
            <p className={styles.text}>Alle mit diesem Code sehen den Spielstand live und können Runden eintragen.</p>
            <div className={styles.code}>{code}</div>
            <button className={styles.primary} onClick={share}>{copied ? 'Link kopiert ✓' : 'Link teilen'}</button>
            <button className={styles.secondary} onClick={onLeave}>Tisch verlassen (Spiel bleibt auf dem Handy)</button>
          </>
        ) : (
          <>
            <p className={styles.text}>Starte einen Live-Tisch, damit die anderen den Spielstand auf ihrem eigenen Handy sehen.</p>
            <button className={styles.primary} onClick={onOpen}>Live-Tisch starten</button>
            <div className={styles.join}>
              <input
                value={input}
                onChange={e => setInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                placeholder="CODE"
                aria-label="Tisch-Code"
                autoCapitalize="characters"
              />
              <button className={styles.secondary} disabled={!validCode(input)} onClick={() => onJoin(input)}>Beitreten</button>
            </div>
          </>
        )}

        <div className={styles.backup}>
          <h3>Sicherung</h3>
          <p className={styles.text}>Spiel, frühere Spiele und Statistik als Datei sichern oder auf ein anderes Handy übertragen.</p>
          <div className={styles.row}>
            <button className={styles.secondary} onClick={exportAll}>Exportieren</button>
            <button className={styles.secondary} onClick={() => file.current?.click()}>Importieren</button>
            <input ref={file} type="file" accept="application/json" hidden onChange={e => e.target.files?.[0] && importAll(e.target.files[0])} />
          </div>
          {msg && <p className={styles.text}>{msg}</p>}
        </div>
      </div>
    </div>
  )
}
