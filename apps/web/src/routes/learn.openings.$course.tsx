import { OPENING_COURSE_IDS, type OpeningCourseId } from '@rok/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { CourseTrainer } from '@/features/learn/openings/CourseTrainer';
import { Button } from '@/ui/button';
import { EmptyState } from '@/ui/kit/EmptyState';
import { HrefLink } from '@/ui/kit/HrefLink';

export const Route = createFileRoute('/learn/openings/$course')({ component: CourseRoute, staticData: { compact: true } });

function CourseRoute() {
  const { course } = Route.useParams();
  if (!OPENING_COURSE_IDS.includes(course as OpeningCourseId))
    return (
      <EmptyState
        illustration="ghost"
        title="Course not found"
        description="It may have been a typo in the link."
        action={
          <Button asChild variant="secondary">
            <HrefLink href="/learn/openings">
              <ArrowLeft /> All openings
            </HrefLink>
          </Button>
        }
      />
    );
  return <CourseTrainer courseId={course as OpeningCourseId} />;
}
