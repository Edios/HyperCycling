import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { givenFtp } from '../../domain/player';
import { useT } from '../i18n';
import { FtpTestGuide } from '../settings/FtpTestGuide';
import type { useMePlayer } from '../settings/useMePlayer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { parseMyData, wattsPerKg } from './model';
import styles from './ProfileScreen.module.css';

interface Props {
  mePlayer: ReturnType<typeof useMePlayer>;
  /** Inside a settings block, which has its own frame and title. */
  plain?: boolean;
}

/** The rider's own FTP, weight and max heart rate, with the FTP test guide. */
export function MyData({ mePlayer, plain = false }: Props) {
  const t = useT();
  const { me, loaded, saveMe, saveFtp } = mePlayer;
  const [draft, setDraft] = useState<{ ftp: string; weight: string; hrMax: string } | undefined>();
  const [bad, setBad] = useState<readonly string[]>([]);
  const [status, setStatus] = useState<'saved' | 'failed' | undefined>();

  const Frame = plain ? 'div' : Card;

  if (!loaded) return <Frame className={plain ? styles.plain : styles.card} aria-busy="true" />;
  if (!me) {
    return (
      <Frame className={plain ? styles.plain : styles.card} data-testid="profile-no-me">
        {!plain && <span className={styles.eyebrow}>{t('profile.myData')}</span>}
        <p className={styles.lead}>
          {t('profile.noMe')}{' '}
          <Link to="/players" className={`${styles.link} ${styles.inText}`}>
            {t('profile.noMeLink')}
          </Link>
        </p>
        <FtpTestGuide canSave={false} onSave={() => Promise.resolve(false)} />
      </Frame>
    );
  }

  const values = draft ?? {
    ftp: String(givenFtp(me) ?? ''),
    weight: me.weightKg === undefined ? '' : String(me.weightKg),
    hrMax: me.hrMax === undefined ? '' : String(me.hrMax),
  };
  const change = (key: keyof typeof values, value: string): void => {
    setDraft({ ...values, [key]: value });
    setBad([]);
    setStatus(undefined);
  };
  // No FTP given yet (a placeholder): the field is empty, and the rest can be saved without it.
  const noFtp = me.ftpGuess === true && values.ftp.trim() === '';
  const parsed = parseMyData(noFtp ? { ...values, ftp: String(me.ftp) } : values);
  const shownFtp = noFtp ? undefined : parsed.ok ? parsed.ftp : givenFtp(me);
  const wkg =
    shownFtp === undefined
      ? undefined
      : wattsPerKg(shownFtp, parsed.ok ? parsed.weightKg : me.weightKg);

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!parsed.ok) {
      setBad(parsed.fields);
      setStatus(undefined);
      return;
    }
    const ok = await saveMe({
      ...(noFtp ? {} : { ftp: parsed.ftp }),
      weightKg: parsed.weightKg,
      hrMax: parsed.hrMax,
    });
    setStatus(ok ? 'saved' : 'failed');
    if (ok) setDraft(undefined);
  };

  const field = (key: 'ftp' | 'weight' | 'hrMax', label: string, optional: boolean) => (
    <Field
      label={label}
      {...(optional ? { hint: t('profile.optional') } : {})}
      {...(bad.includes(key) ? { error: t('profile.invalid') } : {})}
    >
      {(id) => (
        <input
          id={id}
          inputMode={key === 'weight' ? 'decimal' : 'numeric'}
          value={values[key]}
          aria-invalid={bad.includes(key)}
          onChange={(e) => change(key, e.target.value)}
        />
      )}
    </Field>
  );

  return (
    <Frame className={plain ? styles.plain : styles.card}>
      <form className={styles.form} onSubmit={(e) => void submit(e)} data-testid="my-data">
        {!plain && <span className={styles.eyebrow}>{t('profile.myData')}</span>}
        <div className={plain ? styles.fieldsPlain : styles.fields}>
          {field('ftp', t('profile.ftp'), false)}
          {field('weight', t('profile.weight'), true)}
          {field('hrMax', t('profile.hrMax'), true)}
        </div>
        <p className={styles.note}>
          {wkg !== undefined && <b data-testid="profile-wkg">{t('profile.wkg', { wkg })}</b>}
        </p>
        <div className={styles.actions}>
          <Button type="submit" variant="primary">
            {t('profile.save')}
          </Button>
          <span role="status" className={styles.note}>
            {status === 'saved' && t('profile.saved')}
            {status === 'failed' && t('settings.saveFailed')}
          </span>
        </div>
      </form>
      <FtpTestGuide
        canSave
        onSave={async (ftp) => {
          const ok = await saveFtp(ftp);
          if (ok) setDraft(undefined);
          return ok;
        }}
      />
    </Frame>
  );
}
