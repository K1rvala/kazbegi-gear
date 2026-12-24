import { useEffect, useId, useRef, type ReactNode } from 'react'

/**
 * A modal dialog; the browser handles focus and Escape. With `toRead` it starts at the title:
 * otherwise browsers go to the first button, which may be at the end of a long text.
 */
export function Dialog(props: { title: string; toRead?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        props.onClose()
      }}
    >
      {/* React does not pass `autoFocus` on to the page, but showModal looks for it there. */}
      <h2 id={titleId} {...(props.toRead && { tabIndex: -1, ref: (h2) => h2?.setAttribute('autofocus', '') })}>
        {props.title}
      </h2>
      {props.children}
    </dialog>
  )
}
