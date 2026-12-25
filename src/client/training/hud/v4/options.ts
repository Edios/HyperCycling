/**
 * The one choice about the HUD the owner has not settled yet (REGISTER.md of the redesign). The
 * others (P1-P4, P7-P10) were decided on 25.12.2026.
 */
export interface DuetHudOptions {
  /** P5: a group may ride (and is listed) on a phone; false = a phone is always ridden alone. */
  phoneGroup: boolean;
}

export const DUET_HUD_OPTIONS: Readonly<DuetHudOptions> = {
  phoneGroup: true,
};
