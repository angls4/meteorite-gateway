import { Link, useRouterState } from '@tanstack/react-router'
/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
// meteorite: the signed-in header of the Observatory design system (R-048).
// Users get one top nav (Overview, API Keys, Usage, Top-up, Rewards,
// Settings) and their balance instead of the sidebar; admins keep the
// gateway's own header and sidebar.
import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ProfileDropdown } from '@/components/profile-dropdown'
import { useTheme } from '@/context/theme-provider'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { api } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { meteoriteSiteUrl } from '@/lib/meteorite-site'

// Models lives on meteorite.run (D-148), so its entry is a plain link to the site.
const USER_NAV: { to: string; label: string; match: string; site?: boolean }[] =
  [
    { to: '/dashboard', label: 'Overview', match: '/dashboard' },
    { to: '/models', label: 'Models', match: '/models', site: true },
  { to: '/keys', label: 'API Keys', match: '/keys' },
  { to: '/usage', label: 'Usage', match: '/usage' },
  { to: '/wallet', label: 'Top-up', match: '/wallet' },
  { to: '/rewards', label: 'Rewards', match: '/rewards' },
  ]

export function MeteoriteWordmark({
  className,
  compact = false,
}: {
  className?: string
  /** At 1100 px and below only the mark shows (the name stays for screen readers), so the
   * dashboard header fits its Dashboard label beside the six links, or beside the Menu button. */
  compact?: boolean
}) {
  // The wordmark opens meteorite.run's home, as it does on the site; the dashboard's own home is
  // Overview in the nav.
  return (
    <a
      href={meteoriteSiteUrl('/')}
      className={cn(
        'text-foreground focus-visible:outline-ring inline-flex min-h-11 items-center gap-2 font-mono text-[20px] leading-none font-semibold tracking-[-0.02em] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2',
        className
      )}
    >
      <svg viewBox='0 0 40 32' width='28' height='22' aria-hidden='true'>
        <path fill='#ea906c' d='M14 6l11 6.5L14 19 3 12.5z' />
        <path fill='#ca3e47' d='M3 12.5L14 19v12L3 24.5z' />
        <path fill='#b31312' d='M14 19l11-6.5v12L14 31z' />
        <path fill='#ea906c' d='M29 5l4 2.4-4 2.4-4-2.4z' />
        <path fill='#ca3e47' d='M36 1l2.4 1.4L36 3.8l-2.4-1.4z' />
      </svg>
      <span className={compact ? 'max-[1100px]:sr-only' : undefined}>
        meteorite<span className='text-accent-text'>.run</span>
      </span>
    </a>
  )
}

const LOCALES = ['id', 'en'] as const

/** Night/Day, the same button as meteorite.run's header (design system .mt-theme, D-151). Pressed means Day;
 * the icon is the theme a press goes to. The choice goes to the mt_theme cookie the site reads too. */
function MeteoriteThemeToggle({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { resolvedTheme, setTheme } = useTheme()
  const day = resolvedTheme === 'light'
  return (
    <button
      type='button'
      aria-label={t('Day theme')}
      aria-pressed={day}
      onClick={() => setTheme(day ? 'dark' : 'light')}
      className={cn(
        'text-muted-foreground hover:text-foreground hover:bg-card focus-visible:outline-ring inline-flex size-10 shrink-0 items-center justify-center rounded-md shadow-[inset_0_0_0_1px_var(--mt-line-strong)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:size-11',
        className
      )}
    >
      {day ? (
        <svg viewBox='0 0 24 24' aria-hidden='true' className='size-[18px]' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round'>
          <path d='M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z' />
        </svg>
      ) : (
        <svg viewBox='0 0 24 24' aria-hidden='true' className='size-[18px]' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round'>
          <circle cx='12' cy='12' r='4' />
          <path d='M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4' />
        </svg>
      )}
    </button>
  )
}

/** ID / EN, the same segmented switch as meteorite.run's header (design system .mt-locale). */
function MeteoriteLocaleSwitch({ className }: { className?: string }) {
  const { i18n, t } = useTranslation()
  const user = useAuthStore((s) => s.auth.user)
  const current = normalizeInterfaceLanguage(i18n.language)
  const choose = async (code: string) => {
    await i18n.changeLanguage(code)
    if (user) {
      try {
        await api.put('/api/user/self', { language: code })
      } catch {
        // Best-effort, as new-api's own switcher: the page has already changed language.
      }
    }
  }
  return (
    <div
      role='group'
      aria-label={t('Language')}
      className={cn(
        'border-input inline-flex gap-0.5 rounded-md border p-0.5',
        className
      )}
    >
      {LOCALES.map((code) => (
        <button
          key={code}
          type='button'
          lang={code}
          aria-pressed={current === code}
          onClick={() => void choose(code)}
          className='text-muted-foreground hover:text-foreground focus-visible:outline-ring aria-pressed:bg-foreground aria-pressed:text-background inline-flex min-h-8 min-w-9 items-center justify-center rounded-sm px-2 font-mono text-[13px] leading-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-10 pointer-coarse:min-w-11'
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

export function MeteoriteUserHeader() {
  const { t } = useTranslation()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const quota = useAuthStore((s) => s.auth.user?.quota)
  const [open, setOpen] = useState(false)
  const panelId = useId()

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const linkClass = cn(
            'text-muted-foreground hover:text-foreground hover:bg-card focus-visible:outline-ring inline-flex min-h-10 items-center rounded-md px-3 text-[15px] leading-5 font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 min-[901px]:max-[1100px]:px-2',
            'aria-[current=page]:text-foreground aria-[current=page]:rounded-none aria-[current=page]:shadow-[inset_0_-2px_0_var(--foreground)]',
            'max-[900px]:text-foreground max-[900px]:min-h-12 max-[900px]:w-full max-[900px]:px-2 max-[900px]:text-[17px] max-[900px]:aria-[current=page]:shadow-[inset_2px_0_0_var(--foreground)]'
  )

  const links = USER_NAV.map((item) => {
    if (item.site) {
      return (
        <li key={item.to}>
          <a href={meteoriteSiteUrl(item.to)} className={linkClass}>
            {t(item.label)}
          </a>
        </li>
      )
    }
    const current = pathname.startsWith(item.match)
    return (
      <li key={item.to}>
        <Link
          to={item.to}
          aria-current={current ? 'page' : undefined}
          className={linkClass}
        >
          {t(item.label)}
        </Link>
      </li>
    )
  })

  // The balance opens the Top-up page, where it can be raised.
  const balance = (
    <Link
      to='/wallet'
      className='text-muted-foreground hover:text-foreground hover:bg-card focus-visible:outline-ring inline-flex min-h-10 items-center gap-1 rounded-md px-2 font-mono text-[13px] whitespace-nowrap tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 max-[900px]:min-h-11 max-[900px]:px-0'
    >
      {/* Between 901 and 1100 px the word goes visually so six links still fit beside the figure */}
      <span className='min-[901px]:max-[1100px]:sr-only'>{t('Balance')}</span>{' '}
      <b className='text-foreground font-medium'>
        {formatQuotaWithCurrency(quota)}
      </b>
      <span className='sr-only'>, {t('Top-up')}</span>
    </Link>
  )

  return (
    <header className='bg-background border-border sticky top-0 z-40 w-full shrink-0 border-b'>
      <div className='mx-auto flex min-h-16 max-w-[1200px] items-center gap-6 px-8 max-[1100px]:gap-3 max-lg:px-4'>
        {/* R-048 v4: the one cue that this is the dashboard, not the site; nothing else differs.
            "Dashboard" in both languages, the word the site's "Buka dashboard" button uses. */}
        <div className='flex shrink-0 items-center gap-3'>
          <MeteoriteWordmark compact />
          <span className='border-input text-muted-foreground border-l ps-3 font-mono text-[13px] leading-5 font-medium whitespace-nowrap'>
            Dashboard
          </span>
        </div>
        <nav aria-label={t('Main')} className='max-[900px]:hidden'>
          <ul className='flex items-center gap-1'>{links}</ul>
        </nav>
        <div className='ms-auto flex items-center gap-3'>
          <div className='max-[900px]:hidden'>{balance}</div>
          <MeteoriteThemeToggle />
          <MeteoriteLocaleSwitch className='max-[900px]:hidden' />
          <ProfileDropdown />
          <button
            type='button'
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className='border-input text-foreground focus-visible:outline-ring hidden min-h-11 items-center rounded-md border px-3 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 max-[900px]:inline-flex'
          >
            {open ? t('Close') : t('Menu')}
          </button>
        </div>
      </div>
      <div
        id={panelId}
        hidden={!open}
        className='border-border bg-background border-t px-4 pt-2 pb-6 min-[901px]:hidden'
      >
        <nav aria-label={t('Main')}>
          <ul className='grid'>{links}</ul>
        </nav>
        <div className='mt-3 grid justify-items-start gap-3'>
          {balance}
          <MeteoriteLocaleSwitch />
        </div>
      </div>
    </header>
  )
}

const PUBLIC_NAV = [
  { href: meteoriteSiteUrl('/models'), label: 'Models' },
  { href: meteoriteSiteUrl('/how-we-check'), label: 'How we check' },
  { href: meteoriteSiteUrl('/docs'), label: 'Docs' },
  { href: meteoriteSiteUrl('/rewards'), label: 'Rewards' },
] as const

// meteorite: the signed-out header shared with meteorite.run (R-048): the public nav, "Start
// free" and "Sign in" as the one orange button.
export function MeteoritePublicHeader() {
  const { t } = useTranslation()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const links = PUBLIC_NAV.map((item) => (
    <li key={item.href}>
      <a
        href={item.href}
        aria-current={pathname.startsWith(item.href) ? 'page' : undefined}
        className={cn(
          'text-muted-foreground hover:text-foreground hover:bg-card focus-visible:outline-ring inline-flex min-h-10 items-center rounded-md px-3 text-[15px] leading-5 font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2',
          'aria-[current=page]:text-foreground aria-[current=page]:rounded-none aria-[current=page]:shadow-[inset_0_-2px_0_var(--foreground)]',
          'max-[900px]:text-foreground max-[900px]:min-h-12 max-[900px]:w-full max-[900px]:px-2 max-[900px]:text-[17px]'
        )}
      >
        {t(item.label)}
      </a>
    </li>
  ))
  const actions = (
    <>
      <Link
        to='/sign-up'
        className='border-input bg-card text-foreground inline-flex min-h-10 items-center justify-center rounded-md border px-4 text-[15px] font-semibold shadow-[var(--mt-edge-surface)] max-[900px]:min-h-11'
      >
        {t('Start free')}
      </Link>
      <Link
        to='/sign-in'
        className='bg-primary text-primary-foreground inline-flex min-h-10 items-center justify-center rounded-md px-4 text-[15px] font-semibold shadow-[var(--mt-edge-accent)] hover:bg-[var(--mt-accent-hover)] max-[900px]:min-h-11'
      >
        {t('Sign in')}
      </Link>
    </>
  )
  return (
    <header className='bg-background border-border sticky top-0 z-40 w-full shrink-0 border-b'>
      <div className='mx-auto flex min-h-16 max-w-[1200px] items-center gap-6 px-8 max-[900px]:gap-3 max-[900px]:px-4'>
        <MeteoriteWordmark />
        <nav aria-label={t('Main')} className='max-[900px]:hidden'>
          <ul className='flex items-center gap-1'>{links}</ul>
        </nav>
        <div className='ms-auto flex items-center gap-3'>
          <MeteoriteThemeToggle />
          <MeteoriteLocaleSwitch className='max-[900px]:hidden' />
          <div className='flex items-center gap-3 max-[900px]:hidden'>
            {actions}
          </div>
          <button
            type='button'
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((v) => !v)}
            className='border-input text-foreground hidden min-h-11 items-center rounded-md border px-3 text-[15px] font-semibold max-[900px]:inline-flex'
          >
            {open ? t('Close') : t('Menu')}
          </button>
        </div>
      </div>
      <div
        id={panelId}
        hidden={!open}
        className='border-border bg-background grid gap-2 border-t px-4 pt-2 pb-6 min-[901px]:hidden'
      >
        <nav aria-label={t('Main')}>
          <ul className='grid'>{links}</ul>
        </nav>
        <MeteoriteLocaleSwitch className='mt-2 justify-self-start' />
        <div className='grid gap-2'>{actions}</div>
      </div>
    </header>
  )
}
