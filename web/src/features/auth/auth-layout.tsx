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
// meteorite: the Observatory AuthScreen layout. The wordmark sits above one
// card; the system name and logo from the fork's settings are not shown here.
import { MeteoriteWordmark } from '@/components/layout/components/meteorite-user-header'

type AuthLayoutProps = {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  return (
    <div className='bg-background text-foreground flex min-h-svh flex-col items-center px-4 py-10 sm:py-16'>
      <MeteoriteWordmark className='mb-8' />
      <main className='bg-card border-border w-full max-w-[420px] rounded-lg border p-6 sm:p-8'>
        {children}
      </main>
    </div>
  )
}
