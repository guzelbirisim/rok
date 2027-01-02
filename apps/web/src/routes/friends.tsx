import { createFileRoute } from '@tanstack/react-router';
import { FriendsPage } from '@/features/friends/FriendsPage';

export const Route = createFileRoute('/friends')({
  component: FriendsPage,
});
