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
import { useTranslation } from 'react-i18next'

// meteorite: the one line under the auth forms, shown on every auth page
// (Observatory AuthScreen). It states that prompts are not stored and links
// to the terms and privacy text.
export function TermsFooter() {
  const { t } = useTranslation()

  return (
    <p className='text-muted-foreground m-0 text-sm'>
      {t(
        'We do not store your prompts or answers. The routers we use say they do not store them either.'
      )}{' '}
      <a
        href='/user-agreement'
        className='text-accent-text underline underline-offset-4'
      >
        {t('Terms and privacy')}
      </a>
    </p>
  )
}
