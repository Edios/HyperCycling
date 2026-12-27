import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { Icon, type IconName } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import styles from './SetupRows.module.css';

/**
 * One setting of the ride: a row with its value now, and the sheet a tap opens. A new setting is
 * one more entry in the list the setup screen builds; nothing here knows the rows by name.
 */
export interface SetupRow<Id extends string = string> {
  id: Id;
  icon: IconName;
  label: string;
  value: string;
  /** The value asks for something (nobody picked, no FTP). */
  attention?: boolean;
  /** What the sheet holds; built only while it is open. */
  sheet: () => ReactNode;
}

/** "Ride settings": the rows, and the sheet of the open one. */
export function SetupRows<Id extends string>({
  rows,
  open,
  onOpen,
  note,
}: {
  rows: readonly SetupRow<Id>[];
  open: Id | undefined;
  onOpen: (id: Id | undefined) => void;
  /** The quiet line under the rows. */
  note: string;
}) {
  const t = useT();
  const current = rows.find((r) => r.id === open);
  return (
    <>
      <section className={styles.card} aria-labelledby="setup-rows" data-testid="setup-rows">
        <h2 id="setup-rows" className={styles.title}>
          {t('setup.rideSettings')}
        </h2>
        <ul className={styles.rows}>
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className={styles.row}
                aria-haspopup="dialog"
                onClick={() => onOpen(row.id)}
                data-testid={`row-${row.id}`}
              >
                <Icon name={row.icon} size={22} />
                <span className={styles.label}>{row.label}</span>{' '}
                <span className={`${styles.value} ${row.attention ? styles.attention : ''}`}>
                  {row.value}
                </span>
                <span className={styles.chevron}>
                  <Icon name="chevron" size={18} />
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className={styles.note}>{note}</p>
      </section>
      {/* Outside the card: its cut corners would cut the sheet too. */}
      {current && (
        <Modal key={current.id} title={current.label} onClose={() => onOpen(undefined)}>
          <div className={styles.sheet} data-testid={`sheet-${current.id}`}>
            {current.sheet()}
            <Button variant="primary" onClick={() => onOpen(undefined)} data-testid="sheet-done">
              {t('soundtrack.done')}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
