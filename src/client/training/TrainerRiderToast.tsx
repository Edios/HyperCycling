import { useEffect, useState } from 'react';
import { newId } from '../../domain/ids';
import type { Player } from '../../domain/player';
import { getRepositories } from '../data/repositories';
import { useT } from '../i18n';
import { saveMe } from '../plans/activate-plan';
import { Toast } from '../ui/Toast';

/** The starting FTPs of the first visit: just starting, now and then, regularly. */
const START_FTP = [100, 150, 200] as const;

/** Stores "me" with this FTP; when that fails the ride still goes on with it. */
async function newRider(ftp: number, name: string): Promise<Player> {
  try {
    await saveMe({ ftp }, name);
    const repos = await getRepositories();
    const me = (await repos.players.list()).find((p) => p.isMe);
    if (me) return me;
  } catch (err) {
    console.warn('Saving the rider failed', err);
  }
  return { id: newId(), name, ftp };
}

/**
 * A trainer is connected but nobody is picked, so there is no FTP: no target watts and no ERG.
 * Says so and fixes it with one tap: who is riding or, with no riders yet, an FTP to start with.
 */
export function TrainerRiderToast({
  durationMs,
  onRider,
  onClose,
}: {
  durationMs: number;
  onRider: (rider: Player) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [players, setPlayers] = useState<Player[] | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      let list: Player[] = [];
      try {
        list = await (await getRepositories()).players.list();
      } catch (err) {
        console.warn('Loading players failed', err);
      }
      if (live) setPlayers(list);
    })();
    return () => {
      live = false;
    };
  }, []);

  if (!players) return null;
  const start = async (ftp: number): Promise<void> => {
    if (busy) return;
    setBusy(true);
    onRider(await newRider(ftp, t('plans.me')));
  };
  return (
    <Toast
      message={t(players.length > 0 ? 'training.erg.noRider' : 'training.erg.noFtpYet')}
      durationMs={durationMs}
      onClose={onClose}
      actions={
        players.length > 0
          ? players.map((p) => ({ key: p.id, label: p.name, onClick: () => onRider(p) }))
          : START_FTP.map((ftp) => ({ label: `${ftp} W`, onClick: () => void start(ftp) }))
      }
    />
  );
}
