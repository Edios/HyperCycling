import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { App } from './App';

it('renders the app shell', () => {
  render(<App />);
  expect(screen.getByTestId('app-frame')).toBeInTheDocument();
  expect(screen.getByTestId('app-tabs')).toBeInTheDocument();
  expect(screen.getByTestId('app-shell')).toBeInTheDocument();
});
