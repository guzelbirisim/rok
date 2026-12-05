import { Trans, useLingui } from '@lingui/react/macro';
import { type AchievementId, type LookItem, rewardsOf } from '@rok/shared';
import { useNavigate } from '@tanstack/react-router';
import { useEquip } from '@/features/settings/useEquip';
import { Button } from '@/ui/button';
import { Celebration } from '@/ui/kit/Celebration';
import { useCosmeticName } from './Achievements';
import { ACHIEVEMENTS } from './achievementCatalog';

/** The full-screen moment for one unlocked achievement, opened from its toast: its reward can be put on right here. */
export default function UnlockCelebration({ id, open, onClose }: { id: AchievementId; open: boolean; onClose: () => void }) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const info = ACHIEVEMENTS[id];
  // Sticker packs have nothing to put on; a piece set or board that comes with them still gets its button.
  const reward = rewardsOf(id).find((r): r is LookItem => r.kind !== 'stickers');
  return (
    <Celebration
      show={open}
      title={info.title}
      subtitle={t(info.how)}
      illustration={info.illustration}
      sound={false}
      onDismiss={onClose}
      actions={
        <>
          {reward && <EquipReward reward={reward} done={onClose} />}
          <Button
            variant={reward ? 'secondary' : 'primary'}
            onClick={() => {
              onClose();
              void navigate({ to: '/profile' });
            }}
          >
            <Trans>All achievements</Trans>
          </Button>
        </>
      }
    />
  );
}

function EquipReward({ reward, done }: { reward: LookItem; done: () => void }) {
  const equip = useEquip();
  const { name, lang } = useCosmeticName(reward);
  return (
    <Button
      variant="primary"
      onClick={() => {
        equip(reward.id, reward.kind);
        done();
      }}
    >
      {/* One child: the button is a flex row with a gap, which would pad the name's span on both sides. */}
      <span>
        {reward.kind === 'pieces' ? (
          <Trans>
            Use the <span lang={lang}>{name}</span> pieces
          </Trans>
        ) : (
          <Trans>
            Use the <span lang={lang}>{name}</span> board
          </Trans>
        )}
      </span>
    </Button>
  );
}
