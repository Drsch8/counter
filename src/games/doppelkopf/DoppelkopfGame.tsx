import { useState } from 'react'
import { useGameState } from './useGameState'
import TableSheet from './TableSheet'
import RoundForm from './RoundForm'
import GameTable from './GameTable'
import PlayerSetup from './PlayerSetup'
import StatsModal from './StatsModal'
import styles from './DoppelkopfGame.module.css'

export default function DoppelkopfGame() {
  const { state, status, table, setPlayerName, startGame, addRound, removeLastRound, reset, openTable, joinTable, leaveTable } = useGameState()
  const [showTable, setShowTable] = useState(false)

  const liveBtn = (
    <button className={styles.gameIdBtn} onClick={() => setShowTable(true)} title="Live-Tisch">
      <span style={{ color: status === 'live' ? 'var(--green)' : status === 'offline' ? 'var(--red)' : undefined }}>●</span>{' '}
      {table ?? 'Live'}
    </button>
  )
  const sheet = showTable && (
    <TableSheet
      code={table}
      status={status}
      onOpen={openTable}
      onJoin={code => { joinTable(code) }}
      onLeave={leaveTable}
      onClose={() => setShowTable(false)}
    />
  )
  const [showStats, setShowStats] = useState(false)

  const isBockRound = state.bockRoundsRemaining > 0

  // ── Setup screen ──────────────────────────
  if (!state.started) {
    return (
      <div className={styles.app}>
        <header className={styles.header}>
          <h1>Doppelkopf</h1>
          {liveBtn}
        </header>
        {sheet}
        <main className={styles.setupMain}>
          <PlayerSetup
            players={state.players}
            onRename={setPlayerName}
            onStart={startGame}
          />
        </main>
      </div>
    )
  }

  // ── Game screen ───────────────────────────
  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <h1>Doppelkopf</h1>
        <div className={styles.headerRight}>
          {liveBtn}
          <button className={styles.headerBtn} onClick={() => setShowStats(true)}>Stats</button>
          <button
            className={styles.headerBtn}
            onClick={() => { if (confirm('Neues Spiel starten? Das aktuelle wird archiviert.')) reset() }}
          >New Game</button>
        </div>
      </header>

      <div className={styles.tablePane}>
        {isBockRound && (
          <div className={styles.bockBanner}>
            BOCK ×2 — {state.bockRoundsRemaining} round{state.bockRoundsRemaining !== 1 ? 's' : ''} remaining
          </div>
        )}
        <GameTable
          players={state.players}
          rounds={state.rounds}
          onRenamePlayer={setPlayerName}
        />
      </div>

      <div className={styles.formPane}>
        <RoundForm
          players={state.players}
          isBockRound={isBockRound}
          onSubmit={(round, addBock) => addRound(round, addBock)}
          onUndo={removeLastRound}
          canUndo={state.rounds.length > 0}
        />
      </div>

      {sheet}
      {showStats && (
        <StatsModal
          players={state.players}
          rounds={state.rounds}
          scores={state.scores}
          onClose={() => setShowStats(false)}
        />
      )}
    </div>
  )
}
