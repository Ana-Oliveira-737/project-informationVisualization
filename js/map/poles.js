import { placeLayer } from './placement.js'
import { formatShort } from './utils.js'

export const POLE_TYPES = [1, 2, 3] // number of crossbars
export const POLE_LABELS = { 1: 'Baixa Tensão', 2: 'Média Tensão', 3: 'Alta Tensão' }

// Drawing units → px in the view where the poles appear
const PX_PER_UNIT = 120 / 70
const STEM_WIDTH = 3
const BAR_HEIGHT = 3
const BAR_GAP = 5
const STEM_BELOW_BARS = 4
const BAR_WIDTHS = [10, 8, 8]
const POLE_SPACING = 12 // > widest crossbar
const DIMMED_OPACITY = 0.15 // regions out of focus
const ICON_HEIGHT = 30
const VALUE_SIZE = 5 // ~10px on screen
const VALUE_GAP = 1
const ZERO_SIZE = 4.5 // value 0, on the ground
// Every value is drawn at one size (the poles keep room for VALUE_SIZE, so they do not move; separateValues
// keeps the values apart)
const TEXT_SIZE = 4
const ZERO_GAP = 3 // to the last pole
const NARROW_FIT = 0.55
const CHAR_WIDTH = 0.68 // width of a digit, in font sizes
const VALUE_PAD = 2 // between neighboring values
const VALUE_LINE = VALUE_SIZE * 1.3
const DESCENT = 0.25 // below the baseline (the comma)
const SEPARATE_ROUNDS = 50 // separateValues
const [TEXT_ASCENT, TEXT_DESCENT] = [1.15, 0.4] // the whole text box (in font sizes), above and below the baseline
const SEPARATE_GAP = 2 // drawing units, between values moved apart (the digit width is an estimate)
const DEFAULT_SEPARATE = { charWidth: CHAR_WIDTH, gap: SEPARATE_GAP }
const SEPARATE_EPSILON = 0.01 // drawing units: closer than this, they do not move

// Widths to try, from preferred to last (the pole shrinks as a whole, without distortion; the height does not
// change). Only groups that still do not fit shrink their values.
const POLE_SCALES = [1, 0.85, 0.7, 0.6, 0.5, 0.4, 0.33, 0.27]
const VALUE_WIDTH = 4 * CHAR_WIDTH * VALUE_SIZE // "0,89", "12,3", "123"
const LABEL_SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6]
// Upright values: the largest of these (× labelScale) at which they touch no neighbor
const VALUE_SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7]
const SCALE_OPTIONS = POLE_SCALES.map((poleScale) => ({ poleScale, labelScale: 1 }))

// Groups arranged per `layer` at zoom `viewZoom`, where the highest value is `maxHeight` px tall; then they
// follow the map zoom. `view(region)` → {view, obstacles}. `value(region, type)`: NaN = no pole. `sameWidth`:
// the same pole width in every layer (that of the tightest one).
export function drawPoles(
  parent,
  features,
  {
    path,
    value,
    scaleValue = value,
    // `[{ value, scale }]`: the poles the arrangement must hold, each with its height scale (by default the
    // current ones). The tallest of each pole, as a share of its scale, is arranged
    references = () => [{ value, scale: scaleValue }],
    heightShare = () => 1, // tallest pole, × `maxHeight`
    maxHeight,
    viewZoom,
    layer = () => 0,
    view,
    sameWidth = false,
    width = null,
    scaleByLayer = false,
    unitHeight = () => null, // fixed height (px) of 1 unit, instead of the highest value at `maxHeight`
    // Numbers moved apart: estimated digit width (in font sizes) and the space between them (drawing units)
    // An object, or a function that gives it (it may change with the measure; null: these defaults)
    separate = DEFAULT_SEPARATE,
    maxRise = () => null, // px: highest a number goes above its pole; beyond that it moves sideways (null: no limit)
  },
) {
  // Widths to try in this view. `width`: always that one, whatever the height of the poles
  const scaleOptions = width ? [{ poleScale: width, labelScale: 1 }] : SCALE_OPTIONS
  const items = features.map((feature) => ({
    feature,
    anchor: path.centroid(feature),
    area: new Path2D(path(feature)),
    bounds: path.bounds(feature),
    poles: POLE_TYPES.map((bars) => ({ bars, value: NaN })),
  }))
  const itemOf = new Map(items.map((d) => [d.feature, d]))
  let measuredTypes = POLE_TYPES // while arranging
  for (const d of items) {
    for (const p of d.poles) p.item = d
    d.measure = (fit, option) => layoutGroup(d, fit, option, measuredTypes).extent
  }

  let poleUnit = maxHeight / PX_PER_UNIT // height of the highest value (drawing units)
  let shownTypes = POLE_TYPES
  const layers = [...d3.group(items, (d) => layer(d.feature)).values()]
  let lastTransform = null
  // Only visible layers are arranged (the others when they appear)
  let isVisible = null
  const pending = new Set(layers)
  let tightest = null // `sameWidth`: the tightest layer last time

  // The numbers in a layer of their own, above every pole: a number is never hidden by another group's poles
  const container = parent.append('g').attr('class', 'poles').attr('pointer-events', 'none')
  const groupsIn = (className) =>
    container.append('g').attr('class', className).selectAll('g').data(items).join('g')
  const poleGroups = groupsIn('pole-groups')
  const valueGroups = groupsIn('values')
  const groups = d3.selectAll([...poleGroups.nodes(), ...valueGroups.nodes()]) // both, for position and focus
  const polesIn = (groupsOf) =>
    groupsOf
      .selectAll('g')
      .data((d) => d.poles)
      .join('g')
  const poles = polesIn(poleGroups)
  const values = polesIn(valueGroups)

  poles.append('ellipse').style('fill', 'var(--pole-shadow-color)')

  setValues()

  return {
    setValues,
    // The view they are arranged in changed
    invalidate() {
      for (const layerItems of layers) pending.add(layerItems)
      if (isVisible)
        arrangePending(layers.filter((layerItems) => layerItems.some((d) => isVisible(d.feature))))
    },
    position: placeGroups,
    showTypes(types, options) {
      shownTypes = POLE_TYPES.filter((type) => types.includes(type))
      setValues(options)
    },
    // Boxes (on the map) of the groups of the given regions: with the `references` or,
    // `current`, with the poles as drawn now
    bounds(isIncluded, { current = false } = {}) {
      const included = items.filter((d) => isIncluded(d.feature))
      arrangePending(layers.filter((layerItems) => layerItems.some((d) => isIncluded(d.feature))))
      return included.map((d) => {
        const {
          reference: {
            base: [x, y],
          },
          mapScale,
        } = d
        const { left, right, top } = referenceExtent(d)
        return [
          [x + left * mapScale, y + (current ? currentTop(d) : top) * mapScale],
          [x + right * mapScale, y],
        ]
      })
    },
    // The map is fitted to the `reference` poles (the same zoom whatever is shown)
    // Estimate without arranging: group at the region center → {base, top (px)}
    estimatePx(feature) {
      const d = itemOf.get(feature)
      const { top } = referenceExtent(d, { fit: 1, option: scaleOptions[0] })
      return { base: d.anchor, top: top * PX_PER_UNIT }
    },
    // Arranged group: {base (on the map), top (px)}
    extentPx(feature) {
      const d = itemOf.get(feature)
      arrangePending(layers.filter((layerItems) => layerItems.includes(d)))
      return { base: d.reference.base, top: referenceExtent(d).top * PX_PER_UNIT }
    },
    // Like extentPx, with the current values (poles and their numbers as drawn)
    currentExtentPx(feature) {
      const d = itemOf.get(feature)
      arrangePending(layers.filter((layerItems) => layerItems.includes(d)))
      return { base: d.base, top: currentTop(d) * PX_PER_UNIT }
    },
    update({ isVisible: visible, selected = null }) {
      isVisible = visible
      arrangePending(layers.filter((layerItems) => layerItems.some((d) => visible(d.feature))))
      const dimmed = (d) => selected && d.feature !== selected
      groups
        .attr('display', (d) => (isVisible(d.feature) ? null : 'none'))
        .classed('dimmed', dimmed)
        .style('opacity', (d) => (dimmed(d) ? DIMMED_OPACITY : null))
      placeGroups()
    },
  }

  // Heights from 0 to the highest `scaleValue` (of all voltage types: none taller than `maxHeight`). The widths and
  // the map fit use the `references`. `arrange: false`: arrange only when needed
  function setValues({ arrange = true } = {}) {
    for (const d of items)
      for (const p of d.poles) {
        p.value = value(d.feature, p.bars)
        p.label = Number.isFinite(p.value) ? formatShort(p.value) : ''
        p.scaleValue = scaleValue(d.feature, p.bars)
      }
    const scaleMax = maxScales((d, p) => p.scaleValue)
    for (const d of items) d.scaleMax = scaleMax.get(d)
    setReferences()
    poleUnit = (heightShare() * maxHeight) / PX_PER_UNIT
    for (const layerItems of layers) pending.add(layerItems)
    if (arrange && isVisible)
      arrangePending(layers.filter((layerItems) => layerItems.some((d) => isVisible(d.feature))))
  }

  // Value that is `maxHeight` tall in each group: with `unitHeight`, fixed; with `scaleByLayer`, the highest of
  // its layer (district); otherwise the highest of all
  function maxScales(scaleOf) {
    const highest = (groups) => d3.max(groups, (d) => d3.max(d.poles, (p) => scaleOf(d, p))) || 1
    const unit = unitHeight()
    const all = unit ? (heightShare() * maxHeight) / unit : scaleByLayer ? null : highest(items)
    return new Map(
      layers.flatMap((layerItems) => {
        const max = all ?? highest(layerItems)
        return layerItems.map((d) => [d, max])
      }),
    )
  }

  // Top of a group as drawn now (drawing units, from its base): its poles and their numbers
  function currentTop(d) {
    const shown = d.poles.filter((p) => isShownIn(p, shownTypes))
    return d3.min(shown, (p) => Math.min(-heightOf(p), p.valueY - TEXT_SIZE * TEXT_ASCENT)) ?? 0
  }

  // Each pole's tallest reference, as a share of its scale (`referenceShare`), and its number (`referenceLabel`)
  function setReferences() {
    for (const d of items)
      for (const p of d.poles) Object.assign(p, { referenceShare: NaN, referenceLabel: '' })
    for (const set of references()) {
      const poles = items.flatMap((d) => d.poles)
      const referenceValues = new Map(poles.map((p) => [p, set.value(p.item.feature, p.bars)]))
      const scales = new Map(poles.map((p) => [p, set.scale(p.item.feature, p.bars)]))
      const max = maxScales((d, p) => scales.get(p))
      for (const p of poles) {
        const v = referenceValues.get(p)
        const share = v / max.get(p.item)
        if (Number.isFinite(v) && !(share <= p.referenceShare)) {
          p.referenceShare = share
          p.referenceLabel = formatShort(v)
        }
      }
    }
  }

  // Arranges and draws the `wanted` layers not yet arranged
  function arrangePending(wanted) {
    let todo = wanted.filter((layerItems) => pending.has(layerItems))
    if (!todo.length) return
    if (sameWidth) {
      // All together: start with the tightest one from last time, and the wider ones narrow down to it
      todo = layers
      const order = [tightest, ...layers.filter((layerItems) => layerItems !== tightest)].filter(
        Boolean,
      )
      let width = Infinity
      const widths = new Map()
      for (const layerItems of order) {
        widths.set(layerItems, arrange(layerItems, width))
        if (widths.get(layerItems) < width) [width, tightest] = [widths.get(layerItems), layerItems]
      }
      for (const layerItems of order) if (widths.get(layerItems) > width) arrange(layerItems, width)
      pending.clear()
    } else {
      for (const layerItems of todo) {
        arrange(layerItems)
        pending.delete(layerItems)
      }
    }
    // Back (north) ones first
    for (const groupsOf of [poleGroups, valueGroups])
      groupsOf.sort((a, b) => (a.base?.[1] ?? 0) - (b.base?.[1] ?? 0))
    placeGroups()
    const arranged = new Set(todo.flat())
    draw((p) => arranged.has(p.item))
  }

  // Arranges a layer. Everything is placed with the `references` (each year, the highest of both durations), so
  // the width and the positions of the groups and poles do not change with the years or the duration; only the
  // shown voltage types count. Keeps the largest width that fits, up to `maxWidth` → that width
  function arrange(layerItems, maxWidth = Infinity) {
    const { settings, viewKey, keyOf } = settingsOf(layerItems)
    const { zoom } = settings
    const options = scaleOptions.filter(({ poleScale }) => poleScale <= maxWidth)
    withReference(layerItems, () => {
      measuredTypes = POLE_TYPES
      placeLayer(layerItems, {
        ...settings,
        key: `${viewKey}|${options[0].poleScale}|${keyOf(POLE_TYPES)}`,
        options,
      })
      // Kept for the map fit, which must not depend on what is shown
      for (const d of layerItems) d.reference = { base: d.base, fit: d.fit, option: d.option }
      if (shownTypes.length < POLE_TYPES.length) {
        const { poleScale } = layerItems[0].option
        measuredTypes = shownTypes
        placeLayer(layerItems, {
          ...settings,
          key: `${viewKey}|${poleScale}|${keyOf(shownTypes)}`,
          options: [{ poleScale, labelScale: 1 }],
        })
      }
    })
    for (const d of layerItems) {
      d.mapScale = PX_PER_UNIT / zoom // drawing units → map
      const { positions: slots, extent } = withReference([d], () =>
        layoutGroup(d, d.fit, d.option, shownTypes),
      )
      d.extent = extent
      // Each pole in its slot; the values above the current heights (a 0 on the ground)
      const xOf = new Map(slots.map(({ pole, x }) => [pole, x]))
      const positions = d.poles
        .filter((p) => isShownIn(p, shownTypes))
        .map((pole) => ({ pole, x: xOf.get(pole) ?? 0 }))
      for (const p of d.poles) Object.assign(p, d.option, { x: 0, valueY: 0 })
      for (const { pole, x } of positions) Object.assign(pole, { x, valueY: -0.5 })
      placeValues(positions, d.option)
    }
    separateValues(layerItems)
    return layerItems[0].option.poleScale
  }

  // No value touches another (also of another group). The touching ones move sideways, apart,
  // but only a little: each stays above its own pole (or a digit away). If that is not enough, one
  // rises above the other (the one that ends up closest to its pole). The poles do not move
  function separateValues(layerItems) {
    const spacing = (typeof separate === 'function' ? separate() : separate) ?? DEFAULT_SEPARATE
    const riseLimit = maxRise()
    const labels = layerItems.flatMap((d) =>
      d.poles
        .filter((p) => isShownIn(p, shownTypes) && p.label)
        .map((p) => {
          const scale = d.mapScale // drawing units → map
          const x = d.base[0] + p.x * scale // above its pole, on the map
          const width = p.label.length * spacing.charWidth * TEXT_SIZE
          const half = (width / 2 + spacing.gap / 2) * scale
          const digit = spacing.charWidth * TEXT_SIZE * scale
          // Right above its pole
          const top = d.base[1] + (p.valueY - TEXT_ASCENT * TEXT_SIZE) * scale
          return {
            p,
            d,
            scale,
            x,
            half,
            // Farthest it moves sideways: its pole stays under the number, or at most a digit away
            reach: Math.max(0, half - (BAR_WIDTHS[0] * d.option.poleScale * scale) / 2) + digit,
            poleX: x,
            top,
            start: top,
            // Highest top (map units): `riseLimit` px above its place
            highest: riseLimit == null ? -Infinity : top - (riseLimit * scale) / PX_PER_UNIT,
            height: (TEXT_ASCENT + TEXT_DESCENT) * TEXT_SIZE * scale,
          }
        }),
    )
    const clamp = (label, x) =>
      Math.max(label.poleX - label.reach, Math.min(label.poleX + label.reach, x))
    // With a rise limit, more rounds: the numbers spread sideways step by step
    const rounds = riseLimit == null ? SEPARATE_ROUNDS : SEPARATE_ROUNDS * 10
    for (let round = 0; round < rounds; round++) {
      let moved = false
      labels.sort((a, b) => a.x - b.x)
      for (let i = 0; i < labels.length; i++)
        for (let j = i + 1; j < labels.length; j++) {
          const [a, b] = [labels[i], labels[j]]
          const overlap = a.x + a.half - (b.x - b.half)
          if (overlap <= SEPARATE_EPSILON * a.scale) continue
          if (a.top + a.height <= b.top || b.top + b.height <= a.top) continue
          // Sideways, within reach
          const [ax, bx] = [clamp(a, a.x - overlap / 2), clamp(b, b.x + overlap / 2)]
          moved ||= ax !== a.x || bx !== b.x
          a.x = ax
          b.x = bx
          if (a.x + a.half - (b.x - b.half) <= SEPARATE_EPSILON * a.scale) continue
          // Still touching: one rises above the other, the one that ends up closest to its own pole
          const above = (label, other) => other.top - label.height - spacing.gap * label.scale
          const [riser, other] =
            a.start - above(a, b) <= b.start - above(b, a) ? [a, b] : [b, a]
          const top = Math.max(riser.highest, above(riser, other))
          moved ||= top !== riser.top
          riser.top = top
          if (riser.top + riser.height <= other.top) continue
          // It may not rise that much: both move sideways until they no longer touch, beyond their reach
          const rest = a.x + a.half - (b.x - b.half)
          a.x -= rest / 2
          b.x += rest / 2
          moved = true
        }
      if (!moved) break
    }
    for (const d of layerItems) for (const p of d.poles) p.valueDx = 0
    for (const { p, d, scale, x, top } of labels) {
      p.valueDx = (x - d.base[0]) / scale - p.x
      p.valueY = (top - d.base[1]) / scale + TEXT_ASCENT * TEXT_SIZE
    }
  }

  // Extent of a group with the `reference` values of all voltage types, as arranged with them
  function referenceExtent(d, { fit, option } = d.reference) {
    return withReference([d], () => layoutGroup(d, fit, option, POLE_TYPES).extent)
  }

  // Runs `fn` with the references (their share of a scale of 1) in place of the current values → its result
  function withReference(layerItems, fn) {
    const poles = layerItems.flatMap((d) => d.poles)
    const current = poles.map(({ value, label }) => ({ value, label }))
    const scales = layerItems.map((d) => d.scaleMax)
    for (const p of poles) Object.assign(p, { value: p.referenceShare, label: p.referenceLabel })
    for (const d of layerItems) d.scaleMax = 1
    const result = fn()
    poles.forEach((p, i) => Object.assign(p, current[i]))
    layerItems.forEach((d, i) => (d.scaleMax = scales[i]))
    return result
  }

  function settingsOf(layerItems) {
    const keyOf = (types) =>
      layerItems
        .map((d) =>
          d.poles
            .filter((p) => isShownIn(p, types))
            .map((p) => `${p.bars}:${p.label}:${heightOf(p).toFixed(3)}`)
            .join(';'),
        )
        .join('|')
    const { feature } = layerItems[0]
    const zoom = viewZoom(feature)
    const settings = { zoom, unit: PX_PER_UNIT / zoom, shrinkLabel, ...view(feature) }
    const viewKey = JSON.stringify([zoom, settings.view, settings.obstacles])
    return { settings, viewKey, keyOf }
  }

  // Follow the map zoom without distortion
  function placeGroups(transform = lastTransform) {
    lastTransform = transform
    if (!transform) return
    groups
      .filter((d) => d.base)
      .attr(
        'transform',
        (d) => `translate(${transform.apply(d.base)}) scale(${transform.k * d.mapScale})`,
      )
  }

  // Draws the poles that pass `isIncluded`, and their numbers
  function draw(isIncluded) {
    const drawn = poles.filter(isIncluded)
    const numbers = values.filter(isIncluded)
    drawn.selectAll('.glyph').remove()
    numbers.selectAll('.value').remove()
    // White outline, visible over light and dark terrain
    drawGlyph(drawn, heightOf)
      .style('fill', 'var(--secondary-color)')
      .attr('vector-effect', 'non-scaling-stroke')
    drawGlyph(drawn, heightOf).style('fill', (p) => `var(--type-${p.bars}-color)`)
    drawValue(numbers)
    // Value 0: no pole and no shadow
    drawn
      .select('ellipse')
      .attr('rx', (p) => 4 * p.poleScale)
      .attr('ry', (p) => 1.5 * p.poleScale)
      .attr('display', (p) => (heightOf(p) > 0 ? null : 'none'))
    for (const selection of [drawn, numbers])
      selection
        .attr('display', (p) => (isShownIn(p, shownTypes) ? null : 'none'))
        .attr('transform', (p) => `translate(${p.x}, 0)`)
  }

  // Poles side by side, each value right above its own pole; zeros lie on the ground, to the right. Centered on
  // the group's spot. → positions and extent {parts, base, left, right, top}, in drawing units
  function layoutGroup(d, fit, { poleScale, labelScale }, types) {
    const shown = d.poles.filter((p) => isShownIn(p, types))
    const standing = shown.filter((p) => p.value !== 0)
    const zeros = shown.filter((p) => p.value === 0)
    const barWidth = BAR_WIDTHS[0] * poleScale
    const minSpacing = POLE_SPACING * poleScale
    const labelWidth = (p) =>
      valueWidth(p.label) * (p.value === 0 ? ZERO_SIZE / VALUE_SIZE : 1) * labelScale
    const pad = VALUE_PAD * labelScale
    // Width at fit = 1: each value above its pole
    const fullWidth =
      (POLE_TYPES.length - 1) * Math.max(minSpacing, VALUE_WIDTH * labelScale + pad) + barWidth
    const maxSpacing = Math.max(
      minSpacing,
      (fit * fullWidth - barWidth) / Math.max(1, standing.length - 1),
    )

    const positions = []
    let x = 0
    standing.forEach((p, i) => {
      if (i > 0)
        x += Math.min(
          maxSpacing,
          Math.max(minSpacing, (labelWidth(standing[i - 1]) + labelWidth(p)) / 2 + pad),
        )
      positions.push({ pole: p, x })
    })

    const groundLeft = standing.length ? -barWidth / 2 : 0
    // In narrow groups the zeros sit closer
    const zeroGap = ZERO_GAP * labelScale * Math.min(1, fit / NARROW_FIT)
    let groundRight = standing.length ? x + barWidth / 2 + zeroGap : 0
    const zeroAt = []
    for (const p of zeros) {
      zeroAt.push({ pole: p, x: groundRight + labelWidth(p) / 2, y: -0.5, width: labelWidth(p) })
      groundRight += labelWidth(p) + pad
    }
    groundRight = zeros.length ? groundRight - pad : standing.length ? x + barWidth / 2 : 0
    const shift = (groundLeft + groundRight) / 2
    for (const position of [...positions, ...zeroAt]) position.x -= shift

    // Space reserved for each value in the arrangement: above the poles and the zeros below it, rising if it
    // touches a neighbor's
    const size = VALUE_SIZE * labelScale
    const line = VALUE_LINE * labelScale
    const gap = VALUE_GAP * labelScale
    const zeroTop = -0.5 - ZERO_SIZE * labelScale - DESCENT * size - pad / 2
    const placed = []
    for (const position of positions) {
      const width = labelWidth(position.pole)
      const near = (other, otherWidth) =>
        Math.abs(other.x - position.x) < (width + otherWidth) / 2 + pad / 2
      let y =
        d3.min(
          positions.filter((other) => near(other, barWidth)),
          (other) => -heightOf(other.pole),
        ) - gap
      if (zeroAt.some((zero) => near(zero, zero.width))) y = Math.min(y, zeroTop)
      const hitting = () =>
        placed.filter(
          (other) => near(other, other.width) && other.y - line < y && y < other.y + line,
        )
      for (let hits = hitting(); hits.length; hits = hitting()) {
        y = d3.min(hits, (other) => other.y) - line // always rises
      }
      placed.push({ x: position.x, y, width })
      position.y = y
    }
    positions.push(...zeroAt)

    const halfWidths = positions.map(({ pole: p, x }) => [
      x - Math.max(labelWidth(p), p.value === 0 ? 0 : barWidth) / 2,
      x + Math.max(labelWidth(p), p.value === 0 ? 0 : barWidth) / 2,
    ])
    const tops = positions.map(({ pole: p, y }) =>
      Math.min(y - (p.value === 0 ? ZERO_SIZE * labelScale : size), -heightOf(p)),
    )
    const parts = positions.flatMap(({ pole: p, x, y }) => {
      const half = labelWidth(p) / 2
      if (p.value === 0) return [[x - half, -0.5 - ZERO_SIZE * labelScale, x + half, 0]]
      return [
        [x - barWidth / 2, -heightOf(p), x + barWidth / 2, 0],
        [x - half, y - size, x + half, y + DESCENT * size],
      ]
    })
    return {
      positions,
      extent: {
        parts,
        base: groundRight - groundLeft,
        left: d3.min(halfWidths, ([left]) => left) ?? 0,
        right: d3.max(halfWidths, ([, right]) => right) ?? 0,
        top: d3.min(tops) ?? 0,
      },
    }
  }

  // Drawn values: upright, VALUE_GAP above their own pole (`valueY` from layoutGroup is only the space reserved in
  // the arrangement). In a group they share the largest size in VALUE_SCALES at which none touches a neighbor's
  // value or pole.
  function placeValues(positions, { poleScale, labelScale }) {
    const standing = positions.filter(({ pole }) => pole.value !== 0)
    const barWidth = BAR_WIDTHS[0] * poleScale
    const bottom = (p) => heightOf(p) + VALUE_GAP
    const top = (p, scale) => bottom(p) + valueWidth(p.label) * scale
    const fits = (scale) =>
      standing.every((a) =>
        standing.every((b) => {
          if (a === b) return true
          const dx = Math.abs(a.x - b.x)
          const touchesPole =
            dx < (VALUE_SIZE * scale + barWidth) / 2 && heightOf(b.pole) > bottom(a.pole)
          const touchesValue =
            dx < VALUE_SIZE * scale &&
            bottom(a.pole) < top(b.pole, scale) &&
            bottom(b.pole) < top(a.pole, scale)
          return !touchesPole && !touchesValue
        }),
      )
    const valueScale =
      labelScale * (VALUE_SCALES.find((k) => fits(k * labelScale)) ?? VALUE_SCALES.at(-1))
    for (const { pole } of standing) Object.assign(pole, { valueY: -bottom(pole), valueScale })
  }

  function heightOf(p) {
    const v = Number.isFinite(p.value) ? p.value : 0
    return Math.max(0, (poleUnit * v) / (p.item?.scaleMax || 1))
  }

  function isShownIn(p, types) {
    return types.includes(p.bars) && Number.isFinite(p.value)
  }
}

// Fixed-size pole, for the legend
export function drawPoleIcon(container, bars) {
  const halfWidth = BAR_WIDTHS[0] / 2 + 1
  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', [-halfWidth, -ICON_HEIGHT - 1, 2 * halfWidth, ICON_HEIGHT + 2])
    .attr('aria-hidden', true)

  drawGlyph(svg.append('g').datum({ bars, value: 0 }), () => ICON_HEIGHT).style(
    'fill',
    `var(--type-${bars}-color)`,
  )
}

// Pole with height `heightOf(pole)` and width `poleScale`; below the crossbars' height it shrinks as a whole
function drawGlyph(poles, heightOf) {
  const glyphScale = (p) => {
    const width = p.poleScale ?? 1
    const height = heightOf(p)
    return height > 0 ? width * Math.min(1, height / (width * minHeightOf(p.bars))) : width
  }
  return poles
    .append('g')
    .attr('class', 'glyph')
    .attr('transform', (p) => {
      const scale = glyphScale(p)
      return scale !== 1 ? `scale(${scale})` : null
    })
    .selectAll('rect')
    .data((p) => {
      const { bars } = p
      if (!(heightOf(p) > 0)) return [] // value 0 or no data
      const top = -Math.max(minHeightOf(bars), heightOf(p) / glyphScale(p))
      return [
        { bars, x: -STEM_WIDTH / 2, y: top, width: STEM_WIDTH, height: -top },
        ...d3.range(bars).map((i) => ({
          bars,
          x: -BAR_WIDTHS[i] / 2,
          y: top + 1 + i * BAR_GAP,
          width: BAR_WIDTHS[i],
          height: BAR_HEIGHT,
        })),
      ]
    })
    .join('rect')
    .attr('x', (r) => r.x)
    .attr('y', (r) => r.y)
    .attr('width', (r) => r.width)
    .attr('height', (r) => r.height)
}

// Value of each pole (and the zeros on the ground)
function drawValue(values) {
  values
    .append('text')
    .attr('class', 'value')
    .attr('text-anchor', 'middle')
    .attr('x', (p) => p.valueDx ?? 0)
    .attr('y', (p) => p.valueY)
    .attr('font-size', TEXT_SIZE)
    .attr('font-weight', (p) => (p.value === 0 ? 'normal' : 'bold'))
    .attr('fill', (p) => (p.value === 0 ? 'var(--muted-color)' : 'var(--number-color)'))
    .attr('paint-order', 'stroke')
    .text((p) => p.label)
}

// Same pole width, the next smaller value size (null at the smallest)
function shrinkLabel({ poleScale, labelScale }) {
  const next = LABEL_SCALES[LABEL_SCALES.indexOf(labelScale) + 1]
  return next ? { poleScale, labelScale: next } : null
}

function valueWidth(text) {
  return text.length * CHAR_WIDTH * VALUE_SIZE
}

function minHeightOf(bars) {
  return 1 + (bars - 1) * BAR_GAP + BAR_HEIGHT + STEM_BELOW_BARS
}
