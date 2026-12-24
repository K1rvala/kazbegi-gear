/** A small picture before a label, which says the same in words. */
export const Icon = ({ children }: { children: string }) => (
  <span className="icon" aria-hidden>
    {children}
  </span>
)
