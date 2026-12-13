// Arranges the pole groups of a layer (e.g. the municipalities of a district) so that each base stays inside its
// region, each group inside the `view` and outside the `obstacles`, and no group touches another. Without room a
// group narrows (`fit`) and, as a last resort, its values shrink (`shrinkLabel`). The first scale in `options`
// where all fit is kept. `item.measure(fit, option)` → {base, left, right, top}, in drawing units (`unit` →
// map).

const BORDER_MARGIN = 4 // px
const EDGE_MARGIN = 1 // px, in narrow regions
const PADDING = 2 // between neighboring groups
// Down to 0.55 the poles move closer; beyond that, only where they still do not fit
const FIT_SCALES = [1, 0.85, 0.7, 0.55]
const LAST_RESORT_FITS = [0.45, 0.35, 0.25, 0.15]
const MIN_FIT = FIT_SCALES.at(-1)
const ALL_FITS = [...FIT_SCALES, ...LAST_RESORT_FITS]
const NARROW_ROUNDS = 8
const ITERATIONS = 300
const ROUND_ITERATIONS = 80 // after narrowing
const GRID_CELLS = 30
const EPSILON = 1e-9
// Points along the base that must be inside the region (because of concave borders)
const BASE_POINTS = [-0.5, -0.375, -0.25, -0.125, 0, 0.125, 0.25, 0.375, 0.5]
const CHECK_EVERY = 10 // steps between overlap checks
const UNTANGLE_PASSES = 6
const MASK_DETAIL = 3 // mask pixels per px, so the base stays inside even when zoomed in

// Results per layer and `key` (returning to filters already seen is instant)
const layerResults = new WeakMap()

// Adds `base`, `fit`, `option` and `placed` to each item
export function placeLayer(items, settings) {
  if (!layerResults.has(items)) layerResults.set(items, new Map())
  const cache = layerResults.get(items)
  if (!cache.has(settings.key)) {
    arrangeLayer(items, settings)
    cache.set(
      settings.key,
      items.map(({ base, fit, option, placed }) => ({ base, fit, option, placed })),
    )
  }
  cache.get(settings.key).forEach((result, i) => Object.assign(items[i], result))
}

function arrangeLayer(items, { zoom, unit, options, shrinkLabel, view, obstacles }) {
  const boxes = items.map((item) => ({ item, unit, view, obstacles }))
  const fits = () => boxes.every((box) => box.valid) && !hasOverlaps(boxes)

  const setOption = (box, option) => {
    box.option = option
    box.measures = new Map()
    findStart(box, zoom)
  }
  // `untangle` (slow) only in the final arrangement
  let quick = false
  const settle = () => {
    spreadOut(boxes)
    for (let round = 0; round < NARROW_ROUNDS && hasOverlaps(boxes); round++) {
      for (const box of overlapping(boxes)) {
        const next = ALL_FITS.find((fit) => fit < box.fit - EPSILON)
        if (next) narrow(box, next)
      }
      spreadOut(boxes, ROUND_ITERATIONS)
    }
    // Groups still touching look for a free spot in their region
    for (const box of [...boxes.filter((box) => !box.valid), ...overlapping(boxes)])
      relocate(box, boxes)
    if (!quick) untangle(boxes)
    return fits()
  }
  // With scale `option`; groups that do not fit shrink their values (gives up past `maxReduced`)
  const tryOption = (option, maxReduced = Infinity) => {
    for (const box of boxes) setOption(box, option)
    let ok = settle()
    const reducedCount = () => boxes.filter((box) => box.option !== option).length
    while (!ok) {
      const stuck = [...new Set([...boxes.filter((box) => !box.valid), ...overlapping(boxes)])]
      const next = stuck
        .map((box) => [box, shrinkLabel(box.option)])
        .filter(([, smaller]) => smaller)
      if (!next.length) break
      for (const [box, smaller] of next) setOption(box, smaller)
      if (reducedCount() > maxReduced) return { ok: false, reduced: reducedCount() }
      ok = settle()
    }
    return { ok, reduced: reducedCount() }
  }
  // The first scale where all fit with no more shrunk values than with the last one (binary search)
  quick = options.length > 1
  if (tryOption(options[0], 0).ok) return finish()
  if (options.length === 1) {
    tryOption(options[0])
    return finish()
  }
  const last = tryOption(options.at(-1))
  const good = (option) => {
    const { ok, reduced } = tryOption(option, last.reduced)
    return (ok || !last.ok) && reduced <= last.reduced
  }
  let found = options.length - 1
  if (good(options[0])) {
    found = 0
  } else if (options.length > 2) {
    let [lo, hi] = [1, options.length - 1]
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (good(options[mid])) hi = mid
      else lo = mid + 1
    }
    found = lo
  }
  quick = false
  tryOption(options[found])
  return finish()

  function finish() {
    const placed = fits()
    for (const { item, base, fit, option } of boxes)
      Object.assign(item, { base, fit, option, placed })
  }
}

// The starting point only depends on the group size: cached
function findStart(box, zoom) {
  const starts = (box.item.starts ??= new Map())
  const key = `${zoom}|${box.unit}|${JSON.stringify(box.option)}|${JSON.stringify(box.item.measure(1, box.option))}|${JSON.stringify(box.view)}`
  if (!starts.has(key)) {
    findNewStart(box, zoom)
    starts.set(key, { base: box.base, fit: box.fit, valid: box.valid, margin: box.margin })
  }
  const { base, fit, valid, margin } = starts.get(key)
  box.fits = regionMask(box.item, zoom, margin)
  setFit(box, fit)
  Object.assign(box, { base: [...base], home: [...base], valid, margin })
}

function findNewStart(box, zoom) {
  // Away from the borders or, in narrow regions, almost up to them
  for (const margin of [BORDER_MARGIN, EDGE_MARGIN]) {
    box.fits = regionMask(box.item, zoom, margin)
    box.margin = margin
    for (const fit of ALL_FITS) {
      setFit(box, fit)
      box.base = nearestValidPoint(box)
      if (box.base) {
        box.valid = true
        return
      }
    }
  }
  // Does not fit: stays at the center and this scale is rejected
  box.base = [...box.item.anchor]
  box.valid = false
}

function setFit(box, fit) {
  box.fit = fit
  if (!box.measures.has(fit)) box.measures.set(fit, box.item.measure(fit, box.option))
  const { base, left, right, top, parts } = box.measures.get(fit)
  const { unit } = box
  const pad = PADDING / 2
  box.parts = parts?.map(([x0, y0, x1, y1]) => [
    (x0 - pad) * unit,
    (y0 - pad) * unit,
    (x1 + pad) * unit,
    (y1 + pad) * unit,
  ])
  box.width = base * unit
  box.left = (left - pad) * unit
  box.right = (right + pad) * unit
  box.height = (-top + PADDING) * unit
}

// The region center or the closest point where the group fits (null if none)
function nearestValidPoint(box) {
  const { anchor } = box.item
  if (baseFits(box, anchor)) return [...anchor]
  return candidatesOf(box.item).find((point) => baseFits(box, point)) ?? null
}

// Grid points in the region, from closest to farthest from the center
function candidatesOf(item) {
  if (!item.candidates) {
    const {
      anchor,
      bounds: [[x0, y0], [x1, y1]],
    } = item
    item.candidates = d3.cross(d3.range(GRID_CELLS + 1), d3.range(GRID_CELLS + 1), (i, j) => [
      x0 + ((x1 - x0) * i) / GRID_CELLS,
      y0 + ((y1 - y0) * j) / GRID_CELLS,
    ])
    item.candidates.sort((a, b) => distance(a, anchor) - distance(b, anchor))
  }
  return item.candidates
}

// The whole base inside the region (several points, because of concave borders) and the group in view, outside
// the obstacles
function baseFits(box, [x, y]) {
  return BASE_POINTS.every((t) => box.fits(x + t * box.width, y)) && isVisible(box, [x, y])
}

function isVisible(box, [x, y]) {
  const [x0, y0, x1, y1] = [x + box.left, y - box.height, x + box.right, y]
  const [[vx0, vy0], [vx1, vy1]] = box.view
  if (x0 < vx0 || y0 < vy0 || x1 > vx1 || y1 > vy1) return false
  return box.obstacles.every(
    ([[ox0, oy0], [ox1, oy1]]) => x1 <= ox0 || x0 >= ox1 || y1 <= oy0 || y0 >= oy1,
  )
}

function distance([ax, ay], [bx, by]) {
  return Math.hypot(ax - bx, ay - by)
}

function spreadOut(boxes, iterations = ITERATIONS) {
  if (!hasOverlaps(boxes)) return
  for (let step = 0; step < iterations; step++) {
    if (step % CHECK_EVERY === 0 && step > 0 && !hasOverlaps(boxes)) return
    // Pulls back to the start less and less; the last 30% only pushes apart
    const pull = 0.05 * Math.max(0, 1 - step / (iterations * 0.7))
    for (const box of boxes) {
      tryMove(box, 0, (box.home[0] - box.base[0]) * pull)
      tryMove(box, 1, (box.home[1] - box.base[1]) * pull)
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        separate(boxes[i], boxes[j])
      }
    }
  }
}

// Along the axis with less overlap; otherwise the other one; otherwise they narrow
function separate(a, b) {
  const [overlapX, overlapY] = overlapOf(a, b)
  if (overlapX <= 0 || overlapY <= 0) return

  const axes =
    overlapX < overlapY
      ? [
          [0, overlapX],
          [1, overlapY],
        ]
      : [
          [1, overlapY],
          [0, overlapX],
        ]
  if (axes.some(([axis, amount]) => pushApart(a, b, axis, amount))) return

  for (const box of [a, b]) narrow(box, Math.max(MIN_FIT, box.fit * 0.95))
}

function narrow(box, fit) {
  if (fit >= box.fit) return
  const previous = box.fit
  setFit(box, fit)
  if (!baseFits(box, box.base)) setFit(box, previous)
}

// If one cannot move, the other goes the whole way
function pushApart(a, b, axis, amount) {
  const step = ((b.base[axis] < a.base[axis] ? -1 : 1) * amount) / 2
  const movedA = tryMove(a, axis, -step)
  const movedB = tryMove(b, axis, step)
  if (movedA && !movedB) tryMove(a, axis, -step)
  if (movedB && !movedA) tryMove(b, axis, step)
  return movedA || movedB
}

function tryMove(box, axis, delta) {
  if (!box.valid || !delta) return false
  const next = [...box.base]
  next[axis] += delta
  if (!baseFits(box, next)) return false
  box.base = next
  return true
}

// Overlap [x, y]: of the boxes or, when present, of the two parts (poles and values) that overlap the most
function overlapOf(a, b) {
  const whole = [
    Math.min(a.base[0] + a.right, b.base[0] + b.right) -
      Math.max(a.base[0] + a.left, b.base[0] + b.left),
    Math.min(a.base[1], b.base[1]) - Math.max(a.base[1] - a.height, b.base[1] - b.height),
  ]
  if (whole[0] <= 0 || whole[1] <= 0 || !a.parts || !b.parts) return whole
  const [ax, ay] = a.base
  const [bx, by] = b.base
  let worst = [0, 0]
  let worstArea = 0
  for (const [ax0, ay0, ax1, ay1] of a.parts) {
    for (const [bx0, by0, bx1, by1] of b.parts) {
      const x = Math.min(ax + ax1, bx + bx1) - Math.max(ax + ax0, bx + bx0)
      if (x <= 0) continue
      const y = Math.min(ay + ay1, by + by1) - Math.max(ay + ay0, by + by0)
      if (y > 0 && x * y > worstArea) {
        worst = [x, y]
        worstArea = x * y
      }
    }
  }
  return worst
}

// First grid point where the group fits without touching another, at the current width or narrower
function relocate(box, boxes) {
  const others = boxes.filter((other) => other !== box)
  const { base: startBase, fit: startFit } = box
  for (const fit of [box.fit, ...ALL_FITS.filter((fit) => fit < box.fit)]) {
    setFit(box, fit)
    const point = candidatesOf(box.item).find((candidate) => {
      if (!baseFits(box, candidate)) return false
      box.base = candidate
      return !others.some((other) => touches(box, other))
    })
    if (point) {
      box.base = [...point]
      box.valid = true
      return
    }
  }
  setFit(box, startFit)
  box.base = startBase
}

// Groups still touching: each moves to the spot (and width) where it touches the others the least
function untangle(boxes) {
  for (let pass = 0; pass < UNTANGLE_PASSES && hasOverlaps(boxes); pass++) {
    let improved = false
    for (const box of overlapping(boxes)) {
      if (!box.valid) continue
      const others = boxes.filter((other) => other !== box)
      let best = { cost: overlapCost(box, others), base: box.base, fit: box.fit }
      for (const fit of ALL_FITS) {
        setFit(box, fit)
        for (const candidate of candidatesOf(box.item)) {
          if (!baseFits(box, candidate)) continue
          box.base = candidate
          const cost = overlapCost(box, others, best.cost)
          if (cost < best.cost - EPSILON) best = { cost, base: candidate, fit }
          if (best.cost <= EPSILON) break
        }
        if (best.cost <= EPSILON) break
      }
      if (best.base !== box.base || best.fit !== box.fit) improved = true
      setFit(box, best.fit)
      box.base = [...best.base]
    }
    if (!improved) break
  }
}

// Total area where `box` touches the others (stops past `limit`)
function overlapCost(box, others, limit = Infinity) {
  let cost = 0
  for (const other of others) {
    const [x, y] = overlapOf(box, other)
    if (x > EPSILON && y > EPSILON) cost += x * y + 1e-6
    if (cost >= limit) break
  }
  return cost
}

function touches(a, b) {
  const [x, y] = overlapOf(a, b)
  return x > EPSILON && y > EPSILON
}

function overlapping(boxes) {
  return boxes.filter((a) => boxes.some((b) => a !== b && touches(a, b)))
}

function hasOverlaps(boxes) {
  return boxes.some((a, i) => boxes.slice(i + 1).some((b) => touches(a, b)))
}

// Region drawn on a canvas, minus a `margin` px band along the border: reading pixels is faster than testing the
// path
let maskContext = null // one canvas for every mask, created on first use

function regionMask(item, zoom, margin) {
  item.masks ??= new Map()
  const key = `${zoom}|${margin}`
  if (!item.masks.has(key))
    item.masks.set(key, drawMask(item, zoom * MASK_DETAIL, margin * MASK_DETAIL))
  return item.masks.get(key)
}

function drawMask({ area, bounds: [[x0, y0], [x1, y1]] }, zoom, margin) {
  const width = Math.ceil((x1 - x0) * zoom) + 1
  const height = Math.ceil((y1 - y0) * zoom) + 1
  maskContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  maskContext.canvas.width = width // also clears it
  maskContext.canvas.height = height
  maskContext.setTransform(zoom, 0, 0, zoom, -x0 * zoom, -y0 * zoom)
  maskContext.fill(area)
  if (margin > 0) {
    maskContext.globalCompositeOperation = 'destination-out'
    maskContext.lineWidth = (2 * margin) / zoom
    maskContext.stroke(area)
  }
  maskContext.globalCompositeOperation = 'source-over'
  const alpha = maskContext.getImageData(0, 0, width, height).data

  return (x, y) => {
    const i = Math.floor((x - x0) * zoom)
    const j = Math.floor((y - y0) * zoom)
    return i >= 0 && j >= 0 && i < width && j < height && alpha[(j * width + i) * 4 + 3] > 127
  }
}
