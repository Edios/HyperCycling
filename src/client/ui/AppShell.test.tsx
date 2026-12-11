import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppShell } from './AppShell';
import { activeTab, isFlowScreen, TABS } from './nav-tabs';
import { LAST_TAB_KEY, readLastTab } from '../home/launch';

describe('activeTab', () => {
  it.each([
    ['/', 'home'],
    ['/plan', 'plan'],
    ['/plans', 'plan'],
    ['/plans/abc', 'plan'],
    ['/freestyle', 'free'],
    ['/experiences', 'exp'],
    ['/music', 'music'],
    ['/editor/new', 'editor'],
    ['/editor/demo-mixed', 'editor'],
  ])('%s belongs to %s', (path, tab) => {
    expect(activeTab(path)).toBe(tab);
  });

  it.each(['/settings', '/players', '/setup/x', '/summary', '/how-it-works', '/planner'])(
    '%s lights no tab',
    (path) => {
      expect(activeTab(path)).toBeUndefined();
    },
  );
});

describe('isFlowScreen', () => {
  it('is the ride setup only (audit A9)', () => {
    expect(isFlowScreen('/setup/demo-mixed')).toBe(true);
    for (const path of ['/', '/plan', '/freestyle', '/settings', '/summary', '/setup']) {
      expect(isFlowScreen(path), path).toBe(false);
    }
  });
});

describe('TABS', () => {
  it('lists six tabs in menu order, Start first', () => {
    expect(TABS.map((t) => t.id)).toEqual(['home', 'plan', 'free', 'exp', 'music', 'editor']);
  });

  it('gives each tab its mode colour', () => {
    const color = Object.fromEntries(TABS.map((t) => [t.id, t.color]));
    expect(color).toMatchObject({
      plan: 'var(--plan)',
      free: 'var(--free)',
      exp: 'var(--exp)',
    });
  });
});

function renderShell(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <p>start page</p> },
          { path: '/plan', element: <p>plan page</p> },
          { path: '/freestyle', element: <p>freestyle page</p> },
          { path: '/experiences', element: <p>experience page</p> },
          { path: '/music', element: <p>music page</p> },
          { path: '/editor/:id', element: <p>editor page</p> },
          { path: '/settings', element: <p>settings page</p> },
          { path: '/setup/:id', element: <p>setup page</p> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('AppShell', () => {
  it('shows the top bar, the six tabs and the screen', () => {
    renderShell('/plan');
    const nav = screen.getByRole('navigation', { name: 'Main sections' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'Start',
      'Plan',
      'Freestyle',
      'Experience',
      'Music',
      'Editor',
    ]);
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/',
      '/plan',
      '/freestyle',
      '/experiences',
      '/music',
      '/editor/new',
    ]);
    expect(screen.getByTestId('app-bar')).toBeInTheDocument();
    expect(screen.getByText('plan page')).toBeInTheDocument();
  });

  it('marks only the current tab', () => {
    renderShell('/experiences');
    const nav = screen.getByTestId('app-tabs');
    const current = within(nav)
      .getAllByRole('link')
      .filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Experience');
  });

  it('switches tabs and goes back through history', async () => {
    const router = renderShell('/');
    fireEvent.click(screen.getByTestId('nav-freestyle'));
    expect(await screen.findByText('freestyle page')).toBeInTheDocument();
    expect(screen.getByTestId('nav-freestyle')).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByTestId('nav-music'));
    expect(await screen.findByText('music page')).toBeInTheDocument();
    await router.navigate(-1);
    expect(await screen.findByText('freestyle page')).toBeInTheDocument();
    await router.navigate(-1);
    expect(await screen.findByText('start page')).toBeInTheDocument();
    expect(screen.getByTestId('nav-home')).toHaveAttribute('aria-current', 'page');
  });

  it('a step of a flow gets a back arrow and marks the frame (audit A9)', async () => {
    const router = renderShell('/freestyle');
    expect(screen.queryByTestId('app-back')).toBeNull();
    await router.navigate('/setup/demo-mixed');
    expect(await screen.findByText('setup page')).toBeInTheDocument();
    expect(screen.getByTestId('app-frame')).toHaveAttribute('data-flow', 'true');
    fireEvent.click(screen.getByTestId('app-back'));
    expect(await screen.findByText('freestyle page')).toBeInTheDocument();
    expect(screen.getByTestId('app-frame')).not.toHaveAttribute('data-flow');
  });

  it('back from a setup opened by a link goes to the ride list', async () => {
    renderShell('/setup/demo-mixed');
    fireEvent.click(screen.getByTestId('app-back'));
    expect(await screen.findByText('freestyle page')).toBeInTheDocument();
  });

  it('lights no tab on a screen outside the tabs', () => {
    renderShell('/settings');
    expect(
      within(screen.getByTestId('app-tabs'))
        .getAllByRole('link')
        .some((l) => l.hasAttribute('aria-current')),
    ).toBe(false);
  });

  it('remembers the last main tab for the launch rule; the logo leads to Start', async () => {
    localStorage.removeItem(LAST_TAB_KEY);
    renderShell('/settings');
    expect(readLastTab(localStorage)).toBeUndefined();
    fireEvent.click(screen.getByTestId('nav-freestyle'));
    expect(await screen.findByText('freestyle page')).toBeInTheDocument();
    expect(readLastTab(localStorage)?.path).toBe('/freestyle');
    expect(screen.getByTestId('app-logo')).toHaveAttribute('href', '/');
    fireEvent.click(screen.getByTestId('app-logo'));
    expect(await screen.findByText('start page')).toBeInTheDocument();
    expect(readLastTab(localStorage)?.path).toBe('/');
  });
});
