import { initOptionList } from './options.js'
import { setTooltip } from './tooltip.js'

// One color per cause, in order of frequency --- first to five
const CAUSE_COLORS = ['#EFE6F2', '#DECCE5', '#BD99CA', '#9C66AF', '#7B3294']
export const ALL_CAUSES = 'all'
const ALL_CAUSES_LABEL = 'Todas as causas'

// List of the top causes (none may be chosen), with the number of affected municipalities. Redrawn when the
// years change. Returns the chosen causes.
export function initCauseSelector(list, { causes, selected, empty, onChange }) {
  list.replaceChildren()
  empty.hidden = causes.length > 0
  return initOptionList(list, {
    values: causes,
    initial: selected.filter((cause) => causes.includes(cause)),
    multiple: true,
    allowNone: true,
    allValue: ALL_CAUSES,
    render(option, cause) {
      option
        .classed('all', cause === ALL_CAUSES)
        .append('span')
        .attr('class', 'icon')
        .attr('aria-hidden', true)
        .style(
          '--cause-color',
          cause === ALL_CAUSES ? allColors(causes) : causeColor(causes, cause),
        )
      option
        .append('span')
        .attr('class', 'name')
        .text(cause === ALL_CAUSES ? ALL_CAUSES_LABEL : cause)
      option.append('span').attr('class', 'count')
    },
    onChange,
  })
}

// `count(cause)`: number of municipalities where it occurred
export function showCounts(list, count) {
  d3.select(list)
    .selectAll('.count')
    .text((cause) => count(cause))
  setTooltip(d3.select(list).selectAll('[role=option]'), (cause) => ({
    kind: cause === ALL_CAUSES ? 'Principais causas' : 'Causa registada',
    title: cause === ALL_CAUSES ? ALL_CAUSES_LABEL : cause,
    rows: [{ title: 'Concelhos afetados', subtitle: 'Nos anos escolhidos', value: count(cause) }],
  }))
}

export function causeColor(causes, cause) {
  return CAUSE_COLORS[causes.indexOf(cause) % CAUSE_COLORS.length]
}

function allColors(causes) {
  const step = 100 / causes.length
  return `linear-gradient(to right, ${causes
    .map((cause, i) => `${causeColor(causes, cause)} ${i * step}% ${(i + 1) * step}%`)
    .join(', ')})`
}
