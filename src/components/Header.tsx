import { Link, useRouterState } from '@tanstack/react-router'
import {
  BarChart3,
  Home,
  List,
  Menu,
  Repeat,
  Settings,
  UserRound,
} from 'lucide-react'
import { BrandIcon } from './BrandIcon'
import { LanguageToggle } from './LanguageToggle'
import { LockButton } from './LockButton'
import { SyncIndicator } from './SyncIndicator'
import type { MessageKey } from '@/i18n'
import { useT } from '@/i18n'
import { useAccountsVisible } from '@/lib/accountSession'
import { useSpaceSwitch } from '@/lib/spaces/switcher'
import { requestCreateVault, useVaultSession } from '@/lib/vaultSession'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { SpaceChip, SpaceSwitcher } from '@/components/space/SpaceSwitcher'
import { PAGE_FRAME_CLASS } from '@/components/PageContainer'

interface NavLink {
  to: '/' | '/analytics' | '/transactions' | '/recurring' | '/settings'
  icon: typeof Home
  label: MessageKey
  testId?: string
}

const NAV_LINKS: ReadonlyArray<NavLink> = [
  { to: '/', icon: Home, label: 'nav.home' },
  { to: '/analytics', icon: BarChart3, label: 'nav.analytics' },
  { to: '/transactions', icon: List, label: 'nav.transactions' },
  {
    to: '/recurring',
    icon: Repeat,
    label: 'nav.recurring',
    testId: 'nav-link-recurring',
  },
  {
    to: '/settings',
    icon: Settings,
    label: 'nav.settings',
    testId: 'nav-link-settings',
  },
]

const HEADER_CLASS =
  'sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 shadow-sm'
// The Family accent comes from a theme token, never a literal colour.
const HEADER_FAMILY_CLASS = 'border-b-2 border-b-primary/60'

const NAV_LINK_CLASS =
  'flex items-center gap-3 p-3 rounded-md hover:bg-accent transition-colors text-foreground'
const NAV_LINK_ACTIVE_CLASS =
  'flex items-center gap-3 p-3 rounded-md bg-primary text-primary-foreground font-medium hover:text-foreground'

const MARKETING_LINKS: ReadonlyArray<{ hash: string; label: MessageKey }> = [
  { hash: 'features', label: 'nav.features' },
  { hash: 'privacy', label: 'nav.privacy' },
  { hash: 'pricing', label: 'nav.pricing' },
]

function scrollToHash(hash: string) {
  return (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (window.location.pathname !== '/') return
    const el = document.getElementById(hash)
    if (!el) return
    e.preventDefault()
    e.stopPropagation()
    el.scrollIntoView({ behavior: 'smooth' })
  }
}

// The menu's Settings item while the Account link is shown. On Settings ->
// Account it matches exactly (path and search), so only Account is current
// there; everywhere else it keeps the default matching.
function SettingsMenuItem({ link, text }: { link: NavLink; text: string }) {
  const onAccountSection = useRouterState({
    select: (s) =>
      s.location.pathname === '/settings' &&
      (s.location.search as { tab?: unknown }).tab === 'account',
  })
  const Icon = link.icon

  return (
    <SheetClose asChild>
      <Link
        to={link.to}
        data-testid={link.testId}
        className={NAV_LINK_CLASS}
        activeOptions={onAccountSection ? { exact: true } : undefined}
        activeProps={{ className: NAV_LINK_ACTIVE_CLASS }}
      >
        <Icon className="h-5 w-5" />
        <span>{text}</span>
      </Link>
    </SheetClose>
  )
}

export default function Header() {
  const { phase } = useVaultSession()
  const accountsVisible = useAccountsVisible()
  const { t } = useT()
  const { family, isFamily } = useSpaceSwitch()

  if (phase !== 'unlocked') {
    return (
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 shadow-sm">
        <div
          data-testid="header-bar"
          className={`flex h-16 items-center justify-between ${PAGE_FRAME_CLASS}`}
        >
          <Link
            to="/"
            className="flex items-center gap-2 text-xl font-bold tracking-tight hover:text-primary transition-colors"
          >
            <BrandIcon size={22} />
            MinimaSpend
          </Link>

          <nav className="hidden md:flex items-center gap-6">
            {MARKETING_LINKS.map(({ hash, label }) => (
              <a
                key={hash}
                href={`/#${hash}`}
                onClick={scrollToHash(hash)}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                {t(label)}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
          <LanguageToggle testId="landing-language" />
          <div className="hidden md:flex items-center gap-3">
            {accountsVisible && (
              <Button asChild variant="outline" size="sm">
                <Link to="/login" data-testid="header-sign-in">
                  {t('nav.signIn')}
                </Link>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              className="bg-[#6366f1] hover:bg-[#4f46e5] text-white border-0"
              data-testid="header-start-tracking"
              onClick={requestCreateVault}
            >
              {t('landing.startTracking')}
            </Button>
          </div>

          <Sheet>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden text-muted-foreground hover:bg-accent"
                aria-label={t('nav.openMenu')}
              >
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-80 flex flex-col p-0">
              <SheetHeader className="p-6 border-b">
                <SheetTitle className="text-lg font-bold flex items-center gap-2">
                  <BrandIcon size={20} />
                  MinimaSpend
                </SheetTitle>
              </SheetHeader>

              <nav className="flex flex-col gap-1 p-4">
                {MARKETING_LINKS.map(({ hash, label }) => (
                  <SheetClose key={hash} asChild>
                    <a
                      href={`/#${hash}`}
                      onClick={scrollToHash(hash)}
                      className="p-3 rounded-md hover:bg-accent transition-colors text-foreground"
                    >
                      {t(label)}
                    </a>
                  </SheetClose>
                ))}
              </nav>

              <div className="mt-auto p-4 border-t flex flex-col gap-2">
                <SheetClose asChild>
                  <Button
                    type="button"
                    className="w-full bg-[#6366f1] hover:bg-[#4f46e5] text-white border-0"
                    onClick={requestCreateVault}
                  >
                    {t('landing.startTracking')}
                  </Button>
                </SheetClose>
                {accountsVisible && (
                  <SheetClose asChild>
                    <Button asChild variant="outline" className="w-full">
                      <Link to="/login">{t('nav.signIn')}</Link>
                    </Button>
                  </SheetClose>
                )}
              </div>
            </SheetContent>
          </Sheet>
          </div>
        </div>
      </header>
    )
  }

  // With no Family held the header is exactly today's (no attribute, no element).
  const spaceAttrs =
    family === null ? {} : { 'data-active-space': isFamily ? 'family' : 'personal' }

  return (
    <header
      className={isFamily ? `${HEADER_CLASS} ${HEADER_FAMILY_CLASS}` : HEADER_CLASS}
      {...spaceAttrs}
    >
      <div data-testid="header-bar" className={`flex h-16 items-center ${PAGE_FRAME_CLASS}`}>
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="mr-2 h-9 w-9 text-muted-foreground hover:bg-accent"
              aria-label={t('nav.openMenu')}
              data-testid="header-menu-btn"
            >
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-80 flex flex-col p-0">
            <SheetHeader className="p-6 border-b">
              <SheetTitle className="text-xl font-bold">{t('nav.navigation')}</SheetTitle>
            </SheetHeader>

            <nav className="flex-1 p-4 overflow-y-auto flex flex-col gap-1">
              <SpaceSwitcher variant="nav" />
              {NAV_LINKS.map((link) => {
                const { to, icon: Icon, label, testId } = link
                if (to === '/settings' && accountsVisible) {
                  return <SettingsMenuItem key={to} link={link} text={t(label)} />
                }
                return (
                  <SheetClose key={to} asChild>
                    <Link
                      to={to}
                      data-testid={testId}
                      className={NAV_LINK_CLASS}
                      activeProps={{ className: NAV_LINK_ACTIVE_CLASS }}
                    >
                      <Icon className="h-5 w-5" />
                      <span>{t(label)}</span>
                    </Link>
                  </SheetClose>
                )
              })}
              {accountsVisible && (
                <SheetClose asChild>
                  <Link
                    to="/settings"
                    search={{ tab: 'account' }}
                    data-testid="nav-link-account"
                    className={NAV_LINK_CLASS}
                    activeOptions={{ includeSearch: true }}
                    activeProps={{ className: NAV_LINK_ACTIVE_CLASS }}
                  >
                    <UserRound className="h-5 w-5" />
                    <span>{t('settings.tabs.account')}</span>
                  </Link>
                </SheetClose>
              )}
            </nav>
          </SheetContent>
        </Sheet>
        <h1 className="min-w-0 shrink text-xl font-bold tracking-tight">
          <Link
            to="/"
            data-testid="header-title-link"
            className="flex min-w-0 items-center gap-2 hover:text-primary transition-colors"
          >
            <span className="shrink-0">
              <BrandIcon size={22} />
            </span>
            {/* Below 400 px only the icon shows; the name stays for screen readers. */}
            <span
              data-testid="header-wordmark"
              className="sr-only min-[400px]:not-sr-only min-[400px]:min-w-0"
            >
              <span className="block truncate">MinimaSpend</span>
            </span>
          </Link>
        </h1>
        {/* Takes all the remaining width, so the space chip (its only shrinkable
            child) gives way before the title does. */}
        <div
          data-testid="header-actions"
          className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1 pl-1"
        >
          <SpaceChip />
          <SpaceSwitcher variant="header" />
          <SyncIndicator />
          <LockButton />
        </div>
      </div>
    </header>
  )
}
