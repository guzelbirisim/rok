import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { AppShell } from '@/app/shell/AppShell';
import { NotFound } from '@/app/shell/NotFound';
import { PlayWatcher } from '@/features/play/PlayWatcher';
import type { RouterContext } from '@/router';

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFound,
});

function RootLayout() {
  return (
    <>
      <AppShell>
        <Outlet />
      </AppShell>
      <PlayWatcher />
    </>
  );
}
