import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BikeWizard } from '../bike/BikeWizard';
import { BleLogExport } from '../devices/BleLogExport';
import { DevicesPanel } from '../devices/DevicesPanel';
import { TrainerTest } from '../devices/TrainerTest';
import { useDeviceStore, useDevicesState } from '../devices/useDevices';
import { Button } from '../ui/Button';
import { bikeOf, bikePairsTrainer, hasKnob, type BikeKind } from '../../domain/bike';
import { useSettings } from '../data/useSettings';
import { useT, type MessageKey } from '../i18n';
import { Toggle } from '../ui/Toggle';
import { useSave } from './save';
import styles from './Settings.module.css';

const BIKE_NAME: Record<BikeKind, MessageKey> = {
  knob: 'bike.kindKnob',
  knobPower: 'bike.kindKnobPower',
  smart: 'bike.kindSmart',
};
const BIKE_RIDE: Record<BikeKind, MessageKey> = {
  knob: 'bike.rideKnob',
  knobPower: 'bike.rideKnobPower',
  smart: 'bike.rideSmart',
};

/**
 * Bike and devices: the bike first, in one card, changed only through the bike setup (so no
 * contradictory mix of switches can be stored). Below it only the devices this bike can use: a
 * plain knob bike gets the heart rate strap and never "Connect trainer". The rarely needed parts
 * (the cadence tile, the Bluetooth log, the trainer test) are folded away.
 */
export function EquipmentSection() {
  const t = useT();
  const save = useSave();
  const { settings } = useSettings();
  // A connected trainer measures power, whatever the bike setting says.
  const devices = useDevicesState(useDeviceStore());
  const store = useDeviceStore();
  const trainerConnected = devices.trainer.status === 'connected';
  const [wizard, setWizard] = useState(false);
  const kind = bikeOf(settings);
  const pairs = bikePairsTrainer(kind) || trainerConnected;
  // `?test=trainer` (the link beside the setup's devices) opens the trainer test at once.
  const [params, setParams] = useSearchParams();
  const [testOpen, setTestOpen] = useState(params.get('test') === 'trainer');
  const closeTest = (): void => {
    setTestOpen(false);
    if (params.has('test')) {
      params.delete('test');
      setParams(params, { replace: true });
    }
  };
  const eq = settings.equipment;
  const cadenceLine =
    kind === 'smart'
      ? ''
      : ` · ${t(eq.showsCadence ? 'bike.cadenceOnBike' : 'bike.cadenceNotOnBike')}`;
  const canTest = devices.supported && pairs;
  return (
    <div className={styles.split}>
      <div className={styles.stack}>
        <p className={styles.lead}>{t('settings.equipment.intro')}</p>
        <section className={styles.bikeCard} data-testid="bike-card" data-kind={kind}>
          <h3 className={styles.subTitle}>{t('settings.equipment.bikeTitle')}</h3>
          <p>
            <span className={styles.bikeName}>{t(BIKE_NAME[kind])}</span>
            {cadenceLine}
          </p>
          <p className={styles.note}>{t(BIKE_RIDE[kind])}</p>
          <div>
            <Button data-testid="bike-redo" onClick={() => setWizard(true)}>
              {t('bike.settingsRedo')}
            </Button>
          </div>
        </section>
        <details className={styles.setup} data-testid="equipment-more">
          <summary>
            <h3 className={styles.subTitle}>{t('settings.equipment.more')}</h3>
          </summary>
          <div className={styles.toggles}>
            <Toggle
              label={t('settings.equipment.hideRpmTile')}
              checked={eq.hideRpmTile}
              onChange={(hideRpmTile) => void save({ equipment: { ...eq, hideRpmTile } })}
            />
            {hasKnob(kind) && (
              <>
                <Toggle
                  label={t('settings.equipment.handHints')}
                  checked={settings.handHints !== false}
                  onChange={(handHints) => void save({ handHints })}
                />
                <p className={styles.note}>{t('settings.equipment.handHintsNote')}</p>
              </>
            )}
          </div>
        </details>
      </div>
      <div className={styles.stack}>
        <section aria-labelledby="equipment-devices" data-testid="equipment-devices">
          <h3 id="equipment-devices" className={styles.subTitle}>
            {t('devices.title')}
          </h3>
          <DevicesPanel
            variant="full"
            showTrainer={pairs}
            showWatts={eq.showsWatts || trainerConnected}
            log={false}
          />
          {testOpen && canTest && <TrainerTest onClose={closeTest} />}
        </section>
        {/* Nothing to diagnose in a browser without Bluetooth (the panel above says why). */}
        {devices.supported && (
          <details className={styles.setup} data-testid="equipment-diagnostics">
            <summary>
              <h3 className={styles.subTitle}>{t('settings.equipment.diagnostics')}</h3>
            </summary>
            <div className={styles.stack}>
              {canTest && (
                <div className={styles.field}>
                  <Button onClick={() => setTestOpen(true)} data-testid="trainer-test-open">
                    {t('devices.test.open')}
                  </Button>
                  <span className={styles.note}>{t('devices.test.openHint')}</span>
                </div>
              )}
              <BleLogExport log={store.log} />
            </div>
          </details>
        )}
      </div>
      {wizard && <BikeWizard onClose={() => setWizard(false)} />}
    </div>
  );
}
