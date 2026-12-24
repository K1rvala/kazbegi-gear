import { useState, type FormEvent } from 'react'
import { BOARD_SIZE } from '../game/board.ts'
import { isLetter } from '../game/tiles.ts'
import { OnlineError, reportWord } from '../online/client.ts'
import type { ReportKind } from '../online/protocol.ts'
import { Dialog } from './Dialog.tsx'
import { Icon } from './Icon.tsx'
import { Radios } from './Radios.tsx'
import { describeOnlineError, text } from './text.ts'

const KINDS: readonly ReportKind[] = ['missing', 'wrong']

interface Props {
  /** The word the player has just tried in vain, if any. */
  suggestion?: string | undefined
  isPlayable: (word: string) => boolean
}

/** Lets a player say that a word is missing from the list, or should not be on it. */
export function ReportWord({ suggestion, isPlayable }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="button chip" onClick={() => setOpen(true)}>
        <Icon>✏️</Icon> {text.report}
      </button>
      {open && (
        <Dialog title={text.report} onClose={() => setOpen(false)}>
          <Form suggestion={suggestion} isPlayable={isPlayable} onClose={() => setOpen(false)} />
        </Dialog>
      )}
    </>
  )
}

function Form({ suggestion = '', isPlayable, onClose }: Props & { onClose: () => void }) {
  const [word, setWord] = useState(suggestion)
  const [kind, setKind] = useState<ReportKind>('missing')
  const [state, setState] = useState<'writing' | 'sending' | 'sent'>('writing')
  const [problem, setProblem] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const entered = word.trim()
    if (entered.length < 2 || entered.length > BOARD_SIZE || ![...entered].every(isLetter)) {
      return setProblem(text.reportGeorgian)
    }
    if (isPlayable(entered) !== (kind === 'wrong')) {
      return setProblem(kind === 'wrong' ? text.reportNotListed : text.reportListed)
    }
    setState('sending')
    setProblem(null)
    try {
      await reportWord(entered, kind)
      setState('sent')
    } catch (error) {
      setProblem(describeOnlineError(error instanceof OnlineError ? error.code : 'offline'))
      setState('writing')
    }
  }

  if (state === 'sent') {
    return (
      <>
        <p role="status">{text.reportThanks}</p>
        <button className="button" autoFocus onClick={onClose}>
          {text.close}
        </button>
      </>
    )
  }
  return (
    <form className="choices" onSubmit={(event) => void submit(event)}>
      <label className="field">
        {text.word}
        <input value={word} autoCapitalize="none" onChange={(event) => setWord(event.target.value)} />
      </label>
      <Radios
        legend={text.reportKind}
        options={KINDS}
        value={kind}
        label={(option) => text.reportKinds[option]}
        onChange={setKind}
      />
      {problem && <p role="alert">{problem}</p>}
      <div className="actions">
        <button className="button primary" disabled={state === 'sending'}>
          {text.send}
        </button>
        <button type="button" className="button" onClick={onClose}>
          {text.cancel}
        </button>
      </div>
    </form>
  )
}
