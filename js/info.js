import { drawPoleIcon } from './poles.js'

// Region popup (always open): name, indicator rows, then the causes. `region`:
// {name, rows: [{title, subtitle, value, poleType?, measure?, selected?, disabled?, note?}], causes: [{name, color}]}.
// Rows with a `measure` are options: a click calls `onSelect(measure)`.
export function initInfoPanel(panel, { onSelect }) {
  const heading = d3.select(panel).select('h3')
  const body = d3.select(panel).select('.body')
  d3.select(panel)
    .insert('p', '.body')
    .attr('class', 'hint')
    .text('Clica num indicador para o ver nos postes')

  function show(region) {
    heading.text(`Explora as interrupções em ${region.name}`)
    body.selectChildren().remove()

    drawRows(body, region.rows, onSelect)

    const causes = body.append('div').attr('class', 'causes')
    causes.append('span').attr('class', 'title').text('Causas registadas')
    const list = causes
      .append('ul')
      .attr('class', 'list')
      .selectAll('li')
      .data(region.causes)
      .join('li')
    list
      .append('span')
      .attr('class', 'color')
      .attr('aria-hidden', true)
      .style('background', (d) => d.color ?? '#bdbdbd')
    list.append('span').text((d) => d.name)
  }

  return { show }
}

// Indicator rows (also used in tooltips). With `onSelect`, those with a `measure` can be chosen
export function drawRows(parent, data, onSelect) {
  const isOption = (d) => Boolean(onSelect && d.measure)
  const rows = parent
    .append('ul')
    .attr('class', 'rows')
    .attr('role', onSelect ? 'listbox' : null)
    .selectAll('li')
    .data(data)
    .join('li')
    .attr('role', (d) => (isOption(d) ? 'option' : null))
    .attr('aria-selected', (d) => (isOption(d) ? Boolean(d.selected) : null))
    .attr('aria-disabled', (d) => (isOption(d) && d.disabled ? true : null))
    .on('mousedown', (event) => event.preventDefault())
    .on('click', (event, d) => {
      if (isOption(d) && !d.selected && !d.disabled) onSelect(d.measure)
    })
  const text = rows.append('div').attr('class', 'text')
  text
    .append('span')
    .attr('class', 'title')
    .text((d) => d.title)
  text
    .filter((d) => d.subtitle)
    .append('span')
    .attr('class', 'subtitle')
    .text((d) => d.subtitle)
  text
    .filter((d) => d.note)
    .append('span')
    .attr('class', 'note')
    .text((d) => d.note)
  rows
    .append('div')
    .attr('class', 'value')
    .append('span')
    .attr('class', 'number')
    .each(function (d) {
      if (d.poleType)
        d3.select(this)
          .append('span')
          .attr('class', 'icon pole')
          .each(function () {
            drawPoleIcon(this, d.poleType)
          })
    })
    .append('span')
    .text((d) => d.value)
}
