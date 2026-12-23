import { MAX_NAME_LENGTH } from '../online/protocol.ts'
import { text } from './text.ts'

export const NameField = ({ value, onChange }: { value: string; onChange: (name: string) => void }) => (
  <label className="field">
    {text.yourName}
    <input
      value={value}
      maxLength={MAX_NAME_LENGTH}
      autoComplete="nickname"
      onChange={(event) => onChange(event.target.value)}
    />
  </label>
)
