import { createFileRoute } from '@tanstack/react-router';
import { skillScreens as endgames } from '@/features/learn/endgames/skills';
import { skillScreens as exercises } from '@/features/learn/exercises/skills';
import { SkillPage } from '@/features/learn/home/SkillPage';
import { skillScreens as openings } from '@/features/learn/openings/skills';

const screens = { ...exercises, ...endgames, ...openings };

export const Route = createFileRoute('/learn/skills/$skill')({
  component: SkillRoute,
  validateSearch: (search: Record<string, unknown>): { level?: number } => {
    const level = Number(search.level);
    return Number.isInteger(level) && level >= 1 && level <= 5 ? { level } : {};
  },
});

function SkillRoute() {
  const { skill } = Route.useParams();
  const { level } = Route.useSearch();
  return <SkillPage skillId={skill} level={level} screens={screens} />;
}
