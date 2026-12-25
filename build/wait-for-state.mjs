import { errors } from 'playwright'

/** Resolves to true once the page predicate is truthy, or to false if that takes longer than `timeout` ms. */
export async function reachesState(page, predicate, arg = null, { timeout = 3000 } = {}) {
  try {
    await page.waitForFunction(predicate, arg, { timeout })
    return true
  } catch (error) {
    if (error instanceof errors.TimeoutError) return false
    throw error
  }
}
