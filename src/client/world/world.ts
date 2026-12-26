import type { ThemeId } from '../../domain/experience';
import type { EffortTable } from '../../domain/effort';
import type { Segment } from '../../domain/segments';
import type { MusicClock } from '../../domain/music-clock';
import type { FxChapter } from '../../domain/scene-kit';
import type { RoadLayers } from '../../domain/living-road';
import type { EngineState } from '../../domain/session-engine';
import type { DirectorPlan } from '../../domain/director';
import type { DirectorFrame } from './director-player';

/** `cinema` (Cinematic) is above `high`; only the worlds in CINEMA_WORLDS draw it. */
export type WorldQuality = 'cinema' | 'high' | 'low';

/** Read-only view of the tunnel centre line. All values are in world units along the path. */
export interface PathModel {
  curveX(z: number): number;
  curveY(z: number): number;
  /** Change of curveX over one unit of z, centred on z. */
  slopeX(z: number): number;
  /** Change of curveY over one unit of z, centred on z. */
  slopeY(z: number): number;
}

/** Visual theme of an Experience: which look shows from which workout second. */
export interface WorldTheme {
  id: ThemeId;
  /** Chapters with their Scene Kit moments and transitions (stripped when the flag is off). */
  chapters: readonly (FxChapter & { look: string })[];
}

/** What the canvas reads from the session every animation frame. */
export interface FrameInput {
  segments: readonly Segment[];
  state: EngineState;
  table: EffortTable;
  /** Set during an Experience; only the Scenes world uses it. Keep the same object between frames. */
  theme?: WorldTheme | undefined;
  /**
   * The music clock of the song playing (beat, bar, part from its cue sheet); set only while a song
   * with a sheet plays and the `musicClock` flag is on. Absent = the world runs on its own clock.
   */
  music?: MusicClock | undefined;
  /** SK0 living road layers (sceneKit flag, or the /dev preview); absent = the road as before. */
  road?: RoadLayers | undefined;
  /** SK4 PostFX layers (sceneKit flag, or the /dev preview); absent = the picture as before. */
  postFx?: PostFxLayers | undefined;
  /**
   * The director script of the Experience, laid out on this ride (preview only). The Desert
   * and Scenes worlds follow it. Absent = the ride as before.
   */
  director?: DirectorPlan | undefined;
}

/** Everything a world needs for one frame. Targets are smoothed by the world itself. */
export interface WorldFrame {
  /** Seconds since the previous frame, clamped to 0.1. */
  dtSec: number;
  speedTarget: number;
  /** Zone color of the current effort (streaks). */
  effortColor: string;
  /** Zone color of the block that will be active when the camera reaches `depth`. */
  colorAtDepth(depth: number): string;
  /** Seconds until the next block starts; null in the last block (or with no workout). */
  nextBlockInSec: number | null;
  /** Current effort mapped to 0..1 (effort / 10). */
  effortGlow: number;
  slopeTarget: number;
  fovTarget: number;
  path: PathModel;
  /** Workout time in seconds (scene schedules are keyed to it). */
  workoutSec: number;
  /** The workout's segments (same array every frame while the workout is unchanged). */
  segments: readonly Segment[];
  /** The Experience theme (same object while it is unchanged), if any. */
  theme?: WorldTheme | undefined;
  /** The music clock (see FrameInput.music); absent = no song with a sheet, or the flag is off. */
  music?: MusicClock | undefined;
  /** SK0 living road layers (see FrameInput.road). */
  road?: RoadLayers | undefined;
  /** SK4 PostFX layers (see FrameInput.postFx). */
  postFx?: PostFxLayers | undefined;
  /** What the director script asks for now (see FrameInput.director). */
  director?: DirectorFrame | undefined;
}

/**
 * Screen effects of Scene Kit SK4, WebGL only. `bloom`: a glow around the bright parts, strength
 * per look (Standard quality only: it costs extra passes). `rays`: light shafts from the sun,
 * strength per look. `vignette`: the screen edges close in with the effort (a tunnel at a sprint).
 * A WebGPU version waits for that phase.
 */
export interface PostFxLayers {
  bloom: boolean;
  rays: boolean;
  vignette: boolean;
}

export const ALL_POSTFX: Readonly<PostFxLayers> = { bloom: true, rays: true, vignette: true };

export interface WorldRenderer {
  init(canvas: HTMLCanvasElement, quality: WorldQuality): void;
  update(frame: WorldFrame): void;
  resize(width: number, height: number): void;
  /** Continuous resolution scale 0.5..1 set by the quality controller (optional: worlds without it ignore it). */
  setRenderScale?(scale: number): void;
  /** Builds the shaders without blocking the page (optional; the cinema benchmark waits for it). */
  prepare?(): Promise<void>;
  /** Horizontal view offset as a fraction of the width (Column HUD without players: 0.11). */
  setViewOffsetX(fraction: number): void;
  /** Current (smoothed) speed in units per second. */
  readonly speed: number;
  /** Distance travelled along the path. */
  readonly distance: number;
  dispose(): void;
}
