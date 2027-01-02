import { useT } from '../i18n';
import { formatClock } from '../training/format';
import { Button } from '../ui/Button';
import { MAX_BLOCK_SEC, MIN_BLOCK_SEC } from './model';
import styles from './Inspector.module.css';

/**
 * Compares a block with the song on it and offers to make the block exactly as long. The length
 * never changes by itself: only this button does it. Nothing is shown while the song's length is
 * unknown or when the two are already equal.
 */
export function FitSong({
  songSec,
  blockSec,
  onFit,
}: {
  songSec: number | undefined;
  blockSec: number;
  onFit: (durationSec: number) => void;
}) {
  const t = useT();
  if (songSec === undefined) return null;
  const exact = Math.round(songSec);
  if (exact === blockSec || exact < MIN_BLOCK_SEC || exact > MAX_BLOCK_SEC) return null;
  return (
    <div className={styles.fit} data-testid="fit-song">
      <small className={styles.caption}>
        {t(exact < blockSec ? 'editor.fit.shorter' : 'editor.fit.longer', {
          song: formatClock(exact),
          block: formatClock(blockSec),
          diff: formatClock(Math.abs(exact - blockSec)),
        })}
      </small>
      <Button data-testid="fit-song-button" onClick={() => onFit(exact)}>
        {t('editor.fit.button')}
      </Button>
    </div>
  );
}
