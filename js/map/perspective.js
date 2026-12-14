// Mercator tilted in perspective, fitted to the given rectangle → d3.geoPath

const TILT_ANGLE = (40 * Math.PI) / 180 // 0 = seen from above
const CAMERA_DISTANCE = 4 // smaller = stronger perspective

export function tiltedProjection(country, [[left, top], [right, bottom]]) {
  const mercator = d3.geoMercator().fitExtent(
    [
      [-0.5, -0.5],
      [0.5, 0.5],
    ],
    country,
  )

  const tilt = ([x, y]) => {
    const depth = -y * Math.sin(TILT_ANGLE)
    const scale = CAMERA_DISTANCE / (CAMERA_DISTANCE + depth)
    return [x * scale, y * Math.cos(TILT_ANGLE) * scale]
  }

  const tilted = (lonLat) => tilt(mercator(lonLat))
  const [[x0, y0], [x1, y1]] = planarPath(tilted).bounds(country)
  const k = Math.min((right - left) / (x1 - x0), (bottom - top) / (y1 - y0))
  const dx = (left + right) / 2 - (k * (x0 + x1)) / 2
  const dy = (top + bottom) / 2 - (k * (y0 + y1)) / 2

  return planarPath((lonLat) => {
    const [x, y] = tilted(lonLat)
    return [dx + k * x, dy + k * y]
  })
}

// Planar: D3's spherical geometry would not accept the perspective
function planarPath(project) {
  return d3.geoPath(
    d3.geoTransform({
      point(lon, lat) {
        this.stream.point(...project([lon, lat]))
      },
    }),
  )
}
