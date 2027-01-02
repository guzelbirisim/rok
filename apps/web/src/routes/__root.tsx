import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { AppShell } from '@/app/shell/AppShell';
import { NotFound } from '@/app/shell/NotFound';
import { PlayWatcher } from '@/features/play/PlayWatcher';
import type { RouterContext } from '@/router';

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFound,
});

// Lazy: found opponents, achievement toasts and the look sync load after the first screen.
const HubWatcher = lazy(() => import('@/features/hub/HubWatcher'));
const AchievementWatcher = lazy(() => import('@/features/profile/AchievementWatcher'));

function RootLayout() {
  return (
    <>
      <AppShell>
        <Outlet />
      </AppShell>
      <PlayWatcher />
      <Suspense fallback={null}>
        <AchievementWatcher />
        <HubWatcher />
      </Suspense>
    </>
  );
}
