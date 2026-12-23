import { Dialog } from './Dialog.tsx'
import { text } from './text.ts'

interface Props {
  title: string
  note?: string
  action: string
  onConfirm: () => void
  onClose: () => void
}

/** Asks before doing something that cannot be undone. */
export const Confirm = ({ title, note, action, onConfirm, onClose }: Props) => (
  <Dialog title={title} onClose={onClose}>
    {note && <p>{note}</p>}
    <div className="actions">
      <button
        className="button primary"
        onClick={() => {
          onClose()
          onConfirm()
        }}
      >
        {action}
      </button>
      <button className="button" onClick={onClose}>
        {text.cancel}
      </button>
    </div>
  </Dialog>
)
