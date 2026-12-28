<script setup lang="ts">
import { ref, watch } from 'vue'
import GlobeChart from './GlobeChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
const props = defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// Three made-up lightships threw letters in bottles overboard. This many were found, per country.
const FOUND = `USA 148,CAN 96,MEX 71,GTM 12,CUB 64,HTI 22,DOM 39,CRI 18,PAN 26,COL 34,VEN 41,GUY 15,SUR 19,BRA 118,URY 31,ARG 52,CHL 44,PER 23,ECU 14,GRL 37,ISL 132,IRL 186,GBR 214,
PRT 171,ESP 124,FRA 158,BEL 42,NLD 97,DEU 58,DNK 88,NOR 203,SWE 36,FIN 11,ITA 21,GRC 9,MAR 83,ESH 28,MRT 46,SEN 74,GMB 33,GNB 24,GIN 17,SLE 21,LBR 25,CIV 38,GHA 43,TGO 8,BEN 13,NGA 29,
CMR 16,GAB 27,COG 6,AGO 35,NAM 62,ZAF 109,MOZ 45,MDG 92,TZA 32,KEN 24,SOM 13,OMN 18,YEM 7,PAK 5,IND 56,LKA 48,BGD 9,MMR 11,THA 20,MYS 26,IDN 87,TLS 12,PHL 53,VNM 15,CHN 17,TWN 29,JPN 104,KOR 22,
RUS 19,PNG 36,AUS 163,NZL 127,NCL 30,VUT 25,FJI 34,SLB 28`
const data = FOUND.split(',').map((row) => {
  const [country, value] = row.trim().split(' ')
  return { country: country!, value: Number(value) }
})
const places = [
  { name: 'Lightship Aurora', at: [-32, 47] as [number, number], value: 2400 },
  { name: 'Lightship Petrel', at: [-14, -24] as [number, number], value: 1300 },
  { name: 'Lightship Marlin', at: [84, -19] as [number, number], value: 1700 },
]

const viewOf = () => props.settings?.view === 'map' ? 'map' : 'globe'
const view = ref<'globe' | 'map'>(viewOf())
watch(viewOf, (next) => { view.value = next })
</script>

<template>
  <div class="bottles">
    <header>
      <p>{{ title ?? 'Bottles found on the beach' }}</p>
      <div class="choice">
        <button type="button" :aria-pressed="view === 'globe'" @click="view = 'globe'">Globe</button>
        <button type="button" :aria-pressed="view === 'map'" @click="view = 'map'">Map</button>
      </div>
    </header>
    <GlobeChart :data :places label="Letters in bottles found per country, and the lightships that threw them" v-bind="settings" :view />
  </div>
</template>

<style scoped>
.bottles {
  --remco-chart-1: #2fae9b;
  --remco-chart-2: #f2a33a;
}

header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 24px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
}

header p {
  margin: 0;
  font-size: 16px;
}

.choice {
  display: flex;
  gap: 4px;
}

button {
  padding: 6px 12px;
  border: 0;
  border-radius: 99px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  opacity: 0.66;
}

button[aria-pressed='true'] {
  background: color-mix(in srgb, currentcolor 14%, transparent);
  opacity: 1;
}
</style>
