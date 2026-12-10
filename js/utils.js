// Números à portuguesa: "1 234,56"
const locale = d3.formatLocale({decimal: ",", thousands: " ", grouping: [3], currency: ["", " €"]});
export const formatNumber = locale.format(",.2~f");
// Curto, para escrever no mapa e na timeline: 2 casas decimais abaixo de 1, 3 algarismos a partir daí
export const formatShort = value => (value < 1 ? formatNumber(value) : formatNumber(+d3.format(".3r")(value)));

export function readStyle() {
  const css = getComputedStyle(document.documentElement);
  const cssVar = name => css.getPropertyValue(name).trim();

  return {
    margin: parseFloat(cssVar("--margin")),
  };
}

export function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// Anos seguidos como intervalo ("2017–2019"), os outros separados por vírgulas
export function yearsLabel(years) {
  const runs = [];
  for (const year of [...years].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && year === last[1] + 1) last[1] = year;
    else runs.push([year, year]);
  }
  return runs.map(([from, to]) => (from === to ? from : `${from}–${to}`)).join(", ");
}
