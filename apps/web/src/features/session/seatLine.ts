export interface SeatLineInput {
  color?: 'white' | 'black';
  /** It's this seat's turn. */
  active: boolean;
  /** The viewer sits here. */
  you: boolean;
  connected: boolean;
  /** The seat's own name ("Board 1 White"), used when nothing else applies. */
  label: string;
}

/** A seat card's second line: "White · your move", "Black · to move", "Black · away", or the seat label. */
export function seatLine({ color, active, you, connected, label }: SeatLineInput): string {
  const parts: string[] = [];
  if (color) parts.push(color === 'white' ? 'White' : 'Black');
  if (!connected) parts.push('away');
  else if (active) parts.push(you ? 'your move' : 'to move');
  if (parts.length === 0) return label;
  const [first = '', ...rest] = parts;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(' · ');
}
