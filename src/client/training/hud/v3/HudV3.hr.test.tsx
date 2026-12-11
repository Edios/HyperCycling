import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Player } from '../../../../domain/player';
import type { Segment } from '../../../../domain/segments';
import type { TrainingView } from '../../view';

// The HR target chip reads the rider's settings; here it only needs to say whether it is drawn.
vi.mock('../HrTarget', () => ({
  HrTarget: () => <div data-testid="hr-target">target Z2</div>,
}));

import { HudV3 } from './HudV3';

const segment: Segment = {
  index: 0,
  startSec: 0,
  durationSec: 300,
  kind: 'steady',
  ftpPctStart: 65,
  ftpPctEnd: 65,
  effortStart: 3,
  effortEnd: 3,
  blockId: 'b0',
  rep: 1,
  reps: 1,
  rpm: 90,
};

const view = {
  segment,
  index: 0,
  total: 1,
  effort: 3,
  ftpPct: 65,
  labelKey: 'endurance',
  color: '#35d07f',
  remainingSec: 200,
  durationSec: 300,
  elapsedSec: 100,
  position: 'seated',
  stepIndex: 0,
  stepCount: 1,
  nextStepInSec: null,
  resistanceCommand: null,
  pulse: false,
} as unknown as TrainingView;

const ania: Player = { id: 'a', name: 'Ania', ftp: 200, isMe: true };
const tomek: Player = { id: 't', name: 'Tomek', ftp: 300 };

function renderHud(players: Player[], withPlayers: boolean) {
  return render(
    <HudV3
      layout="classic"
      withPlayers={withPlayers}
      view={view}
      segments={[segment]}
      players={players}
      showsWatts={false}
      rpmIsTarget
      hideRpmTile={false}
      reducedMotion
      glass={false}
      workoutName="Z2"
      controls={<div />}
      coach={<div />}
    />,
  );
}

describe('HR target chip (audit A6)', () => {
  it('shows for one rider', () => {
    renderHud([ania], false);
    expect(screen.getByTestId('hr-target')).toBeInTheDocument();
  });

  it('is not on a screen a group shares, with the riders panel on or off', () => {
    const { unmount } = renderHud([ania, tomek], true);
    expect(screen.queryByTestId('hr-target')).toBeNull();
    unmount();
    renderHud([ania, tomek], false);
    expect(screen.queryByTestId('hr-target')).toBeNull();
  });
});
