import '@fontsource/bungee/latin-400.css';
import './app/fonts.css';
import './app/theme.css';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Providers } from './app/providers';
import { startTelemetry } from './lib/telemetry';
import { router } from './router';
import { startSession } from './stores/session';

startSession();
startTelemetry(router);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
