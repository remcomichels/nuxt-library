import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import less from 'less'

const LESS = join(import.meta.dirname, '../apps/docs/app/assets/less')
const compile = async (source) => {
  const { css } = await less.render(`
    @import "_variables.less";
    @import "_mixins.less";
    @import "_constants.less";
    ${source}`, { paths: [LESS], javascriptEnabled: true })
  return css
}

test('docs sizes scale up to the design width of 1440px and then stop', async () => {
  const css = await compile('.size { a: @vw36; b: max(12px, @vw36); c: calc(-1 * @vw100); }')
  assert.match(css, /a: min\(2\.5vw, 36px\)/)
  assert.match(css, /b: max\(12px, min\(2\.5vw, 36px\)\)/)
  assert.match(css, /c: calc\(-1 \* min\(6\.944444vw, 100px\)\)/)
})

test('all docs styles compile', async () => {
  assert.match(await compile('@import "main.less";'), /\.docs-shell/)
})
