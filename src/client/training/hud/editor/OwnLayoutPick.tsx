import { useT } from '../../../i18n';
import { Segmented } from '../../../ui/Segmented';
import { SLOT_COUNT, type DeviceLayouts } from '../v3/custom-layout';

export interface OwnLayoutPickProps {
  layouts: DeviceLayouts;
  onChange: (index: number | null) => void;
}

/** Off or one of the saved slots: which own layout rides on this screen use (R15). */
export function OwnLayoutPick({ layouts, onChange }: OwnLayoutPickProps) {
  const t = useT();
  const options = [
    { value: 'off', label: t('hudEditor.useOff') },
    ...Array.from({ length: SLOT_COUNT }, (_, i) => ({
      value: String(i),
      label: t('hudEditor.useSlot', { n: i + 1 }),
      disabled: !layouts.slots[i],
    })),
  ];
  return (
    <Segmented
      label={t('hudEditor.use')}
      value={layouts.active === null ? 'off' : String(layouts.active)}
      options={options}
      onChange={(v) => onChange(v === 'off' ? null : Number(v))}
    />
  );
}
