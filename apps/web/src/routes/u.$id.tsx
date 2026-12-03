import { createFileRoute } from '@tanstack/react-router';
import { ProfilePage } from '@/features/profile/ProfilePage';

export const Route = createFileRoute('/u/$id')({
  component: UserProfile,
  staticData: { public: true },
});

function UserProfile() {
  const { id } = Route.useParams();
  return <ProfilePage key={id} userId={id} />;
}
