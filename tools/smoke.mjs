/**
 * Run from the project root with the built web/dist, Node 22+, Chrome and the
 * gem-quest Conda environment (including requirements.txt) activated.
 *
 *   npm install --prefix tools --no-save --no-package-lock playwright-core@1.66.0
 *   node tools/smoke.mjs
 *
 * Optional environment overrides: GEM_SMOKE_PYTHON, CHROME_PATH, GEM_SMOKE_DIR
 * (an existing scratch directory), GEM_SMOKE_PORT (default 8934). A fresh
 * local database is created exclusively and removed on exit. No real account,
 * external guide, browser profile or camera is used. No rebuild is performed.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile, open, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const root = fileURLToPath(new URL('..', import.meta.url))
const port = Number(process.env.GEM_SMOKE_PORT || 8934)
assert(Number.isInteger(port) && port > 1023 && port <= 65535)
const origin = 'http://127.0.0.1:' + port
const db = resolve(process.env.GEM_SMOKE_DIR || tmpdir(), 'agent-smoke.db')
const index = await readFile(resolve(root, 'web/dist/index.html'), 'utf8')
const catalog = JSON.parse(await readFile(resolve(root, 'server/content.json'), 'utf8'))
const errors = []

function serve() {
  return spawn(process.env.GEM_SMOKE_PYTHON || 'python', [
    '-B', '-m', 'uvicorn', 'server.main:app', '--host', '127.0.0.1',
    '--port', String(port), '--no-access-log', '--no-use-colors'
  ], {
    windowsHide: true, cwd: root, stdio: ['ignore', 'ignore', 'pipe'],
    env: {
      ...process.env, PYTHON_DOTENV_DISABLED: '1', PYTHONUTF8: '1',
      GEM_DATABASE_URL: 'sqlite:///' + db.replaceAll('\\', '/'),
      GEM_LLM_KEY: ' ', GEM_LLM_URL: ' ', GEM_LLM_MODEL: ' '
    }
  })
}

async function ready(server) {
  // Only connect after *our own* server bound the port. An occupied port fails.
  await new Promise((accept, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(Error('Server startup timeout. ' + output)), 25000)
    server.once('error', error => { clearTimeout(timer); reject(error) })
    server.once('exit', () => { clearTimeout(timer); reject(Error('Server exited. ' + output)) })
    server.stderr.on('data', buf => {
      output = (output + buf).slice(-5000)
      if (output.includes('Uvicorn running on ' + origin)) {
        clearTimeout(timer)
        accept()
      }
    })
  })
  const response = await fetch(origin + '/api/health', { redirect: 'error' })
  assert.deepEqual(await response.json(), { status: 'ok' })
}

async function visit(page) {
  page.setDefaultTimeout(8000)
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
    if (msg.type() === 'warning') console.warn(msg.text())
  })
  page.on('pageerror', err => errors.push(err.message))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    errors.push('Blocked non-local resource ' + route.request().url())
    return route.abort()
  })
  const button = (name, within = page) => within.getByRole('button', { name, exact: true })
  const click = (name, within) => button(name, within).click()
  const visible = selector => page.locator(selector).waitFor({ state: 'visible' })
  const heading = name => page.getByRole('heading', { name, exact: true }).waitFor()
  const header = page.locator('header')
  const dialog = page.getByRole('dialog')
  const profile = () => click('Profile', header)
  async function layout(label) {
    const issues = await page.evaluate(async () => {
      await document.fonts.ready
      const result = []
      for (const node of [document.documentElement, ...document.querySelectorAll('dialog[open]')]) {
        if (node.scrollWidth > node.clientWidth + 1) {
          result.push(node.tagName + ' spans ' + node.scrollWidth + 'px in ' + node.clientWidth + 'px')
        }
      }
      for (const image of document.images) {
        if (image.complete && !image.naturalWidth) result.push('Missing image ' + image.src)
      }
      return result
    })
    for (const issue of issues) errors.push(label + ': ' + issue)
  }
  const credentials = async () => {
    await dialog.getByLabel('Email').fill('smoke@example.invalid')
    await dialog.getByLabel('Password').fill('local-smoke-session')
  }

  const home = await page.goto(origin)
  assert.equal(await home.text(), index)
  await heading('Treasures of Tutankhamun')
  assert.equal(await header.locator('.points').textContent(), '0 XP')
  await layout('Desktop home')
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await layout('Home at ' + width)
  }
  await page.setViewportSize({ width: 1360, height: 900 })
  await click('Start quest')
  await visible('.route-row.ready')
  assert.equal(await page.locator('.route-row.locked').count(), 3)
  console.log('Guest started a four-stop quest')

  const clues = []
  for (let stop = 0; stop < 4; stop++) {
    await click('Explore without camera')
    await button('Take challenge').waitFor()
    if (stop === 1) {
      await page.reload()
      await button('Take challenge').waitFor()
    }
    const title = await page.locator('.stop h2').innerText()
    const item = catalog.find(i => title.endsWith(i.name.en))
    assert(item, 'Unknown stop ' + title)
    await click('Take challenge')
    const question = await page.locator('.challenge h3').innerText()
    await layout('Challenge ' + (stop + 1))
    const source = item.challenges.find(q => q.question.en === question)
    // The fourth question combines two clues from the actual route.
    const correct = source ? source.options[source.correct].en : clues.at(-1) + ' · ' + item.clue.en
    const answers = page.locator('.answer')
    const labels = await answers.evaluateAll(buttons => buttons.map(b => b.textContent.slice(1).trim()))
    const which = labels.indexOf(correct)
    assert(which >= 0, 'Missing expected answer for ' + question)
    if (!stop) {
      await click('Show hint')
      await visible('.hint')
      await answers.nth((which + 1) % labels.length).click()
      await visible('.answer.wrong:disabled')
      assert.match(await page.locator('.hint').innerText(), /Try again/)
    }
    await answers.nth(which).click()
    await visible('.win .clue')
    assert((await page.locator('.win .clue').textContent()).includes(item.clue.en))
    clues.push(item.clue.en)
    console.log('Solved', item.id, await page.locator('.win h2').innerText())
    if (stop < 3) await click('Next mission')
  }
  await click('See my journey')
  await heading('Achievements')
  await layout('Achievements')
  assert.equal(await header.locator('.points').textContent(), '135 XP')
  assert.equal(await page.locator('.badge.unlocked').count(), 3)
  await page.locator('.history summary').click()
  assert.equal(await page.locator('.history').getByText(/Manual/).count(), 4)
  await click('Save progress to an account')
  await dialog.getByLabel('Display name').fill('Smoke Explorer')
  await layout('Sign-up')
  await credentials()
  await click('Create account', dialog)
  await heading('Smoke Explorer')
  await profile()
  await click('Sign out', dialog)
  await heading('Treasures of Tutankhamun')
  assert.equal(await header.locator('.points').textContent(), '0 XP')
  await profile()
  await click('Sign in', dialog)
  await credentials()
  await click('Sign in', dialog)
  await heading('Smoke Explorer')
  assert.equal(await page.locator('.history').count(), 1)
  assert.equal(await header.locator('.points').textContent(), '135 XP')
  console.log('Guest conversion, sign-out, sign-in, XP and achievement history passed')

  async function ask(question, n, arabic = false) {
    await page.getByRole('textbox').fill(question)
    await click(arabic ? 'إرسال' : 'Send')
    const message = page.locator('.bubble.assistant').nth(n)
    await message.getByText(arabic ? 'الدليل المحلي' : 'Local guide').waitFor()
    await message.locator('summary').click()
    assert.match(await message.locator('.sources a').first().getAttribute('href'), /^https?:\/\//)
    return message.locator('div[dir="auto"]').innerText()
  }
  await click('AI guide', header)
  assert.match(await ask('Who was Tutankhamun?', 0), /Tutankhamun/i)
  assert.match(await ask('Who found his tomb?', 1), /Carter/i)
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Switch to Arabic', header)
  await visible('html[lang=ar][dir=rtl]')
  assert.match(await ask('ما معنى العنخ؟', 0, true), /الحياة/)
  await layout('Arabic guide')
  await page.reload()
  await visible('html[lang=ar][dir=rtl]')
  await click('استكشف', header)
  await click('تخصيص')
  await click('الهيروغليفية', dialog)
  await click('15 د', dialog)
  await click('سهل', dialog)
  await layout('Arabic quest planner')
  await click('عرض المسار', dialog)
  await visible('.preview')
  const preview = await dialog.locator('.preview li').allTextContents()
  assert.equal(preview.length, 2)
  await layout('Arabic route preview')
  await click('ابدأ المغامرة', dialog)
  await visible('.route-row.ready')
  const stops = await page.locator('.route-row').allTextContents()
  assert.deepEqual(stops.length, preview.length)
  assert(stops.every((label, i) => label.includes(preview[i])))
  await click('استكشف بدون كاميرا')
  await click('ابدأ التحدي')
  await click('أظهر تلميحًا')
  await visible('.hint')
  await layout('Arabic hint')
  assert.equal(await page.locator('.route-row').count(), 2)
  assert.match(await page.locator('.challenge h3').textContent(), /[ء-ي]/)
  await click('استكشف', header)
  await click('ابدأ تحدّي اليوم')
  await visible('.route-row.ready')
  assert.equal(await page.locator('.route-row').count(), 1)
  await click('استكشف', header)
  await click(/^استكمل/)
  await button('ابدأ التحدي').waitFor()
  assert.equal(await page.locator('.route-row').count(), 2)
  console.log('Cited local guide, Arabic RTL, preferences, daily interruption and resume passed')
}

let browser, child, stopped
await (await open(db, 'wx')).close()
try {
  child = serve()
  stopped = new Promise(done => child.once('close', done))
  process.once('exit', () => { if (child.exitCode === null && !child.killed) child.kill() })
  await ready(child)
  const chrome = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }
  browser = await chromium.launch({ ...chrome, headless: true })
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 }, serviceWorkers: 'block' })
  await visit(page)
  assert.deepEqual(errors, [], 'Unexpected browser or HTTP errors')
  console.log('Smoke test passed. No console or HTTP errors.')
} finally {
  if (errors.length) console.error(errors)
  await browser?.close().catch(() => {})
  if (child?.exitCode === null) child.kill()
  await stopped
  await rm(db, { force: true })
}
