import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { HubProvider } from '@/features/hub/HubProvider';
import { RoomProvider } from '@/features/room/RoomProvider';
import { queryClient, TRPCProvider, trpcClient } from '@/lib/trpc';
import { Toaster } from '@/ui/sonner';
import { ServerWatcher } from './shell/ServerStatus';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
          <ServerWatcher />
          <RoomProvider>
            <HubProvider>{children}</HubProvider>
          </RoomProvider>
          <Toaster />
        </TRPCProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
}
