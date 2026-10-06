// Must stay the first import: see the module.
import './zod-setup.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app.js';
import { createQueryClient } from './auth/session.js';
import { createI18n } from './i18n/i18n.js';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App i18n={createI18n()} queryClient={createQueryClient()} />
    </BrowserRouter>
  </StrictMode>,
);
