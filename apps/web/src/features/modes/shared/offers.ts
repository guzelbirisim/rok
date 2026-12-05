/** An answer to a draw offer, in the shape every 1v1 mode's `draw` command takes (Classic, Chaos, Hand and brain). */
interface DrawAnswer {
  type: 'draw';
  action: 'accept' | 'decline';
  offerId?: number;
}

/** The other side's draw offer as a `ModeOffer`: Yes accepts and No declines that very offer (`offerId`). */
export function drawOffer(
  offerId: number | null,
  text: string,
): { key: string; kind: 'draw'; text: string; accept: DrawAnswer; decline: DrawAnswer } {
  const id = offerId ?? undefined;
  return {
    key: `draw-${offerId}`,
    kind: 'draw',
    text,
    accept: { type: 'draw', action: 'accept', offerId: id },
    decline: { type: 'draw', action: 'decline', offerId: id },
  };
}
