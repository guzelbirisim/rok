import { Trans, useLingui } from '@lingui/react/macro';
import { Check, Share2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { copyText, useCanCopy } from '@/lib/clipboard';
import { isDiscord, loadDiscordSdk } from '@/lib/discord';
import { Button } from '@/ui/button';
import { SelectableText } from '@/ui/kit/SelectableText';

/** Inside Discord: post the result with a link that opens the daily. On the website: copy it, or show it to copy by hand. */
export function ShareButton({ text, className }: { text: string; className?: string }) {
  const { t } = useLingui();
  const canCopy = useCanCopy();
  const [copied, setCopied] = useState(false);
  const shared = `${text}\n${location.origin}/daily`;

  async function share() {
    if (!isDiscord) {
      if (await copyText(shared)) {
        setCopied(true);
        toast(t`Copied! Paste it anywhere.`);
        window.setTimeout(() => setCopied(false), 2000);
      } else toast.error(t`Couldn't copy. Your browser blocked it.`);
      return;
    }
    try {
      const res = await (await loadDiscordSdk()).commands.shareLink({ message: text, custom_id: '/daily' });
      if (res.success) toast(t`Shared!`);
    } catch {
      toast.error(t`Couldn't share that. Try again?`);
    }
  }

  if (!isDiscord && !canCopy) return <SelectableText className={className}>{shared}</SelectableText>;
  return (
    <Button size="lg" className={className} onClick={() => void share()}>
      {copied ? <Check /> : <Share2 />} {copied ? <Trans>Copied</Trans> : <Trans>Share</Trans>}
    </Button>
  );
}
