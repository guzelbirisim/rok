import type { DiscordSDK } from '@discord/embedded-app-sdk';

/** The SDK command the picture share uses (a stand-in in tests). */
export type PictureShareSdk = { commands: Pick<DiscordSDK['commands'], 'openShareMomentDialog'> };

/**
 * Opens Discord's share dialog with a picture, so the player posts it to the chats they pick: no bot
 * needed. Discord takes only its own CDN URLs, so `upload` sends the picture there first, with the
 * player's access token from this launch's sign-in (`discordAccessToken()`).
 */
export async function sharePicture(
  sdk: PictureShareSdk,
  accessToken: string | null,
  upload: (accessToken: string) => Promise<{ mediaUrl: string }>,
): Promise<void> {
  if (!accessToken) throw new Error('Reopen Rok to share pictures.');
  const { mediaUrl } = await upload(accessToken);
  await sdk.commands.openShareMomentDialog({ mediaUrl });
}
