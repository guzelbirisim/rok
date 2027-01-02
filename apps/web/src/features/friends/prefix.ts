/** FRIEND_PREFIX_CHARS in @rok/shared: hex characters of SHA-256(user id) sent to find friends who play Rok. */
const PREFIX_CHARS = 4;

export async function hashPrefix(userId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId)));
  return [...digest.subarray(0, PREFIX_CHARS / 2)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Friends who play Rok (`players` may hold strangers behind the same prefixes) and the ones who don't yet, by name. */
export function splitFriends<F extends { id: string; name: string }>(
  friends: readonly F[],
  players: readonly string[],
): { playerIds: string[]; others: F[] } {
  const playing = new Set(players);
  return {
    playerIds: friends.filter((f) => playing.has(f.id)).map((f) => f.id),
    others: friends.filter((f) => !playing.has(f.id)).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
