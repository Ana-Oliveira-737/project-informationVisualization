import {
  BRANCH_WINDOW,
  CAMERA_EASE,
  CAM_ZOOM,
  CHART_AT,
  END_ANCHOR,
  LINE_END,
  SCENE_H,
  SCENE_W,
  TOP_OFFSET,
  TYPES,
} from './config.js'
import { clamp } from './geometry.js'

// Draws the scene at a scroll progress (0 to 1): the energy along the cable, the camera following it, the
// poles, the popups and, at the end, the chart → `render(progress)`, true while the camera is still moving
export function createRenderer(scene) {
  const { poles, branches, cableEnergy, totalLength, marks, faultMarker } = scene
  const stage = document.getElementById('stage')
  const background = document.getElementById('bg')
  const svg = document.getElementById('scene')
  const popups = Object.fromEntries(
    ['high', 'medium', 'low', 'fault'].map((key) => [key, document.getElementById(`popup-${key}`)]),
  )

  let lastScale = 0
  let camX = null
  let camY = null

  function updateCamera(tip, pan) {
    const viewWidth = SCENE_W / CAM_ZOOM
    const scale = stage.clientWidth / viewWidth
    const viewHeight = stage.clientHeight / scale

    const eased = pan * pan * (3 - 2 * pan) // smoothstep
    const anchor = 0.45 - (0.45 - END_ANCHOR) * eased

    const targetY = clamp(tip.y - viewHeight * anchor, -TOP_OFFSET / scale, SCENE_H - viewHeight)
    const targetX = clamp(tip.x - viewWidth / 2, 0, SCENE_W - viewWidth)

    if (camX === null) [camX, camY] = [targetX, targetY]
    else {
      camX += (targetX - camX) * CAMERA_EASE
      camY += (targetY - camY) * CAMERA_EASE
    }

    svg.setAttribute(
      'viewBox',
      `${camX.toFixed(2)} ${camY.toFixed(2)} ${viewWidth.toFixed(2)} ${viewHeight.toFixed(2)}`,
    )
    if (scale !== lastScale) {
      background.style.width = `${SCENE_W * scale}px`
      background.style.height = `${SCENE_H * scale}px`
      lastScale = scale
    }
    background.style.transform = `translate3d(${(-camX * scale).toFixed(1)}px, ${(-camY * scale).toFixed(1)}px, 0)`

    return Math.abs(targetX - camX) > 0.05 || Math.abs(targetY - camY) > 0.05
  }

  function showPopup(key) {
    for (const [name, popup] of Object.entries(popups))
      popup.classList.toggle('visible', name === key)
  }

  function render(progress) {
    const lineProgress = clamp(progress / LINE_END, 0, 1)
    const after = clamp((progress - LINE_END) / (1 - LINE_END), 0, 1) // after the cable is complete
    const drawn = lineProgress * totalLength
    cableEnergy.style.strokeDashoffset = `${totalLength - drawn}`

    for (const branch of branches) {
      const share = clamp((drawn - branch.startLen) / BRANCH_WINDOW, 0, 1)
      branch.energy.style.strokeDashoffset = `${branch.len - share * branch.len}`
      branch.energy.style.opacity = share > 0 ? 1 : 0
    }

    const cameraMoving = updateCamera(cableEnergy.getPointAtLength(drawn), clamp(after / 0.5, 0, 1))
    const showChart = after > CHART_AT
    document.body.classList.toggle('show-chart', showChart)

    for (const pole of poles) {
      pole.el.classList.toggle('visible', drawn >= pole.revealAt)
      if (pole.litAt === null) continue
      const lit = drawn >= pole.litAt - 1
      if (lit !== pole.lit) {
        const type = TYPES[pole.type]
        pole.el.setAttribute('href', lit ? type.on : type.off)
        pole.lit = lit
      }
    }

    const fault = drawn >= totalLength - 2
    faultMarker.classList.toggle('visible', fault)
    if (fault) showPopup('fault')
    else if (drawn >= marks.low) showPopup('low')
    else if (drawn >= marks.medium) showPopup('medium')
    else if (drawn >= marks.high) showPopup('high')
    else showPopup(null)

    return cameraMoving
  }

  // After a resize: the camera jumps to its place again
  function resetCamera() {
    camX = null
    lastScale = 0
  }

  return { render, resetCamera }
}
