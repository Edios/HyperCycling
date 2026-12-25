/**
 * Choices the owner has not settled yet (REGISTER.md of the redesign, P1-P10), each on the
 * approved mock-up's default. To try the other version, change the value here: nothing else in
 * the HUD has to change. P2, P3 and P7 belong to layouts that are still drawn by HUD v3.
 */
export interface DuetHudOptions {
  /** P1: the dials' names above them, or inside, under the number. */
  dialNames: 'above' | 'inside';
  /** P4: with a cadence reading, the dial shows the target zone itself, or a bar under it does. */
  cadenceTarget: 'dial' | 'bar';
  /** P5: a group may ride (and is listed) on a phone; false = a phone is always ridden alone. */
  phoneGroup: boolean;
}

export const DUET_HUD_OPTIONS: Readonly<DuetHudOptions> = {
  dialNames: 'above',
  cadenceTarget: 'dial',
  phoneGroup: true,
};
