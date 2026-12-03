import { type GameRecord, gamePath, gameTitle, resultText } from '@chessdc/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { ClipboardCopy, Download, Link2, Send, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useRoom } from '@/features/room/RoomProvider';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { openExternal } from '@/lib/external';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/ui/dialog';
import { Illustration } from '@/ui/kit/Illustration';
import { gamePgn, pgnFileName } from './replay';

async function copy(text: string, done: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error("Couldn't copy. Your browser blocked it.");
  }
}

function download(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** Copy link, copy or download PGN; inside Discord also share to a chat and post to this channel. */
export function ShareActions({ game }: { game: GameRecord }) {
  const trpc = useTRPC();
  const info = useQuery(trpc.share.info.queryOptions());
  const publicUrl = info.data?.publicUrl ?? location.origin;
  const link = publicUrl + gamePath(game.id);
  const pgn = () => gamePgn(game, link);

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" onClick={() => void copy(link, 'Link copied!')}>
        <Link2 /> Copy link
      </Button>
      <Button size="sm" variant="secondary" onClick={() => void copy(pgn(), 'PGN copied!')}>
        <ClipboardCopy /> Copy PGN
      </Button>
      <Button size="sm" variant="secondary" onClick={() => download(pgn(), pgnFileName(game))}>
        <Download /> PGN
      </Button>
      {isDiscord && <DiscordShare game={game} />}
      {isDiscord && <PostToChannel game={game} botInviteUrl={info.data?.botInviteUrl ?? null} />}
    </div>
  );
}

function DiscordShare({ game }: { game: GameRecord }) {
  async function share() {
    try {
      const sdk = await loadDiscordSdk();
      const { success } = await sdk.commands.shareLink({
        message: `${gameTitle(game)}: ${resultText(game)}`,
        custom_id: gamePath(game.id),
      });
      if (success) toast.success('Shared!');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <Button size="sm" variant="discord" onClick={() => void share()}>
      <Share2 /> Share
    </Button>
  );
}

function PostToChannel({ game, botInviteUrl }: { game: GameRecord; botInviteUrl: string | null }) {
  const trpc = useTRPC();
  const { ref } = useRoom();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const [botMissing, setBotMissing] = useState(false);
  const post = useMutation(
    trpc.share.postGame.mutationOptions({
      onSuccess: () => toast.success('Posted to the channel!'),
      onError: (err) => {
        if (err instanceof TRPCClientError && err.data?.code === 'PRECONDITION_FAILED') setBotMissing(true);
        else toast.error(errorMessage(err));
      },
    }),
  );
  if (!signedIn || ref?.kind !== 'discord') return null;

  return (
    <>
      <Button size="sm" variant="accent" disabled={post.isPending} onClick={() => post.mutate({ gameId: game.id, room: ref })}>
        <Send /> {post.isPending ? 'Posting…' : 'Post here'}
      </Button>
      <Dialog open={botMissing} onOpenChange={setBotMissing}>
        <DialogContent className="max-w-sm">
          <DialogHeader className="items-center text-center">
            <Illustration name="robot" className="size-20" float />
            <DialogTitle>The bot isn't here yet</DialogTitle>
            <DialogDescription>A server admin can add the chessdc bot so games can be posted. You can still use Share.</DialogDescription>
          </DialogHeader>
          {botInviteUrl && (
            <Button onClick={() => openExternal(botInviteUrl)}>
              <Illustration name="sparkles" className="size-6 drop-shadow-none" /> Add the bot
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
