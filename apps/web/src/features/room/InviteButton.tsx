import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import type { RoomRef } from '@rok/shared';
import { LinkIcon, UserPlusIcon } from 'lucide-react';
import { toast } from 'sonner';
import { copyText, useCanCopy } from '@/lib/clipboard';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { Button, type ButtonProps } from '@/ui/button';
import { SelectableText } from '@/ui/kit/SelectableText';
import { inviteLink } from '../play/search';

/** Inside Discord: the Activity's invite dialog. On the website: copies the room's invite link. */
export async function inviteToRoom(room: RoomRef | null): Promise<void> {
  if (isDiscord) {
    const sdk = await loadDiscordSdk();
    await sdk.commands.openInviteDialog();
    return;
  }
  if (room?.kind !== 'web') return;
  if (await copyText(inviteLink(location.origin, room.code))) toast.success(i18n._(msg`Invite link copied!`));
  else toast.error(i18n._(msg`Couldn't copy. Your browser blocked it.`));
}

/** Whether there's anything to invite to from this tab. */
export function canInvite(room: RoomRef | null): boolean {
  return isDiscord || room?.kind === 'web';
}

/** "Invite" for the current room; the link to copy by hand where copying can't work; nothing when there's no way to invite. */
export function InviteButton({
  room,
  label,
  ...button
}: { room: RoomRef | null; label?: string } & Omit<ButtonProps, 'onClick' | 'children'>) {
  const { t } = useLingui();
  const canCopy = useCanCopy();
  if (!canInvite(room)) return null;
  if (!isDiscord && room?.kind === 'web' && !canCopy) return <SelectableText>{inviteLink(location.origin, room.code)}</SelectableText>;
  return (
    <Button variant="secondary" size="sm" onClick={() => void inviteToRoom(room)} {...button}>
      {isDiscord ? <UserPlusIcon /> : <LinkIcon />} {label ?? t`Invite`}
    </Button>
  );
}
