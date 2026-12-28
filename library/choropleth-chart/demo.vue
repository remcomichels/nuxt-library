<script setup lang="ts">
import { computed, ref } from 'vue'
import ChoroplethChart from './ChoroplethChart.vue'

// Absent on the Preview tab, the live values on the Playground tab.
defineProps<{
  settings?: Record<string, unknown>
  /** The heading of a variant card. */
  title?: string
}>()

// Made-up numbers for a museum that doesn't exist: postcards received and sent back.
const POSTCARDS = `USA 742 310,CAN 415 520,MEX 268 140,GTM 60 30,CUB 95 210,CRI 130 90,PAN 72 44,DOM 58 66,COL 190 240,VEN 84 60,ECU 110 95,PER 236 180,BOL 48 92,BRA 512 390,
CHL 305 460,ARG 388 640,URY 140 220,PRY 38 25,GRL 22 180,ISL 260 610,GBR 905 720,IRL 430 380,PRT 520 450,ESP 610 480,FRA 870 690,BEL 480 350,NLD 960 830,DEU 890 760,DNK 540 420,NOR 470 710,
SWE 495 560,FIN 520 880,EST 280 330,LVA 190 240,LTU 210 190,POL 455 300,CZE 390 340,AUT 420 310,CHE 505 440,ITA 730 590,SVN 180 160,HRV 220 260,HUN 240 170,SVK 160 120,ROU 205 150,BGR 170 130,
SRB 120 88,GRC 340 470,TUR 290 210,UKR 230 280,RUS 145 240,MAR 260 390,DZA 70 52,TUN 105 130,EGY 180 220,SEN 96 170,GHA 125 150,NGA 210 90,CIV 64 58,CMR 52 74,ETH 88 160,KEN 245 330,TZA 150 260,
UGA 76 110,ZMB 42 84,ZWE 55 72,BWA 68 190,NAM 134 420,ZAF 365 410,MDG 90 280,MOZ 36 60,SAU 82 45,ARE 160 75,OMN 74 130,ISR 150 95,JOR 92 120,GEO 175 350,ARM 98 140,KAZ 110 260,UZB 85 190,MNG 66 540,
CHN 480 330,JPN 935 960,KOR 620 510,TWN 410 370,IND 560 430,NPL 120 380,LKA 145 230,BGD 78 62,THA 280 310,VNM 235 290,KHM 58 105,MYS 215 160,IDN 320 270,PHL 265 200,PNG 18 95,AUS 680 740,NZL 590 910`
const received = ref(true)
const data = computed(() => POSTCARDS.split(',').map((row) => {
  const [country, came, went] = row.trim().split(' ')
  return { country: country!, value: Number(received.value ? came : went) }
}))
</script>

<template>
  <div class="postcards">
    <header>
      <p>{{ title ?? 'Postcards at the Museum of Slow Mail' }}</p>
      <div class="choice">
        <button type="button" :aria-pressed="received" @click="received = true">Received</button>
        <button type="button" :aria-pressed="!received" @click="received = false">Sent back</button>
      </div>
    </header>
    <ChoroplethChart :data :label="`Postcards ${received ? 'received from' : 'sent back to'} each country`" v-bind="settings" />
  </div>
</template>

<style scoped>
.postcards {
  --remco-chart-1: #e8833a;
  --remco-choropleth-chart-low: light-dark(#f3c79d, #96502c);
  --remco-choropleth-chart-high: light-dark(#6f2c0e, #ffe3b0);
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
