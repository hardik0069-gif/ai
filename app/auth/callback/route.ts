import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  const nextPath = request.nextUrl.searchParams.get('next') === '/staff/reset-password' ? '/staff/reset-password' : '/'
  if (!code) return NextResponse.redirect(new URL('/staff/login?reset=invalid', request.url))

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) return NextResponse.redirect(new URL('/staff/login?reset=expired', request.url))
  return NextResponse.redirect(new URL(nextPath, request.url))
}
