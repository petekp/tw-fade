async function measureFadeBand({ browser, css, axis, bg, fg, bodyBg = bg, dpr = 2 }) {
  const vertical = axis === 'y'
  const w = vertical ? 300 : 1104
  const h = vertical ? 500 : 160
  const innerW = vertical ? 300 : 2200
  const innerH = vertical ? 1200 : 160
  const cls = vertical ? 'fade-y' : 'fade-x'
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{margin:0;box-sizing:border-box}
    body{background:${bodyBg}}
    .box{width:${w}px;height:${h}px;overflow:auto;--tw-fade-size:20%}
    .inner{width:${innerW}px;height:${innerH}px;background:${fg}}
    ${css}
  </style></head><body><div id="band" data-scroll class="${cls} box"><div class="inner"></div></div></body></html>`
  const page = await browser.newPage({ viewport: { width: 1200, height: 600 }, deviceScaleFactor: dpr })
  await page.setContent(html, { waitUntil: 'load' })
  await page.evaluate(async (vert) => {
    const el = document.getElementById('band')
    if (vert) el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) / 2)
    else el.scrollLeft = Math.round((el.scrollWidth - el.clientWidth) / 2)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  }, vertical)
  const shot = await page.locator('#band').screenshot()
  const dataUrl = 'data:image/png;base64,' + shot.toString('base64')
  const metrics = await page.evaluate(
    async ({ url, vert }) => {
      const img = new Image()
      img.src = url
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const axisLen = vert ? img.height : img.width
      const crossMid = Math.floor((vert ? img.width : img.height) / 2) - 8
      const span = Math.floor(axisLen * 0.19)
      const strip = vert
        ? ctx.getImageData(crossMid, 0, 16, axisLen).data
        : ctx.getImageData(0, crossMid, axisLen, 16).data
      const px = (along, across, ch) => {
        const idx = vert ? (along * 16 + across) * 4 + ch : (across * axisLen + along) * 4 + ch
        return strip[idx]
      }
      const ditherLo = Math.floor(span * 0.15)
      const ditherHi = Math.floor(span * 0.75)
      let ditheredSteps = 0
      for (let along = ditherLo; along < ditherHi; along++) {
        let varied = false
        for (let ch = 0; ch < 3 && !varied; ch++) {
          const base = px(along, 0, ch)
          for (let across = 1; across < 16; across++) {
            if (px(along, across, ch) !== base) {
              varied = true
              break
            }
          }
        }
        if (varied) ditheredSteps++
      }
      let tileReversals = 0
      let tileTransitions = 0
      const tiles = Math.floor(span / 4)
      for (let ch = 0; ch < 3; ch++) {
        let prevAvg = -1
        for (let t = 0; t < tiles; t++) {
          let sum = 0
          for (let dy = 0; dy < 4; dy++) {
            for (let dx = 0; dx < 4; dx++) sum += px(t * 4 + dy, dx, ch)
          }
          const avg = sum / 16
          if (prevAvg >= 0) {
            if (avg + 0.05 < prevAvg) tileReversals++
            if (Math.abs(avg - prevAvg) >= 0.25) tileTransitions++
          }
          prevAvg = avg
        }
      }
      const bgRef = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number)
      const fgRef = getComputedStyle(document.querySelector('.inner')).backgroundColor.match(/\d+/g).map(Number)
      let edgeDiff = 0
      let centerDiff = 0
      let centerCrossDiff = 0
      const centerAlong = Math.floor(axisLen / 2)
      for (let ch = 0; ch < 3; ch++) {
        for (let across = 0; across < 16; across++) {
          edgeDiff = Math.max(edgeDiff, Math.abs(px(0, across, ch) - bgRef[ch]))
          centerDiff = Math.max(centerDiff, Math.abs(px(centerAlong, across, ch) - fgRef[ch]))
          if (px(centerAlong, across, ch) !== px(centerAlong, 0, ch)) centerCrossDiff++
        }
      }
      return { ditheredSteps, tileReversals, tileTransitions, edgeDiff, centerDiff, centerCrossDiff }
    },
    { url: dataUrl, vert: vertical },
  )
  await page.close()
  return metrics
}

export async function runAntiBandingChecks({ browser, css }) {
  const darkBandX = await measureFadeBand({ browser, css, axis: 'x', bg: 'rgb(32 32 32)', fg: 'rgb(54 54 54)' })
  const darkBandX1x = await measureFadeBand({ browser, css, axis: 'x', bg: 'rgb(32 32 32)', fg: 'rgb(54 54 54)', dpr: 1 })
  const darkBandX15x = await measureFadeBand({ browser, css, axis: 'x', bg: 'rgb(32 32 32)', fg: 'rgb(54 54 54)', dpr: 1.5 })
  const darkBandX3x = await measureFadeBand({ browser, css, axis: 'x', bg: 'rgb(32 32 32)', fg: 'rgb(54 54 54)', dpr: 3 })
  const whiteGuardX = await measureFadeBand({ browser, css, axis: 'x', bg: 'rgb(16 16 16)', fg: 'rgb(255 255 255)' })
  const darkBandY = await measureFadeBand({ browser, css, axis: 'y', bg: 'rgb(32 32 32)', fg: 'rgb(54 54 54)' })
  const colorBandX = await measureFadeBand({ browser, css, axis: 'x', bg: 'rgb(20 30 50)', fg: 'rgb(40 60 90)' })

  // Combined fade+blur edge-leakage check (standard stagger+deadzone vs opt-in .fade-blur-mask)
  const leakPage = await browser.newPage({ viewport: { width: 600, height: 300 }, deviceScaleFactor: 1 })
  await leakPage.setContent(`<!doctype html><html><head><style>
    *{margin:0;box-sizing:border-box}
    body{background:rgb(16 16 16);display:flex;gap:24px;padding:16px}
    .frame{width:200px;height:200px}
    .scroll{height:100%;overflow:auto;scrollbar-width:none}
    .inner{height:600px;background:#fff}
    ${css}
  </style></head><body>
    <div id="std" class="frame fade-blur-frame"><div class="scroll fade-y fade-blur-y fade-blur-lg fade-always fade-blur-always"><div class="inner"></div></div></div>
    <div id="msk" class="frame fade-blur-frame fade-blur-mask fade-y fade-always"><div class="scroll fade-blur-y fade-blur-lg fade-blur-always"><div class="inner"></div></div></div>
  </body></html>`)
  await leakPage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const measureRow0 = async (sel) => {
    const shot = await leakPage.locator(sel).screenshot()
    return leakPage.evaluate(async (url) => {
      const img = new Image()
      img.src = url
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const row = ctx.getImageData(20, 0, img.width - 40, 1).data
      let maxDiff = 0
      for (let i = 0; i < row.length; i += 4) maxDiff = Math.max(maxDiff, Math.abs(row[i] - 16), Math.abs(row[i + 1] - 16), Math.abs(row[i + 2] - 16))
      return maxDiff
    }, 'data:image/png;base64,' + shot.toString('base64'))
  }
  const leakMasked = await measureRow0('#msk')
  await leakPage.close()

  const overridePage = await browser.newPage({ viewport: { width: 800, height: 300 } })
  await overridePage.setContent(`<!doctype html><html><head><style>
    @layer utilities { .layer-blur { backdrop-filter: blur(8px); } }
    ${css}
  </style></head><body>
    <div id="plain" class="fade-x"></div>
    <div id="custom" class="fade-x layer-blur"></div>
    <div id="none" class="fade-x" style="backdrop-filter: none"></div>
    <div id="plain-frame" class="fade-blur-frame fade-x"><div id="plain-frame-child"></div></div>
    <div id="frame" class="fade-blur-frame fade-x"><div id="frame-child" class="layer-blur"></div></div>
  </body></html>`)
  const overrideFilters = await overridePage.evaluate(() => ({
    plain: getComputedStyle(document.getElementById('plain')).backdropFilter,
    custom: getComputedStyle(document.getElementById('custom')).backdropFilter,
    none: getComputedStyle(document.getElementById('none')).backdropFilter,
    frame: getComputedStyle(document.getElementById('frame')).backdropFilter,
    plainFrameChild: getComputedStyle(document.getElementById('plain-frame-child')).backdropFilter,
    frameChild: getComputedStyle(document.getElementById('frame-child')).backdropFilter,
  }))
  await overridePage.close()

  return [
    ['anti-banding: dark horizontal fade dithers cleanly without reversal', darkBandX.ditheredSteps >= 20 && darkBandX.tileReversals === 0 && darkBandX.tileTransitions >= 5 && darkBandX.edgeDiff <= 1 && darkBandX.centerDiff === 0 && darkBandX.centerCrossDiff === 0, JSON.stringify(darkBandX)],
    ['anti-banding: dark horizontal fade dithers cleanly at 1x DPR', darkBandX1x.ditheredSteps >= 20 && darkBandX1x.tileReversals === 0 && darkBandX1x.tileTransitions >= 5 && darkBandX1x.edgeDiff <= 1 && darkBandX1x.centerDiff === 0 && darkBandX1x.centerCrossDiff === 0, JSON.stringify(darkBandX1x)],
    ['anti-banding: dark horizontal fade stays monotonic at 1.5x DPR', darkBandX15x.tileReversals === 0 && darkBandX15x.edgeDiff <= 1 && darkBandX15x.centerDiff === 0 && darkBandX15x.centerCrossDiff === 0, JSON.stringify(darkBandX15x)],
    ['anti-banding: dark horizontal fade stays monotonic at 3x DPR', darkBandX3x.tileReversals === 0 && darkBandX3x.edgeDiff <= 1 && darkBandX3x.centerDiff === 0 && darkBandX3x.centerCrossDiff === 0, JSON.stringify(darkBandX3x)],
    ['anti-banding: fade-blur-mask seals combined fade+blur outer edge', leakMasked <= 1, `maxRow0Diff=${leakMasked}`],
    ['anti-banding: white on dark guard seals outer edge to background', whiteGuardX.edgeDiff <= 1 && whiteGuardX.centerDiff === 0 && whiteGuardX.centerCrossDiff === 0 && whiteGuardX.tileReversals === 0, JSON.stringify(whiteGuardX)],
    ['anti-banding: dark vertical fade dithers cleanly without reversal', darkBandY.ditheredSteps >= 20 && darkBandY.tileReversals === 0 && darkBandY.tileTransitions >= 5 && darkBandY.edgeDiff <= 1 && darkBandY.centerDiff === 0 && darkBandY.centerCrossDiff === 0, JSON.stringify(darkBandY)],
    ['anti-banding: colored horizontal fade dithers cleanly without reversal', colorBandX.ditheredSteps >= 20 && colorBandX.tileReversals === 0 && colorBandX.tileTransitions >= 5 && colorBandX.edgeDiff <= 1 && colorBandX.centerDiff === 0 && colorBandX.centerCrossDiff === 0, JSON.stringify(colorBandX)],
    ['anti-banding: plain scroller and frame child enable single-pass backdrop-filter', overrideFilters.plain === 'opacity(1)' && overrideFilters.plainFrameChild === 'opacity(1)', JSON.stringify(overrideFilters)],
    ['anti-banding: earlier @layer utility and inline style override zero-specificity rule', overrideFilters.custom === 'blur(8px)' && overrideFilters.none === 'none' && overrideFilters.frame === 'none' && overrideFilters.frameChild === 'blur(8px)', JSON.stringify(overrideFilters)],
  ]
}
