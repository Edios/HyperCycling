import { useDraggable } from '@dnd-kit/core';
import { useT, type MessageKey } from '../i18n';
import { Icon, type IconName } from '../ui/Icon';
import type { NewBlockKind } from './editor-state';
import styles from './Palette.module.css';

export const PALETTE_PREFIX = 'palette:';

const ITEMS: { kind: NewBlockKind; icon: IconName; label: MessageKey }[] = [
  { kind: 'steady', icon: 'plus', label: 'editor.palette.steady' },
  { kind: 'interval', icon: 'repeat', label: 'editor.palette.interval' },
  { kind: 'ramp', icon: 'ramp', label: 'editor.palette.ramp' },
];

function PaletteItem({
  kind,
  icon,
  label,
  disabled,
  onAdd,
}: {
  kind: NewBlockKind;
  icon: IconName;
  label: string;
  disabled: boolean;
  onAdd: (kind: NewBlockKind) => void;
}) {
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({
    id: `${PALETTE_PREFIX}${kind}`,
    disabled,
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      data-testid={`palette-${kind}`}
      className={styles.item}
      disabled={disabled}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        zIndex: isDragging ? 5 : undefined,
        opacity: isDragging ? 0.8 : undefined,
      }}
      onClick={() => onAdd(kind)}
      {...listeners}
    >
      <Icon name={icon} /> {label}
    </button>
  );
}

/**
 * The bar that adds to the workout: a block, a series, a ramp or a ready set. It says where the
 * new block goes; on a wide screen a button can also be dragged onto the chart.
 */
export function Palette({
  readOnly,
  place,
  keys,
  onAdd,
  onRecipes,
}: {
  readOnly: boolean;
  /** "Goes before the cool-down" */
  place: string;
  /** Keyboard shortcuts of the current view. */
  keys: string;
  onAdd: (kind: NewBlockKind) => void;
  onRecipes: () => void;
}) {
  const t = useT();
  return (
    <section className={styles.palette} aria-label={t('editor.addBlock')} data-tour="palette">
      <div className={styles.items}>
        {ITEMS.map((i) => (
          <PaletteItem
            key={i.kind}
            kind={i.kind}
            icon={i.icon}
            label={t(i.label)}
            disabled={readOnly}
            onAdd={onAdd}
          />
        ))}
        <button
          type="button"
          data-testid="open-recipes"
          data-tour="recipes"
          className={styles.item}
          disabled={readOnly}
          onClick={onRecipes}
        >
          <Icon name="layout" /> {t('editor.recipes.open')}
        </button>
      </div>
      {!readOnly && (
        <p className={styles.place} data-testid="add-place">
          {place}
        </p>
      )}
      <p className={styles.keys}>{keys}</p>
    </section>
  );
}
