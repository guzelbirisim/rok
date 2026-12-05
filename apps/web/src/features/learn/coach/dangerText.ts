import type { I18n, MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import type { DangerSay, PieceName, ThreatSay } from '@rok/rules';

// "Your knight": its own message per piece, since languages like Turkish change the word itself (atın, kalen).
const YOUR: Record<PieceName, MessageDescriptor> = {
  pawn: msg({ message: 'your pawn', context: 'danger check' }),
  knight: msg({ message: 'your knight', context: 'danger check' }),
  bishop: msg({ message: 'your bishop', context: 'danger check' }),
  rook: msg({ message: 'your rook', context: 'danger check' }),
  queen: msg({ message: 'your queen', context: 'danger check' }),
  king: msg({ message: 'your king', context: 'danger check' }),
};

/** "Nf3 and Bb5" in the page language. */
function list(i18n: I18n, items: readonly string[]): string {
  return new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(items);
}

/** The sentence with its first letter capitalized: "your knight…" opens a sentence. */
function sentence(i18n: I18n, text: string): string {
  return text.charAt(0).toLocaleUpperCase(i18n.locale) + text.slice(1);
}

function threatText(i18n: I18n, threat: ThreatSay): string {
  const { san } = threat;
  switch (threat.motif) {
    case 'mate':
      return i18n._(msg`They threaten ${san}, checkmate!`);
    case 'fork': {
      const a = i18n._(YOUR[threat.a]);
      const b = i18n._(YOUR[threat.b]);
      return i18n._(msg`They threaten ${san}, forking ${a} and ${b}.`);
    }
    case 'pin': {
      const pinned = i18n._(YOUR[threat.pinned]);
      const to = i18n._(YOUR[threat.to]);
      return i18n._(msg`They threaten ${san}, pinning ${pinned} to ${to}.`);
    }
    case 'hanging': {
      const piece = i18n._(YOUR[threat.piece]);
      const square = threat.square;
      return i18n._(msg`They threaten ${san}, winning ${piece} on ${square}.`);
    }
    case 'attack': {
      const piece = i18n._(YOUR[threat.piece]);
      return i18n._(msg`They want to play ${san}, which attacks ${piece}.`);
    }
    case 'move':
      return i18n._(msg`They want to play ${san}. Can you stop it?`);
  }
}

/** One danger line (checks, captures or threats) as the coach says it. */
export function dangerText(i18n: I18n, say: DangerSay): string {
  switch (say.kind) {
    case 'in-check':
      return i18n._(msg`You are in check! Move the king, block or capture.`);
    case 'no-checks':
      return i18n._(msg`No checks for either side right now.`);
    case 'checks': {
      const mine = list(i18n, say.mine);
      const theirs = list(i18n, say.theirs);
      if (say.mine.length > 0 && say.theirs.length > 0) return i18n._(msg`You can check with ${mine}. They could check with ${theirs}.`);
      if (say.mine.length > 0) return i18n._(msg`You can check with ${mine}.`);
      return i18n._(msg`They could check with ${theirs}.`);
    }
    case 'check-first':
      return i18n._(msg`Deal with the check first.`);
    case 'nothing-hangs':
      return i18n._(msg`Nothing of yours can be taken for free.`);
    case 'can-be-taken': {
      const [first] = say.risks;
      if (say.risks.length === 1 && first) {
        const piece = i18n._(YOUR[first.piece]);
        const { square, san } = first;
        return sentence(i18n, i18n._(msg`${piece} on ${square} can be taken: ${san} wins it.`));
      }
      const pieces = list(
        i18n,
        say.risks.map((r) => {
          const piece = i18n._(YOUR[r.piece]);
          const square = r.square;
          return i18n._(msg`${piece} on ${square}`);
        }),
      );
      return sentence(i18n, i18n._(msg`${pieces} can be taken.`));
    }
    case 'threat-in-check':
      return i18n._(msg`You are in check, so that comes first.`);
    case 'no-threats':
      return i18n._(msg`No big threats. Your move is free.`);
    case 'threat':
      return threatText(i18n, say.threat);
  }
}
