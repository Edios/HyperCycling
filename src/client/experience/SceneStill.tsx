import { useState } from 'react';
import type { SoonScenario } from './model';
import { stillOf } from './stills';
import styles from './SceneStill.module.css';

/**
 * The still picture of a scene; a new one fades in over the previous one. A scenario in the making
 * has no world yet, so its picture is drawn in CSS.
 */
export function SceneStill({
  look,
  art,
}: {
  look?: string | undefined;
  art?: SoonScenario['art'];
}) {
  const src = stillOf(look);
  const [pair, setPair] = useState<{ now: string | undefined; before: string | undefined }>({
    now: src,
    before: undefined,
  });
  if (src !== pair.now) setPair({ now: src, before: pair.now });
  if (art) return <span className={styles.art} data-art={art} />;
  return (
    <>
      {pair.before && <img className={styles.still} src={pair.before} alt="" />}
      {pair.now ? (
        <img
          key={pair.now}
          className={`${styles.still} ${pair.before ? styles.fresh : ''}`}
          src={pair.now}
          alt=""
          data-testid="experience-still"
          data-look={look}
        />
      ) : (
        <span
          className={styles.art}
          data-art="none"
          data-testid="experience-still"
          data-look={look}
        />
      )}
    </>
  );
}
