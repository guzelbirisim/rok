import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { type GameRecord, gamePath } from '@rok/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ClipboardCopy, Download, Image, Link2, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { copyText, useCanCopy } from '@/lib/clipboard';
import { canSharePictures, discordAccessToken, isDiscord, loadDiscordSdk } from '@/lib/discord';
import { sharePicture } from '@/lib/sharePicture';
import { errorMessage, useTRPC } from '@/lib/trpc';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/button';
import { InfoHint } from '@/ui/kit';
import { SelectableText } from '@/ui/kit/SelectableText';
import { Tip } from '@/ui/tooltip';
import { gameTitleLine, resultLine } from './gameText';
import { gamePgn, pgnFileName } from './replay';

async function copy(text: string, done: string): Promise<void> {
  if (await copyText(text)) toast.success(done);
  else toast.error(i18n._(msg`Couldn't copy. Your browser blocked it.`));
}

function download(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Copy link, copy or download PGN; inside Discord also share the game, or a picture of the board, to a chat.
 * `chess={false}` for modes' own replays: PGN and board pictures only cover plain chess games.
 */
export function ShareActions({ game, chess = true }: { game: GameRecord; chess?: boolean }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const info = useQuery(trpc.share.info.queryOptions());
  const publicUrl = info.data?.publicUrl ?? location.origin;
  const link = publicUrl + gamePath(game.id);
  const pgn = () => gamePgn(game, link);
  const canCopy = useCanCopy();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canCopy ? (
        <Tip label={t`Copy a link anyone can open to watch this game`}>
          <Button size="sm" variant="secondary" onClick={() => void copy(link, t`Link copied!`)}>
            <Link2 /> <Trans>Copy link</Trans>
          </Button>
        </Tip>
      ) : (
        <SelectableText>{link}</SelectableText>
      )}
      {chess && canCopy && (
        <Tip label={t`Copy the moves as text other chess apps can read`}>
          <Button size="sm" variant="secondary" onClick={() => void copy(pgn(), t`PGN copied!`)}>
            <ClipboardCopy /> <Trans>Copy PGN</Trans>
          </Button>
        </Tip>
      )}
      {chess && (
        <Tip label={t`Save the moves as a .pgn file`}>
          <Button size="sm" variant="secondary" onClick={() => download(pgn(), pgnFileName(game))}>
            <Download /> PGN
          </Button>
        </Tip>
      )}
      {isDiscord && <DiscordShare game={game} />}
      {canSharePictures && chess && <SharePicture game={game} />}
      <InfoHint title={t`Sharing`}>
        <ul className="flex flex-col gap-1.5">
          <li>
            <Trans>
              <b>Copy link</b>: anyone with the link can watch this game.
            </Trans>
          </li>
          {chess && (
            <li>
              <Trans>
                <b>PGN</b> is the usual way to write down a chess game. Paste or open it in apps like chess.com or lichess to study it
                there.
              </Trans>
            </li>
          )}
          {isDiscord && (
            <>
              <li>
                <Trans>
                  <b>Share</b> sends the game to a Discord chat.
                </Trans>
              </li>
              {canSharePictures && chess && (
                <li>
                  <Trans>
                    <b>Picture</b> posts a picture of the board to the Discord chats you pick.
                  </Trans>
                </li>
              )}
            </>
          )}
        </ul>
      </InfoHint>
    </div>
  );
}

function DiscordShare({ game }: { game: GameRecord }) {
  const { t, i18n: lang } = useLingui();
  async function share() {
    try {
      const sdk = await loadDiscordSdk();
      const { success } = await sdk.commands.shareLink({
        message: `${gameTitleLine(lang, game)}: ${resultLine(lang, game)}`,
        custom_id: gamePath(game.id),
      });
      if (success) toast.success(t`Shared!`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <Tip label={t`Send this game to a Discord chat`}>
      <Button size="sm" variant="discord" onClick={() => void share()}>
        <Share2 /> <Trans>Share</Trans>
      </Button>
    </Tip>
  );
}

function SharePicture({ game }: { game: GameRecord }) {
  const { t } = useLingui();
  const trpc = useTRPC();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const moment = useMutation(trpc.share.gameMoment.mutationOptions());
  if (!signedIn) return null;

  async function share() {
    try {
      await sharePicture(await loadDiscordSdk(), discordAccessToken(), (accessToken) =>
        moment.mutateAsync({ gameId: game.id, accessToken }),
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  return (
    <Tip label={t`Post a picture of the board to a Discord chat`}>
      <Button size="sm" variant="accent" disabled={moment.isPending} onClick={() => void share()}>
        <Image /> <Trans>Picture</Trans>
      </Button>
    </Tip>
  );
}
