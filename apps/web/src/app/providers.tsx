import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { RoomProvider } from '@/features/room/RoomProvider';
import { queryClient, TRPCProvider, trpcClient } from '@/lib/trpc';
import { Toaster } from '@/ui/sonner';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <RoomProvider>{children}</RoomProvider>
        <Toaster />
      </TRPCProvider>
    </QueryClientProvider>
  );
}
