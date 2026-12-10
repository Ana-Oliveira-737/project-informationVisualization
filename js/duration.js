import {initOptionList} from "./options.js";

// Para cada duração: texto da opção e escala de cor do mapa (duração média, em minutos)
const DURATIONS = {
  Breve: {label: "Duração breve", detail: "de 0 a 3 minutos", note: "Sem dados em baixa tensão", interpolator: d3.interpolateBlues, domain: [0, 3]},
  Longa: {label: "Duração longa", detail: "mais de 3 minutos", interpolator: d3.interpolateGreens, domain: [3, 300]},
};
const SCALE_STEPS = 10; // cores da barra de cada opção
// Parte usada da escala de cor do d3 (0 = branco, 1 = o tom mais escuro)
const LIGHTEST = 0.12;
const DARKEST = 0.55;

export function durationColor(type) {
  const {interpolator, domain} = DURATIONS[type];
  // Tons claros (sem os extremos): o mais claro distingue-se do fundo e o mais escuro deixa ver os pontos da densidade
  return d3.scaleSequential(t => interpolator(LIGHTEST + (DARKEST - LIGHTEST) * t)).domain(domain).clamp(true);
}

// Escala de cor de uma duração como gradiente CSS (painel e popup)
export function durationGradient(type) {
  const colors = d3.quantize(d3.interpolateNumber(...DURATIONS[type].domain), SCALE_STEPS).map(durationColor(type));
  return `linear-gradient(to right, ${colors.join(", ")})`;
}

// Devolve a duração escolhida no início. No lugar do ícone, cada opção mostra a sua escala de cor.
export function initDurationSelector(list, {onChange}) {
  return initOptionList(list, {
    values: Object.keys(DURATIONS),
    initial: "Longa",
    render(option, value) {
      const {label, detail, note} = DURATIONS[value];
      option.append("span")
          .attr("class", "scale-icon")
          .attr("aria-hidden", true)
          .style("background", durationGradient(value));
      const text = option.append("span").attr("class", "option-text");
      text.append("span").text(label);
      text.append("span").attr("class", "option-detail").text(detail);
      // Aviso de falta de dados, sempre à vista (sem passar o rato nem escolher a opção)
      if (note) text.append("span").attr("class", "option-note").text(note);
    },
    onChange,
  });
}
