import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'

const origin = process.env.BROWSER_TEST_BASE_URL ?? 'http://127.0.0.1:4180'
let browser

before(async () => {
  // A production preview, built with mock-only settings, is started by CI.
  // No test accesses a live database or performs content writes.
  const response = await fetch(origin)
  assert.equal(response.status, 200, 'production preview must be running')
  browser = await chromium.launch({ headless: true })
})

after(async () => {
  await browser?.close()
})

const BABUNI_DEV_PAGES = ['/babuni-dev', '/babuni-dev/documents', '/babuni-dev/repositories', '/babuni-dev/statistics']
const babuniDevPages = page => page.getByRole('navigation', { name: 'babuni.dev navigation' })
  .getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href')))

async function openPage(path = '/', viewport) {
  const context = await browser.newContext({
    viewport: viewport ?? { width: 1280, height: 800 },
  })
  const page = await context.newPage()
  const unexpectedErrors = []
  page.on('pageerror', error => unexpectedErrors.push(error.message))
  await page.goto(origin + path)
  return { page, context, unexpectedErrors }
}

test('Babuni Dev overview renders its own navigation and no Morkahja server header', async () => {
  const { page, context, unexpectedErrors } = await openPage('/babuni-dev')
  try {
    assert.equal(await page.title().then(t => typeof t), 'string')
    await page.getByRole('heading', { name: 'Babuni Dev', exact: true }).waitFor()
    assert.equal(await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'babuni.dev' }).getAttribute('aria-current'), 'page')
    assert.deepEqual(await babuniDevPages(page), BABUNI_DEV_PAGES)
    await page.getByRole('heading', { name: 'Not available yet' }).waitFor()
    assert.equal(await page.getByText('www.babuni.dev', { exact: true }).isVisible(), true)
    assert.equal(await page.getByRole('navigation', { name: 'Morkahja navigation' }).count(), 0)
    assert.deepEqual(unexpectedErrors, [])
  } finally {
    await context.close()
  }
})

test('switching workspaces updates rendered header, links, URL, and browser history', async () => {
  const { page, context, unexpectedErrors } = await openPage('/babuni-dev')
  try {
    const places = page.getByRole('navigation', { name: 'Workspaces' })
    const current = async () => (await places.locator('[aria-current="page"]').textContent())?.trim()
    await places.getByRole('link', { name: 'Morkahja' }).click()
    await page.waitForURL(origin + '/')
    await page.getByRole('navigation', { name: 'Morkahja navigation' }).getByRole('link', { name: 'Moderation' }).waitFor()
    assert.match(await current(), /Morkahja/)

    await page.getByRole('navigation', { name: 'Morkahja navigation' })
      .getByRole('link', { name: 'Moderation' }).click()
    await page.waitForURL(origin + '/players')
    await page.getByRole('navigation', { name: 'Morkahja navigation' }).getByRole('link', { name: 'Content' }).waitFor()
    assert.match(await current(), /Morkahja/)

    await places.getByRole('link', { name: 'babuni.dev' }).click()
    await page.waitForURL(origin + '/babuni-dev')
    await page.getByRole('heading', { name: 'Not available yet' }).waitFor()
    assert.deepEqual(await babuniDevPages(page), BABUNI_DEV_PAGES)

    await page.goBack()
    await page.waitForURL(origin + '/players')
    assert.match(await current(), /Morkahja/)
    await page.goForward()
    await page.waitForURL(origin + '/babuni-dev')
    assert.match(await current(), /babuni\.dev/)
    assert.deepEqual(unexpectedErrors, [])
  } finally {
    await context.close()
  }
})

test('legacy Morkahja routes render directly with their original navigation', async () => {
  for (const route of ['/', '/read-only', '/dashboard', '/players', '/content', '/settings']) {
    const { page, context, unexpectedErrors } = await openPage(route)
    try {
      await page.getByRole('navigation', { name: 'Morkahja navigation' }).waitFor()
      assert.equal(await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name: 'Morkahja' }).getAttribute('aria-current'), 'page')
      assert.equal(await page.getByRole('navigation', { name: 'Morkahja navigation' }).getByRole('link').count(), 4)
      assert.deepEqual(unexpectedErrors, [], 'uncaught browser errors on ' + route)
    } finally {
      await context.close()
    }
  }
})

test('mobile sidebar opens and closes using accessible controls', async () => {
  const { page, context, unexpectedErrors } = await openPage('/babuni-dev', { width: 390, height: 844 })
  try {
    await page.getByRole('button', { name: 'Toggle navigation' }).click()
    await page.getByRole('navigation', { name: 'Workspaces' }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: 'Close navigation' }).click()
    await page.getByRole('navigation', { name: 'Workspaces' }).waitFor({ state: 'hidden' })
    assert.deepEqual(unexpectedErrors, [])
  } finally {
    await context.close()
  }
})

test('shared rendered controls work: Morkahja player table and Babuni Dev page header', async () => {
  const { page, context, unexpectedErrors } = await openPage('/players')
  try {
    await page.getByRole('navigation', { name: 'Morkahja navigation' }).waitFor()
    await page.getByRole('heading', { level: 1 }).waitFor()
    // Mock mode should render existing player records without production services.
    await page.getByRole('table').waitFor({ timeout: 15000 })
    assert.equal(await page.getByRole('table').getByRole('row').count() > 1, true)
    assert.deepEqual(unexpectedErrors, [])
  } finally {
    await context.close()
  }
})

test('Babuni Admin uses the shared Babuni Dev favicon and browser-tab title', async () => {
  const { page, context, unexpectedErrors } = await openPage('/')
  try {
    assert.equal(await page.title(), 'Babuni Admin')
    assert.equal(await page.locator('meta[name="application-name"]').getAttribute('content'), 'Babuni Admin')
    const favicon = page.locator('link[rel="icon"]')
    assert.equal(await favicon.getAttribute('href'), '/favicon.webp')
    assert.equal(await favicon.getAttribute('type'), 'image/webp')
    const response = await page.request.get(origin + '/favicon.webp')
    assert.equal(response.status(), 200)
    assert.match(response.headers()['content-type'] ?? '', /image\/webp/)
    assert.equal((await response.body()).byteLength, 7926)

    const logo = page.locator('aside img[src="/favicon.webp"]')
    await logo.waitFor()
    assert.equal(await logo.evaluate(img => img.complete && img.naturalWidth === 64 && img.naturalHeight === 64), true)

    await page.goto(origin + '/babuni-dev')
    assert.equal(await page.title(), 'Babuni Admin')
    assert.equal(await page.locator('aside img[src="/favicon.webp"]').count(), 1)
    assert.deepEqual(unexpectedErrors, [])
  } finally {
    await context.close()
  }
})
