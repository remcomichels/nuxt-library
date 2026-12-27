/**
 * Eight colours that stay apart for colour-blind visitors, on dark and on light
 * backgrounds. Use them in this order: it is what keeps neighbours apart. In
 * charts where every colour can touch every other one (scatter, maps), use at most three.
 */
export const CHART_COLORS = [
  'var(--remco-chart-1, #338ced)',
  'var(--remco-chart-2, #e76624)',
  'var(--remco-chart-3, #00a888)',
  'var(--remco-chart-4, #d28e05)',
  'var(--remco-chart-5, #e24d8b)',
  'var(--remco-chart-6, #0aac23)',
  'var(--remco-chart-7, #9887ef)',
  'var(--remco-chart-8, #eb6263)',
]

/** The colour of series `index`. After the eighth everything is grey: group those as "Other". */
export const chartColor = (index: number, own?: string): string => own || (CHART_COLORS[index] ?? '#8a8a8a')
