// meteorite: the news opt-in ticked on sign-up (R-032). The register request is left as it is;
// the choice waits in the browser and is sent to the account's preferences after the first
// sign-in.
import { api } from '@/lib/api'

type Reply<T> = { success: boolean; message?: string; data: T }
type Prefs = {
  email_news: boolean
  email_promotions: boolean
  time_zone: string
}

/** Set by the sign-up form when the news box is ticked; applied after the first sign-in. */
export const METEORITE_NEWS_OPT_IN_KEY = 'meteorite:news-opt-in'

/** Sends a news opt-in left by the sign-up form to the account, once. */
export async function applyPendingNewsOptIn(): Promise<void> {
  let pending = false
  try {
    pending = localStorage.getItem(METEORITE_NEWS_OPT_IN_KEY) === '1'
  } catch {
    return
  }
  if (!pending) {
    return
  }
  const res = await api.get<Reply<Prefs>>('/api/meteorite/me/preferences')
  if (!res.data.success) {
    return
  }
  await api.put('/api/meteorite/me/preferences', {
    ...res.data.data,
    email_news: true,
  })
  localStorage.removeItem(METEORITE_NEWS_OPT_IN_KEY)
}
