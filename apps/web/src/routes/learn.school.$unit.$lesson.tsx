import { createFileRoute } from '@tanstack/react-router';
import { SchoolLesson } from '@/features/learn/lesson/SchoolLesson';

// Not `compact`: picture-in-picture shows the shell's summary line ("Learning: The knight fork", spec decision 12).
export const Route = createFileRoute('/learn/school/$unit/$lesson')({ component: LessonRoute });

function LessonRoute() {
  const { unit, lesson } = Route.useParams();
  // A new lesson starts fresh, even when Next lesson keeps this route mounted.
  return <SchoolLesson key={`${unit}/${lesson}`} unit={unit} lesson={lesson} />;
}
