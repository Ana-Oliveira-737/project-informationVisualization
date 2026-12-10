import {loadData} from "./data.js";
import {loadEredes} from "./eredes.js";
import {loadNetwork} from "./network.js";
import {drawMap} from "./map.js";
import {initDurationSelector} from "./duration.js";
import {initTimeline} from "./timeline.js";
import {initVoltageSelector, showMissing} from "./voltage.js";
import {initCauseSelector, showCounts, causeColor, ALL_CAUSES} from "./causes.js";
import {initInfoPanel} from "./info.js";
import {PEOPLE_PER_DOT} from "./density.js";
import {readStyle, debounce, formatNumber, formatShort, yearsLabel} from "./utils.js";

const RESIZE_DELAY = 150; // ms

const chart = document.querySelector("#chart");
const title = document.querySelector(".title");
const timelineNode = document.querySelector("#timeline");
const sidePanel = document.querySelector(".side-panel");
const UI_SCALE_MIN = 0.6;
const UI_SCALE_MAX = 1;

const place = document.querySelector("#place");
const densityToggle = document.querySelector("#densityToggle");
let map;
const info = initInfoPanel(document.querySelector("#info"));
let focused = null;  // região mostrada no popup
let selected = null; // distrito ou concelho escolhido (null = Portugal)

const data = await loadData();
const eredes = await loadEredes(data.concelhos);
// Rede (postes e postos de transformação): ficheiros grandes, carregados sem atrasar o mapa
let network = null;
loadNetwork(data.concelhos)
    .then(loaded => {
      network = loaded;
      showInfo();
    })
    .catch(error => console.error("E-Redes, rede:", error));

const formatOrDash = (value, unit = "") => (Number.isFinite(value) ? `${formatNumber(value)}${unit}` : "—");

// Causas: "Manutenção" em todas as regiões (não vem das observações, mas também é uma causa do filtro)
const DEFAULT_CAUSE = "Manutenção";
const TOP_CAUSES = 5;
const causeList = document.querySelector("#causeType");
const causesEmpty = document.querySelector("#causesEmpty");
let topCauses = [];

// O que pinta o mapa: "interruptions" (escala da duração) ou "causes" (cor da causa mais frequente)
const filters = {
  colorMode: "interruptions",
  causes: [],
  poleTypes: initVoltageSelector(document.querySelector("#voltageType"), {
    onChange: poleTypes => updateFilters({poleTypes}),
  }),
  durationType: initDurationSelector(document.querySelector("#durationType"), {
    onChange: durationType => updateFilters({durationType}),
  }),
};
const timeline = initTimeline(timelineNode, {
  years: eredes.years,
  onChange: years => updateFilters({years}),
  onModeChange: updateTimeline,
});
filters.years = timeline.years;

// Ligar/desligar a densidade populacional (não é um filtro dos dados)
let showDensity = true;
const densityLabel = densityToggle.querySelector(".option-text > :first-child");
const densityDetail = densityToggle.querySelector(".option-detail");
// Só com o rato: o clique não lhe dá foco (senão Enter/Espaço também o ligavam)
densityToggle.addEventListener("mousedown", event => event.preventDefault());
densityToggle.addEventListener("click", () => {
  showDensity = !showDensity;
  densityToggle.setAttribute("aria-pressed", showDensity);
  densityLabel.textContent = showDensity ? "Densidade visível" : "Densidade escondida";
  map.showDensity(showDensity);
});

// Filtro das causas: o concelho (ou região) tem alguma das causas escolhidas num dos anos escolhidos
// (sem causas escolhidas: todos)
// Ocorrências de uma causa num concelho, nos anos escolhidos (ou só em `years`). "Manutenção" não vem
// das observações: conta 1 por ano em que o concelho tem dados de interrupções (como no popup, onde aparece sempre)
function occurrences(concelho, cause, years = filters.years) {
  return d3.sum(years, year => (cause === DEFAULT_CAUSE
    ? +hasIndicators(concelho, year)
    : eredes.causesOf(concelho.id, year).filter(c => c === cause).length));
}
function hasIndicators(concelho, year) {
  return [1, 2, 3].some(type => eredes.frequencies(concelho.id, year, type, "Longa").length > 0);
}
// Mapa das causas: das causas escolhidas, a mais frequente na região (nos anos escolhidos),
// com a sua cor e quantas vezes ocorreu. "Manutenção" conta em todos os concelhos todos os anos,
// por isso só fica com a cor se nenhuma das outras escolhidas ocorreu na região.
// Com o mapa nas cores das interrupções: null (cores da duração)
function causeFill(region) {
  if (filters.colorMode !== "causes") return null;
  if (!filters.causes.length) return {count: 0}; // sem causas escolhidas: o mapa fica todo claro
  const concelhos = concelhosOf(region);
  const counts = filters.causes.map(cause => ({
    cause,
    color: causeColor(topCauses, cause),
    count: d3.sum(concelhos, c => occurrences(c, cause)),
  }));
  const observed = counts.filter(d => d.cause !== DEFAULT_CAUSE && d.count > 0);
  const candidates = observed.length ? observed : counts;
  return candidates[d3.maxIndex(candidates, d => d.count)];
}

// As principais causas dos anos escolhidos: muda a lista (e as cores, pela ordem) quando mudam os anos;
// as que estavam escolhidas e continuam na lista ficam escolhidas
function updateCauses() {
  // "Manutenção" (em todos os concelhos) primeiro, e as mais frequentes nas observações
  topCauses = [DEFAULT_CAUSE, ...eredes.topCauses(TOP_CAUSES - 1, [DEFAULT_CAUSE], filters.years)];
  filters.causes = initCauseSelector(causeList, {
    causes: topCauses,
    selected: filters.causes,
    empty: causesEmpty,
    // Escolher uma causa passa o mapa para as cores das causas (para o clique se ver no mapa)
    onChange: causes => updateFilters({causes, colorMode: "causes"}),
  });
  updateCauseCounts();
}

// Cor do mapa: só um tema pinta o mapa de cada vez ("Ver no mapa" na duração ou nas causas). O outro painel fica esbatido (a escala da
// duração, ou a lista das causas, com uma nota), e a legenda por baixo do título diz o que a cor mostra.
const mapModeButtons = d3.selectAll(".map-toggle")
    .on("mousedown", event => event.preventDefault())
    .on("click", function() {
      const mode = this.dataset.mode;
      if (mode === filters.colorMode) return;
      // Causas sem nenhuma escolhida: começa com "Todas as causas"
      if (mode === "causes" && !filters.causes.length) {
        filters.causes = [...topCauses];
        updateCauses();
      }
      updateFilters({colorMode: mode});
    });
const mapCaption = document.querySelector("#mapCaption");
const causesPanel = causeList.closest(".panel");
const causesNote = document.querySelector("#causesNote");

function showColorMode() {
  const causes = filters.colorMode === "causes";
  mapModeButtons.attr("aria-pressed", function() { return this.dataset.mode === filters.colorMode; });
  document.querySelector("#durationType").classList.toggle("inactive-scale", causes);
  causesPanel.classList.toggle("inactive", !causes);
  causesNote.hidden = causes;
  const years = yearsLabel(filters.years);
  mapCaption.textContent = causes
    ? (filters.causes.length
      ? `Cor: causa mais frequente (mais escura = mais ocorrências) · ${years}`
      : "Cor: causas · escolhe pelo menos uma causa")
    : (filters.durationType === "Longa"
      ? `Cor: tempo sem eletricidade por cliente, nas interrupções longas · ${years}`
      : `Cor: n.º de interrupções breves por cliente · ${years}`);
}
showColorMode();

function updateCauseCounts() {
  // Concelhos afetados nos anos escolhidos: cada concelho conta uma vez, mesmo com a causa em vários anos
  // ("Todas": concelhos com alguma das principais causas)
  const affected = cause => (cause === ALL_CAUSES
    ? data.concelhos.filter(c => topCauses.some(x => occurrences(c, x) > 0)).length
    : data.concelhos.filter(c => occurrences(c, cause) > 0).length);
  showCounts(causeList, affected);
}
updateCauses();

// Ano da densidade: o mais recente dos escolhidos na timeline
function updateDensityYear() {
  const year = map.showDensityYear(filters.years);
  densityDetail.textContent = `1 ponto = ${formatNumber(PEOPLE_PER_DOT)} habitantes, INE ${year}`;
}

showMissing(document.querySelector("#voltageType"), filters.durationType);

function updateFilters(changes) {
  Object.assign(filters, changes);
  if (changes.years) updateCauses();
  if (changes.durationType) showMissing(document.querySelector("#voltageType"), filters.durationType);
  if (changes.poleTypes) map.showPoleTypes(filters.poleTypes);
  if (changes.years) updateDensityYear();
  showColorMode();
  map.refresh(filters.durationType);
  showInfo();
  updateTimeline();
}

// --- Valores a partir dos dados da E-Redes ---

// Concelhos de uma região (null = todos)
function concelhosOf(region) {
  if (!region) return data.concelhos;
  if (region.properties.district) return [region];
  return data.concelhos.filter(c => c.properties.district === region.properties.name);
}

// Soma, sem os valores em falta; NaN se não houver nenhum
function sumOf(values) {
  const known = values.filter(Number.isFinite);
  return known.length ? d3.sum(known) : NaN;
}

// Soma de um indicador na região, nos anos e tipos de tensão indicados
function regionTotal(region, indicator, types, years = filters.years) {
  return sumOf(concelhosOf(region).flatMap(c =>
    years.flatMap(year => types.map(type => indicator(c.id, year, type, filters.durationType)))));
}

// Altura do poste: frequência total da região para o seu tipo de tensão
const poleValue = (region, type) => regionTotal(region, eredes.frequency, [type]);

// Cor: duração total (longas); as breves não têm duração, usa-se a frequência
const colorValue = region => regionTotal(
    region,
    filters.durationType === "Longa" ? eredes.duration : eredes.frequency,
    filters.poleTypes);

// Causas: "Manutenção" em todas as regiões, mais as observações da região e dos anos escolhidos
// (todas, das mais frequentes para as menos; seguidas no popup, separadas por ", ")
function causesOf(region) {
  const observed = concelhosOf(region).flatMap(c => filters.years.flatMap(year => eredes.causesOf(c.id, year)));
  const byCount = d3.rollups(observed, v => v.length, d => d)
      .sort((a, b) => d3.descending(a[1], b[1]))
      .map(([cause]) => cause)
      .filter(cause => cause.toLowerCase() !== DEFAULT_CAUSE.toLowerCase());
  return [DEFAULT_CAUSE, ...byCount];
}

// Frequência e duração por cliente (as breves não têm duração medida)
// Tensões escolhidas em texto ("Baixa e Média Tensão"); todas → null
function typesText(types) {
  if (types.length === POLE_TYPES_COUNT) return null;
  const names = types.map(t => ["Baixa", "Média", "Alta"][t - 1]);
  return `${names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : names[0]} Tensão`;
}
const POLE_TYPES_COUNT = 3;

// Interrupções e tempo sem eletricidade, por cliente
function popupMeasures(region, types) {
  const frequency = regionTotal(region, eredes.frequency, types);
  const duration = regionTotal(region, eredes.duration, types);
  const brief = filters.durationType === "Breve";
  const context = [`Duração ${filters.durationType.toLowerCase()}`, yearsLabel(filters.years), typesText(types)]
      .filter(Boolean).join(" · ");
  return [
    {
      title: "Interrupções por cliente",
      subtitle: context,
      value: Number.isFinite(frequency) ? formatNumber(frequency) : "—",
    },
    brief
      ? {title: "Tempo sem eletricidade", subtitle: "Não é medido nas interrupções breves", value: "—"}
      : {
          title: "Tempo sem eletricidade",
        subtitle: "Por cliente · em minutos",
        value: formatOrDash(duration, " min"),
      },
  ];
}

function showInfo() {
  const types = filters.poleTypes;
  const district = focused?.properties.district;
  info.show(focused && {
    name: focused.properties.name,
    kind: district ? `Concelho · distrito de ${district}` : "Distrito",
    rows: [...popupMeasures(focused, types), ...networkRows(focused, types)],
    // Com a cor da causa no filtro, se for uma das principais (as outras ficam a cinzento)
    causes: causesOf(focused).map(name => ({
      name,
      color: topCauses.includes(name) ? causeColor(topCauses, name) : null,
    })),
  });
}

// Rede atual da região, só para os tipos de tensão escolhidos (não há dados abertos de postes de Alta
// nem de Média Tensão: na Média Tensão usam-se os postos de transformação, que a ligam à Baixa Tensão)
const LOW_VOLTAGE = 1;
const MEDIUM_VOLTAGE = 2;
function networkRows(region, types) {
  const rows = [];
  const showsLow = types.includes(LOW_VOLTAGE);
  const showsMedium = types.includes(MEDIUM_VOLTAGE);
  if (!showsLow && !showsMedium) return rows;
  if (!network) return [{title: "Rede elétrica", subtitle: "A carregar…", value: ""}];

  // Só os concelhos com dados de cada ficheiro (os clientes também, para o rácio não ficar inflacionado)
  const concelhos = concelhosOf(region);
  const unitsAndClients = units => {
    const known = concelhos.filter(c => Number.isFinite(units(c.id)));
    return known.length
      ? [d3.sum(known, c => units(c.id)), d3.sum(known, c => network.clients(c.id) || 0)]
      : [NaN, NaN];
  };
  const perUnit = ([units, clients]) => (units > 0 ? formatNumber(clients / units) : "—");
  // Cada dado na sua linha (o rácio não fica dentro da linha da contagem)
  const row = (type, title, subtitle, value) => ({poleType: type, title, subtitle, value});
  if (showsLow) {
    const poles = unitsAndClients(network.lowVoltagePoles);
    rows.push(row(LOW_VOLTAGE, "Postes de Baixa Tensão", "Existentes", formatOrDash(poles[0])));
    rows.push(row(LOW_VOLTAGE, "Clientes por poste", "Baixa Tensão", perUnit(poles)));
  }
  if (showsMedium) {
    const transformers = unitsAndClients(network.transformers);
    rows.push(row(MEDIUM_VOLTAGE, "Postos de transformação", "Média Tensão", formatOrDash(transformers[0])));
    rows.push(row(MEDIUM_VOLTAGE, "Clientes por posto de transformação", "Média Tensão", perUnit(transformers)));
  }
  return rows;
}

// Barras da timeline: em cada ano, soma de todas as frequências médias da região escolhida
// (cada linha do ficheiro, por zona rqs, × tipo de tensão escolhido) a dividir pelo n.º de valores com dados
function updateTimeline() {
  const concelhos = concelhosOf(selected);
  const valuesOf = (year, types = filters.poleTypes) => concelhos.flatMap(c => types.flatMap(type =>
    eredes.frequencies(c.id, year, type, filters.durationType)));
  // Média dos valores ou o seu total, conforme o botão Média / Total da timeline
  const combine = timeline.mode() === "total" ? d3.sum : d3.mean;
  timeline.setBars(year => {
    const values = valuesOf(year);
    return values.length ? combine(values) : NaN;
  }, value => formatOrDash(value), value => (Number.isFinite(value) ? formatShort(value) : "—"));
  logTimeline(valuesOf);
}

// DIAGNÓSTICO TEMPORÁRIO (F12 → Consola): as contas da timeline, para confirmar sem abrir o ficheiro
const POLE_NAMES = {1: "BT", 2: "MT", 3: "AT"};
function logTimeline(valuesOf) {
  const round = value => (Number.isFinite(value) ? +value.toFixed(3) : "—");
  console.groupCollapsed(`Timeline (${selected?.properties.name ?? "Portugal"}, ${filters.durationType}): soma ÷ n.º de valores`);
  console.table(Object.fromEntries(eredes.years.map(year => {
    const values = valuesOf(year);
    const row = {"n.º de valores": values.length, soma: round(d3.sum(values)), média: round(d3.mean(values))};
    for (const type of filters.poleTypes) row[`média ${POLE_NAMES[type]}`] = round(d3.mean(valuesOf(year, [type])));
    for (const type of filters.poleTypes) row[`máx. ${POLE_NAMES[type]}`] = round(d3.max(valuesOf(year, [type])));
    return [year, row];
  })));
  console.groupEnd();
}

// Painéis da direita todos visíveis: se não couberem entre o topo e a timeline, encolhem na mesma proporção
// Escala única de todos os painéis (popup, dicas, painéis da direita e timeline): depende só do
// tamanho da janela, para não mudar quando muda o conteúdo (por exemplo, o n.º de causas).
// 0,8 numa janela de 1280×800; entre UI_SCALE_MIN e UI_SCALE_MAX.
// Os painéis da direita vão até à margem de baixo (o das causas fica com a altura que sobra)
// e a timeline acaba à esquerda deles (--side-width).
function fitSidePanel() {
  const scale = Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, Math.min(innerWidth / 1600, innerHeight / 1000)));
  document.documentElement.style.setProperty("--panel-scale", scale);
  document.documentElement.style.setProperty("--side-width", `${sidePanel.getBoundingClientRect().width}px`);
  fitTimeline();
}

// Timeline mais estreita (à esquerda dos painéis): se os anos não couberem, encolhe tudo na mesma proporção
document.fonts.ready.then(() => fitTimeline());
function fitTimeline() {
  timelineNode.style.removeProperty("--timeline-scale");
  // Algumas larguras não encolhem com o zoom (vw), por isso ajusta-se em poucas passagens
  for (let i = 0; i < 10; i++) {
    const {scrollWidth, clientWidth} = timelineNode;
    if (scrollWidth <= clientWidth) return;
    const scale = parseFloat(getComputedStyle(timelineNode).zoom) || 1;
    timelineNode.style.setProperty("--timeline-scale", scale * clientWidth / scrollWidth * 0.98);
  }
}

function render() {
  const {margin} = readStyle();
  fitSidePanel();
  const titleBox = title.getBoundingClientRect();
  const timelineBox = timelineNode.getBoundingClientRect();
  const sideBox = sidePanel.getBoundingClientRect();
  // Onde está o texto do título (cada linha), com "Portugal" (vista do país) e com o nome mais comprido
  // de um distrito ou concelho (o título cresce com o nome do sítio escolhido)
  const corners = box => [[box.left, box.top], [box.right, box.bottom]];
  const titleLines = () => [...title.children].map(line => {
    const range = document.createRange();
    range.selectNodeContents(line);
    return corners(range.getBoundingClientRect());
  });
  const shownPlace = place.textContent;
  place.textContent = "Portugal";
  const countryTitle = titleLines();
  place.textContent = d3.greatest([...data.districts, ...data.concelhos].map(d => d.properties.name), name => name.length);
  const regionTitle = titleLines();
  place.textContent = shownPlace;

  map = drawMap(data, {
    top: titleBox.bottom + margin / 2,
    bottom: timelineBox.top - margin / 2,
    sideWidth: sideBox.width + 2 * margin,
    obstacles: [timelineBox, sideBox].map(corners),
    countryTitle,
    regionTitle,
    place,
    value: poleValue,
    colorValue,
    causeFill,
    durationType: filters.durationType,
    poleTypes: filters.poleTypes,
    years: filters.years,
    showDensity,
    onFocus: region => {
      focused = region;
      showInfo();
    },
    onSelect: region => {
      selected = region;
      updateTimeline();
    },
  });
  chart.replaceChildren(map.node);
  updateDensityYear();
}

render();
window.addEventListener("resize", debounce(render, RESIZE_DELAY));
