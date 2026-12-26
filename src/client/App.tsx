import { lazy, Suspense } from 'react';
import { createHashRouter, Outlet, RouterProvider, type RouteObject } from 'react-router-dom';
import { Intro } from './brand/Intro';
import { GlobalDiagnostics } from './diagnostics/GlobalDiagnostics';
import { CrashScreen } from './crash/CrashScreen';
import { EditorScreen } from './editor/EditorScreen';
import { ExperiencePicker } from './experience/ExperiencePicker';
import { ExperienceStage } from './experience/ExperienceStage';
import { RideCurtain } from './experience/RideCurtain';
import { HowItWorks } from './guide/HowItWorks';
import { WhatsNew } from './guide/WhatsNew';
import { Home } from './home/Home';
import { NoticePage } from './screens/NoticePage';
import { SettingsEffects } from './settings/SettingsEffects';
import { SettingsScreen } from './settings/SettingsScreen';
import { PlayersScreen } from './players/PlayersScreen';
import { UpdateNotice } from './pwa/UpdateNotice';
import { KnobPrompt } from './settings/KnobPrompt';
import { ResumePrompt } from './setup/ResumePrompt';
import { SetupScreen } from './setup/SetupScreen';
import { SoundtrackWizard } from './soundtrack/SoundtrackWizard';
import { SummaryScreen } from './summary/SummaryScreen';
import { UnsavedRides } from './summary/UnsavedRides';
import { PlanDetail } from './plans/PlanDetail';
import { PlanGallery } from './plans/PlanGallery';
import { PlanWizard } from './plans/PlanWizard';
import { FreestyleTab } from './select/FreestyleTab';
import { PlanTab } from './select/PlanTab';
import { ProfileScreen } from './profile/ProfileScreen';
import { SelectShell } from './select/SelectShell';
import { MusicPage } from './music/MusicPage';
import { AppShell } from './ui/AppShell';
import { TrainingScreen } from './training/TrainingScreen';
import { HUD_LAYOUT_EDITOR } from './training/hud/editor/flag';
import { TestModeBadge } from './testmode/TestModeBadge';
import { isTestMode } from './testmode/test-mode';

/** The HUD layout editor (and its grid library) loads only when it is opened (R15). */
const HudLayoutEditor = lazy(() =>
  import('./training/hud/editor/HudLayoutEditor').then((m) => ({ default: m.HudLayoutEditor })),
);

/** The test mode Scenarios page (T1) loads only on a device that has test mode on. */
const ScenariosPage = lazy(() =>
  import('./testmode/ScenariosPage').then((m) => ({ default: m.ScenariosPage })),
);

/** Developer previews (/dev, /dev/world, /dev/cue): on every build, by address only, loaded when opened. */
const DevIndex = lazy(() => import('./screens/DevIndex').then((m) => ({ default: m.DevIndex })));
const DevWorld = lazy(() => import('./screens/DevWorld').then((m) => ({ default: m.DevWorld })));
const DevHud = lazy(() => import('./screens/DevHud').then((m) => ({ default: m.DevHud })));
const CueStudio = lazy(() => import('./screens/CueStudio').then((m) => ({ default: m.CueStudio })));

/** The demo list is for development and e2e only: dev builds, or any build opened with ?dev. */
const DEV_ROUTE =
  import.meta.env.DEV ||
  (typeof location !== 'undefined' && new URLSearchParams(location.search).has('dev'));

function Root() {
  return (
    <>
      <SettingsEffects />
      <Intro />
      <ResumePrompt />
      <KnobPrompt />
      <Outlet />
      <RideCurtain />
      <GlobalDiagnostics />
      <UpdateNotice />
      <UnsavedRides />
      <TestModeBadge />
    </>
  );
}

const planPage = (
  <SelectShell>
    <PlanTab />
  </SelectShell>
);

const homePage = (
  <SelectShell>
    <Home />
  </SelectShell>
);

function routes(): RouteObject[] {
  return [
    {
      element: <Root />,
      // Two levels: a broken screen keeps Root (diagnostics, update notice); a broken Root does not.
      errorElement: <CrashScreen />,
      children: [{ errorElement: <CrashScreen />, children: screens() }],
    },
  ];
}

function screens(): RouteObject[] {
  return [
    {
      // Every screen with the top bar and the six tabs. The ride and the wizards stay outside.
      element: <AppShell />,
      children: [
        { path: '/', element: homePage },
        { path: '/plan', element: planPage },
        {
          path: '/freestyle',
          element: (
            <SelectShell>
              <FreestyleTab />
            </SelectShell>
          ),
        },
        {
          path: '/experiences',
          element: (
            <SelectShell>
              <ExperiencePicker />
            </SelectShell>
          ),
        },
        { path: '/music', element: <MusicPage /> },
        { path: '/setup/:workoutId', element: <SetupScreen /> },
        { path: '/summary', element: <SummaryScreen /> },
        { path: '/players', element: <PlayersScreen /> },
        {
          path: '/plans',
          element: (
            <SelectShell>
              <PlanGallery />
            </SelectShell>
          ),
        },
        {
          path: '/plans/:planId',
          element: (
            <SelectShell>
              <PlanDetail />
            </SelectShell>
          ),
        },
        { path: '/editor/:workoutId', element: <EditorScreen /> },
        { path: '/settings', element: <SettingsScreen /> },
        { path: '/profile', element: <ProfileScreen /> },
        { path: '/how-it-works', element: <HowItWorks /> },
        { path: '/whats-new', element: <WhatsNew /> },
        ...(isTestMode()
          ? [
              {
                path: '/test',
                element: (
                  <Suspense fallback={null}>
                    <ScenariosPage />
                  </Suspense>
                ),
              },
            ]
          : []),
        {
          path: '*',
          element: <NoticePage titleKey="notice.notFoundTitle" bodyKey="notice.notFoundBody" />,
        },
      ],
    },
    // The way into an Experience: full screen, like the ride it leads to.
    { path: '/experiences/:id', element: <ExperienceStage /> },
    { path: '/soundtrack/:workoutId', element: <SoundtrackWizard /> },
    {
      path: '/dev/world',
      element: (
        <Suspense fallback={null}>
          <DevWorld />
        </Suspense>
      ),
    },
    { path: '/train', element: <TrainingScreen /> },
    // Own HUD layouts (R15) are off for now (review v3): no editor route.
    ...(HUD_LAYOUT_EDITOR
      ? [
          {
            path: '/hud-editor',
            element: (
              <Suspense fallback={null}>
                <HudLayoutEditor />
              </Suspense>
            ),
          },
        ]
      : []),
    { path: '/plans/wizard', element: <PlanWizard /> },
    // The previews on every build; the demo ride list under them only with DEV_ROUTE.
    {
      path: '/dev',
      element: (
        <Suspense fallback={null}>
          <DevIndex withRides={DEV_ROUTE} />
        </Suspense>
      ),
    },
    // The new ride HUD on sample data (flag `tabliczka` not needed).
    {
      path: '/dev/hud',
      element: (
        <Suspense fallback={null}>
          <DevHud />
        </Suspense>
      ),
    },
    // Cue Studio: makes cue sheets by ear (taps only, no audio analysis), by address only.
    {
      path: '/dev/cue',
      element: (
        <Suspense fallback={null}>
          <CueStudio />
        </Suspense>
      ),
    },
  ];
}

// A data router (not <HashRouter>) is required for useBlocker, which guards unsaved editor changes.
// Created once, on first render: not at import time, because the Spotify login redirect lands
// without a hash and main.tsx restores the route (history.replaceState) before the first render.
// A singleton, since a router created during render would be duplicated by StrictMode.
let router: ReturnType<typeof createHashRouter> | undefined;

export function App() {
  router ??= createHashRouter(routes());
  return <RouterProvider router={router} />;
}
