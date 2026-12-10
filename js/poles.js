import {placeLayer} from "./placement.js";
import {formatShort} from "./utils.js";

export const POLE_TYPES = [1, 2, 3]; // n.º de travessas
export const POLE_LABELS = {1: "Baixa Tensão", 2: "Média Tensão", 3: "Alta Tensão"};

// Unidades do desenho → px, na vista em que os postes aparecem (valores com VALUE_SIZE × isto ≈ 10px)
const PX_PER_UNIT = 120 / 70;
// Poste, em unidades do desenho
const STEM_WIDTH = 3;
const BAR_HEIGHT = 3;
const BAR_GAP = 5;
const STEM_BELOW_BARS = 4; // px de poste visível por baixo da última travessa
const BAR_WIDTHS = [10, 8, 8];
const POLE_SPACING = 12; // distância mínima entre postes (> travessa mais larga: nunca se sobrepõem)
const HALO_WIDTH = 2;
const DIMMED_OPACITY = 0.15; // grupos das outras regiões, com uma em foco (sem os valores)
const ICON_HEIGHT = 30;
const VALUE_SIZE = 6;  // tamanho do valor por cima de cada poste (no desenho; ~10px no ecrã)
const VALUE_GAP = 2;   // entre o topo do poste e o valor
const ZERO_SIZE = 4.5; // valor 0: mais pequeno e cinzento, no chão ao lado dos postes (não há poste)
const ZERO_GAP = 3;    // entre a base do último poste e o valor 0 (menos em grupos mais estreitos que NARROW_FIT)
const NARROW_FIT = 0.55;
const CHAR_WIDTH = 0.68; // largura aproximada de um algarismo, em tamanhos de letra
const VALUE_PAD = 2;     // espaço livre entre valores de postes vizinhos
const VALUE_LINE = VALUE_SIZE * 1.3; // subida de um valor que tocaria no do vizinho
const DESCENT = 0.25;     // parte do valor por baixo da linha de base (a vírgula), em tamanhos de letra
const VALUE_CHARS = 4;   // valores com até 3 algarismos ("0,89", "1,23", "12,3", "123")
const valueWidth = text => text.length * CHAR_WIDTH * VALUE_SIZE;
const VALUE_WIDTH = valueWidth("0".repeat(VALUE_CHARS)); // com espaço, cada valor fica por cima do seu poste
const formatValue = formatShort;

// Larguras a experimentar em cada vista, da preferida à última: as travessas e o poste ficam mais estreitos
// por inteiro (sem esticar nem achatar). A altura não muda: é sempre a do valor, com a mesma escala em
// toda a vista. Os valores mantêm o tamanho, para se lerem; só nos grupos que mesmo assim não cabem
// (em regiões minúsculas e encostadas) encolhem, até LABEL_SCALES.at(-1)
const POLE_SCALES = [1, 0.85, 0.7, 0.6, 0.5, 0.4, 0.33, 0.27];
const LABEL_SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6];
const SCALE_OPTIONS = POLE_SCALES.map(poleScale => ({poleScale, labelScale: 1}));
const shrinkLabel = ({poleScale, labelScale}) => {
  const next = LABEL_SCALES[LABEL_SCALES.indexOf(labelScale) + 1];
  return next ? {poleScale, labelScale: next} : null;
};

// Grupos arrumados por `layer` (ex.: concelhos de um distrito) no zoom `viewZoom` em que são vistos.
// Nesse zoom o poste do maior valor mede até `maxHeight` px; com mais ou menos zoom, cresce ou encolhe com o mapa.
// `view(região)` → {view, obstacles}: onde os grupos dessa vista têm de caber (em coordenadas do mapa).
// `value(região, tipo)` é lido de novo em `setValues()` (quando mudam os filtros); NaN = sem dados, sem poste.
// `sameWidth`: todas as vistas com a mesma largura de poste (a da vista mais apertada); são arrumadas juntas.
export function drawPoles(parent, features, {path, value, maxHeight, viewZoom = () => 1, layer = () => 0, view = () => ({}), sameWidth = false}) {
  const baseScale = PX_PER_UNIT;

  const items = features.map(feature => ({
    feature,
    anchor: path.centroid(feature),
    area: new Path2D(path(feature)),
    bounds: path.bounds(feature),
    poles: POLE_TYPES.map(bars => ({bars, value: NaN})),
  }));
  for (const d of items) for (const p of d.poles) p.item = d;
  let measuredTypes = POLE_TYPES; // tipos com que os grupos são medidos ao arrumar
  for (const d of items) d.measure = (fit, option) => layoutGroup(d, fit, option, measuredTypes, 1).extent;
  // Altura dos postes em relação a `maxHeight` (ex.: 0.5 na vista de um concelho); só muda o desenho
  let heightScale = 1;
  // Tamanho dos grupos em relação à vista em que foram arrumados (ex.: na vista de um concelho, com mais
  // zoom, ficam com o tamanho que tinham na do distrito); depois acompanham o zoom do mapa
  let viewScale = () => 1;

  // Só a altura dos postes depende de `maxHeight` (as travessas e os valores mantêm o tamanho)
  const poleHeight = d3.scaleLinear().range([0, maxHeight / PX_PER_UNIT]);
  let shownTypes = POLE_TYPES;
  const layers = [...d3.group(items, d => layer(d.feature)).values()];
  let lastTransform = null;
  // Só as vistas que estão à mostra são arrumadas (as outras, quando aparecerem): até update(), nenhuma
  let isVisible = null;
  const pending = new Set(layers);
  let tightest = null; // com `sameWidth`: a vista que impôs a largura da última vez

  // Arruma os grupos de uma vista com os valores atuais (ver placement.js) e guarda em cada poste
  // a sua posição e escala. Volta a ser feito sempre que os valores ou os tipos mudam.
  // A escala dos postes de cada vista é a que serve com todos os tipos de tensão: escolher menos
  // tipos não a muda (o mesmo valor tem sempre a mesma altura), só arruma os grupos de novo.
  // Fica com a maior largura com que a vista cabe, até `maxWidth`. → essa largura
  function arrange(layerItems, maxWidth = Infinity) {
    const {settings, viewKey, keyOf} = settingsOf(layerItems);
    const {zoom} = settings;
    measuredTypes = POLE_TYPES;
    const options = SCALE_OPTIONS.filter(({poleScale}) => poleScale <= maxWidth);
    placeLayer(layerItems, {...settings, key: `${viewKey}|${options[0].poleScale}|${keyOf(POLE_TYPES)}`, options});
    if (shownTypes.length < POLE_TYPES.length) {
      const {poleScale} = layerItems[0].option;
      measuredTypes = shownTypes;
      placeLayer(layerItems, {
        ...settings,
        key: `${viewKey}|${poleScale}|${keyOf(shownTypes)}`,
        options: [{poleScale, labelScale: 1}],
      });
    }
    for (const d of layerItems) {
      d.zoom = zoom;
      d.mapScale = baseScale / zoom; // unidades do desenho → mapa
      d.extent = layoutGroup(d, d.fit, d.option, shownTypes, 1).extent;
    }
    layOut(layerItems);
    return layerItems[0].option.poleScale;
  }

  function settingsOf(layerItems) {
    const keyOf = types => layerItems.map(d => d.poles.filter(p => isShownIn(p, types))
        .map(p => `${p.bars}:${p.label}:${heightOf(p).toFixed(3)}`).join(";")).join("|");
    const {feature} = layerItems[0];
    const zoom = viewZoom(feature);
    const settings = {zoom, unit: baseScale / zoom, shrinkLabel, ...view(feature)};
    const viewKey = JSON.stringify([zoom, settings.view, settings.obstacles]);
    return {settings, viewKey, keyOf};
  }

  // Posição de cada poste e do seu valor, com a altura atual (`heightScale`)
  function layOut(layerItems) {
    for (const d of layerItems) {
      const {positions} = layoutGroup(d, d.fit, d.option, shownTypes, heightScale);
      for (const p of d.poles) Object.assign(p, d.option, {x: 0, valueY: 0});
      for (const {pole, x, y} of positions) Object.assign(pole, {x, valueY: y});
    }
  }

  const groups = parent.append("g")
      .attr("class", "poles")
      .attr("pointer-events", "none")
    .selectAll("g")
    .data(items)
    .join("g");

  // Crescem e encolhem com o zoom do mapa, sempre na mesma proporção (sem esticar nem achatar):
  // continuam dentro das regiões e sem se tocarem, como na vista em que foram arrumados
  function placeGroups(transform = lastTransform) {
    lastTransform = transform;
    if (!transform) return;
    groups.filter(d => d.base).attr("transform", d =>
      `translate(${transform.apply(d.base)}) scale(${transform.k * d.mapScale * viewScale(d.feature)})`);
  }

  const poles = groups.selectAll("g")
    .data(d => d.poles)
    .join("g");

  poles.append("ellipse")
      .style("fill", "rgba(0, 0, 0, 0.3)");

  setValues();

  return {
    setValues,
    // A vista em que são arrumados mudou (`viewZoom`, `view`): arrumam-se de novo
    invalidate() {
      for (const layerItems of layers) pending.add(layerItems);
      if (isVisible) arrangePending(layers.filter(layerItems => layerItems.some(d => isVisible(d.feature))));
    },
    position: placeGroups,
    // Só os postes dos tipos escolhidos, centrados na região
    showTypes(types, options) {
      shownTypes = POLE_TYPES.filter(type => types.includes(type));
      setValues(options);
    },
    // Caixas (em coordenadas do mapa) dos grupos das regiões escolhidas, até ao cimo do valor mais alto
    bounds(isIncluded) {
      const included = items.filter(d => isIncluded(d.feature));
      arrangePending(layers.filter(layerItems => layerItems.some(d => included.includes(d))));
      return included.map(({base: [x, y], extent: {left, right, top}, mapScale}) =>
        [[x + left * mapScale, y + top * mapScale], [x + right * mapScale, y]]);
    },
    // Estimativa (sem arrumar): grupo no centro da região, com a largura máxima → {base, top (px)}
    estimatePx(feature) {
      const d = items.find(item => item.feature === feature);
      return {base: d.anchor, top: layoutGroup(d, 1, SCALE_OPTIONS[0], POLE_TYPES, 1).extent.top * baseScale};
    },
    // Extensão do grupo da região, em px, como fica com a altura `scale`: {base (no mapa), left, right, top}
    extentPx(feature, scale = heightScale) {
      const d = items.find(item => item.feature === feature);
      arrangePending(layers.filter(layerItems => layerItems.includes(d)));
      const {left, right, top} = layoutGroup(d, d.fit, d.option, shownTypes, scale).extent;
      return {base: d.base, left: left * baseScale, right: right * baseScale, top: top * baseScale};
    },
    update({isVisible: visible, selected = null, heightScale: scale = 1, viewScale: groupScale = () => 1}) {
      isVisible = visible;
      viewScale = groupScale;
      if (scale !== heightScale) {
        heightScale = scale;
        // As vistas já arrumadas são desenhadas de novo com a nova altura
        const arranged = layers.filter(layerItems => !pending.has(layerItems));
        for (const layerItems of arranged) layOut(layerItems);
        const all = new Set(arranged.flat());
        draw(poles.filter(p => all.has(p.item)));
      }
      arrangePending(layers.filter(layerItems => layerItems.some(d => visible(d.feature))));
      const dimmed = d => selected && d.feature !== selected;
      groups
          .attr("display", d => (isVisible(d.feature) ? null : "none"))
          .classed("dimmed", dimmed) // sem os valores (index.css)
          .style("opacity", d => (dimmed(d) ? DIMMED_OPACITY : null));
      placeGroups();
    },
  };

  // Alturas proporcionais ao valor atual (de 0 ao maior valor). `arrange: false`: só quando forem precisos
  // (ex.: a vista em que aparecem vai mudar)
  function setValues({arrange = true} = {}) {
    for (const d of items) for (const p of d.poles) {
      p.value = value(d.feature, p.bars);
      p.label = Number.isFinite(p.value) ? formatValue(p.value) : "";
    }
    poleHeight.domain([0, d3.max(items, d => d3.max(d.poles, p => p.value)) || 1]);
    for (const layerItems of layers) pending.add(layerItems);
    if (arrange && isVisible) arrangePending(layers.filter(layerItems => layerItems.some(d => isVisible(d.feature))));
  }

  // Arruma e desenha as vistas `wanted` que ainda não foram arrumadas com os valores atuais
  function arrangePending(wanted) {
    let todo = wanted.filter(layerItems => pending.has(layerItems));
    if (!todo.length) return;
    if (sameWidth) {
      // Todas as vistas de uma vez, com a largura da mais apertada: começa pela que o foi da última vez
      // (as outras só experimentam larguras até à dela) e, no fim, as mais largas estreitam até essa
      todo = layers;
      const order = [tightest, ...layers.filter(layerItems => layerItems !== tightest)].filter(Boolean);
      let width = Infinity;
      const widths = new Map();
      for (const layerItems of order) {
        widths.set(layerItems, arrange(layerItems, width));
        if (widths.get(layerItems) < width) [width, tightest] = [widths.get(layerItems), layerItems];
      }
      for (const layerItems of order) if (widths.get(layerItems) > width) arrange(layerItems, width);
      pending.clear();
    } else {
      for (const layerItems of todo) {
        arrange(layerItems);
        pending.delete(layerItems);
      }
    }
    // Os de trás (norte) primeiro, para os da frente ficarem por cima
    groups.sort((a, b) => (a.base?.[1] ?? 0) - (b.base?.[1] ?? 0));
    placeGroups();
    const arranged = new Set(todo.flat());
    draw(poles.filter(p => arranged.has(p.item)));
  }

  function draw(poles) {
    poles.selectAll(".glyph").remove();
    // Contorno branco por trás, para se ver tanto no relevo claro como no escuro
    const drawnHeight = value => poleHeight(value) * heightScale;
    drawGlyph(poles, drawnHeight)
        .style("fill", "var(--secondary-color)")
        .style("stroke", "#eaeaeaff")
        .style("stroke-width", HALO_WIDTH)
        .attr("vector-effect", "non-scaling-stroke");
    drawGlyph(poles, drawnHeight)
        .style("fill", p => `var(--type-${p.bars}-color)`);
    drawValue(poles);
    // Valor 0: sem poste (nem sombra), só o valor no chão
    poles.select("ellipse")
        .attr("rx", p => 4 * p.poleScale)
        .attr("ry", p => 1.5 * p.poleScale)
        .attr("display", p => (heightOf(p) > 0 ? null : "none"));
    poles
        .attr("display", p => (isShown(p) ? null : "none"))
        .attr("transform", p => `translate(${p.x}, 0)`);
  }

  function heightOf(p) {
    return Math.max(0, poleHeight(Number.isFinite(p.value) ? p.value : 0));
  }

  function isShown(p) {
    return isShownIn(p, shownTypes);
  }

  function isShownIn(p, types) {
    return types.includes(p.bars) && Number.isFinite(p.value);
  }

  // Postes do grupo, para uma largura (`fit`) e escalas: lado a lado, afastados o suficiente para o valor
  // de cada um caber por cima dele sem tocar no do vizinho; se não houver espaço, o valor sobe por cima
  // do do vizinho. Os de valor 0 (sem poste) ficam no chão, à direita do último poste, com o valor
  // pequeno. O conjunto fica centrado no sítio do grupo.
  // → posições de cada poste e do seu valor e extensão do grupo: largura da base (postes e 0 no chão),
  //   esquerda, direita e cimo (negativo), em unidades do desenho
  //   e as partes (postes e valores: [x0, y0, x1, y1]), para ver se toca noutro grupo
  function layoutGroup(d, fit, {poleScale, labelScale}, types, heightScale) {
    const shown = d.poles.filter(p => isShownIn(p, types));
    const standing = shown.filter(p => p.value !== 0);
    const zeros = shown.filter(p => p.value === 0);
    const barWidth = BAR_WIDTHS[0] * poleScale;
    const minSpacing = POLE_SPACING * poleScale; // > travessa mais larga: nunca se sobrepõem
    const labelWidth = p => valueWidth(p.label) * (p.value === 0 ? ZERO_SIZE / VALUE_SIZE : 1) * labelScale;
    const pad = VALUE_PAD * labelScale;
    // Largura do grupo com fit = 1: cada valor por cima do seu poste
    const fullWidth = (POLE_TYPES.length - 1) * Math.max(minSpacing, VALUE_WIDTH * labelScale + pad) + barWidth;
    const maxSpacing = Math.max(minSpacing, (fit * fullWidth - barWidth) / Math.max(1, standing.length - 1));

    const positions = [];
    let x = 0;
    standing.forEach((p, i) => {
      if (i > 0) x += Math.min(maxSpacing, Math.max(minSpacing, (labelWidth(standing[i - 1]) + labelWidth(p)) / 2 + pad));
      positions.push({pole: p, x});
    });

    // Os 0 no chão, à direita do último poste; o conjunto (postes e 0) fica centrado no sítio do grupo
    const groundLeft = standing.length ? -barWidth / 2 : 0;
    // Em grupos estreitos (regiões pequenas) os 0 ficam mais perto do último poste
    const zeroGap = ZERO_GAP * labelScale * Math.min(1, fit / NARROW_FIT);
    let groundRight = standing.length ? x + barWidth / 2 + zeroGap : 0;
    const zeroAt = [];
    for (const p of zeros) {
      zeroAt.push({pole: p, x: groundRight + labelWidth(p) / 2, y: -0.5, width: labelWidth(p)}); // no chão
      groundRight += labelWidth(p) + pad;
    }
    groundRight = zeros.length ? groundRight - pad : standing.length ? x + barWidth / 2 : 0;
    const shift = (groundLeft + groundRight) / 2;
    for (const position of [...positions, ...zeroAt]) position.x -= shift;

    // Valores: cada um por cima do seu poste, dos postes vizinhos e dos 0 que tenha por baixo;
    // se tocaria no valor do vizinho, sobe por cima dele
    const size = VALUE_SIZE * labelScale;
    const line = VALUE_LINE * labelScale;
    const gap = VALUE_GAP * labelScale;
    const zeroTop = -0.5 - ZERO_SIZE * labelScale - DESCENT * size - pad / 2;
    const placed = [];
    for (const position of positions) {
      const width = labelWidth(position.pole);
      const near = (other, otherWidth) => Math.abs(other.x - position.x) < (width + otherWidth) / 2 + pad / 2;
      let y = d3.min(positions.filter(other => near(other, barWidth)), other => -heightOf(other.pole) * heightScale) - gap;
      if (zeroAt.some(zero => near(zero, zero.width))) y = Math.min(y, zeroTop);
      const hitting = () => placed.filter(other =>
        near(other, other.width) && other.y - line < y && y < other.y + line);
      for (let hits = hitting(); hits.length; hits = hitting()) {
        y = d3.min(hits, other => other.y) - line; // sobe sempre: o ciclo acaba
      }
      placed.push({x: position.x, y, width});
      position.y = y;
    }
    positions.push(...zeroAt);

    const halfWidths = positions.map(({pole: p, x}) =>
      [x - Math.max(labelWidth(p), p.value === 0 ? 0 : barWidth) / 2, x + Math.max(labelWidth(p), p.value === 0 ? 0 : barWidth) / 2]);
    const tops = positions.map(({pole: p, y}) =>
      Math.min(y - (p.value === 0 ? ZERO_SIZE * labelScale : size), -heightOf(p) * heightScale));
    const parts = positions.flatMap(({pole: p, x, y}) => {
      const half = labelWidth(p) / 2;
      if (p.value === 0) return [[x - half, -0.5 - ZERO_SIZE * labelScale, x + half, 0]];
      return [
        [x - barWidth / 2, -heightOf(p) * heightScale, x + barWidth / 2, 0],
        [x - half, y - size, x + half, y + DESCENT * size],
      ];
    });
    return {
      positions,
      extent: {
        parts,
        base: groundRight - groundLeft,
        left: d3.min(halfWidths, ([left]) => left) ?? 0,
        right: d3.max(halfWidths, ([, right]) => right) ?? 0,
        top: d3.min(tops) ?? 0,
      },
    };
  }
}


// Poste de tamanho fixo, para a legenda
export function drawPoleIcon(container, bars) {
  const halfWidth = BAR_WIDTHS[0] / 2 + 1;
  const svg = d3.select(container).append("svg")
      .attr("viewBox", [-halfWidth, -ICON_HEIGHT - 1, 2 * halfWidth, ICON_HEIGHT + 2])
      .attr("aria-hidden", true);

  drawGlyph(svg.append("g").datum({bars, value: 0}), () => ICON_HEIGHT)
      .style("fill", `var(--type-${bars}-color)`);
}

// Valor mesmo por cima do poste, com contorno branco para se ler sobre o mapa e os pontos
function drawValue(poles) {
  poles.append("g")
      .attr("class", "glyph")
    .append("text")
      .attr("class", "pole-value")
      .attr("text-anchor", "middle")
      .attr("y", p => p.valueY)
      .attr("font-size", p => (p.value === 0 ? ZERO_SIZE : VALUE_SIZE) * p.labelScale)
      .attr("font-weight", p => (p.value === 0 ? "normal" : "bold"))
      .attr("fill", p => (p.value === 0 ? "var(--muted-color)" : "var(--text-color)"))
      .attr("stroke", "var(--secondary-color)")
      .attr("stroke-width", p => 1.5 * p.labelScale)
      .attr("stroke-linejoin", "round")
      .attr("paint-order", "stroke")
      .text(p => p.label);
}

// Poste com a altura do valor e a largura da vista (`poleScale`: as travessas e o poste encolhem por
// inteiro, sem esticar nem achatar). Abaixo da altura das travessas, o poste todo encolhe por inteiro,
// para as travessas não ficarem soltas
const minHeightOf = bars => 1 + (bars - 1) * BAR_GAP + BAR_HEIGHT + STEM_BELOW_BARS;

function drawGlyph(poles, poleHeight) {
  const heightOf = p => Math.max(0, poleHeight(Number.isFinite(p.value) ? p.value : 0));
  const glyphScale = p => {
    const width = p.poleScale ?? 1;
    const height = heightOf(p);
    return height > 0 ? width * Math.min(1, height / (width * minHeightOf(p.bars))) : width;
  };
  return poles.append("g")
      .attr("class", "glyph")
      .attr("transform", p => {
        const scale = glyphScale(p);
        return scale < 1 ? `scale(${scale})` : null;
      })
    .selectAll("rect")
    .data(p => {
      const {bars} = p;
      if (!(heightOf(p) > 0)) return []; // valor 0 (ou sem dados): sem poste
      const top = -Math.max(minHeightOf(bars), heightOf(p) / glyphScale(p));
      return [
        {bars, x: -STEM_WIDTH / 2, y: top, width: STEM_WIDTH, height: -top},
        ...d3.range(bars).map(i => ({
          bars,
          x: -BAR_WIDTHS[i] / 2,
          y: top + 1 + i * BAR_GAP,
          width: BAR_WIDTHS[i],
          height: BAR_HEIGHT,
        })),
      ];
    })
    .join("rect")
      .attr("x", r => r.x)
      .attr("y", r => r.y)
      .attr("width", r => r.width)
      .attr("height", r => r.height);
}
