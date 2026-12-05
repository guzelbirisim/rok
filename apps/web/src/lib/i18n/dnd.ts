import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';

// Screen-reader texts for dragging pieces on the board. react-chessboard bundles dnd-kit without a way to
// pass its `accessibility` prop, so vite.config.ts hands this to its DndContext (`chessboardDndA11y`).
// Draggable and droppable ids are squares ("e2").

interface DragEvent {
  active: { id: string | number };
  over: { id: string | number } | null;
}

/** dnd-kit's `accessibility` prop in the page language; called on every board render, so a language switch applies. */
export function dndAccessibility() {
  return {
    screenReaderInstructions: {
      draggable: i18n._(
        msg`To pick up a piece, press the space bar. Use the arrow keys to move it. Press space again to drop it, or Escape to cancel.`,
      ),
    },
    announcements: {
      onDragStart({ active }: Pick<DragEvent, 'active'>) {
        const square = String(active.id);
        return i18n._(msg`Picked up the piece on ${square}.`);
      },
      onDragOver({ over }: DragEvent) {
        if (!over) return i18n._(msg`Not over a square.`);
        const square = String(over.id);
        return i18n._(msg`Over ${square}.`);
      },
      onDragEnd({ over }: DragEvent) {
        if (!over) return i18n._(msg`Dropped.`);
        const square = String(over.id);
        return i18n._(msg`Dropped on ${square}.`);
      },
      onDragCancel({ active }: Pick<DragEvent, 'active'>) {
        const square = String(active.id);
        return i18n._(msg`Move cancelled. The piece is back on ${square}.`);
      },
    },
  };
}
