import {setTooltip} from "./tooltip.js";

const ALL = "all";
const ALL_LABEL = "Tudo";
// Text color of unchosen years, from the lowest to the highest value
const LABEL_COLOR = d3.interpolateRgb("#bdbdbd", "#000000");
const BOLD_FROM = 2 / 3; // bold from here on
const MODES = [
  {id: "mean", button: "Média", label: "N.º médio de interrupções por cliente"},
  {id: "total", button: "Total", label: "N.º total de interrupções por cliente"},
];
const LEGEND = "Ano mais escuro = mais interrupções";
const VALUE_SPACE = "1rem"; // line-height of .year .value

// Years with one bar each. A click toggles a year (one always stays); "Tudo" (all) chooses every year and,
// clicked again, restores the previous ones. Returns the active years and `setBars`.
export function initTimeline(container, {years, onChange, onModeChange}) {
  let selected = new Set([years[0]]);
  let beforeAll = null; // years chosen before clicking "Tudo"
  let values = new Map(); // year → value
  const activeYears = () => years.filter(year => selected.has(year));
  const allSelected = () => selected.size === years.length;

  let mode = MODES[0];
  const label = d3.select(container).append("div")
      .attr("class", "caption");
  const title = label.append("span").text(mode.label);
  label.append("span")
      .attr("class", "legend")
      .text(LEGEND);

  const buttons = d3.select(container)
    .selectAll("button.year")
    .data([...years, ALL])
    .join("button")
      .attr("type", "button")
      .attr("class", d => (d === ALL ? "year all" : "year"))
      // Mouse only: out of the Tab order and without focus
      .attr("tabindex", -1)
      .on("mousedown", event => event.preventDefault())
      .on("click", (event, d) => select(d));

  const modeButtons = d3.select(container).append("div")
      .attr("class", "value-toggle")
      .attr("role", "group")
      .attr("aria-label", "Valor das barras")
    .selectAll("button")
    .data(MODES)
    .join("button")
      .attr("type", "button")
      .attr("tabindex", -1)
      .text(d => d.button)
      .on("mousedown", event => event.preventDefault())
      .on("click", (event, d) => {
        if (d === mode) return;
        mode = d;
        showMode();
        onModeChange(mode.id);
      });
  showMode();

  const barAreas = buttons.append("span")
      .attr("class", "area");
  const barValues = barAreas.append("span")
      .attr("class", "value");
  const bars = barAreas.append("span")
      .attr("class", "bar");
  const labels = buttons.append("span").attr("class", "label").text(d => (d === ALL ? ALL_LABEL : d));

  update();
  return {years: activeYears(), mode: () => mode.id, setBars};

  function update() {
    const isSelected = d => (d === ALL ? allSelected() : selected.has(d));
    buttons
        .classed("selected", isSelected)
        .attr("aria-pressed", isSelected);
    showScale();
  }

  function select(option) {
    if (option === ALL) {
      if (allSelected()) {
        selected = beforeAll ?? new Set([years[0]]);
        beforeAll = null;
      } else {
        beforeAll = selected;
        selected = new Set(years);
      }
    } else if (!selected.has(option)) {
      selected.add(option);
    } else if (selected.size > 1) {
      selected = new Set(selected);
      selected.delete(option);
    } else {
      return;
    }
    update();
    onChange(activeYears());
  }

  function showMode() {
    title.text(mode.label);
    modeButtons.attr("aria-pressed", d => d === mode);
  }

  // Unchosen years: color and weight by value
  function showScale() {
    const shown = years.filter(year => !selected.has(year) && Number.isFinite(values.get(year)));
    const [min, max] = d3.extent(years, year => values.get(year));
    const position = year => (max > min ? (values.get(year) - min) / (max - min) : 1);
    labels
        .style("color", d => (shown.includes(d) ? LABEL_COLOR(position(d)) : null))
        .style("font-weight", d => (shown.includes(d) ? (position(d) >= BOLD_FROM ? "bold" : "normal") : null));
  }

  // `valueOf(year)`: bar height; `format`: tooltip value; `formatShort`: value above the bar
  function setBars(valueOf, format, formatShort) {
    values = new Map(years.map(year => [year, valueOf(year)]));
    const height = d3.scaleLinear([0, d3.max(values.values()) || 1], [0, 1]);
    const hasValue = d => d !== ALL && Number.isFinite(values.get(d));
    bars
        .style("height", d => (hasValue(d) ? `calc((100% - ${VALUE_SPACE}) * ${height(values.get(d))})` : 0));
    setTooltip(buttons.filter(d => d !== ALL), year => ({
      kind: selected.has(year) ? "Ano escolhido" : "Ano não escolhido",
      title: year,
      rows: [{title: mode.label, value: format(values.get(year))}],
    }));
    barValues.text(d => (hasValue(d) ? formatShort(values.get(d)) : ""));
    showScale();
  }
}
