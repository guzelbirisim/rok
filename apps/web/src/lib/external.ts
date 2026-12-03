import { isDiscord, loadDiscordSdk } from './discord';

/** Opens a website outside the app: Discord asks the user first (its iframe blocks plain links); browsers get a new tab. */
export function openExternal(url: string): void {
  if (!isDiscord) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  loadDiscordSdk()
    .then((sdk) => sdk.commands.openExternalLink({ url }))
    .catch((err: unknown) => console.warn("Couldn't open the link through Discord", err));
}
