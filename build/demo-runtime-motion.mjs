import { reachesState } from './wait-for-state.mjs'

export async function checkDecorationActivity(page, label, assert) {
  const cssGraphics = ['.eased-handle-line', '.feature-graphic-blur']
  const graphics = [...cssGraphics, '.feature-graphic-scroll', '.feature-graphic-compose']
  for (const [target, shimmer, motion, checkedGraphics] of [
    ['[data-demo="list"]', 'paused', 'paused', cssGraphics],
    ...graphics.map(selector => [selector, 'paused', 'running', [selector]]),
    ['.creator-note-link', 'running', 'paused', graphics],
  ]) {
    await page.locator(target).evaluate(element => element.scrollIntoView({ block: 'center' }))
    const matched = await reachesState(page, ([linkState, graphicState, selectors]) => {
      const playingAs = (selector, expected) => {
        const loops = document.querySelector(selector).getAnimations({ subtree: true })
          .filter(animation => animation.effect.getTiming().iterations === Infinity)
        return loops.length > 0 && loops.every(animation => animation.playState === expected)
      }
      return playingAs('.creator-note-link', linkState) &&
        playingAs('.creator-note-underline', linkState) &&
        selectors.every(selector => playingAs(selector, graphicState))
    }, [shimmer, motion, checkedGraphics])
    assert(matched, `${label}: at ${target}, shimmer is ${shimmer} and ${checkedGraphics.join(', ')} should be ${motion}`)
  }
}

// Touch must not drive the lexicon's hover/press springs. On Android the
// browser fires pointerenter/pointerdown on the finger's target BEFORE it knows
// the gesture is a scroll, so ungated hover/press feedback springs every word a
// flick grazes ("chars dancing") and strands enlarged words mid-list. Assert a
// touch pointer leaves the word scale inert, while a real mouse pointer still
// animates it and a tap still selects — so the guard can't pass by simply
// disabling the springs.
export async function checkTouchHoverInert(page, label, assert) {
  const result = await page.evaluate(async () => {
    const rows = Array.from(document.querySelectorAll('.lexicon-row'))
    const idle = rows.find((r) => r.getAttribute('aria-selected') !== 'true')
    const word = idle.querySelector('.lexicon-word')
    const scale = () => parseFloat(getComputedStyle(word).getPropertyValue('--lex-word-scale')) || 1
    const frame = () => new Promise((res) => requestAnimationFrame(res))
    const peakDeviation = async (pointerType) => {
      const rest = scale()
      idle.dispatchEvent(new PointerEvent('pointerenter', { pointerType, bubbles: true }))
      idle.dispatchEvent(new PointerEvent('pointerdown', { pointerType, bubbles: true }))
      let peak = 0
      for (let i = 0; i < 18; i++) {
        peak = Math.max(peak, Math.abs(scale() - rest))
        await frame()
      }
      // Release and clear state so the next probe starts from rest.
      idle.dispatchEvent(new PointerEvent('pointerup', { pointerType, bubbles: true }))
      idle.dispatchEvent(new PointerEvent('pointerleave', { pointerType, bubbles: true }))
      for (let i = 0; i < 18; i++) await frame()
      return peak
    }
    const touch = await peakDeviation('touch')
    const mouse = await peakDeviation('mouse')
    const tapTarget = rows.find((r) => r.getAttribute('aria-selected') !== 'true')
    tapTarget.click()
    return { touch, mouse, tapSelected: tapTarget.getAttribute('aria-selected') === 'true' }
  })
  assert(result.touch < 0.005, `${label}: touch does not spring lexicon hover/press`, `peak ${result.touch.toFixed(3)}`)
  assert(result.mouse > 0.005, `${label}: mouse still springs lexicon hover/press`, `peak ${result.mouse.toFixed(3)}`)
  assert(result.tapSelected, `${label}: tap still selects a lexicon row`)
}
