// 2026-12-14 の依頼の実測: ① §09 福利厚生の担当名を「島泉（しまいずみ）」に、② §08 製品の4本を新しい動画に差し替えた。
// 同日の返事で、BELLEQUAGE のカード名から「UV入り」を外した（製品（BELLEQUAGE））。
// 使い方: NODE_PATH=/Users/hajime/.npm-global/lib/node_modules node scripts/verify-req1214.cjs
// 検証サーバは ENABLE_ACCESS_LOGS=false で起動する（本番の Supabase にテストのログを書かない）。
const { chromium } = require('playwright')
const { loginAsMember } = require('./_login.cjs')

const OUT = '/Users/hajime/Desktop/限定公開/_screenshots'
const BASE = process.env.BASE || 'http://localhost:3100'

// タブ名 → カードの題名・新しい ID・古い ID（YouTube 上の題名で対応を確かめた）
const PRODUCTS = [
  { tab: 'パーソナル', title: '製品（パーソナル）', id: 'X7cbhRuqnrY', old: 'tuSEuVC6SQU' },
  { tab: '全15品', title: '製品（プロダクト全15品）', id: 'Y6ILAOhIN2k', old: '4gJvVLprXJg' },
  { tab: 'BELLEQUAGE', title: '製品（BELLEQUAGE）', id: 'tWb17YC0Nao', old: 'XOo-ifRXVBw' },
  { tab: 'インナーケア', title: '製品（インナーケア）', id: 'IBFgMye1O1U', old: 'cbi5ySSheBA' },
]
const NEW_TANTO = '担当：島泉（しまいずみ）'
const OLD_TANTO = '担当：丹治郁子（たんじいくこ）'
const CONTROL_TITLE = 'FA' // 再生判定の陽性対照（今回触っていない §09 の動画）

const results = []
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail })

const isPlaying = (s) => !!s && s.hasDialog && s.pauseLabel && s.cur !== '0:00' && s.cur !== '' && s.dur !== '0:00'
if (!isPlaying({ hasDialog: true, pauseLabel: true, cur: '0:03', dur: '12:00' })) throw new Error('control+ failed')
if (isPlaying({ hasDialog: false, pauseLabel: false, cur: '', dur: '' })) throw new Error('control- (closed) failed')
if (isPlaying({ hasDialog: true, pauseLabel: true, cur: '0:00', dur: '0:00' })) throw new Error('control- (not started) failed')

const playerState = (page) => page.evaluate(() => {
  const dlg = document.querySelector('[role="dialog"]')
  if (!dlg) return { hasDialog: false }
  const labels = [...dlg.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || '')
  const times = [...dlg.querySelectorAll('span.tabular-nums')].map((e) => e.textContent.trim())
  const src = dlg.querySelector('iframe')?.src || ''
  return { hasDialog: true, pauseLabel: labels.includes('一時停止'), cur: times[0] || '', dur: times[1] || '', src }
})

const playAndWait = async (page, sec, title) => {
  await sec.getByRole('button', { name: `${title}を全画面で再生`, exact: true }).click()
  let s = null
  for (let i = 0; i < 25; i++) {
    await page.waitForTimeout(1000)
    s = await playerState(page)
    if (isPlaying(s)) break
  }
  return s
}

const closeDialog = async (page) => {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
}

;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const consoleErrors = []
  page.on('console', (m) => {
    const url = m.location().url || ''
    if (m.type() === 'error' && !/youtube|ytimg|google|doubleclick/.test(url)) consoleErrors.push(m.text())
  })

  const status = await loginAsMember(page, BASE)
  check('会員ログイン 200', status === 200, `status=${status}`)
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })

  // ── ① §09 福利厚生の担当名 ──
  const sec09 = page.locator('#sec-09').locator('xpath=ancestor::section[1]')
  await sec09.scrollIntoViewIfNeeded()
  const t09 = await sec09.innerText()
  check('§09 に「担当：島泉（しまいずみ）」がある', t09.includes(NEW_TANTO))
  check('§09 に旧担当「丹治郁子（たんじいくこ）」が無い（陰性）', !t09.includes(OLD_TANTO))
  // 2列のタイルでは「名前（ふりがな）」は名前／ふりがなの2行に組まれる（既存の担当も同じ）。今回の行が既存と同じ高さで、幅に収まること。
  const tantoP = sec09.locator('p', { hasText: NEW_TANTO })
  const box = (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height, lh: parseFloat(getComputedStyle(e).lineHeight) || 18 } })
  const tb = await tantoP.evaluateAll(box)
  const ref = await sec09.locator('p', { hasText: '担当：中村正人（なかむらまさと）' }).evaluateAll(box)
  check('担当名が1つ・既存の担当（中村正人）と同じ2行以内の高さ・375px に収まる',
    tb.length === 1 && ref.length === 1 && tb[0].h === ref[0].h && tb[0].h <= tb[0].lh * 2.5 && tb[0].x >= 0 && tb[0].x + tb[0].w <= 375,
    JSON.stringify({ tb, ref }))
  await tantoP.first().scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${OUT}/req1214-sec09-375.png` })

  // ── ② §08 製品の4本 ──
  const sec08 = page.locator('#sec-08').locator('xpath=ancestor::section[1]')
  await sec08.scrollIntoViewIfNeeded()
  const tabNames = await sec08.getByRole('tab').allInnerTexts().catch(() => [])
  const tabBtns = tabNames.length ? sec08.getByRole('tab') : sec08.locator('button', { hasText: /^(パーソナル|全15品|BELLEQUAGE|インナーケア)$/ })
  const tabBoxes = await tabBtns.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), x: r.x, r: r.x + r.width } }))
  check('製品のタブが4つ・並びがパーソナル→全15品→BELLEQUAGE→インナーケア',
    tabBoxes.map((b) => b.t).join('|') === PRODUCTS.map((p) => p.tab).join('|'), JSON.stringify(tabBoxes.map((b) => b.t)))
  check('4つのタブが 375px の初期表示に収まる', tabBoxes.length === 4 && tabBoxes.every((b) => b.x >= 0 && b.r <= 375), JSON.stringify(tabBoxes))

  // 陰性対照: 押す前は再生中と判定されない
  check('押す前は再生中と判定されない（陰性対照）', !isPlaying(await playerState(page)))

  // 陽性対照: 今回触っていない §09 FA が同じ判定で再生中になる
  await sec09.scrollIntoViewIfNeeded()
  const ctl = await playAndWait(page, sec09, CONTROL_TITLE)
  check('既存の動画（§09 FA）は再生中と判定される（陽性対照）', isPlaying(ctl), JSON.stringify({ ...ctl, src: undefined }))
  await closeDialog(page)

  for (const p of PRODUCTS) {
    await sec08.scrollIntoViewIfNeeded()
    await tabBtns.filter({ hasText: new RegExp(`^${p.tab}$`) }).first().click()
    await page.waitForTimeout(600)
    const html = await sec08.innerHTML()
    check(`[${p.tab}] 新しい ID ${p.id} が出る`, html.includes(p.id))
    check(`[${p.tab}] 古い ID ${p.old} が出ない（陰性）`, !html.includes(p.old))
    const s = await playAndWait(page, sec08, p.title)
    check(`[${p.tab}] プレーヤーが ${p.id} を読む`, (s?.src || '').includes(p.id), (s?.src || '').slice(0, 80))
    check(`[${p.tab}] 実際に再生される`, isPlaying(s), JSON.stringify({ ...s, src: undefined }))
    if (p.tab === 'パーソナル') await page.screenshot({ path: `${OUT}/req1214-playing-375.png` })
    await closeDialog(page)
  }
  // 2026-12-14 の返事: BELLEQUAGE のカード名から「UV入り」を外す
  await sec08.scrollIntoViewIfNeeded()
  await tabBtns.filter({ hasText: /^BELLEQUAGE$/ }).first().click()
  await page.waitForTimeout(600)
  const belleTitles = await sec08.locator('p', { hasText: /^製品（BELLEQUAGE/ }).allInnerTexts()
  check('BELLEQUAGE のカード名が「製品（BELLEQUAGE）」ちょうど1つ', belleTitles.length === 1 && belleTitles[0].trim() === '製品（BELLEQUAGE）', JSON.stringify(belleTitles))
  check('ページ全体に「UV入り」が無い（陰性）', !(await page.content()).includes('UV入り'))
  await sec08.screenshot({ path: `${OUT}/req1214-sec08-belle-375.png` })
  await tabBtns.filter({ hasText: /^インナーケア$/ }).first().click()
  await page.waitForTimeout(600)
  await sec08.screenshot({ path: `${OUT}/req1214-sec08-375.png` })

  // 全体で古い ID が残っていないこと（§13 はもともと別の ID）
  const whole = await page.content()
  const leftovers = PRODUCTS.map((p) => p.old).filter((id) => whole.includes(id))
  check('ページ全体に製品の古い ID が残っていない', leftovers.length === 0, leftovers.join(','))
  check('閉じるとダイアログが消える', (await page.getByRole('dialog').count()) === 0)
  check('当サイト側の console エラー 0', consoleErrors.length === 0, consoleErrors.join(' / ').slice(0, 300))

  await browser.close()
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`)
  const fail = results.filter((r) => !r.ok).length
  console.log(fail ? `\n${fail} FAIL` : '\nALL PASS')
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
