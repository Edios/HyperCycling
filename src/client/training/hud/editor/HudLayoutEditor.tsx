import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import GridLayout, { getCompactor, type Layout } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import { useT, type MessageKey } from '../../../i18n';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Segmented } from '../../../ui/Segmented';
import { layoutLabelKey } from '../../../setup/model';
import { useMediaQuery } from '../../useMediaQuery';
import { HudV3 } from '../v3/HudV3';
import {
  BASE_LAYOUTS,
  baseSlot,
  clampItem,
  deviceClassOf,
  GRID_COLS,
  GRID_ROWS,
  hasOverlap,
  loadHudLayouts,
  minSize,
  saveHudLayouts,
  saveSlot,
  SLOT_COUNT,
  type BaseLayout,
  type BlockPlacement,
  type DeviceClass,
  type HudBlockId,
  type HudLayoutSlot,
} from '../v3/custom-layout';
import { PREVIEW_LIVE, PREVIEW_PLAYERS, PREVIEW_SEGMENTS, PREVIEW_VIEW } from './preview';
import styles from './HudLayoutEditor.module.css';

const BLOCK_LABEL: Record<HudBlockId, MessageKey> = {
  power: 'hudEditor.block.power',
  time: 'hudEditor.block.time',
  next: 'hudEditor.block.next',
  cadence: 'hudEditor.block.cadence',
  hr: 'hudEditor.block.hr',
  riders: 'hudEditor.block.riders',
  coach: 'hudEditor.block.coach',
};

/** Dragging onto another block is refused (it snaps back): blocks never overlap or get pushed off. */
const COMPACTOR = getCompactor(null, false, true);

interface Geometry {
  left: number;
  top: number;
  width: number;
  height: number;
  gap: number;
}

/**
 * The HUD layout editor (redesign R15): the real HUD on sample data, with the blocks' grid laid
 * exactly over it. Drag a block to move it, its corner to resize it (or a block focused: arrows
 * move, Shift + arrows resize). It edits the layouts of the screen it runs on: a PC or a phone
 * held sideways; a phone in portrait keeps its one layout.
 */
export function HudLayoutEditor() {
  const portraitPhone = useMediaQuery('(max-width: 760px) and (orientation: portrait)');
  const phoneScreen = useMediaQuery('(max-width: 760px), (max-height: 500px)');
  const device = deviceClassOf(portraitPhone, phoneScreen);
  const t = useT();
  const navigate = useNavigate();
  const close = (): void => {
    void navigate('/settings?section=training');
  };
  if (!device) {
    return (
      <div className={styles.portrait} data-testid="hud-editor-portrait">
        <p>{t('hudEditor.portrait')}</p>
        <Button onClick={close}>{t('hudEditor.close')}</Button>
      </div>
    );
  }
  // A new device class (the phone turned) starts the editor afresh on its own layouts.
  return <Editor key={device} device={device} onClose={close} />;
}

function Editor({ device, onClose }: { device: DeviceClass; onClose: () => void }) {
  const t = useT();
  const [store, setStore] = useState(loadHudLayouts);
  const [slot, setSlot] = useState(() => store[device].active ?? 0);
  // Unsaved edits per slot, kept while the editor is open.
  const [drafts, setDrafts] = useState<(HudLayoutSlot | null)[]>(() =>
    Array.from({ length: SLOT_COUNT }, () => null),
  );
  const [savedSlot, setSavedSlot] = useState<number | null>(null);
  const draft = drafts[slot] ?? store[device].slots[slot] ?? baseSlot('classic');
  const dirty = drafts[slot] !== null;

  const setDraft = useCallback(
    (next: HudLayoutSlot): void => {
      setDrafts((d) => d.map((x, i) => (i === slot ? next : x)));
      setSavedSlot(null);
    },
    [slot],
  );

  /** Takes a block change if it keeps every block on screen and none overlap. */
  const apply = useCallback(
    (items: BlockPlacement[]): void => {
      const clamped = items.map((it) => clampItem(it, device));
      if (hasOverlap(clamped)) return;
      setDraft({ base: draft.base, items: clamped });
    },
    [draft.base, device, setDraft],
  );

  const save = (): void => {
    const next = saveSlot(store, device, slot, draft);
    saveHudLayouts(next);
    setStore(next);
    setDrafts((d) => d.map((x, i) => (i === slot ? null : x)));
    setSavedSlot(slot);
  };

  const stageRef = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geometry | null>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const grid = stage?.querySelector<HTMLElement>('[data-testid="hud-custom-grid"]');
    if (!stage || !grid) return;
    const measure = (): void => {
      const s = stage.getBoundingClientRect();
      const g = grid.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(grid).rowGap) || 0;
      setGeo({ left: g.left - s.left, top: g.top - s.top, width: g.width, height: g.height, gap });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    ro.observe(grid);
    return () => ro.disconnect();
  }, []);

  const layout: Layout = draft.items.map((it) => ({
    i: it.id,
    x: it.x,
    y: it.y,
    w: it.w,
    h: it.h,
    minW: minSize(it.id, device).w,
    minH: minSize(it.id, device).h,
  }));
  // Only a finished gesture changes the draft: the library also reports layouts it was handed.
  const onGestureEnd = (next: Layout): void => {
    const items = draft.items.map((it) => {
      const l = next.find((n) => n.i === it.id);
      return l ? { id: it.id, x: l.x, y: l.y, w: l.w, h: l.h } : it;
    });
    const same = items.every((it, i) => {
      const o = draft.items[i]!;
      return it.x === o.x && it.y === o.y && it.w === o.w && it.h === o.h;
    });
    if (!same) apply(items);
  };

  /** Keyboard: arrows move the focused block, Shift + arrows resize it. */
  const onKey = (id: HudBlockId, e: KeyboardEvent<HTMLDivElement>): void => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      e.key
    ] as [number, number] | undefined;
    if (!d) return;
    e.preventDefault();
    const items = draft.items.map((it) => {
      if (it.id !== id) return it;
      return e.shiftKey
        ? { ...it, w: it.w + d[0], h: it.h + d[1] }
        : { ...it, x: it.x + d[0], y: it.y + d[1] };
    });
    apply(items);
  };

  const rowHeight = geo ? Math.max(1, (geo.height - geo.gap * (GRID_ROWS - 1)) / GRID_ROWS) : 0;
  // A phone has room for the numbers only; the label before them says what they are.
  const slotOptions = Array.from({ length: SLOT_COUNT }, (_, i) => ({
    value: String(i),
    label:
      device === 'phone'
        ? String(i + 1)
        : store[device].slots[i]
          ? t('hudEditor.slot', { n: i + 1 })
          : t('hudEditor.slotEmpty', { n: i + 1 }),
  }));

  return (
    <div className={styles.root} data-testid="hud-editor" data-device={device} data-theme="dark">
      <header className={styles.bar}>
        <button
          type="button"
          className={styles.close}
          aria-label={t('hudEditor.close')}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
        <h1 className={styles.title}>
          {t('hudEditor.title')}
          <small>{t(device === 'pc' ? 'hudEditor.device.pc' : 'hudEditor.device.phone')}</small>
        </h1>
        <div className={styles.group} data-testid="hud-editor-slots">
          {device === 'phone' && <span className={styles.label}>{t('hudEditor.slotLabel')}</span>}
          <Segmented
            label={t('hudEditor.slotLabel')}
            value={String(slot)}
            options={slotOptions}
            onChange={(v) => {
              setSlot(Number(v));
              setSavedSlot(null);
            }}
          />
        </div>
        <div className={styles.group} data-testid="hud-editor-base">
          <span className={styles.label}>{t('hudEditor.base')}</span>
          <Segmented<BaseLayout>
            label={t('hudEditor.base')}
            value={draft.base}
            options={BASE_LAYOUTS.map((b) => ({ value: b, label: t(layoutLabelKey(b)) }))}
            onChange={(b) => setDraft(baseSlot(b))}
          />
        </div>
        <div className={styles.actions}>
          <Button onClick={() => setDraft(baseSlot(draft.base))} data-testid="hud-editor-reset">
            {t('hudEditor.reset')}
          </Button>
          <Button variant="primary" onClick={save} data-testid="hud-editor-save">
            {t('hudEditor.save')}
          </Button>
        </div>
        <p className={styles.status} role="status" data-testid="hud-editor-status">
          {savedSlot !== null
            ? t('hudEditor.saved', { n: savedSlot + 1 })
            : dirty
              ? t('hudEditor.unsaved')
              : ''}
        </p>
      </header>
      <div
        ref={stageRef}
        className={styles.stage}
        style={{ '--zone': PREVIEW_VIEW.color } as CSSProperties}
      >
        <div className={styles.preview} aria-hidden="true" inert>
          <HudV3
            layout={draft.base}
            custom={draft.items}
            withPlayers
            view={PREVIEW_VIEW}
            segments={PREVIEW_SEGMENTS}
            players={PREVIEW_PLAYERS}
            live={PREVIEW_LIVE}
            showsWatts
            rpmIsTarget={false}
            hideRpmTile={false}
            reducedMotion
            glass={false}
            workoutName={t('hudEditor.sampleWorkout')}
            controls={<div className={styles.fakeControls} />}
            coach={<div className={styles.sampleCue}>{t('hudEditor.sampleCue')}</div>}
          />
        </div>
        {geo && (
          <div
            className={styles.overlay}
            style={{ left: geo.left, top: geo.top, width: geo.width, height: geo.height }}
          >
            <GridLayout
              width={geo.width}
              layout={layout}
              gridConfig={{
                cols: GRID_COLS,
                rowHeight,
                margin: [geo.gap, geo.gap],
                containerPadding: [0, 0],
                maxRows: GRID_ROWS,
              }}
              dragConfig={{ enabled: true, bounded: true, threshold: 4 }}
              resizeConfig={{ enabled: true, handles: ['se'] }}
              compactor={COMPACTOR}
              autoSize={false}
              style={{ height: geo.height }}
              onDragStop={onGestureEnd}
              onResizeStop={onGestureEnd}
            >
              {draft.items.map((it) => (
                <div
                  key={it.id}
                  className={styles.tile}
                  data-testid={`hud-editor-block-${it.id}`}
                  data-x={it.x}
                  data-y={it.y}
                  data-w={it.w}
                  data-h={it.h}
                  tabIndex={0}
                  role="group"
                  aria-label={`${t(BLOCK_LABEL[it.id])}: ${t('hudEditor.keysHint')}`}
                  onKeyDown={(e) => onKey(it.id, e)}
                >
                  <span className={styles.tileLabel}>{t(BLOCK_LABEL[it.id])}</span>
                </div>
              ))}
            </GridLayout>
          </div>
        )}
      </div>
    </div>
  );
}
