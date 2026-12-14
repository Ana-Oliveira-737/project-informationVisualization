import {
  BRANCHES,
  BRANCH_WINDOW,
  DEAD_POLES,
  FAULT_POLE,
  FAULT_ROUTES,
  MAIN_ROUTE,
  POLES,
  TYPES,
  ZOOM,
} from './config.js'
import { lengthAt, makeImage, makePath, smoothPath } from './geometry.js'

// Builds the scene (poles, cables, fault) in the page's SVG → what the scroll needs to draw it
export function buildScene() {
  const element = (id) => document.getElementById(id)
  const cableEnergy = element('cable-energy')
  const faultMarker = element('fault-marker')

  // Activated images loaded in advance
  for (const type of Object.values(TYPES)) new Image().src = type.on

  const poles = POLES.map((pole) => ({ ...pole }))
  const poleById = new Map(poles.map((pole) => [pole.id, pole]))
  const pointOf = (point) => (typeof point === 'string' ? poleById.get(point).conn : point)

  for (const pole of poles) {
    const type = TYPES[pole.type]
    const [width, height] = [type.w * ZOOM, type.h * ZOOM]
    pole.conn = { x: pole.cx, y: pole.top + type.wireOffsetY } // where the cable connects
    pole.el = makeImage(
      type.off,
      pole.cx - width / 2,
      pole.top + type.h / 2 - height / 2,
      width,
      height,
      'pole',
    )
    pole.lit = false
    element('layer-poles').appendChild(pole.el)
  }

  drawFault(faultMarker, poleById)

  const mainPath = smoothPath(MAIN_ROUTE.map(pointOf))
  cableEnergy.setAttribute('d', mainPath)
  const totalLength = cableEnergy.getTotalLength()
  cableEnergy.style.strokeDasharray = `${totalLength}`
  cableEnergy.style.strokeDashoffset = `${totalLength}`

  // Poles on the main cable: lit when the energy reaches them, shown a bit before
  for (const point of MAIN_ROUTE) {
    if (typeof point !== 'string') continue
    const pole = poleById.get(point)
    pole.litAt = lengthAt(cableEnergy, pole.conn.x, pole.conn.y)
    pole.revealAt = Math.max(1, pole.litAt - 120)
  }

  const branches = BRANCHES.map((route) => drawBranch(route, poleById, pointOf))

  for (const id of DEAD_POLES) {
    const pole = poleById.get(id)
    pole.litAt = null // never lit
    pole.revealAt = totalLength - 300
  }

  // Cable lengths at which each popup starts
  const marks = {
    high: poleById.get('hv1').litAt,
    medium: poleById.get('mv1').litAt,
    low: poleById.get('lv1').litAt,
  }

  return { poles, branches, cableEnergy, totalLength, marks, faultMarker }
}

function drawFault(faultMarker, poleById) {
  const lines = faultMarker.querySelectorAll('.line')
  FAULT_ROUTES.forEach((route, i) => {
    const start = poleById.get(route.from).conn
    const end = poleById.get(route.to).conn
    const controlX = (start.x + end.x) / 2 + route.curveOffset.x
    const controlY = (start.y + end.y) / 2 + route.curveOffset.y
    lines[i].setAttribute(
      'd',
      `M ${start.x} ${start.y} Q ${controlX} ${controlY} ${end.x} ${end.y}`,
    )
  })
  const { x, y } = poleById.get(FAULT_POLE).conn
  for (const circle of faultMarker.querySelectorAll('circle')) {
    circle.setAttribute('cx', x)
    circle.setAttribute('cy', y)
  }
}

// A branch starts at a pole of the main cable and fills over BRANCH_WINDOW of its length
function drawBranch(route, poleById, pointOf) {
  const startLen = poleById.get(route[0]).litAt
  const d = smoothPath(route.map(pointOf))
  const layer = document.getElementById('layer-branches')
  const energy = layer.appendChild(makePath(d))

  const len = energy.getTotalLength()
  energy.style.strokeDasharray = `${len}`
  energy.style.strokeDashoffset = `${len}`

  for (const point of route.slice(1)) {
    if (typeof point !== 'string') continue
    const pole = poleById.get(point)
    pole.litAt = startLen + BRANCH_WINDOW * (lengthAt(energy, pole.conn.x, pole.conn.y) / len)
    pole.revealAt = startLen
  }
  return { energy, len, startLen }
}
