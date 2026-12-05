import type { CosmeticId, EquippedCosmetics } from '@rok/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { track } from '@/lib/telemetry';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';

/**
 * Puts on a piece set or board: shown at once on this device and, signed in, saved to the account so other
 * devices follow. If the server refuses (a locked item), the previous look comes back.
 */
export function useEquip(): (item: CosmeticId, kind: keyof EquippedCosmetics) => void {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const equip = useMutation(
    trpc.cosmetics.equip.mutationOptions({
      onSuccess: (view) => queryClient.setQueryData(trpc.cosmetics.mine.queryKey(), view),
    }),
  );
  return (item, kind) => {
    const { pieceSet, boardTheme, set } = useSettings.getState();
    const before: EquippedCosmetics = { pieces: pieceSet, board: boardTheme };
    const next = { ...before, [kind]: item } as EquippedCosmetics;
    set({ pieceSet: next.pieces, boardTheme: next.board });
    track('cosmetic_equip', { item });
    if (!signedIn) return;
    equip.mutate(next, {
      onError: (err) => {
        useSettings.getState().set({ pieceSet: before.pieces, boardTheme: before.board });
        toast.error(errorMessage(err));
      },
    });
  };
}
