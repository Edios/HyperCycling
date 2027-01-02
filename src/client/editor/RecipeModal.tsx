import { useMemo, useState } from 'react';
import { effortRow, type EffortTable } from '../../domain/effort';
import { flattenWorkout } from '../../domain/segments';
import { trainingLoad } from '../../domain/training-load';
import { totalDurationSec, type Block, type Workout } from '../../domain/workout';
import { useT, type MessageKey } from '../i18n';
import { formatClock } from '../training/format';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { ProfileChart } from '../ui/ProfileChart';
import {
  ALL_RECIPE_IDS,
  MOVEMENT_IDS,
  RECIPE_IDS,
  RECIPE_LIMITS,
  RECIPES,
  recipeBlocks,
  recipeWorkout,
  stepRecipe,
  type RecipeField,
  type RecipeId,
} from './recipes';
import styles from './RecipeModal.module.css';

const FIELD_LABEL: Record<RecipeField, MessageKey> = {
  times: 'editor.recipes.times',
  workSec: 'editor.recipes.work',
  effort: 'editor.recipes.effort',
  restSec: 'editor.recipes.rest',
};

/** Ready sets: pick one, change a few numbers, add it or build the whole workout around it. */
export function RecipeModal({
  workout,
  table,
  onAdd,
  onWhole,
  onClose,
}: {
  workout: Workout;
  table: EffortTable;
  onAdd: (blocks: Block[], place: 'start' | 'middle' | 'end') => void;
  onWhole: (blocks: Block[], name: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [id, setId] = useState<RecipeId>('threshold');
  // Changed numbers stay while looking at another recipe.
  const [all, setAll] = useState(() =>
    Object.fromEntries(ALL_RECIPE_IDS.map((r) => [r, RECIPES[r].values])),
  );
  const values = all[id] ?? RECIPES[id].values;
  const recipe = RECIPES[id];
  const name = t(`editor.recipes.name.${id}`);
  const preview = useMemo(() => {
    const w = { ...workout, blocks: recipeBlocks(id, values) };
    const segments = flattenWorkout(w, table);
    return { segments, sec: totalDurationSec(w), load: trainingLoad(segments)?.value ?? 0 };
  }, [workout, id, values, table]);
  const show = (f: RecipeField): string => {
    if (f === 'times') return `${values.times}×`;
    if (f === 'effort') return String(values.effort);
    if (f === 'restSec' && values.restSec === 0) return t('editor.recipes.noRest');
    return formatClock(values[f]);
  };
  const names = (ids: readonly RecipeId[], label: string) => (
    <div className={styles.names} role="group" aria-label={label}>
      {ids.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={r === id}
          data-testid={`recipe-${r}`}
          {...(r === id ? { 'data-autofocus': true } : {})}
          onClick={() => setId(r)}
        >
          {t(`editor.recipes.name.${r}`)}
        </button>
      ))}
    </div>
  );
  return (
    <Modal title={t('editor.recipes.title')} onClose={onClose}>
      {names(RECIPE_IDS, t('editor.recipes.title'))}
      <h3 className={styles.movements}>{t('editor.recipes.movements')}</h3>
      {names(MOVEMENT_IDS, t('editor.recipes.movements'))}
      <p className={styles.about}>{t(`editor.recipes.about.${id}`)}</p>
      <div className={styles.fields}>
        {recipe.fields.map((f) => {
          const label = t(FIELD_LABEL[f]);
          const [min, max] = RECIPE_LIMITS[f];
          const step = (dir: 1 | -1): void =>
            setAll((prev) => ({ ...prev, [id]: stepRecipe(values, f, dir) }));
          return (
            <div key={f} className={styles.field} role="group" aria-label={label}>
              <span>{label}</span>
              <div className={styles.stepper}>
                <button
                  type="button"
                  aria-label={t('editor.stepLess', { what: label })}
                  disabled={values[f] <= min}
                  onClick={() => step(-1)}
                >
                  −
                </button>
                <output
                  data-testid={`recipe-${f}`}
                  style={
                    f === 'effort'
                      ? { ['--c' as string]: effortRow(values.effort, table).color }
                      : undefined
                  }
                >
                  {show(f)}
                </output>
                <button
                  type="button"
                  aria-label={t('editor.stepMore', { what: label })}
                  disabled={values[f] >= max}
                  onClick={() => step(1)}
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className={styles.preview}>
        <ProfileChart segments={preview.segments} height="4.5rem" solid />
      </div>
      <p className={styles.sum} data-testid="recipe-sum">
        {formatClock(preview.sec)} · {t('free.load', { n: preview.load })}
      </p>
      <div className={styles.actions}>
        {recipe.place === 'middle' && (
          <Button
            data-testid="recipe-whole"
            onClick={() => onWhole(recipeWorkout(id, values), name)}
          >
            {t('editor.recipes.whole')}
          </Button>
        )}
        <Button
          variant="primary"
          data-testid="recipe-add"
          onClick={() => onAdd(recipeBlocks(id, values), recipe.place)}
        >
          {t('editor.recipes.add')}
        </Button>
      </div>
      {recipe.place === 'middle' && (
        <p className={styles.about}>
          {t('editor.recipes.wholeHint', { whole: t('editor.recipes.whole') })}
        </p>
      )}
    </Modal>
  );
}
