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

import { LanguageSwitcher } from '@/components/language-switcher'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

const USER_NAV = [
  { to: '/dashboard', label: 'Overview', match: '/dashboard' },
  { to: '/keys', label: 'API Keys', match: '/keys' },
  { to: '/usage-logs', label: 'Usage', match: '/usage-logs' },
  { to: '/wallet', label: 'Top-up', match: '/wallet' },
  { to: '/rewards', label: 'Rewards', match: '/rewards' },
  { to: '/profile', label: 'Settings', match: '/profile' },
] as const

export function MeteoriteWordmark({ className }: { className?: string }) {
  return (
    <Link
      to='/'
      className={cn(
        'text-foreground focus-visible:outline-ring inline-flex min-h-11 items-center gap-2 font-mono text-[18px] leading-none font-semibold tracking-[-0.02em] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2',
        className
      )}
    >
      <svg viewBox='0 0 40 32' width='25' height='20' aria-hidden='true'>
        <path fill='#ea906c' d='M14 6l11 6.5L14 19 3 12.5z' />
        <path fill='#ca3e47' d='M3 12.5L14 19v12L3 24.5z' />
        <path fill='#b31312' d='M14 19l11-6.5v12L14 31z' />
        <path fill='#ea906c' d='M29 5l4 2.4-4 2.4-4-2.4z' />
        <path fill='#ca3e47' d='M36 1l2.4 1.4L36 3.8l-2.4-1.4z' />
      </svg>
      <span>
        meteorite<span className='text-accent-text'>.run</span>
      </span>
    </Link>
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

  const links = USER_NAV.map((item) => {
    const current = pathname.startsWith(item.match)
    return (
      <li key={item.to}>
        <Link
          to={item.to}
          aria-current={current ? 'page' : undefined}
          className={cn(
            'text-muted-foreground hover:text-foreground hover:bg-card focus-visible:outline-ring inline-flex min-h-10 items-center rounded-md px-3 text-[15px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
            'aria-[current=page]:text-foreground aria-[current=page]:rounded-none aria-[current=page]:shadow-[inset_0_-2px_0_var(--foreground)]',
            'max-[900px]:text-foreground max-[900px]:min-h-12 max-[900px]:w-full max-[900px]:px-2 max-[900px]:text-[17px] max-[900px]:aria-[current=page]:shadow-[inset_2px_0_0_var(--foreground)]'
          )}
        >
          {t(item.label)}
        </Link>
      </li>
    )
  })

  const balance = (
    <span className='text-muted-foreground font-mono text-[13px] whitespace-nowrap tabular-nums'>
      {t('Balance')}{' '}
      <b className='text-foreground font-medium'>
        {formatQuotaWithCurrency(quota)}
      </b>
    </span>
  )

  return (
    <header className='bg-background border-border sticky top-0 z-40 w-full shrink-0 border-b'>
      <div className='mx-auto flex min-h-16 max-w-[1200px] items-center gap-6 px-8 max-[900px]:gap-3 max-[900px]:px-4'>
        <MeteoriteWordmark />
        <nav aria-label={t('Main')} className='max-[900px]:hidden'>
          <ul className='flex items-center gap-1'>{links}</ul>
        </nav>
        <div className='ms-auto flex items-center gap-3'>
          <div className='max-[900px]:hidden'>{balance}</div>
          <LanguageSwitcher />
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
        <div className='mt-3'>{balance}</div>
      </div>
    </header>
  )
}

const PUBLIC_NAV = [
  { href: '/pricing', label: 'Models' },
  { href: 'https://meteorite.run/cara-kami-mengecek', label: 'How we check' },
  { href: 'https://meteorite.run/docs', label: 'Docs' },
  { href: 'https://meteorite.run/#free', label: 'Rewards' },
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
          'text-muted-foreground hover:text-foreground hover:bg-card focus-visible:outline-ring inline-flex min-h-10 items-center rounded-md px-3 text-[15px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2',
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
          <LanguageSwitcher />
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
        <div className='grid gap-2'>{actions}</div>
      </div>
    </header>
  )
}
