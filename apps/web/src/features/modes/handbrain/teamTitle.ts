export interface TeamMember {
  name: string;
  /** The viewer sits in this seat. */
  you: boolean;
}

/** A team card's name line: "mira + lou", the viewer first as "you" ("you + kai"); empty seats are left out. */
export function teamTitle(brain: TeamMember | null, hand: TeamMember | null): string {
  const members = [brain, hand].filter((m): m is TeamMember => m !== null).sort((a, b) => Number(b.you) - Number(a.you));
  if (members.length === 0) return 'Open seats';
  return members.map((m) => (m.you ? 'you' : m.name)).join(' + ');
}
