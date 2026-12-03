// 2026-12-03 の依頼の実測: §04 プラン説明に「簡易プレゼン」（YouTube KwhjJ_h7LK4）を足した。
// 使い方: NODE_PATH=/Users/hajime/.npm-global/lib/node_modules node scripts/verify-req1203.cjs
// 検証サーバは ENABLE_ACCESS_LOGS=false で起動する（本番の Supabase にテストのログを書かない）。
const { chromium } = require('playwright')
const { loginAsMember } = require('./_login.cjs')

const OUT = '/Users/hajime/Desktop/限定公開/_screenshots'
const BASE = process.env.BASE || 'http://localhost:3100'
const NEW_ID = 'KwhjJ_h7LK4'
const NEW_TITLE = '簡易プレゼン'
const PLAN_IDS = ['KUYqhhJ_VMY', '1Pf9pBZKcHs', 'AcxykSFFl4o', 'Q2aHPK7DaBE']
const CONTROL_TITLE = '【新規ABC 30分男性バージョン】' // 再生判定の陽性対照（既存で再生できている動画）

const results = []
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail })

// 再生中の判定: ダイアログのコントロールに「一時停止」があり、再生位置が 0:00 から進んでいる。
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

// カードを押して、再生が始まるまで最大 25 秒待つ。最後の状態を返す。
const playAndWait = async (page, sec, title) => {
  await sec.getByRole('button', { name: `${title}を全画面で再生` }).click()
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

  const sec = page.locator('#sec-04').locator('xpath=ancestor::section[1]')
  await sec.scrollIntoViewIfNeeded()
  const html = await sec.innerHTML()
  check('既存のプラン説明4本が残っている', PLAN_IDS.every((id) => html.includes(id)), PLAN_IDS.filter((id) => !html.includes(id)).join(','))
  check('簡易プレゼンの動画 ID が §04 にある', html.includes(NEW_ID))

  const text = await sec.innerText()
  const iLong = text.indexOf('ロングバージョン')
  const iShort = text.indexOf('ショートバージョン')
  const iKanni = text.indexOf(NEW_TITLE)
  check('見出しの順がロング→ショート→簡易プレゼン', iLong >= 0 && iShort > iLong && iKanni > iShort, `${iLong},${iShort},${iKanni}`)

  const card = sec.getByRole('button', { name: `${NEW_TITLE}を全画面で再生` })
  check('簡易プレゼンのカードが1枚', (await card.count()) === 1)
  const box = await card.boundingBox()
  check('375px でカードが初期表示の幅に収まる', box && box.x >= 0 && box.x + box.width <= 375, JSON.stringify(box))
  // 見出しとカードの題名の2つ。題名が1行で収まる（語の途中で割れない）
  const titleP = sec.locator('p', { hasText: new RegExp(`^${NEW_TITLE}$`) })
  const titleBoxes = await titleP.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { h: r.height, lh: parseFloat(getComputedStyle(e).lineHeight) || 20 } }))
  check('「簡易プレゼン」の見出しと題名が2つとも1行', titleBoxes.length === 2 && titleBoxes.every((b) => b.h <= b.lh * 1.5), JSON.stringify(titleBoxes))
  await sec.screenshot({ path: `${OUT}/req1203-sec04-375.png` })

  // 陰性対照: 押す前は再生中と判定されない
  check('押す前は再生中と判定されない（陰性対照）', !isPlaying(await playerState(page)))

  // 陽性対照: 既存のショート版が同じ判定で再生中になる
  const ctl = await playAndWait(page, sec, CONTROL_TITLE)
  check('既存の動画は再生中と判定される（陽性対照）', isPlaying(ctl), JSON.stringify({ ...ctl, src: undefined }))
  await closeDialog(page)

  const s = await playAndWait(page, sec, NEW_TITLE)
  check('簡易プレゼンのプレーヤーが KwhjJ_h7LK4 を読む', (s?.src || '').includes(NEW_ID), (s?.src || '').slice(0, 80))
  check('簡易プレゼンが実際に再生される（一時停止ボタン・再生位置が進む）', isPlaying(s), JSON.stringify({ ...s, src: undefined }))
  await page.screenshot({ path: `${OUT}/req1203-playing-375.png` })
  await closeDialog(page)
  check('閉じるとダイアログが消える', (await page.getByRole('dialog').count()) === 0)
  check('当サイト側の console エラー 0', consoleErrors.length === 0, consoleErrors.join(' / ').slice(0, 300))

  await browser.close()
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`)
  const fail = results.filter((r) => !r.ok).length
  console.log(fail ? `\n${fail} FAIL` : '\nALL PASS')
  process.exit(fail ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
