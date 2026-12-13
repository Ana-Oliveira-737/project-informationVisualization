import { POLE_TYPES, POLE_LABELS, drawPoleIcon } from './poles.js'
import { initOptionList } from './options.js'

// E-Redes does not measure short interruptions in low voltage
const MISSING = { short: { 1: 'Sem dados de interrupções breves' } }

// Returns the initially chosen types (all)
export function initVoltageSelector(list, { onChange }) {
  return initOptionList(list, {
    values: POLE_TYPES,
    initial: POLE_TYPES,
    multiple: true,
    render(option, type) {
      option
        .append('span')
        .attr('class', 'icon pole')
        .each(function () {
          drawPoleIcon(this, type)
        })
      const text = option.append('span').attr('class', 'text')
      text.append('span').text(POLE_LABELS[type])
      text.append('span').attr('class', 'note').attr('hidden', true)
    },
    onChange,
  })
}

export function showMissing(list, durationType) {
  d3.select(list)
    .selectAll('[role=option]')
    .classed('missing', (d) => Boolean(MISSING[durationType]?.[d]))
  d3.select(list)
    .selectAll('.note')
    .attr('hidden', (d) => (MISSING[durationType]?.[d] ? null : true))
    .text((d) => MISSING[durationType]?.[d] ?? '')
}
