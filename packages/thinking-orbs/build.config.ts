import { defineBuildConfig } from 'unbuild'

export default defineBuildConfig({
  entries: ['src/index'],
  declaration: true,
  clean: true,
  rollup: {
    emitCJS: true,
  },
  // Never bundle Vue into the package — it's a peer dependency, consumers
  // bring their own.
  externals: ['vue'],
})
