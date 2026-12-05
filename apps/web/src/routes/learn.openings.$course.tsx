import { OPENING_COURSE_IDS, type OpeningCourseId } from '@rok/shared';
import { createFileRoute } from '@tanstack/react-router';
import { CourseNotFound, CourseTrainer } from '@/features/learn/openings/CourseTrainer';

export const Route = createFileRoute('/learn/openings/$course')({ component: CourseRoute, staticData: { compact: true } });

function CourseRoute() {
  const { course } = Route.useParams();
  if (!OPENING_COURSE_IDS.includes(course as OpeningCourseId)) return <CourseNotFound />;
  return <CourseTrainer courseId={course as OpeningCourseId} />;
}
