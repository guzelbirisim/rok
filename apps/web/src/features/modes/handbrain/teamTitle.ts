export interface TeamMember {
  name: string;
  /** The viewer sits in this seat. */
  you: boolean;
}

/** The translated words a title needs: the viewer ("you") and a team with nobody seated. */
export interface TeamTitleWords {
  you: string;
  empty: string;
}

/** A team card's name line: "mira + lou", the viewer first as "you" ("you + kai"); empty seats are left out. */
export function teamTitle(brain: TeamMember | null, hand: TeamMember | null, words: TeamTitleWords): string {
  const members = [brain, hand].filter((m): m is TeamMember => m !== null).sort((a, b) => Number(b.you) - Number(a.you));
  if (members.length === 0) return words.empty;
  return members.map((m) => (m.you ? words.you : m.name)).join(' + ');
}
