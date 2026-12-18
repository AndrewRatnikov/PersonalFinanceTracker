import { createFileRoute, redirect } from '@tanstack/react-router'

import { incomeRedirectSearch, validateIncomeSearch } from '@/lib/incomeDraft'

// The Income page was merged into /transactions. Old links land there:
// `?add=income` (+ `space`) opens the income drawer, `?edit=<id>` opens that
// entry (`kind=income`), anything else shows the Income type filter.
// No loader and no component, so nothing hits the network.
export const Route = createFileRoute('/income')({
  validateSearch: validateIncomeSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/transactions', search: incomeRedirectSearch(search), replace: true })
  },
})
