import { expect, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'

export const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env
export const connect = (key = SUPABASE_PUBLISHABLE_KEY!) =>
  createClient(SUPABASE_URL!, key, { auth: { persistSession: false } })
export const admin = connect(SUPABASE_SECRET_KEY!)

/** Where the browser keeps its Supabase session. */
export const tokenKey = `sb-${new URL(SUPABASE_URL!).hostname.split('.')[0]}-auth-token`

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const rack = (page: Page) => page.locator('.rack')

let count = 0
export const unique = (name: string) => `${name} ${Date.now().toString(36).slice(-4)}${process.pid % 100}${count++}`

/**
 * Someone who has signed in. Google and Apple cannot be tested, so with a password.
 * Without a name if that is null.
 */
export async function member({ name = unique('წევრი'), rating = 1200 }: { name?: string | null; rating?: number } = {}) {
  const email = `${crypto.randomUUID()}@example.com`
  const password = crypto.randomUUID()
  const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  const client = connect()
  const { data: login } = await client.auth.signInWithPassword({ email, password })
  const id = data.user!.id
  if (name) expect((await admin.from('profiles').insert({ player: id, name, rating })).error).toBeNull()
  return { id, name: name ?? '', client, session: login.session! }
}
export type Member = Awaited<ReturnType<typeof member>>

/** A page of a new browser in which this player, or nobody, has signed in. */
export async function browserOf(browser: Browser, player: Pick<Member, 'session'> | null) {
  const context = await browser.newContext()
  if (player) {
    await context.addInitScript(
      ([key, value]) => {
        // Only once, so that signing out lasts.
        if (!sessionStorage.getItem('given')) localStorage.setItem(key!, value!)
        sessionStorage.setItem('given', 'yes')
      },
      [tokenKey, JSON.stringify(player.session)],
    )
  }
  return context.newPage()
}

/** Starts a game with a friend from the menu. */
export async function invite(page: Page, limit?: string) {
  await button(page, 'მეგობართან').click()
  if (limit) await page.getByRole('dialog').getByText(limit).click()
  await button(page, 'მოიწვიეთ მეგობარი').click()
}
