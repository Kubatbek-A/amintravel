import { MantineProvider } from '@mantine/core';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { createI18n } from '../i18n/i18n.js';
import { theme } from '../theme.js';

/** Where the router is now: a test of a link reads it from the page. */
function Location() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

/** One block of the panel with its providers, at an address, without the API. */
export function renderUi(node: ReactNode, path = '/') {
  const user = userEvent.setup();
  const view = render(
    <I18nextProvider i18n={createI18n()}>
      <MantineProvider theme={theme} env="test">
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="*" element={node} />
          </Routes>
          <Location />
        </MemoryRouter>
      </MantineProvider>
    </I18nextProvider>,
  );
  return { ...view, user };
}
