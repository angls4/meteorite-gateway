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
// meteorite: the user Overview of the Observatory design system
// (OverviewScreen): free tokens today, the four steps to a first call, the
// balance, free tokens and 24 h use, and the quickstart. Admins keep the
// gateway's own overview.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { getApiKeys } from '@/features/keys/api'
import { useMyRewards } from '@/features/meteorite-rewards/api'
import { applyPendingNewsOptIn } from '@/features/profile/lib/meteorite-news-opt-in'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

/** The daily allowance resets at 00:00 UTC (see the Rewards page). */
function nextUtcMidnight(now: number): number {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
}

function useNow(stepMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs)
    return () => window.clearInterval(id)
  }, [stepMs])
  return now
}

const card =
  'bg-card border-border grid content-start gap-4 rounded-lg border p-6 max-sm:p-4'

export function MeteoriteOverview() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const user = useAuthStore((s) => s.auth.user)
  const { status } = useStatus()
  const rewards = useMyRewards()
  const now = useNow(30 * 1000)

  useEffect(() => {
    void applyPendingNewsOptIn().catch(() => undefined)
  }, [])

  const keysQuery = useQuery({
    queryKey: ['meteorite', 'overview', 'keys'],
    queryFn: async () => {
      const result = requireServerSuccess(await getApiKeys({ p: 1, size: 1 }))
      return result.success ? (result.data?.total ?? 0) : 0
    },
    staleTime: 60 * 1000,
  })

  const dayQuery = useQuery({
    queryKey: ['meteorite', 'overview', 'day'],
    queryFn: async () => {
      const end = Math.floor(Date.now() / 1000)
      return requireServerSuccess(
        await getUserQuotaDates({
          start_timestamp: end - 24 * 60 * 60,
          end_timestamp: end,
          default_time: 'hour',
        })
      )
    },
    staleTime: 60 * 1000,
  })

  const requestCount = Number(user?.request_count ?? 0)
  const hasKey = (keysQuery.data ?? 0) > 0
  const firstCall = requestCount > 0

  const tier = rewards.data?.tier ?? null
  const freeLeft = tier ? Math.max(tier.daily_tokens - tier.used_today, 0) : 0
  const freeModels = useMemo(() => {
    const names = new Set<string>()
    for (const pool of rewards.data?.pools ?? []) {
      for (const m of pool.models ?? []) names.add(m)
    }
    return [...names]
  }, [rewards.data?.pools])

  const resetAt = nextUtcMidnight(now)
  const left = Math.max(resetAt - now, 0)
  const countdown = `${String(Math.floor(left / 3600000)).padStart(2, '0')}:${String(Math.floor((left % 3600000) / 60000)).padStart(2, '0')}`
  const resetLocal = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(resetAt)

  const day = useMemo(() => {
    let quota = 0
    let count = 0
    for (const row of dayQuery.data?.data ?? []) {
      quota += Number(row.quota ?? 0)
      count += Number(row.count ?? 0)
    }
    return { quota, count }
  }, [dayQuery.data?.data])

  const baseUrl = String(
    status?.server_address || window.location.origin
  ).replace(/\/+$/, '')

  const steps = [
    { label: t('Account created'), done: true },
    {
      label: t('Get your key'),
      done: hasKey,
      action: { to: '/keys', label: t('Create a key') },
    },
    {
      label: t('Set it up in your tool'),
      help: t(
        'Change the base URL and key in Claude Code, Cursor, Cline, OpenCode or an SDK.'
      ),
      done: firstCall,
      action: { href: '#quickstart', label: t('See how to set up') },
    },
    {
      label: t('First call'),
      help: t(
        'Shows here as soon as the first request from your tool arrives.'
      ),
      done: firstCall,
    },
  ]
  const currentIndex = steps.findIndex((s) => !s.done)

  return (
    // The dashboard's main hides overflow, so the page scrolls in this full-width wrapper.
    <div className='min-h-0 flex-1 overflow-y-auto'>
    <div className='mx-auto box-border w-full max-w-[1200px] px-8 pt-8 pb-12 text-sm max-lg:px-4 max-lg:pt-6'>
      <div className='mb-6'>
        <h1 className='text-2xl leading-8 font-semibold tracking-[-0.01em]'>
          {t('Overview')}
        </h1>
        {tier && (
          <p className='text-muted-foreground mt-1 font-mono text-[13px] tabular-nums'>
            {t('Free today')}:{' '}
            <b className='text-foreground font-medium'>
              {formatNumber(freeLeft, locale)}
            </b>{' '}
            {t('of')}{' '}
            <b className='text-foreground font-medium'>
              {formatNumber(tier.daily_tokens, locale)}
            </b>{' '}
            {t('tokens')}
            {freeModels.length > 0 && (
              <> · {freeModels.slice(0, 3).join(', ')}</>
            )}
            {' · '}
            {t('resets in')}{' '}
            <b className='text-foreground font-medium'>{countdown}</b> (
            {resetLocal})
          </p>
        )}
      </div>

      {tier && freeLeft === 0 && (
        <div
          role='status'
          className='border-warn bg-card mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-3'
        >
          <p className='m-0 flex-[1_1_280px]'>
            <strong className='text-warn font-semibold'>
              {t('Free tokens for today are used up.')}
            </strong>{' '}
            {t('Reset in')} {countdown}.
          </p>
          <div className='flex flex-wrap items-center gap-3'>
            <Link
              to='/wallet'
              className='bg-card text-foreground border-input inline-flex min-h-8 items-center rounded-md border px-3 text-[13px] font-semibold'
            >
              {t('Top-up')}
            </Link>
            <Link
              to='/keys'
              className='text-accent-text text-[13px] font-semibold underline underline-offset-3'
            >
              {t('Turn on continue from balance')}
            </Link>
          </div>
        </div>
      )}

      <div
        className={cn(
          'grid items-start gap-6',
          !firstCall && 'lg:grid-cols-[minmax(0,1fr)_360px]'
        )}
      >
        {!firstCall && (
          <section className={card} aria-labelledby='mt-start'>
            <h2 id='mt-start' className='text-lg leading-6 font-semibold'>
              {t('Get started')}
            </h2>
            <ol className='m-0 grid list-none p-0'>
              {steps.map((step, i) => {
                const current = i === currentIndex
                let markClass =
                  'border-input text-muted-foreground border-[1.5px]'
                if (step.done) markClass = 'bg-foreground text-background'
                else if (current) markClass = 'border-foreground border-[1.5px]'
                return (
                  <li
                    key={step.label}
                    className='border-border grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b py-4 last:border-b-0'
                  >
                    <span
                      className={cn(
                        'grid size-7 place-items-center rounded-full font-mono text-[13px]',
                        markClass
                      )}
                      aria-hidden='true'
                    >
                      {step.done ? <Check className='size-4' /> : i + 1}
                    </span>
                    <div className='min-w-0'>
                      <p
                        className={cn(
                          'm-0 text-[15px]',
                          step.done && 'text-muted-foreground',
                          current && 'font-semibold'
                        )}
                      >
                        {step.label}
                        {step.done && (
                          <span className='sr-only'> ({t('done')})</span>
                        )}
                      </p>
                      {current && step.help && (
                        <p className='text-muted-foreground m-0 mt-1 text-[13px]'>
                          {step.help}
                        </p>
                      )}
                    </div>
                    {current &&
                      step.action &&
                      ('to' in step.action ? (
                        <Link
                          to={step.action.to}
                          className='bg-primary text-primary-foreground inline-flex min-h-10 items-center rounded-md px-4 text-[15px] font-semibold whitespace-nowrap shadow-[var(--mt-edge-accent)] hover:bg-[var(--mt-accent-hover)] active:translate-y-0.5 active:shadow-none'
                        >
                          {step.action.label}
                        </Link>
                      ) : (
                        <a
                          href={step.action.href}
                          className='bg-primary text-primary-foreground inline-flex min-h-10 items-center rounded-md px-4 text-[15px] font-semibold whitespace-nowrap shadow-[var(--mt-edge-accent)] hover:bg-[var(--mt-accent-hover)] active:translate-y-0.5 active:shadow-none'
                        >
                          {step.action.label}
                        </a>
                      ))}
                  </li>
                )
              })}
            </ol>
            <Link
              to='/playground'
              className='text-accent-text justify-self-start text-[15px] underline underline-offset-3'
            >
              {t('Try it in the browser (30 seconds)')}
            </Link>
          </section>
        )}

        <div
          className={cn(
            'grid gap-4',
            firstCall && 'sm:grid-cols-2 lg:grid-cols-3'
          )}
        >
          <section className={card} aria-label={t('Balance')}>
            <h2 className='text-sm font-semibold'>{t('Balance')}</h2>
            <p className='m-0 font-mono text-[32px] leading-9 font-medium tracking-[-0.02em] tabular-nums'>
              {formatQuotaWithCurrency(user?.quota)}
            </p>
          </section>

          {tier && (
            <section className={card} aria-label={t('Free tokens today')}>
              <h2 className='text-sm font-semibold'>
                {t('Free tokens today')}
              </h2>
              <p className='m-0 font-mono text-[32px] leading-9 font-medium tracking-[-0.02em] tabular-nums'>
                {formatNumber(freeLeft, locale)}
              </p>
              <div
                className='bg-muted h-2 overflow-hidden rounded-sm'
                role='meter'
                aria-valuemin={0}
                aria-valuemax={tier.daily_tokens}
                aria-valuenow={freeLeft}
                aria-label={t('Free tokens left today')}
              >
                <div
                  className='bg-foreground h-full'
                  style={{
                    width: `${tier.daily_tokens ? (freeLeft / tier.daily_tokens) * 100 : 0}%`,
                  }}
                />
              </div>
              <p className='text-muted-foreground m-0 text-[13px]'>
                {t('of')} {formatNumber(tier.daily_tokens, locale)}{' '}
                {t('tokens')} · {t('tier')} {tier.name}
              </p>
            </section>
          )}

          {!dayQuery.isError && (
            <section
              className={card}
              aria-label={t('Usage in the last 24 hours')}
            >
              <h2 className='text-sm font-semibold'>
                {t('Usage in the last 24 hours')}
              </h2>
              <p className='m-0 font-mono text-[32px] leading-9 font-medium tracking-[-0.02em] tabular-nums'>
                {dayQuery.isLoading ? '…' : formatQuotaWithCurrency(day.quota)}
              </p>
              <p className='text-muted-foreground m-0 text-[13px]'>
                {formatNumber(day.count, locale)} {t('requests')}
              </p>
            </section>
          )}
        </div>
      </div>

      <section
        id='quickstart'
        className={cn(card, 'mt-6 scroll-mt-20')}
        aria-labelledby='mt-quickstart'
      >
        <h2 id='mt-quickstart' className='text-lg leading-6 font-semibold'>
          {t('Set it up in your tool')}
        </h2>
        <Quickstart baseUrl={baseUrl} />
      </section>
    </div>
    </div>
  )
}

export function Quickstart({
  baseUrl,
  model,
}: {
  baseUrl: string
  model?: string
}) {
  const { t } = useTranslation()
  const modelName = model || '[model]'
  const key = t('[your key]')
  const openCodeConfig = `{\n  "$schema": "https://opencode.ai/config.json",\n  "providers": {\n    "meteorite": {\n      "name": "meteorite",\n      "package": "@opencode/ai/providers/openai-compatible",\n      "env": ["METEORITE_API_KEY"],\n      "settings": { "baseURL": "${baseUrl}/v1" },\n      "models": {\n        "${modelName}": { "name": "${modelName}" }\n      }\n    }\n  }\n}`
  // Every tab: an intro line, the code to copy, and a check that the key works. The same seven
  // tools and order as the quickstart on meteorite.run/docs.
  const tabs: {
    id: string
    label: string
    intro: string
    code: string
    config?: string
    check: string
  }[] = [
    {
      id: 'claude',
      label: 'Claude Code',
      intro: t('In your terminal, before you run claude:'),
      code: `export ANTHROPIC_BASE_URL=${baseUrl}\nexport ANTHROPIC_AUTH_TOKEN=${key}\nclaude`,
      check: t(
        'Run /status and make sure the base URL shows {{url}}. If it does, the key works.',
        { url: baseUrl }
      ),
    },
    {
      id: 'cursor',
      label: 'Cursor',
      intro: t(
        'In Cursor: Settings → Models. Enter the OpenAI API Key, turn on Override OpenAI Base URL, then add the model below. The override applies to every model except Claude and Gemini, so turn it off again to use Cursor\'s own models.'
      ),
      code: `Override OpenAI Base URL: ${baseUrl}/v1\nOpenAI API Key: ${key}\nModel: ${modelName}`,
      check: t('Click Verify. If Cursor answers, the key works.'),
    },
    {
      id: 'cline',
      label: 'Cline',
      intro: t(
        'In Cline: choose OpenAI Compatible as the API Provider, then fill in the Base URL, API Key and Model ID below.'
      ),
      code: `Base URL: ${baseUrl}/v1\nAPI Key: ${key}\nModel ID: ${modelName}`,
      check: t(
        'Send one message in Cline. If an answer comes back, the key works.'
      ),
    },
    {
      id: 'opencode',
      label: 'OpenCode',
      intro: t(
        'In OpenCode: save this config as opencode.jsonc in your project folder, then export the key in your terminal before you run opencode.'
      ),
      code: `export METEORITE_API_KEY=${key}\nopencode`,
      config: openCodeConfig,
      check: t(
        'Run opencode, then pick the model from meteorite. If the model answers, the key works.'
      ),
    },
    {
      id: 'openai',
      label: 'OpenAI SDK',
      intro: t('In a Python file, use the OpenAI SDK:'),
      code: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${baseUrl}/v1",\n    api_key="${key}",\n)\nreply = client.chat.completions.create(\n    model="${modelName}",\n    messages=[{"role": "user", "content": "Hello"}],\n)\nprint(reply.choices[0].message.content)`,
      check: t('Run the script. If the answer prints, the key works.'),
    },
    {
      id: 'anthropic',
      label: 'Anthropic SDK',
      intro: t('In a Python file, use the Anthropic SDK:'),
      code: `import anthropic\n\nclient = anthropic.Anthropic(\n    base_url="${baseUrl}",\n    api_key="${key}",\n)\nreply = client.messages.create(\n    model="${modelName}",\n    max_tokens=256,\n    messages=[{"role": "user", "content": "Hello"}],\n)\nprint(reply.content[0].text)`,
      check: t('Run the script. If the answer prints, the key works.'),
    },
    {
      id: 'curl',
      label: 'curl',
      intro: t('In your terminal:'),
      code: `curl ${baseUrl}/v1/chat/completions \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model": "${modelName}", "messages": [{"role": "user", "content": "Hello"}]}'`,
      check: t('If the response contains choices, the key works.'),
    },
  ]
  return (
    <Tabs defaultValue='claude' className='min-w-0'>
      <TabsList
        variant='line'
        className='border-border h-auto w-full [scrollbar-width:none] justify-start gap-1 overflow-x-auto overflow-y-hidden border-b pb-2 group-data-horizontal/tabs:h-auto'
      >
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.id}
            value={tab.id}
            className='min-h-10 flex-none px-3 text-sm font-semibold'
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id} className='min-w-0'>
          <p className='text-muted-foreground mt-3 mb-3 text-sm'>{tab.intro}</p>
          <div className='bg-muted border-border relative flex min-w-0 flex-col-reverse rounded-md border sm:block'>
            <pre
              tabIndex={0}
              aria-label={t('Code for {{tool}}', { tool: tab.label })}
              className='focus-visible:outline-ring m-0 overflow-x-auto p-4 font-mono text-[13px] leading-5 focus-visible:outline-2 focus-visible:-outline-offset-2 sm:pe-24'
            >
              <code>{tab.code}</code>
            </pre>
            <div className='self-end p-2 sm:absolute sm:top-0 sm:right-0'>
              <CopyButton value={tab.code} aria-label={t('Copy')} />
            </div>
          </div>
          {tab.config && (
            <div className='bg-muted border-border relative mt-3 flex min-w-0 flex-col-reverse rounded-md border sm:block'>
              <pre
                tabIndex={0}
                aria-label={t('Code for {{tool}}', { tool: 'opencode.jsonc' })}
                className='focus-visible:outline-ring m-0 overflow-x-auto p-4 font-mono text-[13px] leading-5 focus-visible:outline-2 focus-visible:-outline-offset-2 sm:pe-24'
              >
                <code>{tab.config}</code>
              </pre>
              <div className='self-end p-2 sm:absolute sm:top-0 sm:right-0'>
                <CopyButton value={tab.config} aria-label={t('Copy')} />
              </div>
            </div>
          )}
          <p className='text-muted-foreground mt-3 mb-0 text-sm'>{tab.check}</p>
        </TabsContent>
      ))}
    </Tabs>
  )
}
