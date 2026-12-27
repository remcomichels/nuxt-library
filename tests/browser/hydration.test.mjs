import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { openItem } from '../../scripts/browser.mjs'
import { listItems } from '../../scripts/items.mjs'

// Nuxt sends the page as HTML and Vue takes it over in the browser. When the two
// differ, Vue logs a warning and may draw parts again.
test('every item takes over its server HTML without differences', { concurrency: 4 }, async (t) => {
  await Promise.all(listItems(join(import.meta.dirname, '../../library')).map(({ name }) => t.test(name, async () => {
    const { errors, close } = await openItem(name, { hydrate: true })
    try {
      assert.deepEqual(errors.filter(error => /hydrat|mismatch/i.test(error)), [])
    } finally {
      await close()
    }
  })))
})
