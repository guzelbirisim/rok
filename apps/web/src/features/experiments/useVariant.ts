import { EXPERIMENTS, type ExperimentId, type VariantOf } from '@rok/shared';
import { useRoom } from '@/features/room/RoomProvider';

/**
 * This room's variant of an experiment (see `EXPERIMENTS` in @rok/shared): the server draws it per
 * room, so everyone in the same Activity gets the same. Outside a room, and while the experiment is
 * off, it's the control. A player's explicit setting must still win over it at the call site.
 */
export function useVariant<E extends ExperimentId>(id: E): VariantOf<E> {
  const variant = useRoom().snapshot?.experiments.variants[id] as VariantOf<E> | undefined;
  return variant ?? (EXPERIMENTS[id].control as VariantOf<E>);
}
