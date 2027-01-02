import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { requestRideNow, resetRideAgainForTests, rideNowRequested } from '../training/ride-again';
import { RideHold } from './RideHold';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  resetRideAgainForTests();
});

it('offers Cancel when the data never loads, but not in a quick start', () => {
  requestRideNow('w1');
  render(
    <MemoryRouter initialEntries={[{ pathname: '/setup/w1', state: { cancelTo: '/home' } }]}>
      <Routes>
        <Route path="/setup/:id" element={<RideHold />} />
        <Route path="/home" element={<div data-testid="home" />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.queryByTestId('ride-hold-cancel')).toBeNull();
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole('status')).toHaveTextContent('Loading');
  fireEvent.click(screen.getByTestId('ride-hold-cancel'));
  expect(screen.getByTestId('home')).toBeInTheDocument();
  // Opening that setup later must not start the ride by itself.
  expect(rideNowRequested('w1')).toBe(false);
});
