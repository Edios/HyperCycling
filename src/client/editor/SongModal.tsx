import type { Dispatch } from 'react';
import type { EffortTable } from '../../domain/effort';
import { preferredKindAt } from '../../domain/soundtrack-plan';
import type { Workout } from '../../domain/workout';
import { useT } from '../i18n';
import { Modal } from '../ui/Modal';
import { blockTitle } from './block-text';
import type { EditorAction } from './editor-state';
import { findBlock, parentRepeat } from './model';
import { TrackField, type TrackDraft } from './TrackField';
import styles from './Inspector.module.css';

const nothing = (): void => undefined;

/** The song of one block in a dialog: the table has no panel beside it. */
export function SongModal({
  workout,
  blockId,
  readOnly,
  table,
  dispatch,
  onClose,
  getWorkout,
  draft,
  onDraft,
}: {
  workout: Workout;
  blockId: string;
  readOnly: boolean;
  table: EffortTable;
  dispatch: Dispatch<EditorAction>;
  onClose: () => void;
  /** The workout as it is now, also after the dialog is gone (a song's title may come later). */
  getWorkout: () => Workout;
  /** Shared with the block's panel: a pin made here clears what was half-typed there. */
  draft: TrackDraft | undefined;
  onDraft: (d: TrackDraft | undefined) => void;
}) {
  const t = useT();
  const block = findBlock(workout, blockId);
  if (!block || block.kind === 'repeat') return null;
  const cueOf = (w: Workout) => w.musicCues.find((c) => c.blockId === blockId && c.rep === 1);
  const cue = cueOf(workout);
  return (
    <Modal
      title={t('editor.songOf', { block: blockTitle(t, workout, block, table) })}
      onClose={onClose}
    >
      <fieldset disabled={readOnly} className={styles.set}>
        <TrackField
          key={
            cue
              ? `${cue.track.provider}:${cue.track.id}:${cue.track.startAtSec}:${cue.track.endAtSec ?? ''}`
              : ''
          }
          blockId={blockId}
          cue={cue?.track}
          queue={cue?.queue ?? []}
          rpm={block.rpm}
          prefer={preferredKindAt(workout, blockId)}
          getCue={() => cueOf(getWorkout())?.track}
          dispatch={dispatch}
          focusRequested={false}
          onFocused={nothing}
          draft={draft}
          onDraft={onDraft}
          blockSec={parentRepeat(workout, blockId) ? undefined : block.durationSec}
        />
      </fieldset>
    </Modal>
  );
}
