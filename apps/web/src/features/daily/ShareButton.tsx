import { Trans, useLingui } from '@lingui/react/macro';
import { Check, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { Button } from '@/ui/button';

/** Inside Discord: post the result with a link that opens the daily. On the website: copy it. */
export function ShareButton({ text, className }: { text: string; className?: string }) {
  const { t } = useLingui();
  const [copied, setCopied] = useState(false);

  async function share() {
    try {
      if (isDiscord) {
        const res = await (await loadDiscordSdk()).commands.shareLink({ message: text, custom_id: '/daily' });
        if (res.success) toast(t`Shared!`);
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${location.origin}/daily`);
      setCopied(true);
      toast(t`Copied! Paste it anywhere.`);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t`Couldn't share that. Try again?`);
    }
  }

  return (
    <Button size="lg" className={className} onClick={() => void share()}>
      {copied ? <Check /> : <Share2 />} {copied ? <Trans>Copied</Trans> : <Trans>Share</Trans>}
    </Button>
  );
}
