import {setTooltip} from "./tooltip.js";

const ALL = "Tudo";
// Escala no texto dos anos sem barra visível (não escolhidos): do valor mais baixo (cinzento claro)
// ao mais alto (preto e negrito), entre todos os anos
const LABEL_COLOR = d3.interpolateRgb("#bdbdbd", "#000000");
const BOLD_FROM = 2 / 3; // terço de cima da escala em negrito
// O que as barras mostram: a média dos valores ou o seu total (botão por baixo do título)
const MODES = [
  {id: "mean", button: "Média", label: "N.º médio de interrupções por cliente"},
  {id: "total", button: "Total", label: "N.º total de interrupções por cliente"},
];
const LEGEND = "Ano mais escuro = mais interrupções";
const VALUE_SPACE = "1rem"; // altura do valor por cima da barra mais alta (line-height de .bar-value)

// Anos com uma barra por cima de cada um (`setBars`); devolve os anos ativos e `setBars`.
// Cada clique num ano liga-o ou desliga-o (fica sempre pelo menos um); "Tudo" escolhe todos e,
// clicado outra vez, volta aos anos que estavam escolhidos antes.
export function initTimeline(container, {years, onChange, onModeChange}) {
  let selected = new Set([years[0]]);
  let beforeAll = null; // anos escolhidos antes de carregar em "Tudo"
  let values = new Map();  // ano → valor das barras
  const activeYears = () => years.filter(year => selected.has(year));
  const allSelected = () => selected.size === years.length;

  // O que medem as barras, à esquerda dos anos, e a legenda da escala no texto dos anos
  let mode = MODES[0];
  const label = d3.select(container).append("div")
      .attr("class", "timeline-label");
  const title = label.append("span").text(mode.label);
  label.append("span")
      .attr("class", "timeline-legend")
      .text(LEGEND);

  const buttons = d3.select(container)
    .selectAll("button.year")
    .data([...years, ALL])
    .join("button")
      .attr("type", "button")
      .attr("class", d => (d === ALL ? "year all" : "year"))
      // Só com o rato: fora do Tab, e o clique não lhes dá foco (senão Enter/Espaço também escolhiam)
      .attr("tabindex", -1)
      .on("mousedown", event => event.preventDefault())
      .on("click", (event, d) => select(d));

  // Média / Total, no fim da timeline: só com o rato, como os anos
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
        onModeChange?.(mode.id);
      });
  function showMode() {
    title.text(mode.label);
    modeButtons.attr("aria-pressed", d => d === mode);
  }
  showMode();

  const barAreas = buttons.append("span")
      .attr("class", "bar-area");
  // Valor por cima da barra (em todos os anos; esbatido nos não escolhidos)
  const barValues = barAreas.append("span")
      .attr("class", "bar-value");
  const bars = barAreas.append("span")
      .attr("class", "bar");
  const labels = buttons.append("span").attr("class", "year-label").text(d => d);

  function update() {
    const isSelected = d => (d === ALL ? allSelected() : selected.has(d));
    buttons
        .classed("selected", isSelected)
        .attr("aria-pressed", isSelected);
    showScale();
  }

  // Anos não escolhidos com dados: cor e peso do texto pelo valor (os escolhidos já têm a barra)
  function showScale() {
    const shown = years.filter(year => !selected.has(year) && Number.isFinite(values.get(year)));
    const [min, max] = d3.extent(years, year => values.get(year));
    const position = year => (max > min ? (values.get(year) - min) / (max - min) : 1);
    labels
        .style("color", d => (shown.includes(d) ? LABEL_COLOR(position(d)) : null))
        .style("font-weight", d => (shown.includes(d) ? (position(d) >= BOLD_FROM ? "bold" : "normal") : null));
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
      return; // não se pode desligar o último
    }
    update();
    onChange(activeYears());
  }

  // `valueOf(ano)`: altura da barra (NaN = sem dados); `format(valor)`: o valor ao passar o rato;
  // `formatShort(valor)`: o valor escrito por cima da barra (curto, para caber por cima dela)
  function setBars(valueOf, format, formatShort = format) {
    values = new Map(years.map(year => [year, valueOf(year)]));
    // Altura proporcional ao valor: de 0 ao maior valor
    // (o espaço do valor fica de fora, para caber por cima da barra mais alta)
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

  update();
  return {years: activeYears(), mode: () => mode.id, setBars};
}
