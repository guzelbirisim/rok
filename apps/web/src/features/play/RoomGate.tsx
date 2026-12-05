import { Trans, useLingui } from '@lingui/react/macro';
import { ArrowRightIcon, SparklesIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useState } from 'react';
import { Button } from '@/ui/button';
import { Input } from '@/ui/input';
import { Illustration } from '@/ui/kit/Illustration';
import { useWebRoom } from '../room/store';
import { parseRoomCode, randomRoomCode } from './search';

/** Website, no room yet: start one or hop into a friend's. */
export function RoomGate() {
  const { t } = useLingui();
  const open = useWebRoom((s) => s.open);
  const [code, setCode] = useState('');
  const parsed = parseRoomCode(code);

  function join(e: FormEvent) {
    e.preventDefault();
    if (parsed) open(parsed);
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-6 pt-6 text-center">
      <motion.div initial={{ scale: 0.6, rotate: -10 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260 }}>
        <Illustration name="crossedSwords" className="size-28" float />
      </motion.div>
      <div className="flex flex-col gap-2">
        <h1 className="arcade-title text-[clamp(1.75rem,8vw,2.25rem)] sm:text-5xl">
          <Trans>Play with friends</Trans>
        </h1>
        <p className="font-semibold text-muted-foreground">
          <Trans>Open a room and send the link around.</Trans>
        </p>
      </div>
      <Button size="lg" className="w-full max-w-xs" onClick={() => open(randomRoomCode())}>
        <SparklesIcon /> <Trans>New room</Trans>
      </Button>
      <div className="flex w-full max-w-xs items-center gap-3 text-sm font-semibold text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> <Trans>or join one</Trans> <span className="h-px flex-1 bg-border" />
      </div>
      <form onSubmit={join} className="flex w-full max-w-xs gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={t`Room code or link`}
          aria-label={t`Room code or invite link`}
          className="flex-1"
        />
        <Button type="submit" variant="accent" size="icon" disabled={!parsed} aria-label={t`Join room`}>
          <ArrowRightIcon />
        </Button>
      </form>
    </div>
  );
}
