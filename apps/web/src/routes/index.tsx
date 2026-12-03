import { createFileRoute, redirect } from '@tanstack/react-router';
import { HOME_PATH } from '@/app/shell/access';

export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: HOME_PATH, replace: true });
  },
  staticData: { public: true },
});
