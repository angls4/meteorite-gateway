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
import { api } from '@/lib/api'
// meteorite: QRIS and crypto top-up calls. The gateway passes them to the verification backend (D-156); the
// backend answers with plain JSON, and errors carry a `detail` or a `message`.

export type QrisStart = {
  id: string
  payment_url: string
  amount_usd: number
  base_idr: number
  fee_idr: number
  total_idr: number
}

export type QrisPending = {
  id: string
  provider: 'tako' | 'atlos'
  amount_usd: number
  total_idr: number | null
  fee_idr: number | null
  payment_url: string
  created_at: string
  // When the crypto invoice stops taking payments; Tako gives no expiry for QRIS.
  expires_at: string | null
}

export type CryptoStart = {
  id: string
  payment_url: string
  amount_usd: number
}

export async function startQris(amountUsd: number): Promise<QrisStart> {
  const res = await api.post('/api/meteorite/me/qris', { amount_usd: amountUsd })
  return res.data
}

export async function startCrypto(amountUsd: number): Promise<CryptoStart> {
  const res = await api.post('/api/meteorite/me/crypto', { amount_usd: amountUsd })
  return res.data
}

export async function cancelCrypto(id: string): Promise<void> {
  await api.post(`/api/meteorite/me/crypto/${encodeURIComponent(id)}/cancel`)
}

// meteorite: D-160, the wallet's top-up history
export const HISTORY_KEY = ['meteorite', 'topup', 'history']

export type TopupHistoryItem = {
  id: string
  created_at: string
  amount_usd: number
  // What the provider received in USD, and so what the balance got (D-161); null before payment
  paid_usd: number | null
  total_idr: number | null
  method: 'qris' | 'crypto' | 'test' | 'other'
  outcome:
    | 'waiting'
    | 'processing'
    | 'success'
    | 'short'
    | 'cancelled'
    | 'expired'
    | 'failed'
  asset: string | null
  network: string | null
  payment_url: string | null
}

export async function getTopupHistory(
  offset: number,
  limit: number
): Promise<{ items: TopupHistoryItem[]; has_more: boolean }> {
  const res = await api.get('/api/meteorite/me/topups', { params: { offset, limit } })
  return res.data
}

export async function getQrisPending(): Promise<{ pending: QrisPending[] }> {
  const res = await api.get('/api/meteorite/me/qris/pending')
  return res.data
}
