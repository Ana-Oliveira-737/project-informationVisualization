import { loadData } from './data.js'
import { loadEredes } from './eredes.js'
import { loadNetwork } from './network.js'
import { drawMap } from './map.js'
import { initDurationSelector, durationLabel } from './duration.js'
import { initTimeline } from './timeline.js'
import { initVoltageSelector, showMissing } from './voltage.js'
import { initCauseSelector, showCounts, causeColor, ALL_CAUSES } from './causes.js'
import { initInfoPanel } from './info.js'
import { PEOPLE_PER_DOT } from './density.js'
import { POLE_TYPES, POLE_LABELS } from './poles.js'
import {
  readMargin,
  cssValue,
  debounce,
  formatNumber,
  formatShort,
  yearsLabel,
  sumOrNaN,
  getOrSet,
} from './utils.js'

const RESIZE_DELAY = 150 // ms
const DURATION_TYPES = ['short', 'long']
const UI_SCALE_MIN = 0.6
const UI_SCALE_MAX = 1
const TOP_CAUSES = 5
// Medium voltage: transformer stations (there is no open data on medium or high voltage poles)
const LOW_VOLTAGE = 1
const MEDIUM_VOLTAGE = 2
// What the pole heights show (chosen in the popup); `type`: the only voltage type that has it
const POLE_MEASURES = {
  frequency: {},
  duration: {},
  poles: { type: LOW_VOLTAGE },
  clientsPerPole: { type: LOW_VOLTAGE },
  transformers: { type: MEDIUM_VOLTAGE },
  clientsPerTransformer: { type: MEDIUM_VOLTAGE },
}

// Set once in main()
let ui // page elements
let data // map and density data, plus `byDistrict`
let eredes // E-Redes indicators and causes
let filters // chosen filters; colorMode: what colors the map, "interruptions" (duration) or "causes"
let timeline
let info

const state = {
  map: null,
  focused: null, // region in the popup
  selected: null, // chosen district or municipality (null = Portugal)
  network: null, // power network, once loaded
  poleMeasure: 'frequency', // key of POLE_MEASURES
  topCauses: [],
  showDensity: true,
  panelScale: null,
  occurrences: new Map(), // cached `occurrences()`, until the years change
}

main()

// --- Page ---

async function main() {
  ui = findElements()
  info = initInfoPanel(ui.info, { onSelect: selectPoleMeasure })
  data = await loadData()
  data.byDistrict = d3.group(data.municipalities, (m) => m.properties.district)
  eredes = await loadEredes(data.municipalities)

  filters = {
    colorMode: 'interruptions',
    causes: [],
    poleTypes: initVoltageSelector(ui.voltageList, {
      onChange: (poleTypes) => updateFilters({ poleTypes }),
    }),
    durationType: initDurationSelector(ui.durationList, {
      onChange: (durationType) => updateFilters({ durationType }),
    }),
  }
  timeline = initTimeline(ui.timeline, {
    years: eredes.years,
    onChange: (years) => updateFilters({ years }),
    onModeChange: updateTimeline,
  })
  filters.years = timeline.years

  addListeners()
  addCollapseButtons()
  showNetworkWhenLoaded()
  showColorMode()
  updateCauses()
  showMissing(ui.voltageList, filters.durationType)
  render()
  fitTimelineWhenFontsLoad()
}

function findElements() {
  const densityToggle = document.querySelector('#densityToggle')
  const causeList = document.querySelector('#causeType')
  return {
    chart: document.querySelector('#chart'),
    timeline: document.querySelector('#timeline'),
    sidePanel: document.querySelector('.side-panel'),
    voltageList: document.querySelector('#voltageType'),
    durationList: document.querySelector('#durationType'),
    densityToggle,
    densityLabel: densityToggle.querySelector('.text > :first-child'),
    densityDetail: densityToggle.querySelector('.detail'),
    causeList,
    causesPanel: causeList.closest('.panel'),
    causesNote: document.querySelector('#causesNote'),
    causesEmpty: document.querySelector('#causesEmpty'),
    info: document.querySelector('#info'),
    infoAnchor: document.querySelector('.info-anchor'),
    mapModeButtons: d3.selectAll('.map-toggle'),
  }
}

// Mouse only: a click does not focus the buttons
function addListeners() {
  ui.mapModeButtons
    .on('mousedown', (event) => event.preventDefault())
    .on('click', function () {
      changeColorMode(this.dataset.mode)
    })
  ui.densityToggle.addEventListener('mousedown', (event) => event.preventDefault())
  ui.densityToggle.addEventListener('click', toggleDensity)
  window.addEventListener('resize', debounce(render, RESIZE_DELAY))
}

// An arrow on each card (popup, side panel, timeline) hides all but its title, and shows it again
function addCollapseButtons() {
  const cards = [ui.info, ...ui.sidePanel.querySelectorAll(':scope > .panel'), ui.timeline]
  for (const card of cards) {
    const button = document.createElement('button')
    button.className = 'collapse'
    button.type = 'button'
    button.tabIndex = -1
    button.addEventListener('mousedown', (event) => event.preventDefault())
    button.addEventListener('click', () => {
      setCollapsed(card, button, !card.classList.contains('collapsed'))
      if (card === ui.info) fitInfo()
    })
    setCollapsed(card, button, false)
    card.append(button)
  }
}

function setCollapsed(card, button, collapsed) {
  card.classList.toggle('collapsed', collapsed)
  button.setAttribute('aria-expanded', !collapsed)
  button.setAttribute('aria-label', collapsed ? 'Mostrar' : 'Esconder')
}

// Runs `fn` with every card open: the sizes are measured with all their content, so they do not change
// when a card is hidden
function withCardsOpen(fn) {
  const collapsed = [...document.querySelectorAll('.map-view .panel.collapsed')]
  for (const card of collapsed) card.classList.remove('collapsed')
  const result = fn()
  for (const card of collapsed) card.classList.add('collapsed')
  return result
}

// Large files: loaded without delaying the map
async function showNetworkWhenLoaded() {
  try {
    state.network = await loadNetwork(data.municipalities)
    if (SCALE_OF[state.poleMeasure]) state.map.refresh(filters.durationType) // measures of the network
    showInfo()
  } catch (error) {
    console.error('E-Redes, network:', error)
  }
}

async function fitTimelineWhenFontsLoad() {
  await document.fonts.ready
  fitTimeline()
}

function render() {
  const margin = readMargin()
  fitSidePanel()
  const timelineBox = ui.timeline.getBoundingClientRect()
  const sideBox = ui.sidePanel.getBoundingClientRect()
  const corners = (box) => [
    [box.left, box.top],
    [box.right, box.bottom],
  ]
  // The popup's column (its height changes with the region): no poles under it
  const popup = [
    [margin, margin],
    [parseFloat(cssValue('--timeline-left')) - margin, innerHeight - margin],
  ]

  state.map = drawMap(data, {
    top: margin,
    bottom: timelineBox.top - margin / 2,
    sideWidth: sideBox.width + 2 * margin,
    popupRight: ui.info.getBoundingClientRect().right + margin,
    obstacles: [...[timelineBox, sideBox].map(corners), popup],
    value: poleValue,
    scaleValue: poleScaleValue,
    references: poleReferences,
    homeZoom: () => homeZoom(state.poleMeasure, filters.durationType),
    homeScale: () => HOME_SCALE[state.poleMeasure] ?? null,
    districtSpacing: () => DISTRICT_SPACING[state.poleMeasure] ?? null,
    maxRise: () => MAX_RISE[state.poleMeasure] ?? null,
    heightShare: () => HEIGHT_SHARE[state.poleMeasure] ?? 1,
    districtUnitHeight: () => DISTRICT_UNIT_HEIGHT[state.poleMeasure] ?? null,
    colorValue,
    causeFill,
    durationType: filters.durationType,
    poleTypes: filters.poleTypes,
    showDensity: state.showDensity,
    onFocus: (region) => {
      state.focused = region
      showInfo()
    },
    onSelect: (region) => {
      state.selected = region
      updateTimeline()
    },
  })
  ui.chart.replaceChildren(state.map.node)
  updateDensityYear()
}

function updateFilters(changes) {
  Object.assign(filters, changes)
  if (changes.years) {
    state.occurrences = new Map()
    updateCauses()
    updateDensityYear()
  }
  if (changes.durationType) showMissing(ui.voltageList, filters.durationType)
  if (changes.poleTypes) state.map.showPoleTypes(filters.poleTypes)
  if (!isAvailable(state.poleMeasure)) setPoleMeasure('frequency')
  showColorMode()
  state.map.refresh(filters.durationType)
  showInfo()
  updateTimeline()
  // Notes may change the height of the cards: with another scale, the map is drawn again for the new room
  if (fitSidePanel()) render()
}

// Only one theme colors the map; with no causes chosen, the causes start with all of them
function changeColorMode(mode) {
  if (mode === filters.colorMode) return
  if (mode === 'causes' && !filters.causes.length) {
    filters.causes = [...state.topCauses]
    updateCauses()
  }
  updateFilters({ colorMode: mode })
}

// The theme that does not color the map is faded
function showColorMode() {
  const causes = filters.colorMode === 'causes'
  ui.mapModeButtons.attr('aria-pressed', function () {
    return this.dataset.mode === filters.colorMode
  })
  ui.durationList.classList.toggle('inactive-scale', causes)
  ui.causesPanel.classList.toggle('inactive', !causes)
  ui.causesNote.hidden = causes
}

function toggleDensity() {
  state.showDensity = !state.showDensity
  ui.densityToggle.setAttribute('aria-pressed', state.showDensity)
  ui.densityLabel.textContent = state.showDensity ? 'Densidade visível' : 'Densidade escondida'
  state.map.showDensity(state.showDensity)
}

function updateDensityYear() {
  const year = state.map.showDensityYear(filters.years)
  ui.densityDetail.textContent = `1 ponto = ${formatNumber(PEOPLE_PER_DOT)} habitantes, INE ${year}`
}

// Timeline bars: mean (or total) of the region's frequencies, per RQS zone and chosen type
// Bars of the chosen duration; color and weight of the years on one scale for both durations
function updateTimeline() {
  const ids = municipalitiesOf(state.selected).map((m) => m.id)
  const combine = timeline.mode() === 'total' ? d3.sum : d3.mean
  const valueOf = (durationType) => (year) =>
    eredes.yearFrequency(ids, year, filters.poleTypes, durationType, combine)
  const bothDurations = DURATION_TYPES.flatMap((type) => eredes.years.map(valueOf(type)))
  timeline.setBars(valueOf(filters.durationType), formatShort, bothDurations)
}

// One scale for the cards: from the window (0.8 at 1280×800), smaller if the side panel would need a scroll.
// → whether it changed
function fitSidePanel() {
  const changed = withCardsOpen(fitSidePanelOpen)
  fitInfo()
  return changed
}

function fitSidePanelOpen() {
  const root = document.documentElement.style
  const scale = Math.min(
    UI_SCALE_MAX,
    Math.max(UI_SCALE_MIN, Math.min(innerWidth / 1600, innerHeight / 1000)),
  )
  root.setProperty('--panel-scale', scale)
  // Height of the cards without stretching the causes one, which is measured with every cause (a list of
  // TOP_CAUSES + "all"), so the scale does not change with the years
  const causes = ui.sidePanel.querySelector('.causes-card .options')
  const rows = [...causes.children].map((row) => row.getBoundingClientRect())
  // Height of a row, unzoomed (measured with every cause listed)
  if (rows.length === TOP_CAUSES + 1)
    state.causeRowHeight = (rows.at(-1).bottom - rows[0].top) / rows.length / scale
  const emptyHidden = ui.causesEmpty.hidden
  ui.sidePanel.classList.add('natural')
  ui.causesEmpty.hidden = true
  causes.style.minHeight = `${(TOP_CAUSES + 1) * (state.causeRowHeight ?? 0)}px`
  const cards = [...ui.sidePanel.children].map((card) => card.getBoundingClientRect().height)
  causes.style.removeProperty('min-height')
  ui.causesEmpty.hidden = emptyHidden
  ui.sidePanel.classList.remove('natural')
  const gap = parseFloat(getComputedStyle(ui.sidePanel).rowGap) * scale
  const height = d3.sum(cards) + gap * (cards.length - 1)
  const available = innerHeight - 2 * readMargin()
  // 0.98: rounding at each size
  let fitted = height > available ? ((scale * available) / height) * 0.98 : scale
  root.setProperty('--panel-scale', fitted)
  // Some sizes (borders, gaps) do not shrink with the zoom: smaller until the causes list needs no scroll
  for (let i = 0; i < 5 && causes.scrollHeight > causes.clientHeight; i++) {
    fitted *= causes.clientHeight / causes.scrollHeight
    root.setProperty('--panel-scale', fitted)
  }
  const changed = fitted !== state.panelScale
  state.panelScale = fitted
  root.setProperty('--side-width', `${ui.sidePanel.getBoundingClientRect().width}px`)
  root.setProperty('--timeline-left', `${ui.info.getBoundingClientRect().right + readMargin()}px`)
  fitTimelineOpen()
  return changed
}

// The popup: from the window top, down to the window bottom beside the timeline (above it if they would touch); if
// it does not fit, it shrinks (never wider: the timeline starts at its right)
// The popup always has the same size (the scale of the side panel, down to the bottom), whatever is chosen or
// shown; only its content gets smaller when it does not fit
function fitInfo() {
  const margin = readMargin()
  const body = ui.info.querySelector('.body')
  body.style.removeProperty('--body-scale')
  // Hidden: only its title, at its own height
  if (ui.info.classList.contains('collapsed')) {
    ui.info.style.removeProperty('height')
    return
  }
  const top = margin
  const timeline = ui.timeline.getBoundingClientRect()
  const beside = ui.info.getBoundingClientRect().right + margin / 2 <= timeline.left
  const bottom = beside ? innerHeight - margin : timeline.top - margin / 2
  ui.infoAnchor.style.top = `${top}px`
  const scale = parseFloat(getComputedStyle(ui.info).zoom) || 1
  ui.info.style.height = `${Math.floor(bottom - top) / scale}px`
  // A few passes: the text wraps differently at each size
  const padding = parseFloat(cssValue('--card-padding-y'))
  for (let i = 0; i < 5; i++) {
    const { top: bodyTop, height } = body.getBoundingClientRect()
    const room = ui.info.getBoundingClientRect().bottom - padding - bodyTop
    if (height <= room) break
    const bodyScale = parseFloat(getComputedStyle(body).zoom) || 1
    body.style.setProperty('--body-scale', ((bodyScale * room) / height) * 0.99)
  }
}

// If the years do not fit between the popup and the side panel, the timeline shrinks
function fitTimeline() {
  withCardsOpen(fitTimelineOpen)
}

function fitTimelineOpen() {
  const node = ui.timeline
  node.style.removeProperty('--timeline-scale')
  const root = getComputedStyle(document.documentElement)
  const left = parseFloat(root.getPropertyValue('--timeline-left')) || readMargin()
  const available =
    innerWidth - left - 2 * readMargin() - parseFloat(root.getPropertyValue('--side-width'))
  // Some widths (vw) do not shrink with the zoom: adjusted in a few passes
  for (let i = 0; i < 10; i++) {
    const { width } = node.getBoundingClientRect()
    if (width <= available) return
    const scale = parseFloat(getComputedStyle(node).zoom) || 1
    node.style.setProperty('--timeline-scale', ((scale * available) / width) * 0.99)
  }
}

// --- Causes ---

// Top causes of the chosen years; chosen causes still in the list stay chosen
function updateCauses() {
  state.topCauses = eredes.topCauses(TOP_CAUSES, filters.years)
  filters.causes = initCauseSelector(ui.causeList, {
    causes: state.topCauses,
    selected: filters.causes,
    empty: ui.causesEmpty,
    onChange: (causes) => updateFilters({ causes, colorMode: 'causes' }),
  })
  // Affected municipalities (each counts once)
  showCounts(
    ui.causeList,
    (cause) =>
      data.municipalities.filter((m) =>
        cause === ALL_CAUSES
          ? state.topCauses.some((top) => occurrences(m, top) > 0)
          : occurrences(m, cause) > 0,
      ).length,
  )
}

// Occurrences of a cause in a municipality in the chosen years
function occurrences(municipality, cause) {
  return getOrSet(state.occurrences, `${municipality.id}|${cause}`, () =>
    d3.sum(
      filters.years,
      (year) => eredes.causesOf(municipality.id, year).filter((c) => c === cause).length,
    ),
  )
}

// Cause map, null when the map shows the interruptions. Municipality: the chosen cause with most occurrences.
// District: the cause that wins in most of its municipalities (ties: more occurrences). {cause, color, count}; count
// 0 = none occurred.
function causeFill(region) {
  if (filters.colorMode !== 'causes') return null
  if (!filters.causes.length) return { count: 0 }
  if (region.properties.district) return topCauseOf(region)
  const winners = municipalitiesOf(region)
    .map(topCauseOf)
    .filter((d) => d.count > 0)
  if (!winners.length) return { count: 0 }
  const occurrencesOf = (wins) => d3.sum(wins, (d) => d.count)
  const [cause, wins] = d3.greatest(
    d3.groups(winners, (d) => d.cause),
    ([, a], [, b]) =>
      d3.ascending(a.length, b.length) || d3.ascending(occurrencesOf(a), occurrencesOf(b)),
  )
  return { cause, color: causeColor(state.topCauses, cause), count: wins.length }
}

function topCauseOf(municipality) {
  const counts = filters.causes.map((cause) => ({
    cause,
    color: causeColor(state.topCauses, cause),
    count: occurrences(municipality, cause),
  }))
  return counts[d3.maxIndex(counts, (d) => d.count)]
}

// The region's observations, from most to least frequent
function causesOf(region) {
  const observed = municipalitiesOf(region).flatMap((m) =>
    filters.years.flatMap((year) => eredes.causesOf(m.id, year)),
  )
  return d3
    .rollups(
      observed,
      (v) => v.length,
      (d) => d,
    )
    .sort((a, b) => d3.descending(a[1], b[1]))
    .map(([cause]) => cause)
}

// --- Region values ---

// null = all
function municipalitiesOf(region) {
  if (!region) return data.municipalities
  if (region.properties.district) return [region]
  return data.byDistrict.get(region.properties.name) ?? []
}

function regionTotal(
  region,
  indicator,
  types,
  durationType = filters.durationType,
  years = filters.years,
) {
  return sumOrNaN(
    municipalitiesOf(region).flatMap((m) =>
      years.flatMap((year) =>
        types.map((type) => indicator(m.id, year, type, durationType)),
      ),
    ),
  )
}

// Height of each pole: the chosen measure (NaN = no pole)
function poleValue(region, type, durationType = filters.durationType, years = filters.years) {
  const measure = state.poleMeasure
  const only = POLE_MEASURES[measure].type
  return only && type !== only ? NaN : measureTotal(region, measure, [type], durationType, years)
}

// Measures drawn with the scale of another one (up to its highest value in both durations): the same value has the
// same height in both. Their poles may be taller than the maximum; the map shrinks if they leave the window
const SCALE_OF = {
  clientsPerPole: 'frequency',
  clientsPerTransformer: 'frequency',
}

// Initial zoom of the country view per measure (or per duration), × the zoom where the poles of every year fit
// (above 1, the tallest of some years may leave the window; never larger than the whole country in the map area).
// "Interruptions per client", short: 1, so no year leaves the window; long: its poles are low, so the map fills
// the area. "Clients per transformer station": the map fills the area, as for "interruptions per client", long
const HOME_ZOOM = {
  frequency: { short: 1, long: 1.5 },
  clientsPerTransformer: 1.1,
  duration: 1.04,
}

function homeZoom(measure, durationType) {
  const zoom = HOME_ZOOM[measure] ?? 1
  return typeof zoom === 'number' ? zoom : zoom[durationType]
}
// Numbers moved apart in the district view, for these measures: digit width as drawn (in font sizes; the
// widest digits) and the space between them (drawing units). The default overestimates both, so the numbers
// rose more than they needed
const DISTRICT_SPACING = { duration: { charWidth: 0.5, gap: 0.55 } }
// Highest a number goes above its pole (px), for these measures; beyond that, the touching ones move sideways
const MAX_RISE = { duration: 5 }
// Initial zoom of the country view, fixed (not relative to the poles)
const HOME_SCALE = { poles: 0.5 }

// District view: fixed height (px) of 1 unit, per measure (instead of the tallest pole at the maximum height).
// "Interruptions per client" and the measures drawn with its scale
const DISTRICT_UNIT_HEIGHT = {
  frequency: 2,
  clientsPerPole: 2,
  clientsPerTransformer: 2,
  duration: 0.1,
  transformers: 0.5,
  poles: 0.02,
}

// Tallest pole per measure, × the maximum height ("transformer stations" and "time without power": 200 px
// of 250)
const HEIGHT_SHARE = { transformers: 0.8, duration: 0.8 }

// Highest value of `valueOf(durationType)` in the two durations
function highestOfDurations(valueOf) {
  return d3.max(DURATION_TYPES.map(valueOf)) ?? NaN
}

// Poles the arrangement, the width and the map fit must hold: each year on its own and all of them, the highest
// of the two durations, with its height scale. Nothing moves with the years, the duration or the voltage types,
// so they are arranged once
function poleReferences() {
  return [...eredes.years.map((year) => [year]), eredes.years].map((years) => ({
    value: (region, type) =>
      highestOfDurations((durationType) => poleValue(region, type, durationType, years)),
    scale: (region, type) => poleScaleValue(region, type, years),
  }))
}

// Height scale in `years`, up to the highest value of the two durations (the same value has the same height in
// both) or, with SCALE_OF, up to the highest value of the other measure in both durations
function poleScaleValue(region, type, years = filters.years) {
  const own = highestOfDurations((durationType) => poleValue(region, type, durationType, years))
  const other = SCALE_OF[state.poleMeasure]
  if (!other) return own
  const values = DURATION_TYPES.map((durationType) =>
    measureTotal(region, other, [type], durationType, years),
  )
  return d3.max(values) ?? own
}



// Value of a measure in the region, for the chosen years and the given types (the network: only its own type)
function measureTotal(
  region,
  measure,
  types,
  durationType = filters.durationType,
  years = filters.years,
) {
  switch (measure) {
    case 'frequency':
      return regionTotal(region, eredes.frequency, types, durationType, years)
    case 'duration':
      return regionTotal(region, eredes.duration, types, durationType, years)
    case 'poles':
      return networkTotals(region, 'lowVoltagePoles')[0]
    case 'transformers':
      return networkTotals(region, 'transformers')[0]
    case 'clientsPerPole':
      return perUnit(networkTotals(region, 'lowVoltagePoles'))
    case 'clientsPerTransformer':
      return perUnit(networkTotals(region, 'transformers'))
  }
}

function selectPoleMeasure(measure) {
  setPoleMeasure(measure)
  state.map.refresh(filters.durationType)
  showInfo()
}

function setPoleMeasure(measure) {
  state.poleMeasure = measure
}

// With data in Portugal: duration is not measured in short interruptions; the network only for the chosen types
function isAvailable(measure) {
  if (measure === 'duration' && filters.durationType !== 'long') return false
  const only = POLE_MEASURES[measure].type
  return (!only || filters.poleTypes.includes(only)) && Number.isFinite(measureValue(null, measure))
}

// Color: duration (long) or frequency (short, which has no duration)
function colorValue(region) {
  return regionTotal(
    region,
    filters.durationType === 'long' ? eredes.duration : eredes.frequency,
    filters.poleTypes,
  )
}

function formatOrDash(value, unit = '') {
  return Number.isFinite(value) ? `${formatNumber(value)}${unit}` : '—'
}

// --- Popup ---

// The region under the mouse or chosen; otherwise Portugal
function showInfo() {
  const { focused, topCauses } = state
  const rows = [...popupMeasures(focused), ...networkRows(focused)]
  for (const row of rows) if (row.measure) row.selected = row.measure === state.poleMeasure
  info.show({
    name: focused?.properties.name ?? 'Portugal',
    rows,
    // Causes outside the top ones are gray
    causes: causesOf(focused).map((name) => ({
      name,
      color: topCauses.includes(name) ? causeColor(topCauses, name) : null,
    })),
  })
  fitInfo()
}

function popupMeasures(region) {
  const types = filters.poleTypes
  const context = [durationLabel(filters.durationType), yearsLabel(filters.years), typesText(types)]
    .filter(Boolean)
    .join(' · ')
  return [
    measureRow(region, 'frequency', 'Interrupções por cliente', context),
    filters.durationType === 'short'
      ? {
          measure: 'duration',
          disabled: true,
          title: 'Tempo sem eletricidade',
          subtitle: 'Por cliente · em minutos',
          note: 'Sem dados de interrupções breves',
          value: '—',
        }
      : measureRow(
          region,
          'duration',
          'Tempo sem eletricidade',
          'Por cliente · em minutos',
          ' min',
        ),
  ]
}

// Popup row of a measure: disabled without data; notes the districts or municipalities without it
function measureRow(region, measure, title, subtitle, unit) {
  const value = measureValue(region, measure)
  return {
    measure,
    poleType: POLE_MEASURES[measure].type,
    title,
    subtitle,
    value: formatOrDash(value, unit),
    disabled: !Number.isFinite(value),
    note: Number.isFinite(value)
      ? missingNote(region, measure)
      : `Sem dados ${regionPhrase(region)}`,
  }
}

function regionPhrase(region) {
  if (!region) return 'em Portugal'
  return region.properties.district ? 'neste concelho' : 'neste distrito'
}

function measureValue(region, measure) {
  return measureTotal(region, measure, filters.poleTypes)
}

// "Sem dados em 2 distritos e 30 concelhos" (Portugal) or "Sem dados em 3 concelhos" (district); null if none
function missingNote(region, measure) {
  if (region?.properties.district) return null
  const count = (regions, one, many) => {
    const n = regions.filter((r) => !Number.isFinite(measureValue(r, measure))).length
    return n ? `${n} ${n === 1 ? one : many}` : null
  }
  const parts = [
    region ? null : count(data.districts, 'distrito', 'distritos'),
    count(municipalitiesOf(region), 'concelho', 'concelhos'),
  ].filter(Boolean)
  return parts.length ? `Sem dados em ${parts.join(' e ')}` : null
}

// "Baixa e Média Tensão"; all → null
function typesText(types) {
  if (types.length === POLE_TYPES.length) return null
  const names = types.map((type) => POLE_LABELS[type].replace(' Tensão', ''))
  return `${names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names.at(-1)}` : names[0]} Tensão`
}

// Current network. Always every row, so the popup keeps its size: those of an unchosen type are disabled
function networkRows(region) {
  if (!state.network) return [{ title: 'Rede elétrica', subtitle: 'A carregar…', value: '' }]
  const row = (type, ...args) =>
    filters.poleTypes.includes(type)
      ? measureRow(region, ...args)
      : { measure: args[0], title: args[1], subtitle: args[2], value: '—', disabled: true }
  return [
    row(LOW_VOLTAGE, 'poles', 'Postes de Baixa Tensão', 'Existentes'),
    row(LOW_VOLTAGE, 'clientsPerPole', 'Clientes por poste', 'Baixa Tensão'),
    row(MEDIUM_VOLTAGE, 'transformers', 'Postos de transformação', 'Média Tensão'),
    row(
      MEDIUM_VOLTAGE,
      'clientsPerTransformer',
      'Clientes por posto de transformação',
      'Média Tensão',
    ),
  ]
}

// [units, clients] of the region (`units`: "lowVoltagePoles" or "transformers"); only municipalities with data,
// so the ratio is not inflated. NaN while the network loads.
function networkTotals(region, units) {
  const { network } = state
  if (!network) return [NaN, NaN]
  const known = municipalitiesOf(region).filter((m) => Number.isFinite(network[units](m.id)))
  return known.length
    ? [d3.sum(known, (m) => network[units](m.id)), d3.sum(known, (m) => network.clients(m.id) || 0)]
    : [NaN, NaN]
}

function perUnit([units, clients]) {
  return units > 0 ? clients / units : NaN
}
