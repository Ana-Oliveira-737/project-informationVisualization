import { initOptionList } from './options.js'

const DURATIONS = {
  short: { 
    label: "Duração breve", 
    detail: "de 0 a 3 minutos", 
    note: "Sem dados em baixa tensão", 
    interpolator: d3.interpolateRgbBasis(["#EBF8F6", "#D7F0ED", "#AFE1DB", "#87D2C9", "#5EC2B7"]), 
    domain: [0, 3] },
  long: { 
    label: "Duração longa", 
    detail: "mais de 3 minutos", 
    interpolator: d3.interpolateRgbBasis(["#EAC0C0", "#E5B0B0", "#D58080", "#CB6060", "#C04040"]), 
    domain: [3, 648] },
};

const SCALE_STEPS = 10;
// Part of the d3 color scale in use (0 = white, 1 = darkest)
const LIGHTEST = 0;
const DARKEST = 1;

// Returns the initially chosen duration
export function initDurationSelector(list, { onChange }) {
  return initOptionList(list, {
    values: Object.keys(DURATIONS),
    initial: 'long',
    render(option, value) {
      const { label, detail, note } = DURATIONS[value]
      option
        .append('span')
        .attr('class', 'icon scale')
        .attr('aria-hidden', true)
        .style('background', durationGradient(value))
      const text = option.append('span').attr('class', 'text')
      text.append('span').text(label)
      text.append('span').attr('class', 'detail').text(detail)
      if (note) text.append('span').attr('class', 'note').text(note)
    },
    onChange,
  })
}

export function durationLabel(type) {
  return DURATIONS[type].label
}

export function durationColor(type) {
  const { interpolator, domain } = DURATIONS[type]
  return d3
    .scaleSequential((t) => interpolator(LIGHTEST + (DARKEST - LIGHTEST) * t))
    .domain(domain)
    .clamp(true)
}

function durationGradient(type) {
  const colors = d3
    .quantize(d3.interpolateNumber(...DURATIONS[type].domain), SCALE_STEPS)
    .map(durationColor(type))
  return `linear-gradient(to right, ${colors.join(', ')})`
}
