import { LANGS, type Lang } from '../../domain/lang';
import { getLang, setLang, useT } from '../i18n';
import { InstallApp } from '../pwa/InstallApp';
import { useMediaQuery } from '../training/useMediaQuery';
import { Segmented } from '../ui/Segmented';
import { useSave } from './save';
import { ShortcutsCard } from './ShortcutsCard';
import styles from './Settings.module.css';

/** Each language is named in itself, so it can be found whatever the UI language is. */
const LANG_NAMES: Record<Lang, string> = { pl: 'Polski', en: 'English' };

export function GeneralSection() {
  const t = useT();
  const save = useSave();
  const lang = getLang();
  // The keys are for a keyboard: not listed on a phone.
  const phone = useMediaQuery('(max-width: 760px) and (pointer: coarse)');

  const changeLang = (next: Lang): void => {
    const previous = getLang();
    setLang(next);
    void save({ lang: next }).then((ok) => {
      if (!ok) setLang(previous);
    });
  };

  return (
    <div className={styles.stack}>
      <div className={styles.field}>
        <span className={styles.fieldLabel}>{t('settings.general.language')}</span>
        <Segmented
          label={t('settings.general.language')}
          value={lang}
          options={LANGS.map((value) => ({ value, label: LANG_NAMES[value] }))}
          onChange={changeLang}
        />
      </div>
      <div className={styles.field}>
        <a href={`${import.meta.env.BASE_URL}docs/`} target="_blank" rel="noreferrer">
          {t('settings.general.help')}
        </a>
      </div>
      <InstallApp />
      {!phone && <ShortcutsCard />}
    </div>
  );
}
