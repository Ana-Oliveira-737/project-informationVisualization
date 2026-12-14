import { drawDensity } from './density.js'
import { tiltedProjection } from './perspective.js'
import { drawPoles } from './poles.js'
import { readMargin, cssValue } from './utils.js'
import { durationColor } from './duration.js'

const MAX_ZOOM = 60
const ZOOM_DURATION = 750 // ms
const ZOOM_FILL = 0.8 // share of the area the region fills
const MUNICIPALITY_ZOOM = 2.5 // relative to the district zoom
const HOME_TRIES = 5 // homeTransform
const MAP_SCALE = 1.1 // relative to the free area
// Maximum pole height (px) in each view; in a municipality view they grow with the zoom
const COUNTRY_POLE_HEIGHT = 250
// Width of the poles (× the base width): fixed, so it does not change with the height or the measure. The
// same in the country and the district views
const POLE_WIDTH = 0.4
// Numbers moved apart in the country view: closer than in the district view (digit width, space between them)
const COUNTRY_SEPARATE = { charWidth: 0.55, gap: 0.2 }
const DISTRICT_POLE_HEIGHT = 40
const SELECTED_STROKE = 3
const HOVER_STROKE = 2
// Density dots grow with the zoom, but less (1 = like the map, 0 = fixed)
const DOT_GROW = 0.5

// `value`, `colorValue` and `causeFill` read the current filters: call `refresh()` after changing them.
// `obstacles` (window boxes): where poles cannot go.
export function drawMap(
  { municipalities, districts, country, density },
  {
    top,
    bottom,
    sideWidth,
    popupRight = 0, // right edge of the popup on the left (0: none)
    obstacles,
    value,
    scaleValue,
    references,
    homeZoom = () => 1,
    homeScale = () => null,
    maxRise = () => null, // px: highest a number goes above its pole, for this measure (null: no limit)
    districtSpacing = () => null, // numbers moved apart in the district view, for this measure (null: default)
    heightShare = () => 1,
    districtUnitHeight = () => null,
    colorValue,
    causeFill,
    durationType,
    poleTypes,
    showDensity: densityShown,
    onFocus,
    onSelect,
  },
) {
  const width = window.innerWidth
  const height = window.innerHeight
  const margin = readMargin()

  let selectedDistrict = null
  let selectedMunicipality = null
  let hovered = null
  let color = durationColor(durationType)

  const svg = d3.create('svg').attr('viewBox', [0, 0, width, height]).on('click', goBack)

  // Map slightly larger than the free area: it grows sideways and upwards
  const grow = (value, from) => from + (value - from) * MAP_SCALE
  const path = tiltedProjection(country, [
    [grow(margin, width / 2), grow(top, bottom)],
    [grow(width - margin, width / 2), bottom],
  ])

  // As in observablehq.com/@d3/zoom-to-bounding-box
  const countryBounds = path.bounds(country)
  const viewport = [
    [margin, top],
    [width - margin, bottom],
  ]
  const center = [width / 2, (top + bottom) / 2]
  // Where the chosen region is framed: between the popup and the panels (if there is room;
  // otherwise left of the panels, or the whole window)
  const freeRight = width - sideWidth + margin
  const freeLeft = Math.max(margin, popupRight)
  const roomy = (left) => freeRight - left > width / 3
  const fitArea = roomy(freeLeft)
    ? [
        [freeLeft, top],
        [freeRight, bottom],
      ]
    : roomy(margin)
      ? [
          [margin, top],
          [freeRight, bottom],
        ]
      : viewport
  const zoom = d3
    .zoom()
    .extent(viewport)
    .scaleExtent([1, MAX_ZOOM])
    .translateExtent(countryBounds)
    .on('zoom', ({ transform }) => {
      g.attr('transform', transform)
      positionPoles(transform)
      sizeDots(transform.k)
    })

  const g = svg.append('g')

  // Background (regions without data)
  g.append('path').attr('d', path(country)).style('fill', 'var(--land-color)')

  const districtPaths = drawRegions(g, districts, {
    path,
    onClick: selectDistrict,
    onHover: hover,
  })

  const municipalityPaths = drawRegions(g, municipalities, {
    path,
    onClick: selectMunicipality,
    onHover: hover,
  })

  drawOutline(g, path(country))

  const densityLayer = drawDensity(g, { municipalities, path, density })

  // Whole borders of the chosen region and of the region under the mouse, above every other line
  const selectedOutline = drawFocusOutline(g, SELECTED_STROKE)
  const hoverOutline = drawFocusOutline(g, HOVER_STROKE)

  let polesReady = false
  let home = homeTransform()

  // Poles arranged in the view where they appear (country or district)
  const districtPoles = drawPoles(svg, districts, {
    path,
    maxHeight: COUNTRY_POLE_HEIGHT,
    width: POLE_WIDTH,
    separate: COUNTRY_SEPARATE,
    maxRise,
    value,
    scaleValue,
    references,
    heightShare,
    viewZoom: () => home.k,
    view: () => visibleArea(home),
  })

  const districtByName = new Map(districts.map((d) => [d.properties.name, d]))
  const districtOf = (d) => districtByName.get(d.properties.district)
  const municipalityPoles = drawPoles(svg, municipalities, {
    path,
    maxHeight: DISTRICT_POLE_HEIGHT,
    value,
    scaleValue,
    references,
    heightShare,
    unitHeight: districtUnitHeight,
    separate: districtSpacing,
    maxRise,
    layer: (d) => d.properties.district,
    scaleByLayer: true, // the tallest pole of each district at the maximum height
    sameWidth: true,
    width: POLE_WIDTH,
    viewZoom: (d) => districtTransform(districtOf(d)).k,
    view: (d) => visibleArea(districtTransform(districtOf(d))),
  })
  polesReady = true

  showPoleTypes(poleTypes)
  fitHome()
  positionPoles(home)
  showDensity(densityShown)

  svg.call(zoom)
  svg.call(zoom.transform, home)
  update()

  return {
    node: svg.node(),
    showPoleTypes,
    showDensity,
    showDensityYear: densityLayer.showYear,
    refresh,
  }

  // After the filters change
  function refresh(type) {
    color = durationColor(type)
    colorRegions()
    districtPoles.setValues({ arrange: false }) // arranged in fitHome
    municipalityPoles.setValues()
    fitHome()
    refitDistrict()
  }

  // The district view again, if it is the current one (its poles may have other heights)
  function refitDistrict() {
    if (selectedDistrict && !selectedMunicipality) zoomTo(regionTransform(selectedDistrict))
  }

  function showPoleTypes(types) {
    districtPoles.showTypes(types, { arrange: !home }) // otherwise in fitHome
    municipalityPoles.showTypes(types)
    if (home) fitHome()
  }

  function showDensity(shown) {
    densityLayer.group.attr('display', shown ? null : 'none')
  }

  function selectDistrict(district, point) {
    selectedDistrict = district
    selectedMunicipality = null
    update()
    zoomTo(regionTransform(district), point)
  }

  function selectMunicipality(municipality, point) {
    selectedMunicipality = municipality
    update()
    zoomTo(regionTransform(municipality), point)
  }

  // Click outside: municipality → district → country
  function goBack(event) {
    const point = d3.pointer(event, svg.node())
    if (selectedMunicipality) {
      selectDistrict(selectedDistrict, point)
      return
    }
    selectedDistrict = null
    update()
    zoomTo(home, d3.zoomTransform(svg.node()).invert(center))
  }

  // Popup: region under the mouse or the chosen one
  function hover(feature) {
    hovered = feature
    hoverOutline.attr('d', feature ? path(feature) : null)
    showFocus()
  }

  function showFocus() {
    onFocus(hovered ?? selectedMunicipality ?? selectedDistrict)
  }

  function update() {
    const districtName = selectedDistrict?.properties.name

    municipalityPaths.attr('display', (d) =>
      d.properties.district === districtName ? null : 'none',
    )
    const selected = selectedMunicipality ?? selectedDistrict
    selectedOutline.attr('d', selected ? path(selected) : null)
    colorRegions()

    districtPoles.update({ isVisible: () => !districtName })
    municipalityPoles.update({
      isVisible: (d) => d.properties.district === districtName,
      selected: selectedMunicipality,
    })

    onSelect(selectedMunicipality ?? selectedDistrict)
    hovered = null
    showFocus()
  }

  // Color: scale from 0 to the highest value of each level (districts or municipalities)
  function colorRegions() {
    const fill = (regions) => {
      const causes = new Map(regions.data().map((d) => [d, causeFill(d)]))
      if ([...causes.values()].some(Boolean)) {
        const none = cssValue('--no-cause-color')
        return (d) => causeShade(causes.get(d), none)
      }
      const values = new Map(regions.data().map((d) => [d, colorValue(d)]))
      color.domain([0, d3.max(values.values()) || 1])
      const scale = color.copy()
      return (d) => (Number.isFinite(values.get(d)) ? scale(values.get(d)) : null)
    }
    densityLayer.fade(districtPaths.data().some((d) => causeFill(d)))
    const districtFill = fill(districtPaths)
    const municipalityFill = fill(municipalityPaths)
    districtPaths.transition().style('fill', (d) => (selectedDistrict ? null : districtFill(d)))
    municipalityPaths.transition().style('fill', municipalityFill)
  }

  // Recomputes the country view (and applies it if it is the current one)
  function fitHome() {
    const wasHome =
      d3.zoomTransform(svg.node()) === home || (!selectedDistrict && !selectedMunicipality)
    home = homeTransform()
    sizeDots()
    zoom.scaleExtent([home.k, MAX_ZOOM])
    if (wasHome && svg.node().__zoom) zoomTo(home)
    else zoom.translateExtent(extentFor(home))
  }

  // Dot size: (zoom ÷ country zoom) ^ DOT_GROW
  function sizeDots(k = d3.zoomTransform(svg.node()).k) {
    densityLayer.resize((k / home.k) ** DOT_GROW, k)
  }

  function positionPoles(transform) {
    districtPoles.position(transform)
    municipalityPoles.position(transform)
  }

  // District: whole in fitArea. Municipality: with its poles, at the district zoom × municipalityRatio() (the
  // same for all, like a magnifier: every pole keeps the same scale)
  function regionTransform(feature) {
    if (!feature.properties.district) return lowerToFit(feature, districtTransform(feature))
    const k = districtTransform(districtOf(feature)).k * municipalityRatio()
    return fitTransform(municipalityBox(feature), k)
  }

  function districtTransform(feature) {
    return fitTransform(path.bounds(feature))
  }

  // The district with its poles (as drawn, with the current values), centered vertically in fitArea. If they do not fit there: moved down until the tops
  // of its poles are inside the window (at most until the district touches the bottom of the window). If that is not
  // enough, smaller (zoomed out, the poles shrink with the map), resting on the bottom of the window
  function lowerToFit(district, transform) {
    if (!polesReady) return transform
    const name = district.properties.name
    const tops = []
    for (const municipality of municipalities) {
      if (municipality.properties.district !== name) continue
      const { base, top: poleTop } = municipalityPoles.currentExtentPx(municipality)
      if (base) tops.push({ base, poleTop })
    }
    if (!tops.length) return transform
    const highest = d3.min(tops, ({ base, poleTop }) => transform.apply(base)[1] + poleTop)
    const [[x0, y0], [x1, y1]] = path.bounds(district)
    const [[, ay0], [, ay1]] = fitArea
    const spanTop = Math.min(highest, transform.apply([0, y0])[1])
    const spanBottom = transform.apply([0, y1])[1]
    if (spanBottom - spanTop <= ay1 - ay0) {
      const dy = (ay0 + ay1) / 2 - (spanTop + spanBottom) / 2
      return d3.zoomIdentity.translate(transform.x, transform.y + dy).scale(transform.k)
    }
    const bottom = height - margin
    const room = bottom - transform.apply([0, y1])[1]
    if (highest - room >= margin) {
      const dy = Math.min(Math.max(0, margin - highest), Math.max(0, room))
      return dy > 0 ? d3.zoomIdentity.translate(transform.x, transform.y + dy).scale(transform.k) : transform
    }
    // Share of the zoom (and of the pole heights) at which every pole top is inside the window
    const share = d3.min(
      tops,
      ({ base, poleTop }) => (bottom - margin) / ((y1 - base[1]) * transform.k - poleTop),
    )
    const k = transform.k * Math.min(1, share)
    const centerX = transform.apply([(x0 + x1) / 2, 0])[0]
    return d3.zoomIdentity.translate(centerX - k * ((x0 + x1) / 2), bottom - k * y1).scale(k)
  }

  // The largest magnification (up to MUNICIPALITY_ZOOM) at which every municipality fits with its poles
  function municipalityRatio() {
    let ratio = MUNICIPALITY_ZOOM
    for (const district of districts) {
      const kd = districtTransform(district).k
      const siblings = municipalities.filter(
        (c) => c.properties.district === district.properties.name,
      )
      const poleBoxes = municipalityPoles.bounds(
        (c) => c.properties.district === district.properties.name,
        { current: true },
      )
      siblings.forEach((c, i) => {
        ratio = Math.min(ratio, fitScale(unionOf([path.bounds(c), poleBoxes[i]])) / kd)
      })
    }
    return Math.max(1, ratio)
  }

  function municipalityBox(municipality) {
    return unionOf([
      path.bounds(municipality),
      ...municipalityPoles.bounds((d) => d === municipality, { current: true }),
    ])
  }

  // Zoom at which the box fills ZOOM_FILL of fitArea
  function fitScale([[x0, y0], [x1, y1]]) {
    const [[ax0, ay0], [ax1, ay1]] = fitArea
    return Math.min(
      MAX_ZOOM,
      ZOOM_FILL / Math.max((x1 - x0) / (ax1 - ax0), (y1 - y0) / (ay1 - ay0)),
    )
  }

  function fitTransform(box, maxZoom = MAX_ZOOM) {
    const [[ax0, ay0], [ax1, ay1]] = fitArea
    const [[x0, y0], [x1, y1]] = box
    const k = Math.min(maxZoom, fitScale(box))
    return d3.zoomIdentity
      .translate((ax0 + ax1) / 2, (ay0 + ay1) / 2)
      .scale(k)
      .translate(-(x0 + x1) / 2, -(y0 + y1) / 2)
  }

  // Where poles may go (map coordinates): inside the window, outside the obstacles
  function visibleArea(transform) {
    const toMap = ([[x0, y0], [x1, y1]]) => [transform.invert([x0, y0]), transform.invert([x1, y1])]
    return {
      view: toMap([
        [margin, margin],
        [width - margin, height - margin],
      ]),
      obstacles: obstacles.map(toMap),
    }
  }

  function zoomTo(transform, point) {
    zoom.translateExtent(extentFor(transform))
    svg.transition().duration(ZOOM_DURATION).call(zoom.transform, transform, point)
  }

  // Panning limited to the country and the target view
  function extentFor(transform) {
    const [[vx0, vy0], [vx1, vy1]] = viewport
    return unionOf([countryBounds, [transform.invert([vx0, vy0]), transform.invert([vx1, vy1])]])
  }

  // Whole country, resting on the bottom of the map area. If a district pole (always COUNTRY_POLE_HEIGHT px)
  // leaves the window, the map shrinks until they fit
  function homeTransform() {
    if (polesReady && homeScale()) {
      // Fixed zoom for this measure
      home = fitBottom(top, homeScale())
      districtPoles.invalidate()
      return home
    }
    const transform = fitPoleTops()
    if (!polesReady || homeZoom() === 1) return transform
    // Larger or smaller, for this measure (never larger than the whole country in the map area)
    home = fitBottom(top, transform.k * homeZoom())
    districtPoles.invalidate()
    return home
  }

  function fitPoleTops() {
    let transform = fitBottom(top)
    if (!polesReady) return transform
    const [, [, y1]] = countryBounds
    const ay1 = viewport[1][1]
    // First with an estimate (arranging is slow), then with the arranged groups
    for (let i = 0; i <= HOME_TRIES; i++) {
      const estimate = i === 0
      if (!estimate) {
        home = transform
        districtPoles.invalidate()
      }
      let k = transform.k
      for (const district of districts) {
        const { base, top: groupTop } = estimate
          ? districtPoles.estimatePx(district)
          : districtPoles.extentPx(district)
        if (!base) continue
        if (transform.apply(base)[1] + groupTop < margin) {
          k = Math.min(k, (ay1 - margin + groupTop) / (y1 - base[1]))
        }
      }
      if (k >= transform.k - 1e-9) {
        if (estimate) continue
        return transform
      }
      transform = fitBottom(top, k * 0.98)
    }
    home = transform
    districtPoles.invalidate()
    return transform
  }

  function fitBottom(ay0, maxZoom = 1) {
    const [[x0, y0], [x1, y1]] = countryBounds
    const [[ax0], [ax1, ay1]] = viewport
    const k = Math.min(maxZoom, (ax1 - ax0) / (x1 - x0), (ay1 - ay0) / (y1 - y0))
    if (k === 1 && x0 >= ax0 && x1 <= ax1 && y0 >= ay0 && y1 <= ay1) return d3.zoomIdentity
    return d3.zoomIdentity
      .translate((ax0 + ax1) / 2, ay1)
      .scale(k)
      .translate(-(x0 + x1) / 2, -y1)
  }
}

function drawRegions(parent, features, { path, onClick, onHover }) {
  const regions = parent
    .append('g')
    .attr('fill', 'transparent')
    .style('stroke', 'var(--map-outline-color)')
    .attr('stroke-width', 1) // like the country outline
    .attr('stroke-linejoin', 'round')
    .attr('cursor', 'pointer')
    .selectAll('path')
    .data(features)
    .join('path')
    .attr('vector-effect', 'non-scaling-stroke')
    .attr('d', path)
    .on('click', (event, d) => {
      event.stopPropagation() // the SVG would go back
      onClick(d, d3.pointer(event, parent.node().ownerSVGElement))
    })
    .on('mouseenter', (event, d) => onHover(d))
    .on('mouseleave', () => onHover(null))

  return regions
}

// Border of one region (set later), in the focus color
function drawFocusOutline(parent, width) {
  return parent
    .append('path')
    .attr('fill', 'none')
    .style('stroke', 'var(--map-focus-color)')
    .attr('stroke-width', width)
    .attr('stroke-linejoin', 'round')
    .attr('vector-effect', 'non-scaling-stroke')
    .attr('pointer-events', 'none')
}

function drawOutline(parent, d) {
  parent
    .append('path')
    .attr('fill', 'none')
    .style('stroke', 'var(--map-outline-color)')
    .attr('vector-effect', 'non-scaling-stroke')
    .attr('pointer-events', 'none')
    .attr('d', d)
}

// The full color of the most frequent cause; `none` with no cause registered (no shades in between)
function causeShade({ color, count }, none) {
  return count > 0 ? color : none
}

function unionOf(boxes) {
  return [
    [d3.min(boxes, (b) => b[0][0]), d3.min(boxes, (b) => b[0][1])],
    [d3.max(boxes, (b) => b[1][0]), d3.max(boxes, (b) => b[1][1])],
  ]
}
