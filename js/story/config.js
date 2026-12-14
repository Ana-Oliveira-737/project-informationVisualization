// Scene, camera and scroll settings of the storytelling

export const SVG_NS = 'http://www.w3.org/2000/svg'
export const SCENE_W = 1200
export const SCENE_H = 3164
export const BRANCH_WINDOW = 260 // cable length over which a branch fills
export const CAM_ZOOM = 1.0
export const PROGRESS_EASE = 0.08 // share of the remaining scroll progress per frame
export const CAMERA_EASE = 0.2 // share of the remaining camera move per frame
export const TOP_OFFSET = 50
export const LINE_END = 0.7 // scroll progress at which the cable is complete
export const END_ANCHOR = 0.18
export const CHART_AT = 0.7 // progress after the cable at which the chart appears
export const ZOOM = 1.5 // pole size

// Images, relative to this module (so they work from any page)
const image = (name) => new URL(`../../assets/images/${name}`, import.meta.url).href

export const TYPES = {
  high: {
    w: 100,
    h: 208,
    wireOffsetY: 5.3,
    off: image('highVoltage.svg'),
    on: image('highVoltageActivated.svg'),
  },
  medium: {
    w: 100,
    h: 165,
    wireOffsetY: 10.4,
    off: image('mediumVoltage.svg'),
    on: image('mediumVoltageActivated.svg'),
  },
  low: {
    w: 100,
    h: 133,
    wireOffsetY: 15,
    off: image('lowVoltage.svg'),
    on: image('lowVoltageActivated.svg'),
  },
}

// cx = center of the pole, top = top of the pole
export const POLES = [
  { id: 'hv1', type: 'high', cx: 135, top: 155 },
  { id: 'hv2', type: 'high', cx: 581, top: 254 },
  { id: 'hv3', type: 'high', cx: 1030, top: 390 },
  { id: 'hv4', type: 'high', cx: 783, top: 645 },
  { id: 'hv5', type: 'high', cx: 282, top: 838 },
  { id: 'mv1', type: 'medium', cx: 211, top: 1036 },
  { id: 'mv2', type: 'medium', cx: 460, top: 1253 },
  { id: 'mv3', type: 'medium', cx: 926, top: 1485 },
  { id: 'mv4', type: 'medium', cx: 876, top: 1685 },
  { id: 'lv1', type: 'low', cx: 558, top: 1808 },
  { id: 'lv2', type: 'low', cx: 366, top: 2051 },
  { id: 'lv3', type: 'low', cx: 638, top: 2234 },
  { id: 'lv4', type: 'low', cx: 908, top: 2159 },
  { id: 'lv5', type: 'low', cx: 314, top: 2381 },
  { id: 'lv6', type: 'low', cx: 686, top: 2477 }, // fault
  { id: 'lv7', type: 'low', cx: 112, top: 2623 },
  { id: 'lv8', type: 'low', cx: 514, top: 2693 }, // without power
  { id: 'lv9', type: 'low', cx: 1112, top: 2448 }, // without power
  { id: 'lv10', type: 'low', cx: 957, top: 2772 }, // without power
]

export const FAULT_POLE = 'lv6'
export const DEAD_POLES = ['lv8', 'lv9', 'lv10']

// Lines from the fault to the poles without power
export const FAULT_ROUTES = [
  { from: 'lv6', to: 'lv8', curveOffset: { x: 0, y: 16 } },
  { from: 'lv6', to: 'lv10', curveOffset: { x: -15, y: 65 } },
  { from: 'lv10', to: 'lv9', curveOffset: { x: 15, y: 70 } },
]

export const MAIN_ROUTE = [
  { x: -400, y: -8 },
  'hv1',
  'hv2',
  'hv3',
  'hv4',
  'hv5',
  'mv1',
  'mv2',
  'mv3',
  'mv4',
  'lv1',
  'lv2',
  'lv5',
  'lv6',
]

export const BRANCHES = [
  ['lv2', { x: 480, y: 2165 }, 'lv3', { x: 900, y: 2200 }, 'lv4'],
  ['lv5', { x: 330, y: 2398 }],
  ['lv5', { x: 260, y: 2560 }, 'lv7'],
]

// Bar chart at the end: total number of interruptions per client in Portugal, per year (as the map's timeline
// in "Total"), for these durations and pole types
export const CHART_DURATION = 'long'
export const CHART_TICKS = 4 // the top of the scale is a round value, as with about this many steps
