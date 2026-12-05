import '@fontsource/bungee/latin-400.css';
import './app/fonts.css';
import './app/theme.css';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Providers } from './app/providers';
import { startI18n } from './lib/i18n';
import { startTelemetry } from './lib/telemetry';
import { router } from './router';
import { startSession } from './stores/session';

// Before the session starts: inside Discord, i18n asks for Discord's language once sign-in finishes.
startI18n();
startSession();
startTelemetry(router);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
