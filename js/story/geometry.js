import { SVG_NS } from './config.js'

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

// Smooth path (Catmull-Rom as cubic Béziers) through the points
export function smoothPath(points) {
  const f = (n) => n.toFixed(1)
  let d = `M ${f(points[0].x)} ${f(points[0].y)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] || p2
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${f(c1x)} ${f(c1y)}, ${f(c2x)} ${f(c2y)}, ${f(p2.x)} ${f(p2.y)}`
  }
  return d
}

// Length along the path of its point nearest to (x, y): coarse, then fine
export function lengthAt(path, x, y) {
  const total = path.getTotalLength()
  const distance = (l) => {
    const p = path.getPointAtLength(l)
    return (p.x - x) ** 2 + (p.y - y) ** 2
  }
  let best = 0
  let bestDistance = Infinity
  const search = (from, to, step) => {
    for (let l = from; l <= to; l += step) {
      const d = distance(l)
      if (d < bestDistance) [bestDistance, best] = [d, l]
    }
  }
  search(0, total, 8)
  search(Math.max(0, best - 8), Math.min(total, best + 8), 0.5)
  return best
}

export function makeImage(href, x, y, width, height, className) {
  const image = document.createElementNS(SVG_NS, 'image')
  for (const [name, value] of Object.entries({ href, x, y, width, height, class: className }))
    image.setAttribute(name, value)
  return image
}

// Energy along a branch cable (styled in story.css)
export function makePath(d) {
  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute('d', d)
  path.setAttribute('class', 'energy')
  return path
}
