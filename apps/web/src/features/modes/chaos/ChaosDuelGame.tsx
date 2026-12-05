import { Trans, useLingui } from '@lingui/react/macro';
import type { ArmyId, PieceKind } from '@rok/rules/chaos';
import type { ChaosDuelView } from '@rok/shared';
import { EqualIcon, FlagIcon, HandshakeIcon, XIcon } from 'lucide-react';
import { ChaosBoard } from '@/boards/ChaosBoard';
import { GameFrame } from '@/boards/GameFrame';
import { MoveList } from '@/boards/MoveList';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { Button } from '@/ui/button';
import { Chip } from '@/ui/kit/Chip';
import { ConfirmButton } from '@/ui/kit/ConfirmButton';
import { Panel } from '@/ui/kit/Panel';
import { useFirstTime } from '@/ui/kit/useFirstTime';
import { Tip } from '@/ui/tooltip';
import { ChaosPocket } from '../../chaos/ChaosPocket';
import { ChaosRulesButton } from '../../chaos/ChaosRulesButton';
import { ChaosViewBoard, DraftCompact } from '../../chaos/CompactParts';
import { DraftPoolPanel, useDraftScreen } from '../../chaos/DraftScreen';
import { DropCoach } from '../../chaos/DropCoach';
import { ARMY_NAMES, mutatorsLabel } from '../../chaos/labels';
import { MutatorChips } from '../../chaos/MutatorChips';
import { landedPocket, pocketSize } from '../../chaos/pocketFlights';
import { draftSeatLine } from '../../chaos/seats';
import { useChaosPlay } from '../../chaos/useChaosPlay';
import { usePocketFlights } from '../../chaos/usePocketFlights';
import { CenterEndBadge } from '../../session/FinalMarks';
import { FlagOverlay } from '../../session/FlagOverlay';
import { MoveStrip } from '../../session/MoveStrip';
import { CompactResult } from '../../session/ResultPanel';
import { ACTION_BUTTON, ActionRow, OfferBar, PAUSED_LABEL, RESIGN_BUTTON } from '../shared/GameActions';
import type { CompactViewProps, GameViewProps } from '../types';

const other = (army: ArmyId): ArmyId => (army === 'white' ? 'black' : 'white');

/** White at the bottom for spectators, your own army for players. */
const sidesOf = (game: ChaosDuelView) => {
  const bottom: ArmyId = game.you ?? 'white';
  return { bottom, top: other(bottom) };
};

/** Duel: the draft first (when it's on), then the board. */
export function ChaosDuelGame(props: GameViewProps<'chaos'>) {
  return props.game.phase === 'draft' && props.game.draft ? <DuelDraft {...props} /> : <DuelPlay {...props} />;
}

function DuelDraft({ session, game, send, Seat, wide, frame }: GameViewProps<'chaos'>) {
  const { t } = useLingui();
  const { bottom, top } = sidesOf(game);
  const draft = useDraftScreen(game, send, bottom);
  const abort = game.canAbort && game.you && session.status === 'active' && (
    <Button variant="secondary" size="sm" onClick={() => void send({ type: 'abort' })}>
      <XIcon /> <Trans>Abort</Trans>
    </Button>
  );
  const chips = <MutatorChips mutators={game.config} rolled={game.rolled} />;
  if (wide) {
    return frame({
      board: draft.board,
      top: draft.status,
      left: (
        <>
          {chips}
          <Seat seatId={top} size="lg" subtitle={t(draftSeatLine(game, top))} />
          <Seat seatId={bottom} size="lg" subtitle={t(draftSeatLine(game, bottom))} />
        </>
      ),
      side: (
        <div className="flex flex-1 flex-col justify-center gap-3">
          <DraftPoolPanel pool={draft.pool} actions={draft.actions} />
          {abort}
        </div>
      ),
    });
  }
  return frame({
    board: draft.board,
    top: (
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          {chips}
          {abort}
        </div>
        {draft.status}
      </div>
    ),
    bottom: draft.pool,
    controls: draft.actions,
  });
}

function DuelPlay({ session, game, send, Seat, wide, frame }: GameViewProps<'chaos'>) {
  const { t } = useLingui();
  const { bottom, top } = sidesOf(game);
  const play = useChaosPlay(game, send);
  const board = game.board;
  const playing = game.you !== null && session.status === 'active';
  const paused = session.flagPending !== null;
  const crazyhouse = game.config.variant === 'crazyhouse';
  const threeCheck = game.config.variant === 'threeCheck';
  const armyOf = (army: ArmyId) => board?.armies.find((a) => a.id === army);
  const subtitle = (army: ArmyId) => {
    if (!threeCheck) return undefined;
    const checks = armyOf(army)?.checks ?? 0;
    const side = t(ARMY_NAMES[army]);
    return t`${side} · ${checks} of 3 checks`;
  };

  const flights = usePocketFlights(game);
  const coach = useFirstTime('chaos:drops');
  const mine = game.you;
  const myPocket = mine ? armyOf(mine)?.pocket : null;
  const coaching =
    coach.first && crazyhouse && playing && !!mine && !!myPocket && pocketSize(landedPocket(myPocket, mine, flights.flying)) > 0;
  // Pockets add two rows; on short phones the seats slim down and the move strip goes so the board stays playable.
  const short = useMediaQuery('(max-height: 700px)');
  const tight = crazyhouse && !wide && short;
  const pick = (kind: PieceKind | null) => {
    if (kind && coaching) coach.done();
    play.setDropKind(kind);
  };

  const pocketRow = (army: ArmyId) => {
    const pocket = armyOf(army)?.pocket;
    if (!crazyhouse) return null;
    if (!pocket)
      return (
        <span className="arcade-label text-xs text-muted-foreground">
          <Trans>Pocket hidden by fog</Trans>
        </span>
      );
    const yours = army === mine;
    const active = yours && playing && !paused;
    const row = (
      <ChaosPocket
        pocket={pocket}
        owner={army}
        flying={flights.flying}
        drops={active ? play.drops : undefined}
        picked={active ? play.dropKind : null}
        onPick={pick}
        onDrop={play.dropMove}
        pulse={active && board?.turn === mine}
        size={mine === null ? 'md' : yours ? (tight ? 'md' : 'lg') : 'sm'}
      />
    );
    return yours ? (
      <div className="relative">
        {coaching && <DropCoach owner={army} onDone={coach.done} />}
        {row}
      </div>
    ) : (
      row
    );
  };

  const boardView = (
    <ChaosBoard
      geometry={play.geometry}
      cells={play.cells}
      bottom={bottom}
      moves={play.moves}
      onMove={playing && !paused ? play.onMove : undefined}
      premove={playing && !paused ? play.premove : undefined}
      lastMove={play.lastMove}
      checks={play.checks}
      hill={play.hill}
      drop={
        play.dropKind && game.you
          ? {
              kind: play.dropKind,
              owner: game.you,
              squares: play.drops.get(play.dropKind) ?? [],
              onDrop: (square) => play.dropMove(play.dropKind!, square),
              onCancel: () => play.setDropKind(null),
            }
          : null
      }
      overlay={
        <>
          <FlagOverlay />
          <CenterEndBadge result={session.result} />
          {flights.layer}
        </>
      }
      reserve={0}
      className="w-full"
    />
  );

  const sans = game.moves.map((m) => m.san);
  const chips = (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <MutatorChips mutators={game.config} rolled={game.rolled} />
      {wide && board?.fogged && (
        <Chip>
          <Trans>Fog: you see what your pieces reach</Trans>
        </Chip>
      )}
    </div>
  );

  const theirOffer = playing && !paused && game.drawOffer !== null && game.drawOffer !== game.you;
  const controls =
    playing &&
    (theirOffer ? (
      <OfferBar
        icon={<HandshakeIcon className="text-star" aria-hidden />}
        actions={
          <>
            <Button size="sm" onClick={() => void send({ type: 'draw', action: 'accept', offerId: game.drawOfferId ?? undefined })}>
              <Trans>Yes</Trans>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void send({ type: 'draw', action: 'decline', offerId: game.drawOfferId ?? undefined })}
            >
              <Trans>No</Trans>
            </Button>
          </>
        }
      >
        <Trans>Accept a draw?</Trans>
      </OfferBar>
    ) : (
      <ActionRow>
        {game.canAbort && (
          <Tip label={t`Cancel the game before it gets going. Nobody wins or loses.`}>
            <Button variant="secondary" className={ACTION_BUTTON} onClick={() => void send({ type: 'abort' })}>
              <XIcon /> <Trans>Abort</Trans>
            </Button>
          </Tip>
        )}
        <Tip
          label={
            paused
              ? t(PAUSED_LABEL)
              : game.drawOffer === game.you
                ? t`Waiting for their answer`
                : t`Offer a draw: if they agree, nobody wins`
          }
        >
          <Button
            variant="secondary"
            className={ACTION_BUTTON}
            disabled={paused || game.drawOffer === game.you}
            onClick={() => void send({ type: 'draw', action: 'offer' })}
          >
            <EqualIcon /> {game.drawOffer === game.you ? t`Offered` : t({ message: 'Draw', context: 'offer' })}
          </Button>
        </Tip>
        <Tip label={paused ? t(PAUSED_LABEL) : t`Give up this game. Your opponent wins.`}>
          <ConfirmButton
            variant="secondary"
            className={RESIGN_BUTTON}
            disabled={paused}
            title={t`Resign?`}
            description={t`Your opponent wins this one.`}
            illustration="raisedHand"
            confirmLabel={t`Resign`}
            onConfirm={() => void send({ type: 'resign' })}
          >
            <FlagIcon /> <Trans>Resign</Trans>
          </ConfirmButton>
        </Tip>
      </ActionRow>
    ));

  if (wide) {
    return frame({
      board: boardView,
      top: pocketRow(top),
      bottom: pocketRow(bottom),
      left: (
        <>
          {chips}
          <ChaosRulesButton mutators={game.config} />
          <Seat seatId={top} size="lg" subtitle={subtitle(top)} />
          <Seat seatId={bottom} size="lg" subtitle={subtitle(bottom)} />
        </>
      ),
      side: (
        <Panel className="flex min-h-0 flex-1 flex-col gap-1 p-2.5">
          <span className="arcade-label px-1.5 pt-1 text-sm text-accent">
            <Trans>Moves</Trans>
          </span>
          <MoveList sans={sans} current={sans.length - 1} className="min-h-0 flex-1" />
        </Panel>
      ),
      controls,
    });
  }
  return frame({
    board: boardView,
    top: (
      <div className="flex flex-col gap-2">
        {/* The other side's pocket shares the rules row, so the board keeps its size on phones. */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          {chips}
          {pocketRow(top)}
        </div>
        <Seat seatId={top} size={tight ? 'sm' : 'md'} subtitle={subtitle(top)} />
      </div>
    ),
    bottom: (
      <div className="flex flex-col gap-2">
        {pocketRow(bottom)}
        <Seat seatId={bottom} size={tight ? 'sm' : 'md'} subtitle={subtitle(bottom)} />
        {!tight && <MoveStrip sans={sans} current={sans.length - 1} />}
      </div>
    ),
    controls,
  });
}

/** PiP: the board beside the two seats; the draft shows its countdown instead. */
export function ChaosDuelCompact({ session, game, Seat }: CompactViewProps<'chaos'>) {
  const { bottom, top } = sidesOf(game);
  return game.phase === 'draft' ? (
    <DraftCompact deadlineAt={game.draft?.deadlineAt ?? null} label={mutatorsLabel(game.config)}>
      <Seat seatId={top} size="sm" />
      <Seat seatId={bottom} size="sm" />
    </DraftCompact>
  ) : (
    <DuelCompactBoard session={session} game={game} Seat={Seat} />
  );
}

function DuelCompactBoard({ session, game, Seat }: CompactViewProps<'chaos'>) {
  const { bottom, top } = sidesOf(game);
  return (
    <GameFrame
      board={
        <ChaosViewBoard
          game={game}
          bottom={bottom}
          overlay={
            <>
              <FlagOverlay compact />
              <CenterEndBadge result={session.result} />
            </>
          }
          className="w-full rounded-xl p-0.5"
        />
      }
      top={<Seat seatId={top} size="sm" />}
      bottom={
        <>
          <Seat seatId={bottom} size="sm" />
          <CompactResult />
        </>
      }
    />
  );
}
