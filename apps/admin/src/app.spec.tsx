import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './app.js';
import { createI18n } from './i18n/i18n.js';

describe('App', () => {
  it('renders the panel in Russian', () => {
    render(<App i18n={createI18n()} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Amin');
  });
});
