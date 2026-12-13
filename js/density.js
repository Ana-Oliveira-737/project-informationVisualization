// Population density as dots: each dot is PEOPLE_PER_DOT people, placed at random in the municipality. Brown on
// a log scale (darker = denser).
import { cssValue } from './utils.js'

export const PEOPLE_PER_DOT = 1000
const EARTH_RADIUS = 6371.0088 // km
const DOT_SIZE = 1.3 // px in the country view
const DOT_MAX_SIZE = 3 // px
const DOT_OPACITY = 0.85
const DOT_FADED_OPACITY = 0.35 // when the map shows the causes
const MAX_TRIES = 200 // per dot

// `density`: {anos: {year: {municipality code: people/km²}}} (keys from the INE file)
export function drawDensity(parent, { municipalities, path, density }) {
  const years = Object.keys(density.anos).map(Number).sort(d3.ascending)
  const areaOf = new Map(municipalities.map((c) => [c, d3.geoArea(c) * EARTH_RADIUS ** 2]))
  const values = years.flatMap((year) => Object.values(density.anos[year])).filter((v) => v > 0)
  const shade = d3
    .scaleLog(d3.extent(values), [
      cssValue('--density-light-color'),
      cssValue('--density-dark-color'),
    ])
    .interpolate(d3.interpolateRgb)
    .clamp(true)
  const colorIn = (municipality, year) => {
    const value = density.anos[year][municipality.id]
    return value > 0 ? shade(value) : null
  }
  const dotsIn = (municipality, year) =>
    Math.round(
      ((density.anos[year][municipality.id] ?? 0) * areaOf.get(municipality)) / PEOPLE_PER_DOT,
    )

  // Fixed positions: changing the year only adds or removes dots
  const context = document.createElement('canvas').getContext('2d')
  const random = d3.randomLcg(42)
  const positions = new Map(
    municipalities.map((municipality) => [
      municipality,
      randomPointsIn(
        municipality,
        d3.max(years, (year) => dotsIn(municipality, year)),
      ),
    ]),
  )

  // Each dot is a zero-length stroke with round caps
  const group = parent
    .append('g')
    .attr('pointer-events', 'none')
    .attr('fill', 'none')
    .attr('stroke-opacity', DOT_OPACITY)
    .attr('stroke-width', DOT_SIZE)
    .attr('stroke-linecap', 'round')
  const dots = group.selectAll('path').data(municipalities).join('path')

  return {
    group,
    // `screen`: growth relative to the country view; `k`: current zoom
    resize(screen, k) {
      group.attr('stroke-width', Math.min(DOT_SIZE * screen, DOT_MAX_SIZE) / k)
    },
    fade(faded) {
      group.attr('stroke-opacity', faded ? DOT_FADED_OPACITY : DOT_OPACITY)
    },
    // Latest chosen year with data (or the closest one); returns it
    showYear(selectedYears) {
      const wanted = d3.max(selectedYears)
      const year = years.includes(wanted)
        ? wanted
        : years[d3.minIndex(years, (y) => Math.abs(y - wanted))]
      dots
        .attr(
          'd',
          (d) =>
            positions
              .get(d)
              .slice(0, dotsIn(d, year))
              .map(([x, y]) => `M${x.toFixed(2)},${y.toFixed(2)}h0`)
              .join('') || null,
        )
        .attr('stroke', (d) => colorIn(d, year))
      return year
    },
  }

  function randomPointsIn(municipality, count) {
    const area = new Path2D(path(municipality))
    const [[x0, y0], [x1, y1]] = path.bounds(municipality)
    const points = []
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const x = x0 + random() * (x1 - x0)
        const y = y0 + random() * (y1 - y0)
        if (context.isPointInPath(area, x, y)) {
          points.push([x, y])
          break
        }
      }
    }
    return points
  }
}
