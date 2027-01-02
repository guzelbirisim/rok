import { Trans, useLingui } from '@lingui/react/macro';
import { ArrowRightIcon, SparklesIcon } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Illustration } from '@/ui/kit/Illustration';
import { Panel } from '@/ui/kit/Panel';
import { useWebRoom } from '../room/store';
import { parseRoomCode, randomRoomCode } from './search';

/** Website, no room yet: start one or hop into a friend's. `title` and `text`: what a room is for on this page. */
export function RoomGate({ title, text }: { title?: ReactNode; text?: ReactNode }) {
  const { t } = useLingui();
  const open = useWebRoom((s) => s.open);
  const [code, setCode] = useState('');
  const parsed = parseRoomCode(code);

  function join(e: FormEvent) {
    e.preventDefault();
    if (parsed) open(parsed);
  }

  return (
    <Panel className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:gap-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Illustration name="handshake" className="size-14 shrink-0" />
        <div className="flex min-w-0 flex-col">
          <h2 className="arcade-title text-xl sm:text-2xl">{title ?? <Trans>Play with friends</Trans>}</h2>
          <p className="text-sm font-semibold text-muted-foreground">
            {text ?? <Trans>Open a room and send the link around. Every mode is in there: Bughouse, 4 Player Chess and more.</Trans>}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-3 md:w-72 md:shrink-0">
        <Button onClick={() => open(randomRoomCode())}>
          <SparklesIcon /> <Trans>New room</Trans>
        </Button>
        <form onSubmit={join} className="flex gap-2">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={t`Room code or link`}
            aria-label={t`Room code or invite link`}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="accent" size="icon" disabled={!parsed} aria-label={t`Join room`}>
            <ArrowRightIcon />
          </Button>
        </form>
      </div>
    </Panel>
  );
}
