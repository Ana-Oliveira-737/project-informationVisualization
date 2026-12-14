import { drawRows } from './info.js'

// Tooltip styled like the popup, next to the cursor and inside the window (one for the whole page)
const GAP = 14 // px to the cursor
const EDGE_GAP = 4 // px to the window edge

let card = null // created on first use

// `content(d)`: {kind?, title, rows}, or null to show nothing
export function setTooltip(selection, content) {
  selection
    .attr('title', null)
    .on('mouseenter.tooltip', (event, d) => show(event, content(d)))
    .on('mousemove.tooltip', place)
    .on('mouseleave.tooltip', hide)
}

function show(event, info) {
  if (!info) return hide()
  card ??= d3
    .select('body')
    .append('div')
    .attr('class', 'panel info-panel tooltip')
    .attr('role', 'tooltip')
  card.selectChildren().remove()
  if (info.kind) card.append('p').attr('class', 'info-kind').text(info.kind)
  card.append('h3').text(info.title)
  drawRows(card, info.rows)
  card.property('hidden', false)
  place(event)
}

// Above and right of the cursor; if it does not fit, on the other side
function place(event) {
  const tip = card?.node()
  if (!tip || tip.hidden) return
  const scale = parseFloat(getComputedStyle(tip).zoom) || 1
  const { width, height } = tip.getBoundingClientRect()
  let x = event.clientX + GAP
  let y = event.clientY - GAP - height
  if (x + width > innerWidth - EDGE_GAP) x = event.clientX - GAP - width
  if (y < EDGE_GAP) y = event.clientY + GAP
  tip.style.left = `${Math.max(EDGE_GAP, x) / scale}px`
  tip.style.top = `${Math.min(y, innerHeight - height - EDGE_GAP) / scale}px`
}

function hide() {
  card?.property('hidden', true)
}
