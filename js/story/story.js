import { PROGRESS_EASE } from './config.js'
import { clamp } from './geometry.js'
import { buildScene } from './scene.js'
import { createRenderer } from './render.js'
import { initChart } from './chart.js'

// Story: the scroll draws the energy along the cable, from the top of the page. `onReady`: called once it is
// shown
export function initStory({ onReady }) {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  window.scrollTo(0, 0)

  initIntro()
  initChart()
  initProgress(createRenderer(buildScene()), onReady)
}

// Title screen, while the page is at the top
function initIntro() {
  const intro = document.getElementById('intro')
  const toggle = () => {
    const on = window.scrollY < window.innerHeight * 0.1
    intro.classList.toggle('visible', on)
  }
  window.addEventListener('scroll', toggle, { passive: true })
  toggle()
}

// Scroll progress through the track (0 to 1), followed with easing, one frame at a time
function initProgress({ render, resetCamera }, onReady) {
  const scrollTrack = document.getElementById('scroll-track')
  const background = document.getElementById('bg')
  let target = 0
  let current = 0
  let frame = null

  const readScroll = () => {
    const rect = scrollTrack.getBoundingClientRect()
    const maxScroll = rect.height - window.innerHeight
    target = clamp(maxScroll > 0 ? -rect.top / maxScroll : 0, 0, 1)
  }

  const tick = () => {
    current += (target - current) * PROGRESS_EASE
    if (Math.abs(target - current) < 0.00002) current = target
    const cameraMoving = render(current)
    frame = current !== target || cameraMoving ? requestAnimationFrame(tick) : null
  }

  const update = () => {
    readScroll()
    if (!frame) frame = requestAnimationFrame(tick)
  }

  window.addEventListener('scroll', update, { passive: true })
  window.addEventListener('resize', () => {
    resetCamera()
    update()
  })

  readScroll()
  current = target
  render(current)

  // Shown once the background is ready (at most after 4 s)
  let shown = false
  const show = () => {
    if (shown) return
    shown = true
    document.body.classList.add('ready')
    onReady()
  }
  background.decode().then(show, show)
  setTimeout(show, 4000)
}
