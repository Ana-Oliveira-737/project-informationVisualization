import {POLE_TYPES, POLE_LABELS, drawPoleIcon} from "./poles.js";
import {initOptionList} from "./options.js";

// Tipos sem dados em cada duração: a E-Redes não mede interrupções breves em baixa tensão
export const MISSING = {Breve: {1: "Sem dados de interrupções breves"}};

// Mostra, debaixo de cada tipo, o aviso de falta de dados para a duração escolhida
export function showMissing(list, durationType) {
  // Tipo sem dados: mais transparente (o aviso continua bem legível)
  d3.select(list).selectAll("[role=option]")
      .classed("missing", d => Boolean(MISSING[durationType]?.[d]));
  d3.select(list).selectAll(".option-note")
      .attr("hidden", d => (MISSING[durationType]?.[d] ? null : true))
      .text(d => MISSING[durationType]?.[d] ?? "");
}

// Pode escolher-se mais do que um tipo. Devolve os escolhidos no início (todos).
export function initVoltageSelector(list, {onChange}) {
  return initOptionList(list, {
    values: POLE_TYPES,
    initial: POLE_TYPES,
    multiple: true,
    render(option, type) {
      option.append("span")
          .attr("class", "pole-icon")
          .each(function() {
            drawPoleIcon(this, type);
          });
      const text = option.append("span").attr("class", "option-text");
      text.append("span").text(POLE_LABELS[type]);
      // Aviso de falta de dados (escrito por `showMissing`), sempre à vista sem passar o rato
      text.append("span").attr("class", "option-note").attr("hidden", true);
    },
    onChange,
  });
}
