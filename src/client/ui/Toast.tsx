import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import styles from './Toast.module.css';

export interface ToastAction {
  /** Needed only when two labels may be the same (names of riders). */
  key?: string;
  label: string;
  onClick: () => void;
}

export interface ToastProps {
  message: string;
  onClose: () => void;
  /** Auto-dismiss delay; 0 keeps it until the owner removes it. */
  durationMs?: number;
  /** One button next to the message (e.g. "Try again"). */
  action?: ToastAction;
  /** A second choice after `action`. */
  secondAction?: ToastAction;
  /** A whole list to choose from, on a row of its own. */
  actions?: readonly ToastAction[];
}

const InStack = createContext(false);

/** Bottom-centre column for several toasts at once, so they never cover each other. */
export function ToastStack({ children }: { children: ReactNode }) {
  return (
    <div className={styles.stack} data-testid="toast-stack">
      <InStack.Provider value={true}>{children}</InStack.Provider>
    </div>
  );
}

export function Toast({
  message,
  onClose,
  durationMs = 4000,
  action,
  secondAction,
  actions = [],
}: ToastProps) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (durationMs <= 0) return undefined;
    const id = setTimeout(() => onCloseRef.current(), durationMs);
    return () => clearTimeout(id);
  }, [durationMs, message]);
  const inStack = useContext(InStack);
  const button = (a: ToastAction): ReactNode => (
    <button key={a.key ?? a.label} type="button" className={styles.action} onClick={a.onClick}>
      {a.label}
    </button>
  );
  const body = (
    <div role="status" className={styles.toast}>
      {message}
      {[action, secondAction].map((a) => a && button(a))}
      {actions.length > 0 && <div className={styles.list}>{actions.map(button)}</div>}
    </div>
  );
  return inStack ? body : <ToastStack>{body}</ToastStack>;
}
