<script setup lang="ts">
import Sparkline from './Sparkline.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => `${day} ${i + 3} Jun`)
const hives = [
  { name: 'Linden', data: [0.4, 0.9, 1.3, 0.8, -0.3, -0.7, -0.4, 0.6, 1.1, 1.8, 2.2, 1.7, 2.4, 2.9] },
  { name: 'Chapel', data: [1.6, 1.9, 1.2, 0.5, -0.6, -1.1, -0.9, -0.2, 0.7, 0.4, 1.0, 0.6, -0.3, 0.5] },
  { name: 'Ferry', data: [0.8, 0.3, 0.6, -0.2, -0.9, -1.4, -1.2, -0.8, -0.5, 0.2, -0.4, -0.7, -1.0, -0.6] },
  { name: 'Quarry', data: [-0.5, 0.2, 0.7, 0.3, -0.8, -0.4, 0.1, 0.9, 1.6, 1.3, 0.8, 1.5, 1.1, 1.9] },
]
const orchard = [1.1, 1.4, 0.9, 0.6, -0.5, -1.2, -1.0, -0.4, 0.5, 1.2, 1.6, 2.1, 1.8, 2.5]
const kilos = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}`
const total = (data: number[]) => kilos(data.reduce((sum, value) => sum + value, 0))
</script>

<template>
  <div class="demo">
    <table>
      <caption>{{ title ?? 'Five hives in June' }} <span>Honey gained or eaten per day, in kilos</span></caption>
      <tbody>
        <tr v-for="hive in hives" :key="hive.name">
          <th scope="row">{{ hive.name }}</th>
          <td class="trend"><Sparkline :data="hive.data" :names="days" :base="0" :format="kilos" :label="`${hive.name}, kilos per day`" v-bind="settings" /></td>
          <td class="total">{{ total(hive.data) }}</td>
        </tr>
      </tbody>
    </table>
    <p>
      The orchard hive <Sparkline :data="orchard" :names="days" :base="0" :format="kilos" label="Orchard, kilos per day" v-bind="settings" />
      lost weight during four days of rain, and has made up for it since.
    </p>
  </div>
</template>

<style scoped>
.demo {
  --remco-chart-1: #e0a526;
  --remco-chart-2: #8f8bf0;
  --remco-chart-surface: light-dark(#f1f2ee, #0e0e0e);

  width: 100%;
  max-width: 440px;
  margin: 0 auto;
  color: light-dark(#0e0e0e, #f1f2ee);
}

table {
  width: 100%;
  border-collapse: collapse;
}

caption {
  padding-bottom: 14px;
  text-align: left;
  font-size: 18px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

caption span {
  display: block;
  margin-top: 2px;
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0;
  opacity: 0.6;
}

th,
td {
  height: 62px;
  padding: 0;
  border-top: 1px solid rgb(255 255 255 / 0.1);
  text-align: left;
  font-size: 15px;
  font-weight: 400;
  line-height: 1.3;
  white-space: nowrap;
}

.trend {
  width: 100%;
  padding: 0 20px;
  text-align: right;
}

.total {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

p {
  margin: 0;
  padding-top: 18px;
  border-top: 1px solid rgb(255 255 255 / 0.1);
  font-size: 15px;
  line-height: 2;
}
</style>
