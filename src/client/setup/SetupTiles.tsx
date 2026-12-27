import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { Icon, type IconName } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import styles from './SetupTiles.module.css';

/** One big button of the ride setup: its value now, and the sheet a tap opens. */
export interface SetupTile<Id extends string = string> {
  id: Id;
  icon: IconName;
  label: string;
  value: string;
  /** The value asks for something (nobody picked, no FTP, no trainer). */
  attention?: boolean;
  /** What the sheet holds; built only while it is open. */
  sheet: () => ReactNode;
}

/** The big buttons in one row, and the sheet of the open one. */
export function SetupTiles<Id extends string>({
  tiles,
  open,
  onOpen,
}: {
  tiles: readonly SetupTile<Id>[];
  open: Id | undefined;
  onOpen: (id: Id | undefined) => void;
}) {
  const t = useT();
  const current = tiles.find((x) => x.id === open);
  return (
    <>
      <div
        className={styles.tiles}
        role="group"
        aria-label={t('setup.rideSettings')}
        data-testid="setup-tiles"
      >
        {tiles.map((tile) => (
          <button
            key={tile.id}
            type="button"
            className={`${styles.tile} ${tile.attention ? styles.attention : ''}`}
            aria-haspopup="dialog"
            onClick={() => onOpen(tile.id)}
            data-testid={`tile-${tile.id}`}
          >
            <Icon name={tile.icon} size={26} />
            <span className={styles.label}>{tile.label}</span>{' '}
            <span className={styles.value}>{tile.value}</span>
          </button>
        ))}
      </div>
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
