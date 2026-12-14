// Always-open option list. With `multiple`, each click toggles (at least one stays, unless `allowNone`); with
// `allValue`, a first option toggles all. Returns the initial value.
export function initOptionList(
  list,
  { values, initial, render, onChange, multiple = false, allowNone = false, allValue },
) {
  const hasAll = multiple && allValue !== undefined
  const allSelected = () => values.every((d) => selected.has(d))
  let selected = new Set(multiple ? initial : [initial])

  d3.select(list).attr('aria-multiselectable', multiple || null)

  const options = d3
    .select(list)
    .selectAll('li')
    .data(hasAll ? [allValue, ...values] : values)
    .join('li')
    .attr('role', 'option')
    .on('click', (event, d) => select(d))
    .each(function (d) {
      render(d3.select(this), d)
    })

  function select(value) {
    if (hasAll && value === allValue) {
      if (!allSelected()) selected = new Set(values)
      else if (allowNone) selected = new Set()
      else return
    } else if (!multiple) {
      selected = new Set([value])
    } else if (!selected.has(value)) {
      selected.add(value)
    } else if (selected.size > 1 || allowNone) {
      selected.delete(value)
    } else {
      return
    }
    showSelected()
    onChange(multiple ? values.filter((d) => selected.has(d)) : value)
  }

  function showSelected() {
    options.attr('aria-selected', (d) =>
      hasAll && d === allValue ? allSelected() : selected.has(d),
    )
  }

  showSelected()
  return initial
}
