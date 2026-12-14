import { CHART_DURATION, CHART_TICKS } from './config.js'
import { loadMunicipalityList } from '../map/data.js'
import { loadEredes } from '../map/eredes.js'
import { POLE_TYPES } from '../map/poles.js'
import { formatShort } from '../map/utils.js'

// Bar chart of the last card, from the E-Redes data: total interruptions per client in Portugal, per year. The bars
// grow when the body has the class `show-chart`, with their value above
export async function initChart() {
  const card = document.getElementById('totals')
  const chart = card?.querySelector('.bars')
  if (!card || !chart) return

  const municipalities = await loadMunicipalityList()
  const eredes = await loadEredes(municipalities)
  const ids = municipalities.map((m) => m.id)
  const totals = eredes.years.map((year) => ({
    year,
    value: eredes.yearFrequency(ids, year, POLE_TYPES, CHART_DURATION, d3.sum),
  }))
  // Bar heights (% of the chart): from 0 to a round value above the highest bar
  const scale = d3.scaleLinear([0, d3.max(totals, (d) => d.value) || 1], [0, 100]).nice(CHART_TICKS)

  for (const { year, value } of totals) {
    const column = chart.appendChild(document.createElement('div'))
    column.className = 'column'
    const label = column.appendChild(document.createElement('span'))
    label.className = 'value'
    label.textContent = Number.isFinite(value) ? formatShort(value) : ''
    const bar = column.appendChild(document.createElement('div'))
    bar.className = 'bar'
    bar.dataset.h = Number.isFinite(value) ? scale(value) : 0
    const yearLabel = column.appendChild(document.createElement('span'))
    yearLabel.className = 'year'
    yearLabel.textContent = year
  }

  const bars = chart.querySelectorAll('.bar')
  function show(on) {
    card.classList.toggle('visible', on)
    card.inert = !on // hidden: its link out of the keyboard order
    bars.forEach((bar, i) => {
      bar.style.transitionDelay = on ? `${i * 80 + 250}ms` : '0ms'
      bar.style.height = on ? `${bar.dataset.h}%` : '0'
    })
  }

  const sync = () => show(document.body.classList.contains('show-chart'))
  new MutationObserver(sync).observe(document.body, {
    attributes: true,
    attributeFilter: ['class'],
  })
  sync()
}
