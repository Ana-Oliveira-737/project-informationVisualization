// Portuguese number format: "1 234,56"
const locale = d3.formatLocale({decimal: ",", thousands: " ", grouping: [3], currency: ["", " €"]});
export const formatNumber = locale.format(",.2~f");
// Short: 2 decimals below 1, otherwise 3 significant digits

export function formatShort(value) {
  return value < 1 ? formatNumber(value) : formatNumber(+d3.format(".3r")(value));
}

export function readMargin() {
  return parseFloat(cssValue("--margin"));
}

// Value of a variable from root.css
export function cssValue(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// NaN if no value is known
export function sumOrNaN(values) {
  const known = values.filter(Number.isFinite);
  return known.length ? d3.sum(known) : NaN;
}

export function getOrSet(map, key, create) {
  if (!map.has(key)) map.set(key, create());
  return map.get(key);
}

export function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// Consecutive years as a range ("2017–2019")
export function yearsLabel(years) {
  const runs = [];
  for (const year of [...years].sort(d3.ascending)) {
    const last = runs.at(-1);
    if (last && year === last[1] + 1) last[1] = year;
    else runs.push([year, year]);
  }
  return runs.map(([from, to]) => (from === to ? from : `${from}–${to}`)).join(", ");
}
