import { createFileRoute, redirect } from '@tanstack/react-router'

// The Profile page was removed: Settings → Account is the only account screen.
// Old links land there. No loader and no component, so nothing hits the network.
export const Route = createFileRoute('/profile')({
  beforeLoad: () => {
    throw redirect({ to: '/settings', search: { tab: 'account' }, replace: true })
  },
})
