import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { chromium, devices, webkit } from 'playwright'
import { demoDir, exportDemoStatic } from './demo-static.mjs'
import { checkDecorationActivity, checkTouchHoverInert } from './demo-runtime-motion.mjs'
import { reachesState } from './wait-for-state.mjs'

const failures = []

function assert(ok, label, detail = '') {
  if (!ok) failures.push(`${label}${detail ? ` (${detail})` : ''}`)
}

function contentType(filePath) {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8'
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8'
  if (filePath.endsWith('.js')) return 'application/javascript; charset=utf-8'
  if (filePath.endsWith('.svg')) return 'image/svg+xml'
  if (filePath.endsWith('.png')) return 'image/png'
  if (filePath.endsWith('.ico')) return 'image/x-icon'
  if (filePath.endsWith('.webmanifest')) return 'application/manifest+json'
  return 'application/octet-stream'
}

async function withStaticServer(root, run) {
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1')
      const pathname = decodeURIComponent(url.pathname)
      let filePath = path.normalize(path.join(root, pathname))
      const relativePath = path.relative(root, filePath)
      if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        response.writeHead(403)
        response.end('Forbidden')
        return
      }
      const stat = await fs.stat(filePath).catch(() => null)
      if (stat?.isDirectory()) filePath = path.join(filePath, 'index.html')
      const body = await fs.readFile(filePath)
      response.writeHead(200, { 'content-type': contentType(filePath) })
      response.end(body)
    } catch {
      response.writeHead(404)
      response.end('Not found')
    }
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

async function exposePalette(page) {
  await page.evaluate(() => {
    document.body.scrollTop = 80
    document.body.dispatchEvent(new Event('scroll'))
  })
  await page.waitForFunction(() => document.querySelector('[data-floating-surface-palette]').dataset.visible === 'true')
}

async function readPaletteFocusState(page) {
  return page.evaluate(() => {
    const palette = document.querySelector('[data-floating-surface-palette]')
    const slider = palette.querySelector('[data-color-slider] input')
    return {
      visible: palette.dataset.visible === 'true',
      surface: document.documentElement.dataset.surface,
      sliderIsTabStop: slider.tabIndex === 0,
      sliderIsFocused: document.activeElement === slider,
      focusedEffect: document.activeElement?.name === 'example-effect' ? document.activeElement.value : undefined,
      effectTabStops: Array.from(palette.querySelectorAll('input[name="example-effect"], input[name="example-progressive"]')).filter(input => input.tabIndex === 0).map(input => input.value),
    }
  })
}

async function hidePalette(page) {
  await page.evaluate(() => {
    document.body.scrollTop = 0
    document.body.dispatchEvent(new Event('scroll'))
  })
  await page.waitForFunction(() => document.querySelector('[data-floating-surface-palette]').dataset.visible === 'false')
}

async function checkPaletteTabOrder(page, label) {
  const hidden = await readPaletteFocusState(page)
  assert(!hidden.visible && hidden.surface === 'graphite' && !hidden.sliderIsTabStop && hidden.effectTabStops.length === 0,
    `${label}: hidden palette stays out of the Tab order`, JSON.stringify(hidden))

  await page.locator('.footer-social-links a').last().evaluate((element) => element.focus({ preventScroll: true }))
  await exposePalette(page)
  await page.keyboard.press('Tab')
  const effectEntry = await readPaletteFocusState(page)
  assert(effectEntry.focusedEffect === 'fade',
    `${label}: Tab enters the palette on the selected effect`, JSON.stringify(effectEntry))
  await page.keyboard.press('Tab')
  const sliderEntry = await readPaletteFocusState(page)
  assert(sliderEntry.sliderIsFocused, `${label}: the next Tab reaches the color slider`, JSON.stringify(sliderEntry))

  await page.evaluate(() => document.activeElement.blur())
  await hidePalette(page)
  const hiddenAgain = await readPaletteFocusState(page)
  assert(!hiddenAgain.sliderIsTabStop && hiddenAgain.effectTabStops.length === 0,
    `${label}: palette leaves the Tab order when it hides again`, JSON.stringify(hiddenAgain))
}

async function dragColorSlider(page, progress) {
  const box = await page.locator('[data-color-slider]').boundingBox()
  const thumb = page.locator('[data-color-slider-thumb]')
  const size = await thumb.evaluate(element => element.offsetWidth)
  const start = await thumb.boundingBox()
  const horizontal = box.width > box.height
  const x = horizontal ? box.x + size / 2 + progress * (box.width - size) : box.x + box.width / 2
  const y = horizontal ? box.y + box.height / 2 : box.y + size / 2 + progress * (box.height - size)
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 6 })
  const hasColorLag = await page.evaluate(() => [document.body, document.querySelector('.lexicon-word')]
    .some(element => element.getAnimations().some(animation =>
      animation instanceof CSSTransition && animation.transitionProperty.endsWith('color'))))
  await page.mouse.up()
  return hasColorLag
}

async function checkMobileDock(page, label) {
  const palette = page.locator('[data-floating-surface-palette]')
  const box = await palette.boundingBox()
  const viewport = page.viewportSize()
  const atBottom = box.y > viewport.height * 0.8 && box.y + box.height <= viewport.height
  assert(atBottom && box.x >= 0 && box.x + box.width <= viewport.width,
    `${label}: the dock fits along the bottom of the viewport`, JSON.stringify(box))
  const effects = palette.locator('input[name="example-effect"]')
  if (await palette.locator('input[value="blur"]').isDisabled()) return
  const [fade, blur, both] = await effects.evaluateAll(inputs => inputs.map(input => {
    const rect = input.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  }))
  await page.mouse.move(fade.x, fade.y)
  await page.mouse.down()
  await page.mouse.move(blur.x, blur.y)
  assert(await page.locator('[data-advanced-effects] input[value="blur"]').isChecked(),
    `${label}: dragging across Blur previews it before release`)
  await page.mouse.move(both.x, both.y)
  await page.mouse.up()
  assert(await palette.locator('input[value="both"]').isChecked(),
    `${label}: the dock keeps the effect under the pointer at release`)
  await palette.locator('input[value="fade"]').check()
}

async function checkPalette(page, label, mobile) {
  await exposePalette(page)
  await page.evaluate(() => Promise.all(document.querySelector('[data-floating-surface-palette]').getAnimations().map((animation) => animation.finished)))
  if (mobile) await checkMobileDock(page, label)
  const read = () => page.evaluate(() => {
    const slider = document.querySelector('[data-color-slider] input')
    const caption = document.querySelector('[data-palette-caption]')
    const visibleParts = caption.querySelectorAll('[aria-hidden="true"]')
    const name = Array.from(visibleParts, part => part.textContent).join('') || caption.textContent
    return {
      value: slider.value,
      description: slider.getAttribute('aria-valuetext'),
      surface: document.documentElement.dataset.surface,
      background: getComputedStyle(document.documentElement).getPropertyValue('--demo-page-bg').trim(),
      caption: name.replaceAll('\u00a0', ' '),
      captionState: caption.dataset.state,
    }
  })
  const hasColorLag = await dragColorSlider(page, 104 / 360)
  assert(!hasColorLag, `${label}: the page and list track the slider without trailing color transitions`)
  const preset = await read()
  assert(preset.value === '100' && preset.surface === 'cobalt', `${label}: dragging near a preset snaps to it`, JSON.stringify(preset))
  assert(preset.captionState === 'open' && preset.caption === 'Harvest Moon', `${label}: the caption shows the palette name`, JSON.stringify(preset))
  assert(preset.description === 'Harvest Moon, cobalt and amber', `${label}: the slider describes both colors with the palette name`, JSON.stringify(preset))
  await dragColorSlider(page, 150 / 360)
  const blend = await read()
  assert(blend.background !== preset.background && blend.caption !== preset.caption, `${label}: positions between presets get their own colors`, JSON.stringify(blend))
  assert(blend.description.startsWith(`${blend.caption}, `), `${label}: only the current palette name appears after dragging`, JSON.stringify(blend))
  await page.waitForFunction(() => !document.querySelector('[data-palette-caption]').dataset.state, null, { timeout: 4000 })
  await dragColorSlider(page, 0)
  await hidePalette(page)
}

async function checkStillBackground(page, label) {
  const { width, height } = page.viewportSize()
  const capture = async (hideBackground = false) => {
    const style = await page.addStyleTag({
      content: `main, .palette-dock, .floating-surface-palette { opacity: 0 !important; transition: none !important }
        ${hideBackground ? '.demo-wave-field, body::before { display: none !important }' : ''}`,
    })
    try {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      return await page.screenshot({
        clip: { x: 12, y: 12, width: width - 24, height: height - 24 },
        scale: 'css',
      })
    } finally {
      await style.evaluate(element => element.remove())
    }
  }

  const start = await capture()
  for (const percent of [50, 100]) {
    const position = await page.evaluate(async percent => {
      const body = document.body
      const end = body.scrollHeight - body.clientHeight
      body.scrollTop = Math.round(percent * end / 100)
      body.dispatchEvent(new Event('scroll'))
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return Math.round(100 * body.scrollTop / (body.scrollHeight - body.clientHeight))
    }, percent)
    assert(position === percent, `${label}: page reaches ${percent}% scroll`, `at ${position}%`)
    const after = await capture()
    assert(start.equals(after), `${label}: background stays fixed at ${percent}% scroll`)
  }
  const plain = await capture(true)
  assert(!start.equals(plain), `${label}: the background paints visible detail`)
  await hidePalette(page)
}

async function readPageState(page) {
  return page.evaluate(() => {
    const rail = document.querySelector('[data-demo="rail"]')
    const cards = Array.from(rail?.querySelectorAll('.rail-card') ?? [])
    const selected = cards.find((card) => card.getAttribute('aria-selected') === 'true')
    const recede = cards.find((card) => card.querySelector('.rail-card-label')?.textContent.trim() === 'Recede')
    const railRect = rail?.getBoundingClientRect()
    const recedeRect = recede?.getBoundingClientRect()
    const masthead = document.querySelector('.masthead-lockup')
    const doc = document.documentElement
    const duplicateIds = Array.from(document.querySelectorAll('[id]'))
      .map((element) => element.id)
      .filter((id, index, ids) => ids.indexOf(id) !== index)
    const unnamedButtons = Array.from(document.querySelectorAll('button')).filter((button) => {
      return !button.textContent.trim() && !button.getAttribute('aria-label')
    })
    const waveBefore = getComputedStyle(document.body, '::before')
    const waveField = document.querySelector('[data-demo-wave-field]')
    const canvas = document.querySelector('[data-demo-swell]')
    const gl = canvas?.getContext('webgl')
    const wavePath = document.querySelector('[data-demo-wave-path]')
    const wavePattern = document.querySelector('[data-demo-wave-pattern]')

    return {
      bodyIsScroller: document.body.scrollHeight > document.body.clientHeight + 8,
      scriptsLoaded: Boolean(window.demoAnimations?.animate),
      motionMode: doc.dataset.motionAnimations,
      mastheadMarginLeft: masthead ? getComputedStyle(masthead).marginLeft : '',
      selectedRail: selected?.querySelector('.rail-card-label')?.textContent.trim() ?? '',
      recedeLeftFromRail: railRect && recedeRect ? Number((recedeRect.left - railRect.left).toFixed(2)) : null,
      verticalRows: document.querySelectorAll('[data-demo="list"] .lexicon-row').length,
      advancedLabel: document.querySelector('[data-fade-option-label]')?.getAttribute('aria-label') ?? '',
      advancedScrollLeft: document.querySelector('[data-demo="type-specimen"]')?.scrollLeft,
      advancedScrollTop: document.querySelector('[data-demo="type-specimen"]')?.scrollTop,
      edgePressed: Array.from(document.querySelectorAll('[data-fade-edge-toggle]'))
        .map((button) => button.getAttribute('aria-pressed'))
        .join(','),
      easedLine: Boolean(document.querySelector('.eased-curve-active')),
      scrollAwareThumb: Boolean(document.querySelector('.scroll-aware-thumb')),
      composableTokens: document.querySelectorAll('.kin-tok').length,
      documentOverflowX: doc.scrollWidth - doc.clientWidth,
      duplicateIdCount: duplicateIds.length,
      unnamedButtonCount: unnamedButtons.length,
      railRole: rail?.getAttribute('role') ?? '',
      edgeGroupRole: document.querySelector('.edge-toggle-group')?.getAttribute('role') ?? '',
      waveMode: doc.dataset.waveField ?? '',
      swellSupported: Boolean(gl?.getExtension('OES_standard_derivatives')),
      swellVisible: Boolean(canvas?.clientWidth && canvas.clientHeight),
      waveBeforeImage: waveBefore.backgroundImage,
      waveBeforeDisplay: waveBefore.display,
      waveBeforeWillChange: waveBefore.willChange,
      waveFieldDisplay: waveField ? getComputedStyle(waveField).display : '',
      wavePathD: wavePath?.getAttribute('d') ?? '',
      wavePatternHeight: wavePattern?.getAttribute('height') ?? '',
      movingWillChange: {
        railCard: getComputedStyle(document.querySelector('.rail-card')).willChange,
        easedLine: getComputedStyle(document.querySelector('.eased-curve-active')).willChange,
        token: getComputedStyle(document.querySelector('.kin-tok')).willChange,
      },
    }
  })
}

async function runInteractions(page, label) {
  await exposePalette(page)
  await page.locator('[data-color-slider] input').focus()
  await page.keyboard.press('ArrowRight')
  const keyboardColor = await page.evaluate(() => {
    const slider = document.querySelector('[data-color-slider] input')
    return { value: slider.value, name: slider.getAttribute('aria-valuetext') }
  })
  assert(keyboardColor.value === '5' && keyboardColor.name === 'Lava Field, graphite and coral', `${label}: arrow keys move the color slider without snapping back`, JSON.stringify(keyboardColor))
  const focusOutline = await page.evaluate(() => getComputedStyle(document.querySelector('[data-color-slider-thumb]')).outlineStyle)
  assert(focusOutline !== 'none', `${label}: keyboard focus is visible on the color slider`, focusOutline)

  await page.locator('.rail-card', { hasText: 'Dim' }).focus()
  await page.keyboard.press('Enter')
  const isDimSelected = await reachesState(page, () => {
    const selected = document.querySelector('.rail-card[aria-selected="true"] .rail-card-label')
    return selected?.textContent.trim() === 'Dim'
  })
  assert(isDimSelected, `${label}: rail card activates from keyboard`)

  const depthBefore = await page.locator('[data-fade-depth-value]').textContent()
  await page.evaluate(() => { window.demoPageMarker = true })
  await page.locator('[data-fade-depth-slider]').focus()
  await page.keyboard.press('ArrowRight')
  const depthAfter = await page.locator('[data-fade-depth-value]').textContent()
  assert(depthBefore !== depthAfter, `${label}: fade-depth slider updates from keyboard`, `${depthBefore} -> ${depthAfter}`)
  const depthState = await page.evaluate(() => ({ kept: window.demoPageMarker === true, configuration: document.querySelector('[data-demo="type-specimen"]').parentElement.dataset.blurConfig, size: getComputedStyle(document.querySelector('[data-demo="type-specimen"]').parentElement).getPropertyValue('--tw-fade-size').trim() }))
  assert(depthState.kept && depthState.size === depthAfter && depthState.configuration.endsWith(`-${parseInt(depthAfter)}`), `${label}: fade-depth slider applies the size without reloading`, JSON.stringify(depthState))

  const topEdge = page.locator('[data-fade-edge-toggle="top"]')
  await topEdge.focus()
  await page.keyboard.press('Space')
  const isTopEdgeOff = await reachesState(page, () => {
    return document.querySelector('[data-fade-edge-toggle="top"]').getAttribute('aria-pressed') === 'false'
  })
  assert(isTopEdgeOff, `${label}: edge toggle activates from keyboard`)

  await verifyKeyboardScroll(
    page,
    label,
    [['chat', 'ArrowDown', 'scrollTop'], ['type-specimen', 'ArrowDown', 'scrollTop'], ['anybg', 'ArrowRight', 'scrollLeft']],
  )
}

async function readKeyboardScrollState(scroller, axis) {
  return scroller.evaluate(async (element, axis) => {
    const askedAt = performance.now()
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const { activeElement } = document
    return JSON.stringify({
      position: element[axis],
      scrollableDistance: axis === 'scrollLeft' ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight,
      isFocused: activeElement === element,
      activeElement: `${activeElement?.tagName} ${activeElement?.className}`,
      twoFramesTookMs: Math.round(performance.now() - askedAt),
    })
  }, axis)
}

async function verifyKeyboardScroll(page, label, targets, modePrefix = '') {
  for (const [demo, key, axis] of targets) {
    const scroller = page.locator(`[data-demo="${demo}"]`)
    const initial = await scroller.evaluate(async (element, axis) => {
      element[axis] = 0
      element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      )
      element.focus({ preventScroll: true })
      return {
        tabindex: element.tabIndex,
        name: element.getAttribute('aria-label') || element.getAttribute('aria-labelledby'),
        focused: document.activeElement === element,
      }
    }, axis)
    assert(initial.tabindex === 0 && Boolean(initial.name), `${label}: ${modePrefix}${demo} provides named keyboard access`, JSON.stringify(initial))
    assert(initial.focused, `${label}: ${modePrefix}${demo} receives keyboard focus`, JSON.stringify(initial))
    let moved = false
    await page.keyboard.down(key)
    try {
      moved = await reachesState(
        page,
        ({ demo, axis }) => document.querySelector(`[data-demo="${demo}"]`)[axis] > 0,
        { demo, axis },
      )
    } finally {
      await page.keyboard.up(key)
    }
    const scrollState = moved ? undefined : await readKeyboardScrollState(scroller, axis)
    assert(moved, `${label}: keyboard scrolls the ${modePrefix}${demo} example`, scrollState)
  }
}

async function checkBlurKeyboardScroll(page, label) {
  const exampleBlur = page.locator('[data-example-effects] input[value="blur"]')
  const advancedBlur = page.locator('[data-advanced-effects] input[value="blur"]')
  if (!(await exampleBlur.isEnabled()) || !(await advancedBlur.isEnabled())) return
  await page.locator('[data-advanced-effects]').getByText('Blur', { exact: true }).click()
  await verifyKeyboardScroll(
    page,
    label,
    [['chat', 'ArrowDown', 'scrollTop'], ['type-specimen', 'ArrowDown', 'scrollTop']],
    'blur-active ',
  )
  await page.locator('[data-advanced-effects]').getByText('Fade', { exact: true }).click()
}

async function checkExampleEffects(page, label) {
  await exposePalette(page)
  const controls = page.locator('[data-example-effects]')
  const blur = controls.locator('input[value="blur"]')
  if (!(await blur.isEnabled())) {
    assert(await controls.locator('input[value="progressive"]').isDisabled(), `${label}: unavailable blur disables both blur options`)
    assert(await page.locator('[data-example-blur-support]').isVisible(), `${label}: unavailable blur has an explanation`)
    assert(await controls.locator('input[value="fade"]').isChecked(), `${label}: unavailable blur keeps fading selected`)
    return
  }
  const frames = page.locator('[data-example-axis]')
  await page.locator('[data-demo="list"] .lexicon-row').nth(7).click()
  await page.waitForFunction(() => {
    const list = document.querySelector('[data-demo="list"]')
    const selected = list.querySelector('[aria-selected="true"]')
    const row = selected.getBoundingClientRect(), bounds = list.getBoundingClientRect()
    return Math.abs(row.top + row.height / 2 - bounds.top - bounds.height / 2) <= 1
  })
  await frames.evaluateAll((elements) => {
    for (const frame of elements) {
      const scroller = frame.firstElementChild
      if (scroller.dataset.demo === 'list') continue
      scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) / 2
      scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2
    }
  })
  await page.waitForFunction(() => [...document.querySelectorAll('[data-example-axis]')].every((frame) => {
    const style = getComputedStyle(frame)
    const edges = frame.dataset.exampleAxis === 'x' ? ['l', 'r'] : ['t', 'b']
    return edges.every((edge) => Number(style.getPropertyValue(`--tw-fade-${edge}`)) === 1)
  }))
  const positions = await frames.evaluateAll((elements) => elements.map((frame) => [frame.firstElementChild.scrollTop, frame.firstElementChild.scrollLeft]))
  const fade = controls.locator('input[value="fade"]')
  const both = controls.locator('input[value="both"]')
  const steps = [[() => both.check(), 'Both', true, true], [() => blur.check(), 'Blur', false, true], [() => both.check(), 'Both', true, true], [() => fade.check(), 'Fade', true, false]]
  for (const [toggle, mode, opacity, blurred] of steps) {
    await toggle()
    await page.waitForFunction(({ opacity, blurred }) => [...document.querySelectorAll('[data-example-axis]')].every((frame) => {
      const style = getComputedStyle(frame)
      const edges = frame.dataset.exampleAxis === 'x' ? ['l', 'r'] : ['t', 'b']
      return edges.every((edge) =>
        (Number(style.getPropertyValue(`--tw-fade-opacity-${edge}`)) > 0) === opacity &&
        (Number(style.getPropertyValue(`--tw-fade-blur-${edge}`)) > 0) === blurred)
    }), { opacity, blurred }, { timeout: 3000 })
    const states = await frames.evaluateAll((elements) => elements.map((frame) => ({
      demo: frame.firstElementChild.dataset.demo,
      position: [frame.firstElementChild.scrollTop, frame.firstElementChild.scrollLeft],
      blurred: ['::before', '::after'].some((pseudo) => {
        const overlay = getComputedStyle(frame, pseudo)
        const backdrop = overlay.backdropFilter || overlay.webkitBackdropFilter || ''
        return overlay.content !== 'none' && backdrop.startsWith('blur(')
      }),
      filter: getComputedStyle(frame.firstElementChild).filter,
    })))
    for (const [index, state] of states.entries()) {
      assert(state.filter === 'none', `${label}: ${state.demo} ${mode} keeps the scroller unfiltered`, state)
      assert(state.blurred === blurred, `${label}: ${state.demo} ${mode} selects the requested blur`, state)
      assert(state.position.every((value, axis) => Math.abs(value - positions[index][axis]) <= 1), `${label}: ${state.demo} ${mode} preserves scroll position`, state)
    }
    for (const axis of ['x', 'y']) {
      const classes = [opacity && `fade-${axis}`, blurred && `fade-blur-${axis}`].filter(Boolean).join(' ')
      assert(await page.locator(`[data-example-class="${axis}"]`).textContent() === classes, `${label}: ${axis} example readout shows the selected effects`)
    }
    assert(await page.locator(`[data-advanced-effects] input[value="${mode.toLowerCase()}"]`).isChecked(), `${label}: the advanced effect follows the palette ${mode}`)
  }
  await fade.click()
  assert(await fade.isChecked(), `${label}: choosing the selected effect again keeps it`)
  const progressive = controls.locator('input[value="progressive"]')
  assert(await progressive.isDisabled(), `${label}: progressive blur needs blur`)
  await blur.focus()
  await page.keyboard.press('Space')
  assert(await blur.isChecked(), `${label}: effect toggles support keyboard selection`)
  await progressive.check()
  const progressiveState = await page.evaluate(() => ({
    frames: [...document.querySelectorAll('[data-example-axis]')].map((frame) => frame.dataset.blurConfig),
    layers: [...document.querySelectorAll('[data-example-axis] > .fade-blur-layer')].map((layer) => getComputedStyle(layer).display),
    advanced: document.querySelector('[data-demo="type-specimen"]').parentElement.dataset.blurConfig,
    switched: document.querySelector('[data-blur-progressive-switch]').checked,
  }))
  assert(progressiveState.frames.every((name) => name === 'progressive') && progressiveState.layers.length > 0 && progressiveState.layers.every((display) => display === 'contents'), `${label}: progressive blur applies to every example`, JSON.stringify(progressiveState))
  assert(progressiveState.switched && progressiveState.advanced.startsWith('progressive-'), `${label}: the advanced switch follows progressive blur`, JSON.stringify(progressiveState))
  await progressive.uncheck()
  await page.mouse.move(0, 0)
  await progressive.focus()
  await page.keyboard.press('Shift+Tab')
  const tooltip = page.getByRole('tooltip', { name: 'Blur', exact: true })
  assert(await tooltip.isVisible(), `${label}: keyboard focus on an effect explains its icon`)
  const bounds = await tooltip.boundingBox()
  assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width, `${label}: effect tooltip stays within the viewport`)
  assert(await blur.evaluate(input => input.tabIndex === 0), `${label}: each available effect toggle is a Tab stop`)
  await page.keyboard.press('Escape')
  await tooltip.waitFor({ state: 'hidden', timeout: 1000 })
  assert(await blur.isChecked(), `${label}: dismissing the tooltip preserves selection`)
  if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) {
    await blur.hover()
    await tooltip.waitFor({ state: 'visible', timeout: 1000 })
    await tooltip.hover()
    assert(await tooltip.isVisible(), `${label}: pointer can enter the effect tooltip without dismissing it`)
    await blur.hover()
    await page.mouse.down()
    await page.mouse.up()
    await tooltip.waitFor({ state: 'hidden', timeout: 1000 })
    await page.mouse.move(0, 0)
    await page.waitForTimeout(700)
    assert(!(await tooltip.isVisible()), `${label}: a clicked effect's tooltip stays hidden after the pointer leaves`)
    await blur.check()
  }

  await fade.check()
}

const DOCUMENTED_CORNER_RIM_LEVELS = 0.1 * 255

async function checkExampleBlurPixels(page, label) {
  await page.waitForFunction(() => document.querySelectorAll('[data-hero-reveal]').length === 0)
  const controls = page.locator('[data-example-effects]')
  const palette = page.locator('[data-floating-surface-palette]')
  await exposePalette(page)
  await palette.evaluate(element => {
    element.style.transition = 'none'
    element.style.opacity = '0'
  })
  async function selectEffect(name) {
    const on = name === 'Blur' ? 'blur' : 'fade'
    await controls.locator(`input[value="${on}"]`).check()
  }
  await selectEffect('Blur')
  for (const demo of ['rail', 'list', 'chat']) {
    const scroller = page.locator(`[data-demo="${demo}"]`)
    const card = page.locator('.example-card').filter({ has: scroller })
    const axis = demo === 'rail' ? 'x' : 'y'
    await scroller.evaluate((element, axis) => {
      const ink = document.createElement('div')
      ink.style.cssText = axis === 'x'
        ? 'width:2000px;height:100%;background:linear-gradient(to bottom,#222 100px,white 100px 140px,#222 140px)'
        : 'height:2000px;width:100%;background:linear-gradient(to right,#222 100px,white 100px 140px,#222 140px)'
      element.replaceChildren(ink)
      element.parentElement.style.background = '#123452'
      element.style.padding = '0'
      element.style.display = 'block'
      element.scrollTop = axis === 'y' ? 200 : 0
      element.scrollLeft = axis === 'x' ? 200 : 0
    }, axis)
    await page.waitForFunction((demo) => {
      const element = document.querySelector(`[data-demo="${demo}"]`)
      const frame = element.parentElement
      const edges = frame.dataset.exampleAxis === 'x' ? ['l', 'r'] : ['t', 'b']
      return edges.every((edge) => Number(getComputedStyle(frame).getPropertyValue(`--tw-fade-blur-${edge}`)) === 1)
    }, demo)
    const centerCard = () => card.evaluate(element => {
      element.scrollIntoView({ block: 'center', behavior: 'instant' })
      return document.body.scrollTop
    })
    const blurPosition = await centerCard()
    await scroller.evaluate(element => Promise.allSettled(element.parentElement.getAnimations()
      .filter(animation => animation instanceof CSSTransition)
      .map(animation => animation.finished)))
    const blurred = await scroller.screenshot()
    const blurredCard = await card.screenshot()
    await selectEffect('Fade')
    const fadePosition = await centerCard()
    assert(blurPosition === fadePosition, `${label}: ${demo} corners are compared against the same background`)
    const faded = await scroller.screenshot()
    await scroller.evaluate((element, axis) => element.parentElement.classList.remove(`fade-${axis}`), axis)
    const plain = await scroller.screenshot()
    const plainCard = await card.screenshot()
    const pixels = await page.evaluate(async ({ blurred, faded, plain, blurredCard, plainCard, axis, demo }) => {
      async function read(data) {
        const image = new Image()
        image.src = 'data:image/png;base64,' + data
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width; canvas.height = image.height
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0)
        return { context, width: image.width, height: image.height, extent: axis === 'x' ? image.width : image.height }
      }
      const active = await read(blurred), opacity = await read(faded), baseline = await read(plain)
      const edge = Math.floor(101 * devicePixelRatio)
      const at = (image, offset) => [...image.context.getImageData(axis === 'x' ? offset : edge, axis === 'x' ? edge : offset, 1, 1).data].slice(0, 3)
      let lastContentPixel = baseline.extent - 1
      while (lastContentPixel > baseline.extent - Math.ceil(4 * devicePixelRatio) && at(baseline, lastContentPixel)[0] <= 230) lastContentPixel--
      const positions = [Math.floor(6 * devicePixelRatio), baseline.extent - Math.ceil(6 * devicePixelRatio), lastContentPixel, Math.floor(baseline.extent / 2)]
      const card = document.querySelector(`[data-demo="${demo}"]`).closest('.tuning-card')
      const cornerSize = Math.ceil(parseFloat(getComputedStyle(card).borderTopLeftRadius) * devicePixelRatio)
      const activeCard = await read(blurredCard), baselineCard = await read(plainCard)
      let cornerDelta = 0
      for (const x of [0, baselineCard.width - cornerSize]) for (const y of [0, baselineCard.height - cornerSize]) {
        const a = activeCard.context.getImageData(x, y, cornerSize, cornerSize).data
        const b = baselineCard.context.getImageData(x, y, cornerSize, cornerSize).data
        for (let index = 0; index < a.length; index++) cornerDelta = Math.max(cornerDelta, Math.abs(a[index] - b[index]))
      }
      return { blurred: positions.map((offset) => at(active, offset)), faded: positions.map((offset) => at(opacity, offset)), plain: positions.map((offset) => at(baseline, offset)), cornerDelta }
    }, { blurred: blurred.toString('base64'), faded: faded.toString('base64'), plain: plain.toString('base64'), blurredCard: blurredCard.toString('base64'), plainCard: plainCard.toString('base64'), axis, demo })
    for (const [index, edge] of ['leading', 'trailing', 'last pixel'].entries()) {
      const replacesSharpEdge = pixels.plain[index][0] > 230 && pixels.blurred[index][0] > 80 && pixels.blurred[index][0] < 220
      assert(replacesSharpEdge, `${label}: ${demo} blur covers the ${edge} edge through the decorated card`, JSON.stringify(pixels))
    }
    assert([0, 1].every((edge) => pixels.faded[edge][0] < pixels.plain[edge][0] - 10), `${label}: ${demo} fade changes opacity at both edges`, JSON.stringify(pixels))
    assert(pixels.faded[3].every((value, index) => Math.abs(value - pixels.plain[3][index]) <= 1), `${label}: ${demo} fade preserves the center`, JSON.stringify(pixels))
    assert(pixels.blurred[3].every((value, index) => Math.abs(value - pixels.plain[3][index]) <= 1), `${label}: ${demo} blur keeps the center edge crisp`, JSON.stringify(pixels))
    assert(pixels.cornerDelta <= DOCUMENTED_CORNER_RIM_LEVELS, `${label}: ${demo} blur keeps the rounded corner rim within the documented 0.10 limit`, JSON.stringify(pixels))
    await selectEffect('Blur')
  }
}

async function checkAdvancedEffects(page, label) {
  const controls = page.locator('[data-advanced-effects]')
  const specimen = page.locator('[data-demo="type-specimen"]')
  const strength = page.locator('[data-blur-strength-slider]')
  if (!(await controls.locator('input[value="blur"]').isEnabled())) {
    assert(await controls.locator('input[value="both"]').isDisabled() && await strength.isDisabled(), `${label}: unsupported advanced blur controls are disabled`)
    assert(await page.locator('[data-advanced-blur-support]').isVisible(), `${label}: advanced blur fallback is explained`)
    return
  }
  for (const edge of await page.locator('[data-fade-edge-toggle]').all()) {
    if (await edge.getAttribute('aria-pressed') !== 'true') {
      await edge.focus()
      await page.keyboard.press('Space')
    }
  }
  const position = await specimen.evaluate((element) => {
    element.scrollTop = (element.scrollHeight - element.clientHeight) / 2
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2
    return [element.scrollTop, element.scrollLeft]
  })
  const readout = page.locator('[data-fade-option-label]')
  for (const [mode, faded, blurred, code] of [['Blur', false, true, 'fade-blur'], ['Both', true, true, 'fade fade-blur'], ['Fade', true, false, 'fade']]) {
    await controls.getByText(mode, { exact: true }).click()
    await page.waitForFunction(({ faded, blurred }) => {
      const style = getComputedStyle(document.querySelector('[data-demo="type-specimen"]').parentElement)
      return ['t', 'b', 'l', 'r'].every((edge) =>
        (Number(style.getPropertyValue(`--tw-fade-opacity-${edge}`)) > 0) === faded &&
        (Number(style.getPropertyValue(`--tw-fade-blur-${edge}`)) > 0) === blurred)
    }, { faded, blurred }, { timeout: 3000 })
    const state = await specimen.evaluate((element) => ({
      position: [element.scrollTop, element.scrollLeft],
      classes: [...element.parentElement.classList],
    }))
    assert(state.position.every((value, index) => Math.abs(value - position[index]) <= 1), `${label}: advanced ${mode} preserves both scroll axes`, state)
    assert(await readout.getAttribute('aria-label') === code && code.split(' ').every((name) => state.classes.includes(name)), `${label}: advanced ${mode} readout shows the active effect classes`, state)
    assert(await strength.isDisabled() === !blurred, `${label}: strength is available only with blur`)
  }
  await controls.locator('input[value="fade"]').focus()
  await page.keyboard.press('ArrowRight')
  assert(await controls.locator('input[value="blur"]').isChecked(), `${label}: advanced effects support native keyboard selection`)
  await page.evaluate(() => { window.demoPageMarker = true })
  for (const [key, pixels] of [['End', 12], ['Home', 3]]) {
    await strength.focus()
    await page.keyboard.press(key)
    await page.waitForFunction(pixels => document.querySelector('[data-blur-strength-value]').textContent === `${pixels}px`, pixels)
    const strengthState = await specimen.evaluate((element) => ({ kept: window.demoPageMarker === true, configuration: element.parentElement.dataset.blurConfig, strength: getComputedStyle(element.parentElement).getPropertyValue('--tw-band-strength').trim() }))
    assert(strengthState.kept && strengthState.strength === `${pixels}px` && strengthState.configuration.startsWith(`standard-${pixels}-`), `${label}: strength applies without reloading`, JSON.stringify(strengthState))
    assert(await readout.getAttribute('aria-label') === 'fade-blur', `${label}: the readout keeps showing classes when a blur setting changes`)
    assert(await controls.locator('input[value="blur"]').isChecked(), `${label}: changing strength preserves the selected effect`)
  }
  const progressiveSwitch = page.locator('[data-blur-progressive-switch]')
  const activeFilters = () => specimen.evaluate((element) => {
    const frame = element.parentElement
    const layers = frame.querySelectorAll(':scope > .fade-blur-layer')
    const filters = [getComputedStyle(frame, '::after').backdropFilter]
    for (const layer of layers) {
      const style = getComputedStyle(layer)
      if (style.display !== 'none') filters.push(style.backdropFilter)
    }
    return filters.filter((filter) => filter !== 'none')
  })
  const standard = await activeFilters()
  assert(standard.length === 1, `${label}: four-edge standard blur has one filter`, standard)
  await progressiveSwitch.check()
  const progressive = await activeFilters()
  assert(progressive.length === 5, `${label}: four-edge progressive blur has five filters`, progressive)
  assert(await page.locator('[data-example-effects] input[value="progressive"]').isChecked(), `${label}: the progressive switch updates the palette`)
  await progressiveSwitch.uncheck()
  const restored = await activeFilters()
  assert(restored.length === 1 && restored[0] === standard[0], `${label}: turning off progressive restores standard blur`, restored)
  assert(await page.locator('[data-example-effects] input[value="blur"]').isChecked(), `${label}: the palette effect follows the advanced effect`)
  await controls.getByText('Fade', { exact: true }).click()
}

async function checkInstallCopy(page, label) {
  const prompt = (await page.locator('header [data-agent-prompt]').textContent()).trim()
  await page.evaluate(() => {
    window.__originalCopyCommand = document.execCommand
    document.execCommand = () => false
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text) => {
          if (!window.__allowCopy) throw new Error('Clipboard unavailable')
          window.__copiedCommand = text
        },
      },
    })
  })
  try {
    for (const section of ['header', 'footer']) {
      const location = `${label} ${section}`
      const button = page.locator(`${section} [data-copy-install]`)
      const error = page.locator(`${section} [data-copy-install-error]`)
      const fallback = page.locator(`${section} [data-agent-prompt-fallback]`)
      const status = page.locator(`${section} [data-copy-install-status]`)
      await page.evaluate(() => {
        window.__copiedCommand = null
        window.__allowCopy = false
      })
      await button.press('Enter')
      const failed = await reachesState(page, (section) =>
        !document.querySelector(`${section} [data-copy-install-error]`).hidden, section)
      assert(failed && await error.isVisible(), `${location}: failed copy displays recovery feedback`)
      assert(await button.evaluate(element => document.activeElement === element), `${location}: failed copy preserves keyboard focus`)
      assert(await fallback.isVisible() && await fallback.inputValue() === prompt,
        `${location}: manual selection offers the full agent prompt`)
      assert(await page.locator('[data-agent-prompt-fallback]:visible').count() === 1,
        `${location}: only the active prompt shows manual recovery`)
      const visible = (await error.innerText()).trim()
      const announcement = (await status.textContent()).trim()
      assert(await status.getAttribute('aria-live') === 'polite' && visible && announcement === visible,
        `${location}: live failure announcement includes the visible recovery action`)

      await page.evaluate(() => { window.__allowCopy = true })
      await button.click()
      const copied = await reachesState(page, (section) =>
        document.querySelector(`${section} [data-copy-install]`).dataset.copied === 'true', section)
      assert(copied && await page.evaluate(() => window.__copiedCommand) === prompt &&
        await error.isHidden() && await fallback.isHidden(),
        `${location}: retry copies the agent prompt and clears the error`)
    }
  } finally {
    await page.evaluate(() => {
      document.execCommand = window.__originalCopyCommand
      delete navigator.clipboard
    })
  }
}

async function smokePage(browser, options) {
  const {
    label,
    url,
    viewport,
    contextOptions = {},
    reducedMotion = false,
    checkRailInset = true,
    checkKeyboard = true,
  } = options
  const mobile = viewport.width < 600
  const context = await browser.newContext({
    ...contextOptions,
    viewport,
    deviceScaleFactor: contextOptions.deviceScaleFactor ?? (mobile ? 2 : 1),
    reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })

  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(reducedMotion ? 500 : 1000)

  const railAligned = !checkRailInset || await reachesState(page, () => {
    const rail = document.querySelector('[data-demo="rail"]')
    const recede = Array.from(rail?.querySelectorAll('.rail-card') ?? [])
      .find((card) => card.querySelector('.rail-card-label')?.textContent.trim() === 'Recede')
    return rail && recede && Math.abs(recede.getBoundingClientRect().left - rail.getBoundingClientRect().left - 140) <= 1
  })

  const state = await readPageState(page)
  assert(errors.length === 0, `${label}: no unexpected browser errors`, errors.join('; '))
  assert(state.bodyIsScroller, `${label}: body remains the page scroller`)
  assert(state.scriptsLoaded, `${label}: demo animation API loaded`)
  assert(
    reducedMotion
      ? state.motionMode === 'reduced'
      : state.motionMode === 'local-spring',
    `${label}: motion runtime state is valid`,
    state.motionMode,
  )
  assert(state.mastheadMarginLeft === '16px', `${label}: masthead keeps ml-4 inset`, state.mastheadMarginLeft)
  assert(state.selectedRail === 'Recede', `${label}: Recede selected by default`, state.selectedRail)
  if (checkRailInset) {
    assert(
      railAligned && Math.abs((state.recedeLeftFromRail ?? 0) - 140) <= 1,
      `${label}: Recede starts 140px from rail edge`,
      String(state.recedeLeftFromRail),
    )
  }
  assert(state.verticalRows >= 5, `${label}: vertical list rendered`, String(state.verticalRows))
  assert(state.advancedLabel === 'fade', `${label}: advanced controls initialize class readout`, state.advancedLabel)
  assert(state.edgePressed === 'true,true,true,true', `${label}: all edge toggles initialize on`, state.edgePressed)
  assert(state.advancedScrollLeft === 100 && state.advancedScrollTop === 100, `${label}: advanced content starts scrolled 100px on both axes`, `${state.advancedScrollLeft},${state.advancedScrollTop}`)
  assert(state.easedLine && state.scrollAwareThumb && state.composableTokens >= 3, `${label}: key animated graphics rendered`)
  assert(state.documentOverflowX <= 1, `${label}: no document-level horizontal overflow`, String(state.documentOverflowX))
  assert(state.duplicateIdCount === 0, `${label}: no duplicate IDs`, String(state.duplicateIdCount))
  assert(state.unnamedButtonCount === 0, `${label}: all buttons have accessible names`, String(state.unnamedButtonCount))
  assert(state.railRole === 'listbox', `${label}: rail uses listbox role`, state.railRole)
  assert(state.edgeGroupRole === 'group', `${label}: edge toggles are grouped`, state.edgeGroupRole)
  assert(state.waveBeforeImage !== 'none', `${label}: CSS wave layer renders`)
  assert(/transform/.test(state.waveBeforeWillChange), `${label}: wave layer is transform composited`, state.waveBeforeWillChange)
  if (state.swellSupported) {
    assert(state.waveMode === 'swell' && state.swellVisible,
      `${label}: Swell renders in browsers with WebGL`, state.waveMode)
    assert(state.waveBeforeDisplay === 'none', `${label}: Swell hides the static fallback`, state.waveBeforeDisplay)
  } else if (reducedMotion) {
    assert(state.waveMode !== 'svg', `${label}: reduced motion keeps procedural wave disabled`, state.waveMode)
    assert(state.waveBeforeDisplay === 'block', `${label}: reduced motion keeps static wave fallback`, state.waveBeforeDisplay)
    assert(state.waveFieldDisplay === 'none', `${label}: reduced motion hides SVG wave field`, state.waveFieldDisplay)
  } else {
    assert(state.waveMode === 'svg', `${label}: procedural SVG wave field activates`, state.waveMode)
    assert(state.waveBeforeDisplay === 'none', `${label}: procedural wave hides static fallback`, state.waveBeforeDisplay)
    assert(state.waveFieldDisplay === 'block', `${label}: SVG wave field renders`, state.waveFieldDisplay)
    assert(state.wavePathD.startsWith('M64 0C75.781'), `${label}: SVG wave starts at top geometry`, state.wavePathD.slice(0, 24))
    assert(state.wavePatternHeight === '1629', `${label}: SVG wave pattern starts at top wavelength`, state.wavePatternHeight)
  }
  assert(/transform/.test(state.movingWillChange.railCard), `${label}: rail cards are composited`, state.movingWillChange.railCard)
  assert(/transform/.test(state.movingWillChange.easedLine), `${label}: eased line is composited`, state.movingWillChange.easedLine)
  assert(/opacity/.test(state.movingWillChange.token), `${label}: composable tokens expose compositor hints`, state.movingWillChange.token)
  if (checkKeyboard) await checkPaletteTabOrder(page, label)

  await checkStillBackground(page, label)
  await page.waitForTimeout(120)

  await checkTouchHoverInert(page, label, assert)
  if (mobile && !reducedMotion) await checkDecorationActivity(page, label, assert)

  if (checkKeyboard || mobile) await checkPalette(page, label, mobile)
  if (checkKeyboard) {
    await runInteractions(page, label)
    await checkInstallCopy(page, label)
  }
  await checkExampleEffects(page, label)
  await checkAdvancedEffects(page, label)
  if (checkKeyboard) await checkBlurKeyboardScroll(page, label)
  if (browser.browserType().name() === 'chromium') await checkExampleBlurPixels(page, label)
  assert(errors.length === 0, `${label}: no browser errors after interactions`, errors.join('; '))
  await context.close()
}

const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tw-fade-runtime-'))
const exportRoot = path.join(tmpRoot, 'public')
const previewUrl = process.env.TW_FADE_DEMO_URL
if (!previewUrl) await exportDemoStatic({ outDir: exportRoot })

// Chromium on Linux animates keyboard scrolling. With software rendering, frames
// can be too slow for the animation to move the scroller before a check times out.
const browser = await chromium.launch({ args: ['--disable-smooth-scrolling'] })
const webkitBrowser = await webkit.launch()
try {
  if (previewUrl) {
    await smokePage(browser, { label: 'local desktop', url: previewUrl, viewport: {width:1280,height:1100} })
    await smokePage(webkitBrowser, { label: 'local WebKit desktop', url: previewUrl, viewport: {width:1280,height:1100} })
  } else {
  await withStaticServer(demoDir, async (baseUrl) => {
    await smokePage(browser, {
      label: 'source desktop',
      url: baseUrl,
      viewport: { width: 1280, height: 1100 },
    })
  })

  await withStaticServer(exportRoot, async (baseUrl) => {
    await smokePage(browser, {
      label: 'export desktop',
      url: `${baseUrl}/tw-fade`,
      viewport: { width: 1280, height: 1100 },
    })
    await smokePage(browser, {
      label: 'export mobile',
      url: `${baseUrl}/tw-fade`,
      viewport: { width: 390, height: 844 },
      checkRailInset: false,
      checkKeyboard: false,
    })
    await smokePage(browser, {
      label: 'export reduced motion',
      url: `${baseUrl}/tw-fade`,
      viewport: { width: 1280, height: 1100 },
      reducedMotion: true,
      checkKeyboard: false,
    })
    await smokePage(webkitBrowser, {
      label: 'export WebKit desktop',
      url: `${baseUrl}/tw-fade`,
      viewport: { width: 1280, height: 1100 },
    })
    await smokePage(webkitBrowser, {
      label: 'export WebKit iPhone',
      url: `${baseUrl}/tw-fade`,
      viewport: devices['iPhone 15 Pro'].viewport,
      contextOptions: devices['iPhone 15 Pro'],
      checkRailInset: false,
      checkKeyboard: false,
    })
  })
  }
} finally {
  await browser.close()
  await webkitBrowser.close()
  await fs.rm(tmpRoot, { recursive: true, force: true })
}

console.log('Demo runtime smoke')
if (failures.length) {
  for (const failure of failures) console.log(`FAIL  ${failure}`)
  console.log(`\n0/${failures.length} failed checks resolved`)
  process.exit(1)
}

console.log(previewUrl ? 'PASS  local Chromium and WebKit desktop controls, keyboard, scrolling, and pixels' : 'PASS  source HTTP, exported, mobile, WebKit iPhone, reduced-motion, keyboard, accessibility, compositing, and color slider checks')
