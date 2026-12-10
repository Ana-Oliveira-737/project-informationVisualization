import {initOptionList} from "./options.js";
import {setTooltip} from "./tooltip.js";

// Uma cor por causa (pela ordem das mais frequentes): fortes e diferentes dos verdes/azuis da
// duração e dos amarelos/castanhos dos postes
export const CAUSE_COLORS = ["#d32f2f", "#7b1fa2", "#ec407a", "#283593", "#00838f"];
// Primeira opção da lista: escolhe todas as causas (ou, se já estão todas, nenhuma)
export const ALL_CAUSES = "Todas as causas";

// Filtro das principais causas: cada clique liga/desliga uma causa e pode não haver nenhuma;
// a primeira opção (ALL_CAUSES) liga todas ou desliga-as. No mapa, as escolhidas pintam os concelhos.
// Cada uma tem um retângulo da sua cor (cheio quando escolhida) e, à direita, em quantos
// concelhos ocorreu nos anos escolhidos (escrito por `showCounts`).
// Desenhado de novo sempre que mudam as causas (com os anos): `selected` são as que ficam escolhidas.
// Sem causas, mostra `empty`. Devolve as escolhidas.
export function initCauseSelector(list, {causes, selected = [], empty, onChange}) {
  list.replaceChildren();
  if (empty) empty.hidden = causes.length > 0;
  return initOptionList(list, {
    values: causes,
    initial: selected.filter(cause => causes.includes(cause)),
    multiple: true,
    allowNone: true,
    allValue: ALL_CAUSES,
    render(option, cause) {
      // "Todas": o ícone com as cores de todas as causas, em faixas
      option.classed("all-causes", cause === ALL_CAUSES).append("span")
          .attr("class", "cause-icon")
          .attr("aria-hidden", true)
          .style("--cause-color", cause === ALL_CAUSES ? allColors(causes) : causeColor(causes, cause));
      option.append("span").attr("class", "cause-name").text(cause);
      option.append("span").attr("class", "cause-count");
    },
    onChange,
  });
}

function allColors(causes) {
  const step = 100 / causes.length;
  return `linear-gradient(${causes.map((cause, i) =>
    `${causeColor(causes, cause)} ${i * step}% ${(i + 1) * step}%`).join(", ")})`;
}

export function causeColor(causes, cause) {
  return CAUSE_COLORS[causes.indexOf(cause) % CAUSE_COLORS.length];
}

// `count(causa)`: n.º de concelhos onde ocorreu (com ALL_CAUSES: onde ocorreu alguma delas)
export function showCounts(list, count) {
  d3.select(list).selectAll(".cause-count")
      .text(cause => count(cause));
  setTooltip(d3.select(list).selectAll("[role=option]"), cause => ({
    kind: cause === ALL_CAUSES ? "Principais causas" : "Causa registada",
    title: cause,
    rows: [{title: "Concelhos afetados", subtitle: "Nos anos escolhidos", value: count(cause)}],
  }));
}
