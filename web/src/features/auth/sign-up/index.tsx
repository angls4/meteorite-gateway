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
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { AuthLayout } from '../auth-layout'
import { TermsFooter } from '../components/terms-footer'
import { SignUpForm } from './components/sign-up-form'

export function SignUp() {
  const { t } = useTranslation()

  return (
    <AuthLayout>
      <div className='grid gap-6'>
        <div className='grid gap-2'>
          <h1 className='text-2xl leading-8 font-semibold tracking-[-0.01em]'>
            {t('Sign up')}
          </h1>
          <p className='text-muted-foreground m-0 text-sm'>
            {t(
              'GitHub and Google accounts are verified straight away. With email, you get free tokens once your email is verified.'
            )}
          </p>
        </div>

        <SignUpForm />

        <p className='text-muted-foreground m-0 text-sm'>
          {t('Already have an account?')}{' '}
          <Link
            to='/sign-in'
            className='text-accent-text font-medium underline underline-offset-4'
          >
            {t('Sign in')}
          </Link>
        </p>

        <TermsFooter />
      </div>
    </AuthLayout>
  )
}
