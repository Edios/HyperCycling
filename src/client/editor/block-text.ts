import { blockRole } from '../../domain/block-role';
import { effortRow, type EffortTable } from '../../domain/effort';
import type { Block, Workout } from '../../domain/workout';
import type { useT } from '../i18n';
import { translateContentText } from '../training/content-text';
import { intensityEffort } from './model';

/** The name a block goes by in the list, the table and the panel. */
export function blockTitle(
  t: ReturnType<typeof useT>,
  w: Workout,
  b: Block,
  table: EffortTable,
): string {
  if (b.kind === 'repeat') return t('editor.series', { n: b.times });
  if (b.label) return translateContentText(b.label, 'label');
  const role = blockRole(w, b, table);
  if (role) return t(`editor.palette.${role}`);
  if (b.kind === 'ramp') return t('editor.palette.ramp');
  return t(`effort.${effortRow(intensityEffort(b.intensity, table), table).labelKey}`);
}
