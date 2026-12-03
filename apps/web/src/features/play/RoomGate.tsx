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
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">Play with friends</h1>
        <p className="font-semibold text-muted-foreground">Open a room and send the link around.</p>
      </div>
      <Button size="lg" className="w-full max-w-xs" onClick={() => open(randomRoomCode())}>
        <SparklesIcon /> New room
      </Button>
      <div className="flex w-full max-w-xs items-center gap-3 text-sm font-semibold text-muted-foreground">
        <span className="h-px flex-1 bg-border" /> or join one <span className="h-px flex-1 bg-border" />
      </div>
      <form onSubmit={join} className="flex w-full max-w-xs gap-2">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Room code or link"
          aria-label="Room code or invite link"
          className="flex-1"
        />
        <Button type="submit" variant="accent" size="icon" disabled={!parsed} aria-label="Join room">
          <ArrowRightIcon />
        </Button>
      </form>
    </div>
  );
}
