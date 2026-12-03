import { createFileRoute } from '@tanstack/react-router';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { useUser } from '@/stores/session';

export const Route = createFileRoute('/profile')({
  component: MyProfile,
});

function MyProfile() {
  return <ProfilePage userId={useUser().id} />;
}
