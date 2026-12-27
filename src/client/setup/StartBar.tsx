import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import styles from './StartBar.module.css';

export interface StartNotice {
  text: string;
  action?: { label: string; onClick: () => void };
}

interface Props {
  /** Why Start is off, or what the ride will miss, each with the way out if there is one now. */
  notices?: readonly StartNotice[];
  /** "Ride" stopped here for the reasons above: Start says that it goes on in spite of them. */
  anyway?: boolean;
  /** Start was pressed and the ride is about to begin: what it waits for. */
  waiting?: string;
  disabled: boolean;
  onStart: () => void;
}

const TEXT_TYPES = new Set(['text', 'url', 'number', 'search', 'email', 'tel', 'password']);

function isTextField(el: Element | null): boolean {
  return (
    el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT_TYPES.has(el.type))
  );
}

/**
 * True while a text field has focus on a short viewport (an on-screen keyboard, a landscape phone):
 * the bar steps aside there, or it would sit on the field being typed into.
 */
function useTypingOnShortViewport(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const update = (): void => {
      const height = window.visualViewport?.height ?? window.innerHeight;
      setTyping(isTextField(document.activeElement) && height < 520);
    };
    const afterBlur = (): void => void window.setTimeout(update, 0);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', afterBlur);
    window.visualViewport?.addEventListener('resize', update);
    update();
    return () => {
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', afterBlur);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);
  return typing;
}

/**
 * Keeps a focused control clear of the bar (WCAG 2.4.11): the page scrolls with a bottom padding
 * as tall as the bar, and a control that still ends up under it is scrolled up above it.
 */
function useKeepFocusClear(bar: React.RefObject<HTMLDivElement | null>, away: boolean): void {
  useEffect(() => {
    const el = bar.current;
    if (!el || away) return;
    const root = document.documentElement;
    const pad = (): void => {
      // The bar sticks above the app's tab bar on phones: its `bottom` offset is covered too.
      const lift = parseFloat(getComputedStyle(el).bottom) || 0;
      root.style.scrollPaddingBottom = `${el.offsetHeight + lift + 8}px`;
    };
    pad();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(pad);
    observer?.observe(el);
    const onFocus = (e: FocusEvent): void => {
      const target = e.target;
      if (!(target instanceof HTMLElement) || el.contains(target)) return;
      const rect = target.getBoundingClientRect();
      const own = el.getBoundingClientRect();
      const limit = own.top - 8;
      // On a wide screen it stands in a column: what is beside it is never under it.
      if (rect.right <= own.left || rect.left >= own.right) return;
      if (rect.bottom > limit && rect.top < limit) {
        window.scrollBy(0, Math.max(0, Math.min(rect.bottom - limit, rect.top)));
      }
    };
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('focusin', onFocus);
      observer?.disconnect();
      root.style.scrollPaddingBottom = '';
    };
  }, [bar, away]);
}

/**
 * The sticky bottom bar of the ride setup: what is missing, over a big Start in the mode's colour.
 * It keeps clear of the phone's home indicator.
 */
export function StartBar({ notices = [], anyway = false, waiting, disabled, onStart }: Props) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null);
  const typing = useTypingOnShortViewport();
  useKeepFocusClear(wrap, typing);
  return (
    <div
      ref={wrap}
      className={`${styles.wrap} ${typing ? styles.away : ''}`}
      data-testid="start-bar"
    >
      <div className={styles.bar} role="group" aria-label={t('setup.startBar')}>
        {/* Always in the page, so screen readers announce the text when it comes. */}
        <p
          className={waiting ? styles.notice : styles.silent}
          role="status"
          data-testid="start-waiting"
        >
          {waiting}
        </p>
        {!waiting &&
          notices.map((notice) => (
            <p key={notice.text} className={styles.notice} role="status" data-testid="start-notice">
              <span>{notice.text}</span>
              {notice.action && (
                <button
                  type="button"
                  className={styles.noticeAction}
                  onClick={notice.action.onClick}
                >
                  {notice.action.label}
                </button>
              )}
            </p>
          ))}
        <Button
          variant="primary"
          size="big"
          className={styles.start}
          onClick={onStart}
          disabled={disabled}
          aria-busy={waiting !== undefined}
          data-testid="start"
        >
          <Icon name="play" size={22} />
          {t(anyway ? 'setup.startAnyway' : 'setup.start')}
        </Button>
      </div>
    </div>
  );
}
