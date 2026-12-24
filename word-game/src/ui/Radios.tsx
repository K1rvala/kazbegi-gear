import { useId } from 'react'

interface Props<T> {
  legend: string
  options: readonly T[]
  value: T
  label: (option: T) => string
  onChange: (option: T) => void
}

/** A few choices side by side, exactly one of them taken. */
export function Radios<T extends string | number | null>({ legend, options, value, label, onChange }: Props<T>) {
  const name = useId()
  return (
    <fieldset className="radios">
      <legend>{legend}</legend>
      <div>
        {options.map((option) => (
          <label key={option}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            {label(option)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
