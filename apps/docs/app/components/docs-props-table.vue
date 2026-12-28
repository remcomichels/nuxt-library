<template>
  <div class="docs-props-table-wrap">
    <table class="docs-props-table">
      <thead>
        <tr>
          <th>Prop</th>
          <th>Type</th>
          <th>Default</th>
          <th>Description</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :id="row.id" :key="row.name">
          <td><code>{{ row.name }}</code></td>
          <td><code>{{ row.type }}</code></td>
          <td>
            <code v-if="row.default">{{ row.default }}</code>
            <span v-else class="docs-props-table-dash">—</span>
          </td>
          <td>{{ row.description }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import type { DocsPropRow } from '~/types/docs'

defineProps<{ rows: DocsPropRow[] }>()
</script>
