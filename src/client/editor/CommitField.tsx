import { useId, useState } from 'react';
import styles from './Inspector.module.css';

/** Text field that applies its value on blur or Enter, with live validation messages. */
export function CommitField({
  label,
  value,
  onCommit,
  normalize,
  validate,
  warn,
  suffix,
  placeholder,
  inputMode,
  testId,
  stepper,
}: {
  label: string;
  value: string;
  onCommit: (text: string) => void;
  /** Applied to what was typed before it is committed; the field then shows it. */
  normalize?: (text: string) => string;
  validate?: (text: string) => string | undefined;
  warn?: (text: string) => string | undefined;
  suffix?: string;
  placeholder?: string;
  inputMode?: 'numeric' | 'text';
  testId?: string;
  /** Big − and + buttons around the field. */
  stepper?: {
    less: string;
    more: string;
    onStep: (dir: 1 | -1) => void;
    atMin?: boolean;
    atMax?: boolean;
  };
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  const error = draft === value ? undefined : validate?.(draft);
  const warning = error ? undefined : warn?.(draft);
  const commit = (): void => {
    if (draft === value) return;
    if (validate?.(draft)) return;
    const next = normalize?.(draft) ?? draft;
    setDraft(next);
    if (next !== value) onCommit(next);
  };
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={stepper ? styles.stepper : styles.inputWrap}>
        {stepper && (
          <button
            type="button"
            aria-label={stepper.less}
            disabled={stepper.atMin}
            onClick={() => stepper.onStep(-1)}
          >
            −
          </button>
        )}
        <input
          id={id}
          data-testid={testId}
          value={draft}
          placeholder={placeholder}
          inputMode={inputMode}
          aria-invalid={error ? true : undefined}
          onFocus={stepper ? (e) => e.target.select() : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setDraft(value);
          }}
        />
        {suffix && <span className={styles.suffix}>{suffix}</span>}
        {stepper && (
          <button
            type="button"
            aria-label={stepper.more}
            disabled={stepper.atMax}
            onClick={() => stepper.onStep(1)}
          >
            +
          </button>
        )}
      </div>
      {error && (
        <small role="alert" className={styles.error}>
          {error}
        </small>
      )}
      {warning && (
        <small data-testid="field-warning" className={styles.warn}>
          {warning}
        </small>
      )}
    </div>
  );
}
