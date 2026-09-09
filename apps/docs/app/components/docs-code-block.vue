<template>
  <div class="docs-code-block">
    <div class="docs-code-block-header">
      <span class="docs-code-block-label">{{ label }}</span>
      <button
        type="button"
        class="docs-code-block-copy"
        :aria-label="copied ? 'Copied' : 'Copy code'"
        @click="copy"
      >
        <Icon :name="copied ? 'mdi:check' : 'mdi:content-copy'" />
      </button>
    </div>
    <pre class="docs-code-block-pre"><code>{{ code }}</code></pre>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  code: string
  /** Small label in the header bar (e.g. a filename like "app.vue" or "Terminal"). */
  label?: string
}>()

const copied = ref(false)
let resetTimer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  try {
    await navigator.clipboard.writeText(props.code)
    copied.value = true
    clearTimeout(resetTimer)
    resetTimer = setTimeout(() => { copied.value = false }, 1500)
  } catch {
    // Clipboard API unavailable (unsupported browser, insecure context) — no-op.
  }
}

onScopeDispose(() => clearTimeout(resetTimer))
</script>
