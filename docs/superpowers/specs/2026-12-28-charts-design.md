# Charts: new types and shared options

All code is written for this library. Other chart libraries are only looked at for ideas: never copy or port their code.

## Approach

Every chart stays **one tag with plain settings**:

- Colours, line widths, dash lengths and opacities become `--remco-chart-*` variables with a fallback.
- The same feature has the same setting name and meaning in every chart.
- Left out on purpose: React hooks, class names, tooltip springs per part, and replacing parts of the chart.
- Everything new is off by default, so existing charts look the same.

## 1. Shared settings (first, because every chart uses them)

For charts with axes: area, bar, line, composed, scatter, candlestick, profit-loss, live-line.

| Setting | What it does |
|---|---|
| `background` | none, dots, lines or hatch behind the plot, fading at the edges |
| `bands` | Marks a range: `{ from, to, axis, label, pattern }` |
| `trend` | A straight trend line per series |
| `notes` | A label with a line to one point: `{ at, series, text }` |
| `axis` in `series` | `left` or `right`: a second scale |
| `values` | Numbers at the points, left out where they would collide |
| `missing` | gap, connect or dashed for missing values |
| `forecast` | The last points are an expectation: dashed, with a hatched area |
| `target` | A dashed goal line with a label |
| `select` | Drag over the chart to compare a range |
| `brush` | A small strip below the chart to zoom in |
| `loading` | A moving placeholder that turns into the chart |
| `fill` | Adds pattern and dither to the existing fills |
| `gridLines` | solid or dashed, fading at the sides |

`fill`, `loading` and the legend with values also go to the charts without axes.

## 2. New charts

| Chart | Settings of its own | Looks (variants) |
|---|---|---|
| `box-plot-chart` | direction, whisker, outliers, mean, groups | Horizontal, Grouped, Row colours |
| `violin-chart` | direction, side, bandwidth, inside (box, quartiles, none), points, scale | Raincloud, Split, Half outline, With box |
| `waterfall-chart` | direction, connectors, totals, values | Cash flow, Horizontal |
| `treemap-chart` | layout (squares, cells, bubbles), levels, colorBy, zoom, gap, outline | Drill-down, Cells, Bubbles, By value |
| `gantt-chart` | scale (day, week, month), today, dependencies, progress, deadlines, weekends | Dependencies, Roadmap, Patterns |
| `radial-chart` | shape (bars, dots, line, area, rings), sweep, clock, compare, now | Clock, Temperature, Half circle, Stacked rings |
| `sparkline` | shape (line, area, bar), endDot, interactive, sync | Bars, Steps, In a table, Synced |
| `globe-chart` | view (globe, map), projection, places, spin, zoom | Map, Minimal, Zoomable |

`globe` stays a background; `globe-chart` colours countries by value and folds open into a map.

## 3. Charts we already have

| Chart | What it gains besides the shared settings |
|---|---|
| area | fade at the edges, dots |
| bar | range bars, error bars, target per bar, lollipop, squares, depth, negative values, track |
| candlestick | pattern and gradient candles, moving average, bandwidth band |
| choropleth | dot map, graticule, markers, click to zoom, tilted camera |
| composed | areas, points, bands, stacked bars, two axes |
| funnel | halo layers, grouped labels, colour or gradient per step |
| gauge | needles, ruler, dots, glow, straight gauge, colour gradient |
| heatmap | calendar layout, separators per month or quarter, round cells, week start |
| line | glow, gradient, series compared over years, fade at the edges |
| live-line | colour by direction, room after now, pause |
| pie | ticks instead of slices, slice that grows, half pie |
| profit-loss | second axis through the shared settings |
| radar | glow, clickable corners, levels |
| ring | half and three quarter circle, flat or round caps, ticks |
| sankey | patterns, colour per link, names turned |
| scatter | jitter, blur of the others, rings, colour by value |
| sunburst | patterns, click to go deeper with a path back, names per ring |

## 4. Effects (last)

Lines drawn by particles (assemble, comet, stardust) and light effects on the grid (aurora, strings, electric,
glitch, matrix). Separate items or a shared layer; decide after 1 to 3, because they are heavy per frame.

## Rules for every chart

The rules in CLAUDE.md, plus: tests in `tests/browser/<name>.test.mjs`, checked at 340px and full width, on a dark
and a light background, with keyboard, touch and reduced motion, and under 3 ms per frame.
