import type * as DiscordSdkModule from '@discord/embedded-app-sdk';
import type { DiscordSDK } from '@discord/embedded-app-sdk';
import type { ActivityAuthResult, RoomRef } from '@rok/shared';
import { askWithFriends, type FriendsAccess } from './friendsAccess';
import { reloadHere } from './staleChunks';
import { localStore } from './storage';
import { trpcClient } from './trpc';

type DiscordModule = typeof DiscordSdkModule;

/**
 * Launch parameters Discord adds to the Activity URL. They are read straight from the URL (exactly what
 * the SDK's constructor does), so routing and rooms work before the SDK itself has loaded.
 */
const launch = new URLSearchParams(location.search);

/** True when running as a Discord Activity (Discord adds frame_id to the launch URL). */
export const isDiscord = launch.has('frame_id');

const instanceId = launch.get('instance_id');

/** The room for this Activity instance: everyone who opened the Activity in the same channel shares it. */
export const discordRoom: RoomRef | null = isDiscord && instanceId ? { kind: 'discord', instanceId } : null;

/** Launched in a DM or group DM rather than a server's channel: Discord leaves `guild_id` out of the URL there. */
export const isDiscordDm = isDiscord && !launch.get('guild_id');

/**
 * Discord's picture share dialog (`openShareMomentDialog`) exists on desktop and in the browser, not in
 * the phone apps. Discord says which in the launch URL's `platform`.
 */
export const canSharePictures = isDiscord && launch.get('platform') !== 'mobile';

/**
 * In-app path to open on launch. Share links made with
 * `sdk.commands.shareLink({ message, custom_id: '/g/abc' })` launch the Activity with that path.
 */
const customId = launch.get('custom_id');
export const launchPath = isDiscord && customId?.startsWith('/') ? customId : null;

let openLaunchPath: ((path: string) => void) | null = null;

/**
 * Where to go when sign-in says the player pressed a Play now! button in a Discord message. Discord
 * launches the Activity without the button's path, so the server hands it out at sign-in instead.
 */
export function onLaunchPath(open: (path: string) => void): void {
  openLaunchPath = open;
}

let loading: Promise<{ module: DiscordModule; sdk: DiscordSDK }> | null = null;

/** Website visitors never download the SDK: it's a separate chunk, fetched only inside Discord. */
function load(): Promise<{ module: DiscordModule; sdk: DiscordSDK }> {
  if (!isDiscord) return Promise.reject(new Error('Not running inside Discord'));
  loading ??= import('@discord/embedded-app-sdk').then((module) => ({
    module,
    sdk: new module.DiscordSDK(import.meta.env.VITE_DISCORD_CLIENT_ID),
  }));
  return loading;
}

// Inside Discord, start the download and the SDK's handshake right away, alongside the first render.
if (isDiscord) void load().catch((err: unknown) => console.error('Discord SDK failed to load', err));

/** The Embedded App SDK instance (one per page). Only call it when `isDiscord`; it rejects on the website. */
export async function loadDiscordSdk(): Promise<DiscordSDK> {
  return (await load()).sdk;
}

/** The SDK module, for its constants (e.g. `Common.LayoutModeTypeObject`). Same rules as `loadDiscordSdk`. */
export async function loadDiscordModule(): Promise<DiscordModule> {
  return (await load()).module;
}

const SIGN_IN_SCOPES = ['identify', 'rpc.activities.write'] as const;

/** On this device the player chose to share their Discord friends: sign-in asks for them too. */
const SHARE_FRIENDS_KEY = 'rok.discordFriends';
let friends: FriendsAccess = 'unasked';

/** Runs the Activity OAuth handshake and returns a Rok session. Discord shows a dialog only for what the player hasn't allowed yet. */
export async function signInWithDiscordActivity(): Promise<ActivityAuthResult> {
  const sdk = await loadDiscordSdk();
  await sdk.ready();
  performance.mark('rok:sdk-ready');
  const asked = await askWithFriends(
    (withFriends) =>
      sdk.commands.authorize({
        client_id: import.meta.env.VITE_DISCORD_CLIENT_ID,
        response_type: 'code',
        state: '',
        prompt: 'none',
        scope: withFriends ? [...SIGN_IN_SCOPES, 'relationships.read'] : [...SIGN_IN_SCOPES],
      }),
    localStore.get(SHARE_FRIENDS_KEY) === '1',
  );
  // A no stays a no: the next launch doesn't ask by itself.
  if (asked.friends === 'refused') localStore.remove(SHARE_FRIENDS_KEY);
  if (asked.friends !== 'unasked') friends = asked.friends;
  const result = await trpcClient.auth.activity.mutate({ code: asked.answer.code });
  await sdk.commands.authenticate({ access_token: result.accessToken });
  accessToken = result.accessToken;
  if (result.launchPath?.startsWith('/')) openLaunchPath?.(result.launchPath);
  return result;
}

/** What Discord said about the friends list in this launch. */
export const friendsAccess = (): FriendsAccess => friends;

/**
 * Remembers the yes and starts Rok over on this screen, where sign-in asks Discord: once signed in, Discord turns a
 * second `authorize` down ("Already authenticated"). False when this browser can't remember it.
 */
export function askForFriends(): boolean {
  if (!localStore.set(SHARE_FRIENDS_KEY, '1')) return false;
  reloadHere();
  return true;
}

export interface DiscordFriend {
  id: string;
  name: string;
}

/** Discord's relationship type for a friend (others: blocked, pending requests, implicit). */
const FRIEND = 1;

/** The player's Discord friends. Only for the Friends page, and only once `friendsAccess` is 'allowed'. */
export async function readDiscordFriends(): Promise<DiscordFriend[]> {
  const sdk = await loadDiscordSdk();
  const { relationships } = await sdk.commands.getRelationships();
  return relationships.filter((r) => r.type === FRIEND).map(({ user }) => ({ id: user.id, name: user.global_name ?? user.username }));
}

let accessToken: string | null = null;

/** The player's Discord access token from this launch's sign-in, for uploads only they may make (share pictures). */
export function discordAccessToken(): string | null {
  return accessToken;
}
