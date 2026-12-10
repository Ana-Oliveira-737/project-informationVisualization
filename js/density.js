// Densidade populacional em pontos (dot density): cada ponto são PEOPLE_PER_DOT habitantes,
// espalhados ao acaso dentro do seu concelho. População = densidade (INE) × área do concelho.
// Cor dos pontos em escala de cinzentos pela densidade do concelho (mais escuro = mais denso),
// em escala logarítmica (as densidades vão de poucos a milhares de hab./km²).
export const PEOPLE_PER_DOT = 1000;
const EARTH_RADIUS = 6371.0088; // km
const DOT_SIZE = 1.3;           // px no ecrã na vista do país; cresce com o zoom (`resize`)
const DOT_MAX_SIZE = 3;         // px no ecrã: com muito zoom não passam disto
const DOT_OPACITY = 0.85;
const DOT_FADED_OPACITY = 0.35;  // com o mapa nas cores das causas, para a cor do concelho se ler primeiro
const MAX_TRIES = 200;          // por ponto, ao procurar um lugar dentro do concelho

// `density`: {anos: {ano: {código do concelho: hab./km²}}} (data/densidade.json)
export function drawDensity(parent, {concelhos, path, density}) {
  const years = Object.keys(density.anos).map(Number).sort(d3.ascending);
  const areaOf = new Map(concelhos.map(c => [c, d3.geoArea(c) * EARTH_RADIUS ** 2]));
  // Cinzento pela densidade: o mesmo domínio em todos os anos (a cor só muda se a densidade mudar)
  const values = years.flatMap(year => Object.values(density.anos[year])).filter(v => v > 0);
  const css = getComputedStyle(document.documentElement);
  const shade = d3.scaleLog(d3.extent(values), [
    css.getPropertyValue("--density-light-color").trim(),
    css.getPropertyValue("--density-dark-color").trim(),
  ]).interpolate(d3.interpolateRgb).clamp(true);
  const colorIn = (concelho, year) => {
    const value = density.anos[year][concelho.id];
    return value > 0 ? shade(value) : null;
  };
  const dotsIn = (concelho, year) =>
    Math.round((density.anos[year][concelho.id] ?? 0) * areaOf.get(concelho) / PEOPLE_PER_DOT);

  // Posições fixas (aleatório com semente) para o máximo de pontos de cada concelho em todos os anos:
  // ao mudar de ano só aparecem ou desaparecem pontos, sem os outros mudarem de sítio
  const context = document.createElement("canvas").getContext("2d");
  const random = d3.randomLcg(42);
  const positions = new Map(concelhos.map(concelho =>
    [concelho, randomPointsIn(concelho, d3.max(years, year => dotsIn(concelho, year)))]));

  function randomPointsIn(concelho, count) {
    const area = new Path2D(path(concelho));
    const [[x0, y0], [x1, y1]] = path.bounds(concelho);
    const points = [];
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const x = x0 + random() * (x1 - x0);
        const y = y0 + random() * (y1 - y0);
        if (context.isPointInPath(area, x, y)) {
          points.push([x, y]);
          break;
        }
      }
    }
    return points;
  }

  // Um caminho por concelho: cada ponto é um traço de comprimento 0 com pontas redondas
  // (o diâmetro é a espessura do traço, acertada ao zoom por `resize`)
  const group = parent.append("g")
      .attr("pointer-events", "none")
      .attr("fill", "none")
      .attr("stroke-opacity", DOT_OPACITY)
      .attr("stroke-width", DOT_SIZE)
      .attr("stroke-linecap", "round");
  const dots = group.selectAll("path")
    .data(concelhos)
    .join("path");

  return {
    group,
    // `screen`: quanto os pontos crescem no ecrã face à vista do país; `k`: zoom atual
    // (a espessura é em unidades do mapa, que o zoom multiplica por k)
    resize(screen, k) {
      group.attr("stroke-width", Math.min(DOT_SIZE * screen, DOT_MAX_SIZE) / k);
    },
    fade(faded) {
      group.attr("stroke-opacity", faded ? DOT_FADED_OPACITY : DOT_OPACITY);
    },
    // Ano mais recente dos escolhidos que tenha dados (ou o mais próximo); devolve o ano usado
    showYear(selectedYears) {
      const wanted = d3.max(selectedYears);
      const year = years.includes(wanted) ? wanted : years[d3.minIndex(years, y => Math.abs(y - wanted))];
      dots.attr("d", d => positions.get(d)
          .slice(0, dotsIn(d, year))
          .map(([x, y]) => `M${x.toFixed(2)},${y.toFixed(2)}h0`)
          .join("") || null)
          .attr("stroke", d => colorIn(d, year));
      return year;
    },
  };
}

export function drawOutline(parent, d) {
  parent.append("path")
      .attr("fill", "none")
      .attr("stroke", "#777")
      .attr("vector-effect", "non-scaling-stroke")
      .attr("pointer-events", "none")
      .attr("d", d);
}
