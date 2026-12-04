import type { SkillScreens } from '../layout/skillScreens';
import { TheoryScreen } from './TheoryScreen';

/** This area's skill screens, by skill id. The skill route (`/learn/skills/$skill`) reads it. */
export const skillScreens: SkillScreens = {
  'key-squares': ({ level }) => <TheoryScreen key={level} skill="key-squares" level={level} />,
  opposition: ({ level }) => <TheoryScreen key={level} skill="opposition" level={level} />,
  'rook-endings': ({ level }) => <TheoryScreen key={level} skill="rook-endings" level={level} />,
};
