import {drawDensity, drawOutline} from "./density.js";
import {tiltedProjection} from "./perspective.js";
import {drawPoles} from "./poles.js";
import {readStyle} from "./utils.js";
import {durationColor} from "./duration.js";

const MAX_ZOOM = 60;
const ZOOM_DURATION = 750; // ms
const ZOOM_FILL = 0.9;     // fração da janela ocupada pela região após o zoom
const CONCELHO_ZOOM = 2.5; // zoom máximo de um concelho, em relação ao do seu distrito
const HOME_TRIES = 5;      // tentativas de enquadrar o país com os postes dos distritos (homeTransform)
const MAP_SCALE = 1.1;     // mapa 10% maior do que a área livre entre o título e a linha do tempo
// px: poste do maior valor em cada vista (a mesma escala em todos os distritos). Na vista de um concelho,
// os postes do distrito crescem com o zoom, que é o mesmo (em relação ao do distrito) em todos os concelhos
const COUNTRY_POLE_HEIGHT = 120;
const DISTRICT_POLE_HEIGHT = 60;
const LAND_COLOR = "#DCDADB";
const SELECTED_STROKE = 3;
const FILL_OPACITY = 1;    // opaco: os pontos da densidade ficam por cima
// Pontos da densidade: crescem com o zoom do mapa, mas menos do que ele
// (DOT_GROW: 1 = como o mapa, 0 = sempre do mesmo tamanho)
const DOT_GROW = 0.5;
// Mapa das causas: cor da causa mais frequente, mais clara com menos ocorrências
const CAUSE_LIGHT = "#f4f1ee";   // onde começa a escala de cada causa
const CAUSE_MIN = 0.2;           // fração da cor da causa com a menor contagem (> 0)
const NO_CAUSE_COLOR = "#f4f1ee"; // sem nenhuma das causas escolhidas

// `value(região, tipo)`: altura do poste; `colorValue(região)`: valor da cor; `durationType`: escala de cor.
// Leem os filtros atuais: depois de os mudar, chamar `refresh()`. NaN = sem dados.
// `onSelect(região | null)`: distrito ou concelho escolhido.
// `obstacles`: retângulos da janela (painéis, linha do tempo) onde os postes não podem ficar; nem nas
// linhas do título (`countryTitle` na vista do país, `regionTitle` com o nome mais comprido de uma região).
// `causeFill(região)`: null sem causas escolhidas (cores da duração); senão {color, count} da causa
// escolhida mais frequente na região: mapa coroplético na cor dessa causa.
export function drawMap({concelhos, districts, country, density}, {top, bottom, sideWidth, obstacles = [], countryTitle = [], regionTitle = [], place, value, colorValue, causeFill = () => null, durationType, poleTypes, years, showDensity: densityShown, onFocus, onSelect}) {
  // Janela inteira, para o zoom não ser cortado nas laterais
  const width = window.innerWidth;
  const height = window.innerHeight;
  const style = readStyle();

  let selectedDistrict = null;
  let selectedConcelho = null;
  let hovered = null;
  let color = durationColor(durationType);

  const svg = d3.create("svg")
      .attr("viewBox", [0, 0, width, height])
      .on("click", goBack);

  // Mapa um pouco maior do que a área livre (MAP_SCALE), para haver mais espaço para os postes:
  // cresce para os lados e para cima, sem descer para trás da linha do tempo
  const grow = (value, from) => from + (value - from) * MAP_SCALE;
  const {project, path} = tiltedProjection(country, [
    [grow(style.margin, width / 2), grow(top, bottom)],
    [grow(width - style.margin, width / 2), bottom],
  ]);

  // Como em observablehq.com/@d3/zoom-to-bounding-box: arrastar e roda livres; clique enquadra a região
  const countryBounds = path.bounds(country);
  const countryArea = new Path2D(path(country));
  // Área do mapa (entre o título e a linha do tempo) e o seu centro
  const viewport = [[style.margin, top], [width - style.margin, bottom]];
  const center = [width / 2, (top + bottom) / 2];
  // Onde a região escolhida é enquadrada: toda a área livre à esquerda dos painéis (quanto maior,
  // mais legíveis os postes); em janelas estreitas não há espaço para isso: usa-se a área toda
  const freeRight = width - sideWidth + style.margin; // esquerda dos painéis, com a margem
  const fitArea = freeRight - style.margin > width / 3 ? [[style.margin, top], [freeRight, bottom]] : viewport;
  const zoom = d3.zoom()
      .extent(viewport)
      .scaleExtent([1, MAX_ZOOM])
      // O país nunca deixa espaço vazio: se não cabe na área, a preenche; se cabe, fica centrado
      .translateExtent(countryBounds)
      .on("zoom", ({transform}) => {
        g.attr("transform", transform);
        positionPoles(transform);
        sizeDots(transform.k);
      });

  const g = svg.append("g");

  // Fundo do território (regiões sem dados ficam desta cor)
  g.append("path")
      .attr("d", path(country))
      .style("fill", LAND_COLOR);

  const districtPaths = drawRegions(g, districts, {
    path,
    strokeWidth: 1.5,
    onClick: selectDistrict,
    onHover: hover,
  });

  const concelhoPaths = drawRegions(g, concelhos, {
    path,
    strokeWidth: 0.7,
    onClick: selectConcelho,
    onHover: hover,
  });

  drawOutline(g, path(country));

  // Densidade populacional em pontos, por cima das cores e por baixo dos postes
  const densityLayer = drawDensity(g, {concelhos, path, density});

  // Contorno amarelo do distrito escolhido: por cima dos concelhos, cujas linhas o tapariam
  const districtHighlight = g.append("path")
      .attr("fill", "none")
      .attr("stroke", "var(--outline-color)")
      .attr("stroke-width", SELECTED_STROKE)
      .attr("stroke-linejoin", "round")
      .attr("vector-effect", "non-scaling-stroke")
      .attr("pointer-events", "none");

  // Vista do país: o mapa inteiro na janela
  let polesReady = false;
  let home = homeTransform();

  // Cada camada de postes é arrumada na vista em que aparece (país ou distrito), com o mesmo zoom,
  // para caber inteira na janela, fora dos painéis e do título
  const districtPoles = drawPoles(svg, districts, {
    path,
    maxHeight: COUNTRY_POLE_HEIGHT,
    value,
    viewZoom: () => home.k,
    view: () => visibleArea(home, countryTitle),
  });

  const districtByName = new Map(districts.map(d => [d.properties.name, d]));
  const districtOf = d => districtByName.get(d.properties.district);
  const concelhoPoles = drawPoles(svg, concelhos, {
    path,
    maxHeight: DISTRICT_POLE_HEIGHT,
    value,
    layer: d => d.properties.district,
    sameWidth: true, // a mesma largura de poste em todos os distritos (e, por isso, em todos os concelhos)
    viewZoom: d => districtTransform(districtOf(d)).k,
    view: d => visibleArea(districtTransform(districtOf(d)), regionTitle),
  });
  polesReady = true;

  showPoleTypes(poleTypes);
  fitHome();
  positionPoles(home);
  densityLayer.showYear(years);
  showDensity(densityShown);

  svg.call(zoom);
  svg.call(zoom.transform, home);
  update();

  return {node: svg.node(), showPoleTypes, showDensity, showDensityYear: densityLayer.showYear, refresh};

  // `point`: onde se clicou, para a animação partir daí
  function selectDistrict(district, point) {
    selectedDistrict = district;
    selectedConcelho = null;
    update();
    zoomTo(regionTransform(district), point);
  }

  function selectConcelho(concelho, point) {
    selectedConcelho = concelho;
    update();
    zoomTo(regionTransform(concelho), point);
  }

  // Clique fora: concelho → distrito → país
  function goBack(event) {
    const point = d3.pointer(event, svg.node());
    if (selectedConcelho) {
      selectDistrict(selectedDistrict, point);
      return;
    }
    selectedDistrict = null;
    update();
    zoomTo(home, d3.zoomTransform(svg.node()).invert(center));
  }

  function update() {
    const districtName = selectedDistrict?.properties.name;

    concelhoPaths.attr("display", d => d.properties.district === districtName ? null : "none");
    // Só a escolha atual fica com contorno: o distrito, até se escolher um concelho dele
    districtHighlight
        .attr("display", selectedDistrict && !selectedConcelho ? null : "none")
        .attr("d", selectedDistrict ? path(selectedDistrict) : null);
    colorRegions();

    // Concelho escolhido: contorno amarelo, por cima dos vizinhos
    concelhoPaths
        .style("stroke", d => (d === selectedConcelho ? "var(--outline-color)" : null))
        .style("stroke-width", d => (d === selectedConcelho ? SELECTED_STROKE : null))
      .filter(d => d === selectedConcelho)
        .raise();

    districtPoles.update({isVisible: () => !districtName});
    concelhoPoles.update({
      isVisible: d => d.properties.district === districtName,
      selected: selectedConcelho,
    });

    place.textContent = selectedConcelho?.properties.name ?? districtName ?? "Portugal";
    onSelect(selectedConcelho ?? selectedDistrict);
    hovered = null;
    showFocus();
  }

  // Popup: região debaixo do rato ou, se nenhuma, a selecionada
  function hover(feature) {
    hovered = feature;
    showFocus();
  }

  function showFocus() {
    onFocus(hovered ?? selectedConcelho ?? selectedDistrict);
  }

  // Cor: distritos na vista do país, concelhos dentro de um distrito.
  // Cada nível tem a sua escala, de 0 ao maior valor desse nível.
  // Com causas escolhidas: a cor da causa mais frequente, mais escura com mais ocorrências.
  function colorRegions() {
    const fill = regions => {
      const causes = new Map(regions.data().map(d => [d, causeFill(d)]));
      if ([...causes.values()].some(Boolean)) {
        const max = d3.max(causes.values(), c => c.count) || 1;
        return d => causeShade(causes.get(d), max);
      }
      const values = new Map(regions.data().map(d => [d, colorValue(d)]));
      color.domain([0, d3.max(values.values()) || 1]);
      const scale = color.copy();
      return d => (Number.isFinite(values.get(d)) ? scale(values.get(d)) : null);
    };
    // Com as cores das causas, os pontos da densidade ficam mais transparentes
    densityLayer.fade(districtPaths.data().some(d => causeFill(d)));
    const districtFill = fill(districtPaths);
    const concelhoFill = fill(concelhoPaths);
    districtPaths.transition().style("fill", d => (selectedDistrict ? null : districtFill(d)));
    concelhoPaths.transition().style("fill", concelhoFill);
  }

  // Depois de mudarem os filtros (anos, tipos de tensão, duração)
  function refresh(type = durationType) {
    durationType = type;
    color = durationColor(type);
    colorRegions();
    districtPoles.setValues({arrange: false}); // arrumados uma só vez, na vista do país nova (fitHome)
    concelhoPoles.setValues();
    fitHome();
  }

  // Com outros valores ou tipos de poste, a vista do país volta a ser calculada (e aplicada, se for a atual)
  function fitHome() {
    const wasHome = d3.zoomTransform(svg.node()) === home || (!selectedDistrict && !selectedConcelho);
    home = homeTransform();
    sizeDots(); // o tamanho dos pontos parte da vista do país
    zoom.scaleExtent([home.k, MAX_ZOOM]);
    if (wasHome && svg.node().__zoom) zoomTo(home);
    else zoom.translateExtent(extentFor(home));
  }

  // Pontos da densidade: DOT_SIZE px na vista do país, a crescer com o zoom
  // na proporção (zoom ÷ zoom do país) ^ DOT_GROW
  function sizeDots(k = d3.zoomTransform(svg.node()).k) {
    densityLayer.resize((k / home.k) ** DOT_GROW, k);
  }

  function showPoleTypes(types) {
    districtPoles.showTypes(types, {arrange: !home}); // com a vista do país já feita, só em fitHome
    concelhoPoles.showTypes(types);
    if (home) fitHome();
  }

  function showDensity(shown) {
    densityLayer.group.attr("display", shown ? null : "none");
  }

  function positionPoles(transform) {
    districtPoles.position(transform);
    concelhoPoles.position(transform);
  }

  // Distrito: inteiro e centrado em fitArea (os postes dos seus concelhos foram arrumados para caberem
  // nesta vista). Concelho: ele e os seus postes centrados em fitArea, com o zoom do distrito vezes
  // concelhoRatio(), o mesmo em todos os concelhos (os postes crescem com o zoom, como numa lupa: assim
  // têm todos a mesma escala)
  function regionTransform(feature) {
    if (!feature.properties.district) return districtTransform(feature);
    const k = districtTransform(districtOf(feature)).k * concelhoRatio();
    return fitTransform(concelhoBox(feature), k);
  }

  // O maior aumento (até CONCELHO_ZOOM) em que qualquer concelho cabe inteiro, com os seus postes
  function concelhoRatio() {
    let ratio = CONCELHO_ZOOM;
    for (const district of districts) {
      const kd = districtTransform(district).k;
      const siblings = concelhos.filter(c => c.properties.district === district.properties.name);
      const poleBoxes = concelhoPoles.bounds(c => c.properties.district === district.properties.name);
      siblings.forEach((c, i) => {
        ratio = Math.min(ratio, fitScale(unionOf([path.bounds(c), poleBoxes[i]])) / kd);
      });
    }
    return Math.max(1, ratio);
  }

  // O concelho e os seus postes (em coordenadas do mapa)
  function concelhoBox(concelho) {
    return unionOf([path.bounds(concelho), ...concelhoPoles.bounds(d => d === concelho)]);
  }

  function districtTransform(feature) {
    return fitTransform(path.bounds(feature));
  }

  // Zoom com que a caixa `[[x0, y0], [x1, y1]]` (no mapa) ocupa ZOOM_FILL de fitArea
  function fitScale([[x0, y0], [x1, y1]]) {
    const [[ax0, ay0], [ax1, ay1]] = fitArea;
    return Math.min(MAX_ZOOM, ZOOM_FILL / Math.max((x1 - x0) / (ax1 - ax0), (y1 - y0) / (ay1 - ay0)));
  }

  function fitTransform(box, maxZoom = MAX_ZOOM) {
    const [[ax0, ay0], [ax1, ay1]] = fitArea;
    const [[x0, y0], [x1, y1]] = box;
    const k = Math.min(maxZoom, fitScale(box));
    return d3.zoomIdentity
        .translate((ax0 + ax1) / 2, (ay0 + ay1) / 2)
        .scale(k)
        .translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
  }

  // Onde os postes podem ficar na vista `transform`, em coordenadas do mapa: dentro da janela
  // (com a margem) e fora dos painéis, do título e da linha do tempo
  function visibleArea(transform, title) {
    const toMap = ([[x0, y0], [x1, y1]]) => [transform.invert([x0, y0]), transform.invert([x1, y1])];
    return {
      view: toMap([[style.margin, style.margin], [width - style.margin, height - style.margin]]),
      obstacles: [...obstacles, ...title].map(toMap),
    };
  }

  function zoomTo(transform, point) {
    zoom.translateExtent(extentFor(transform));
    svg.transition().duration(ZOOM_DURATION).call(zoom.transform, transform, point);
  }

  // Arrastar fica limitado ao país e ao que a vista de destino mostra, para não saltar ao arrastar
  function extentFor(transform) {
    const [[vx0, vy0], [vx1, vy1]] = viewport;
    return unionOf([countryBounds, [transform.invert([vx0, vy0]), transform.invert([vx1, vy1])]]);
  }

  // Sem zoom (k = 1), se o país sair pela janela, o mapa encolhe o necessário e fica assente no fundo
  // da área do mapa, centrado na horizontal (os postes são arrumados para caberem nesta vista).
  // Pode subir até ao cimo da janela, ao lado do título; se ficar por baixo das letras, só até ao título
  // O país inteiro, assente na linha do tempo, com espaço por cima para os postes dos distritos (que
  // têm sempre COUNTRY_POLE_HEIGHT px, seja qual for este zoom): se algum sairia da janela, o mapa
  // encolhe até caberem (os postes são arrumados de novo em cada tentativa)
  function homeTransform() {
    const ay0 = countryTitle.some(line => coversCountry(fitBottom(style.margin), line)) ? top : style.margin;
    let transform = fitBottom(ay0);
    if (!polesReady) return transform;
    const [, [, y1]] = countryBounds;
    const ay1 = viewport[1][1];
    // Primeiro com uma estimativa (os grupos no centro das regiões: arrumá-los é demorado), depois com
    // os grupos arrumados, até caberem
    for (let i = 0; i <= HOME_TRIES; i++) {
      const estimate = i === 0;
      if (!estimate) {
        home = transform;
        districtPoles.invalidate();
      }
      let k = transform.k;
      for (const district of districts) {
        const {base, top: groupTop} = estimate ? districtPoles.estimatePx(district) : districtPoles.extentPx(district);
        if (!base) continue;
        // assente em baixo: a base fica em ay1 - (y1 - y) × k e o cimo do grupo groupTop px acima
        if (transform.apply(base)[1] + groupTop < style.margin) {
          k = Math.min(k, (ay1 - style.margin + groupTop) / (y1 - base[1]));
        }
      }
      if (k >= transform.k - 1e-9) {
        if (estimate) continue;
        return transform;
      }
      transform = fitBottom(ay0, k * 0.98);
    }
    home = transform;
    districtPoles.invalidate();
    return transform;
  }

  function fitBottom(ay0, maxZoom = 1) {
    const [[x0, y0], [x1, y1]] = countryBounds;
    const [[ax0], [ax1, ay1]] = viewport;
    const k = Math.min(maxZoom, (ax1 - ax0) / (x1 - x0), (ay1 - ay0) / (y1 - y0));
    if (k === 1 && x0 >= ax0 && x1 <= ax1 && y0 >= ay0 && y1 <= ay1) return d3.zoomIdentity;
    return d3.zoomIdentity
        .translate((ax0 + ax1) / 2, ay1)
        .scale(k)
        .translate(-(x0 + x1) / 2, -y1);
  }

  // Algum ponto do país (numa grelha) por baixo do retângulo da janela `[[x0, y0], [x1, y1]]`?
  function coversCountry(transform, [[x0, y0], [x1, y1]]) {
    const STEPS = 16;
    return d3.cross(d3.range(STEPS + 1), d3.range(STEPS + 1)).some(([i, j]) => {
      const [x, y] = transform.invert([x0 + (x1 - x0) * i / STEPS, y0 + (y1 - y0) * j / STEPS]);
      return hitContext.isPointInPath(countryArea, x, y);
    });
  }
}

const hitContext = document.createElement("canvas").getContext("2d");

function drawRegions(parent, features, {path, strokeWidth, onClick, onHover}) {
  const regions = parent.append("g")
      .attr("fill", "transparent")
      .attr("fill-opacity", FILL_OPACITY)
      .attr("stroke", "var(--secondary-color)")
      .attr("stroke-width", strokeWidth)
      .attr("stroke-linejoin", "round")
      .attr("cursor", "pointer")
    .selectAll("path")
    .data(features)
    .join("path")
      .attr("vector-effect", "non-scaling-stroke")
      .attr("d", path)
      .on("click", (event, d) => {
        event.stopPropagation(); // senão o SVG faria "voltar atrás"
        onClick(d, d3.pointer(event, parent.node().ownerSVGElement));
      })
      .on("mouseenter", (event, d) => onHover(d))
      .on("mouseleave", () => onHover(null));

  return regions;
}



// Cor da causa, de CAUSE_LIGHT (poucas ocorrências) à cor cheia (`max`), em raiz quadrada
// para as contagens pequenas não ficarem todas iguais
function causeShade({color, count}, max) {
  if (!(count > 0)) return NO_CAUSE_COLOR;
  return d3.interpolateRgb(CAUSE_LIGHT, color)(CAUSE_MIN + (1 - CAUSE_MIN) * Math.sqrt(count / max));
}

function unionOf(boxes) {
  return [
    [d3.min(boxes, b => b[0][0]), d3.min(boxes, b => b[0][1])],
    [d3.max(boxes, b => b[1][0]), d3.max(boxes, b => b[1][1])],
  ];
}
