// Coloca cada grupo de postes (assente na base; os postes e os valores são retângulos) de uma camada (ex.: os concelhos de um
// distrito), na vista em que é visto, de modo a que:
//  - a base fique dentro da sua região, longe das fronteiras;
//  - o grupo todo (postes e valores) fique dentro da parte visível do mapa (`view`), fora dos painéis
//    e do título (`obstacles`);
//  - nenhum grupo toque noutro (os da frente a tapar os de trás).
// Sem espaço, o grupo estreita (`fit`: os postes aproximam-se e os valores sobem uns por cima dos
// outros); os grupos que mesmo assim não cabem ficam com os valores mais pequenos (`shrinkLabel`).
// Das escalas de `options` (postes mais estreitos), fica a primeira em que cabem todos sem mais
// valores reduzidos do que com a última.
// Cada item tem `measure(fit, option)` → {base, left, right, top}: largura da base e extensão do grupo
// (em unidades do desenho; `unit` converte-as para o mapa), em relação ao meio da base.

const BORDER_MARGIN = 4; // px
const EDGE_MARGIN = 1;   // px, em regiões estreitas (a base fica mesmo dentro, sem tocar na fronteira)
const PADDING = 2;       // unidades do desenho, entre grupos vizinhos (~3px)
// Até 0.55: os postes aproximam-se (os valores por cima sobem para não se tocarem)
const FIT_SCALES = [1, 0.85, 0.7, 0.55];
// Só para regiões onde nem assim cabem: as bases juntam-se mais, mas ficam dentro da região
const LAST_RESORT_FITS = [0.45, 0.35, 0.25, 0.15];
const MIN_FIT = FIT_SCALES.at(-1);
const ALL_FITS = [...FIT_SCALES, ...LAST_RESORT_FITS];
const NARROW_ROUNDS = 8;
const ITERATIONS = 300;
const ROUND_ITERATIONS = 80; // depois de estreitar (já estão quase no sítio)
const GRID_CELLS = 30;

// Resultados já calculados de cada camada (`key`: os valores atuais; voltar a uns filtros já vistos é imediato)
const layerResults = new WeakMap();

// Acrescenta a cada item `base`, `fit`, `option` e `placed` (false se não houve forma de cumprir tudo).
export function placeLayer(items, settings) {
  if (!layerResults.has(items)) layerResults.set(items, new Map());
  const cache = layerResults.get(items);
  if (!cache.has(settings.key)) {
    arrangeLayer(items, settings);
    cache.set(settings.key, items.map(({base, fit, option, placed}) => ({base, fit, option, placed})));
  }
  cache.get(settings.key).forEach((result, i) => Object.assign(items[i], result));
}

function arrangeLayer(items, {zoom, unit, options, shrinkLabel = null, view = null, obstacles = []}) {
  const boxes = items.map(item => ({item, unit, view, obstacles}));
  const fits = () => boxes.every(box => box.valid) && !hasOverlaps(boxes);

  const setOption = (box, option) => {
    box.option = option;
    box.measures = new Map();
    findStart(box, zoom);
  };
  // Ao procurar a escala, sem `untangle` (demorado): só no arranjo final
  let quick = false;
  const settle = () => {
    spreadOut(boxes);
    // Os que ainda se tocam estreitam (os valores sobem uns por cima dos outros) e afastam-se outra vez
    for (let round = 0; round < NARROW_ROUNDS && hasOverlaps(boxes); round++) {
      for (const box of overlapping(boxes)) {
        const next = ALL_FITS.find(fit => fit < box.fit - 1e-9);
        if (next) narrow(box, next);
      }
      spreadOut(boxes, ROUND_ITERATIONS);
    }
    // Os que ainda se tocam procuram um sítio livre na sua região (do mais perto ao mais longe do centro)
    for (const box of [...boxes.filter(box => !box.valid), ...overlapping(boxes)]) relocate(box, boxes);
    if (!quick) untangle(boxes);
    return fits();
  };
  // Com a escala `option` e, nos grupos que mesmo assim não cabem, os valores um pouco mais pequenos
  // (`shrinkLabel(option)` → a escala seguinte, ou null), até caberem
  // (desiste assim que passa de `maxReduced` grupos com os valores reduzidos)
  const tryOption = (option, maxReduced = Infinity) => {
    for (const box of boxes) setOption(box, option);
    let ok = settle();
    const reducedCount = () => boxes.filter(box => box.option !== option).length;
    while (shrinkLabel && !ok) {
      const stuck = [...new Set([...boxes.filter(box => !box.valid), ...overlapping(boxes)])];
      const next = stuck.map(box => [box, shrinkLabel(box.option)]).filter(([, smaller]) => smaller);
      if (!next.length) break;
      for (const [box, smaller] of next) setOption(box, smaller);
      if (reducedCount() > maxReduced) return {ok: false, reduced: reducedCount()};
      ok = settle();
    }
    return {ok, reduced: reducedCount()};
  };
  // Da preferida à última (quanto mais à frente, mais fácil caberem): a primeira em que cabem todos sem
  // mais grupos com os valores reduzidos do que com a última. Se o aperto é dos valores (regiões
  // minúsculas), encolher os postes não ajuda: ficam do tamanho que cabe.
  // (a preferida, se couber sem reduzir nenhum valor, nem precisa de ser comparada com a última)
  quick = options.length > 1;
  if (tryOption(options[0], 0).ok) return finish();
  if (options.length === 1) {
    tryOption(options[0]);
    return finish();
  }
  const last = tryOption(options.at(-1));
  const good = option => {
    const {ok, reduced} = tryOption(option, last.reduced);
    return (ok || !last.ok) && reduced <= last.reduced;
  };
  let found = options.length - 1;
  if (good(options[0])) {
    found = 0;
  } else if (options.length > 2) {
    let [lo, hi] = [1, options.length - 1]; // options[lo - 1] não serve; options[hi] serve
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (good(options[mid])) hi = mid;
      else lo = mid + 1;
    }
    found = lo;
  }
  quick = false;
  tryOption(options[found]); // deixa as caixas na escala escolhida
  return finish();

  function finish() {
    const placed = fits();
    for (const {item, base, fit, option} of boxes) Object.assign(item, {base, fit, option, placed});
  }
}

// O ponto de partida só depende do tamanho do grupo: guardado por região, escala e vista
function findStart(box, zoom) {
  const starts = box.item.starts ??= new Map();
  const key = `${zoom}|${box.unit}|${JSON.stringify(box.option)}|${JSON.stringify(box.item.measure(1, box.option))}|${JSON.stringify(box.view)}`;
  if (!starts.has(key)) {
    findNewStart(box, zoom);
    starts.set(key, {base: box.base, fit: box.fit, valid: box.valid, margin: box.margin});
  }
  const {base, fit, valid, margin} = starts.get(key);
  box.fits = regionMask(box.item, zoom, margin);
  setFit(box, fit);
  Object.assign(box, {base: [...base], home: [...base], valid, margin});
}

function findNewStart(box, zoom) {
  const fits = ALL_FITS;
  // Longe das fronteiras; numa região estreita, a base pode ir quase até à fronteira
  for (const margin of [BORDER_MARGIN, EDGE_MARGIN]) {
    box.fits = regionMask(box.item, zoom, margin);
    box.margin = margin;
    for (const fit of fits) {
      setFit(box, fit);
      box.base = nearestValidPoint(box);
      if (box.base) {
        box.valid = true;
        return;
      }
    }
  }
  // Não cabe: fica no centro da região, e esta escala não serve (tenta-se uma mais pequena)
  box.base = [...box.item.anchor];
  box.valid = false;
}

function setFit(box, fit) {
  box.fit = fit;
  if (!box.measures.has(fit)) box.measures.set(fit, box.item.measure(fit, box.option));
  const {base, left, right, top, parts} = box.measures.get(fit);
  const {unit} = box;
  const pad = PADDING / 2;
  box.parts = parts?.map(([x0, y0, x1, y1]) => [(x0 - pad) * unit, (y0 - pad) * unit, (x1 + pad) * unit, (y1 + pad) * unit]);
  box.width = base * unit;
  box.left = (left - PADDING / 2) * unit;
  box.right = (right + PADDING / 2) * unit;
  box.height = (-top + PADDING) * unit;
}

function nearestValidPoint(box) {
  const {anchor} = box.item;
  if (baseFits(box, anchor)) return [...anchor];

  return candidatesOf(box.item).find(point => baseFits(box, point)) ?? null;
}

// Pontos de uma grelha na região, do mais perto ao mais longe do centro (calculados uma vez por região)
function candidatesOf(item) {
  if (!item.candidates) {
    const {anchor, bounds: [[x0, y0], [x1, y1]]} = item;
    item.candidates = d3.cross(d3.range(GRID_CELLS + 1), d3.range(GRID_CELLS + 1),
        (i, j) => [x0 + (x1 - x0) * i / GRID_CELLS, y0 + (y1 - y0) * j / GRID_CELLS]);
    item.candidates.sort((a, b) => distance(a, anchor) - distance(b, anchor));
  }
  return item.candidates;
}

// Toda a base dentro da região (vários pontos, para não passar por cima de reentrâncias da fronteira)
// e o grupo todo dentro da vista, fora dos obstáculos
const BASE_POINTS = [-0.5, -0.375, -0.25, -0.125, 0, 0.125, 0.25, 0.375, 0.5];
function baseFits(box, [x, y]) {
  return BASE_POINTS.every(t => box.fits(x + t * box.width, y)) && isVisible(box, [x, y]);
}

function isVisible(box, [x, y]) {
  const [x0, y0, x1, y1] = [x + box.left, y - box.height, x + box.right, y];
  if (box.view) {
    const [[vx0, vy0], [vx1, vy1]] = box.view;
    if (x0 < vx0 || y0 < vy0 || x1 > vx1 || y1 > vy1) return false;
  }
  return box.obstacles.every(([[ox0, oy0], [ox1, oy1]]) => x1 <= ox0 || x0 >= ox1 || y1 <= oy0 || y0 >= oy1);
}

const distance = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);

const CHECK_EVERY = 10; // passos entre verificações: pára assim que não há sobreposições
function spreadOut(boxes, iterations = ITERATIONS) {
  if (!hasOverlaps(boxes)) return; // já ficam todos no ponto de partida
  for (let step = 0; step < iterations; step++) {
    if (step % CHECK_EVERY === 0 && step > 0 && !hasOverlaps(boxes)) return;
    // Volta ao ponto de partida cada vez menos; nos últimos 30% só afasta
    const pull = 0.05 * Math.max(0, 1 - step / (iterations * 0.7));
    for (const box of boxes) {
      tryMove(box, 0, (box.home[0] - box.base[0]) * pull);
      tryMove(box, 1, (box.home[1] - box.base[1]) * pull);
    }

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        separate(boxes[i], boxes[j]);
      }
    }
  }
}

// Pelo lado em que se sobrepõem menos; se a região não deixar, pelo outro; senão, estreita-os
function separate(a, b) {
  const [overlapX, overlapY] = overlapOf(a, b);
  if (overlapX <= 0 || overlapY <= 0) return;

  const axes = overlapX < overlapY ? [[0, overlapX], [1, overlapY]] : [[1, overlapY], [0, overlapX]];
  if (axes.some(([axis, amount]) => pushApart(a, b, axis, amount))) return;

  for (const box of [a, b]) narrow(box, Math.max(MIN_FIT, box.fit * 0.95));
}

// Mais estreito só se continuar dentro da região e da vista
function narrow(box, fit) {
  if (fit >= box.fit) return;
  const previous = box.fit;
  setFit(box, fit);
  if (!baseFits(box, box.base)) setFit(box, previous);
}

// Se um não se puder mexer, o outro faz o caminho todo
function pushApart(a, b, axis, amount) {
  const step = (b.base[axis] < a.base[axis] ? -1 : 1) * amount / 2;
  const movedA = tryMove(a, axis, -step);
  const movedB = tryMove(b, axis, step);
  if (movedA && !movedB) tryMove(a, axis, -step);
  if (movedB && !movedA) tryMove(b, axis, step);
  return movedA || movedB;
}

function tryMove(box, axis, delta) {
  if (!box.valid || !delta) return false;
  const next = [...box.base];
  next[axis] += delta;
  if (!baseFits(box, next)) return false;
  box.base = next;
  return true;
}

// Quanto se sobrepõem (em x e em y): as caixas inteiras ou, se os grupos indicam as suas partes (postes e
// valores), as duas partes que mais se sobrepõem (um poste alto pode passar entre os de outro grupo)
function overlapOf(a, b) {
  const whole = [
    Math.min(a.base[0] + a.right, b.base[0] + b.right) - Math.max(a.base[0] + a.left, b.base[0] + b.left),
    Math.min(a.base[1], b.base[1]) - Math.max(a.base[1] - a.height, b.base[1] - b.height),
  ];
  if (whole[0] <= 0 || whole[1] <= 0 || !a.parts || !b.parts) return whole;
  const [ax, ay] = a.base;
  const [bx, by] = b.base;
  let worst = [0, 0];
  let worstArea = 0;
  for (const [ax0, ay0, ax1, ay1] of a.parts) {
    for (const [bx0, by0, bx1, by1] of b.parts) {
      const x = Math.min(ax + ax1, bx + bx1) - Math.max(ax + ax0, bx + bx0);
      if (x <= 0) continue;
      const y = Math.min(ay + ay1, by + by1) - Math.max(ay + ay0, by + by0);
      if (y > 0 && x * y > worstArea) {
        worst = [x, y];
        worstArea = x * y;
      }
    }
  }
  return worst;
}

// Primeiro ponto da grelha da região (o mais perto do centro) onde o grupo cabe sem tocar em nenhum
// outro, com a largura atual ou mais estreito; se não houver, fica onde está
function relocate(box, boxes) {
  const others = boxes.filter(other => other !== box);
  const start = {base: box.base, fit: box.fit};
  for (const fit of [box.fit, ...ALL_FITS.filter(fit => fit < box.fit)]) {
    setFit(box, fit);
    const point = candidatesOf(box.item).find(candidate => {
      if (!baseFits(box, candidate)) return false;
      box.base = candidate;
      return others.every(other => {
        const [x, y] = overlapOf(box, other);
        return x <= 1e-9 || y <= 1e-9;
      });
    });
    if (point) {
      box.base = [...point];
      box.valid = true;
      return;
    }
  }
  setFit(box, start.fit);
  box.base = start.base;
}

// Grupos que ainda se tocam (vários encostados, sem nenhum sítio livre só para um): cada um, à vez, vai
// para o sítio da sua região (e a largura) onde menos toca nos outros, até nenhum se tocar
const UNTANGLE_PASSES = 6;
function untangle(boxes) {
  for (let pass = 0; pass < UNTANGLE_PASSES && hasOverlaps(boxes); pass++) {
    let improved = false;
    for (const box of overlapping(boxes)) {
      if (!box.valid) continue;
      const others = boxes.filter(other => other !== box);
      let best = {cost: overlapCost(box, others), base: box.base, fit: box.fit};
      for (const fit of ALL_FITS) {
        setFit(box, fit);
        for (const candidate of candidatesOf(box.item)) {
          if (!baseFits(box, candidate)) continue;
          box.base = candidate;
          const cost = overlapCost(box, others, best.cost);
          if (cost < best.cost - 1e-9) best = {cost, base: candidate, fit};
          if (best.cost <= 1e-9) break;
        }
        if (best.cost <= 1e-9) break;
      }
      if (best.base !== box.base || best.fit !== box.fit) improved = true;
      setFit(box, best.fit);
      box.base = [...best.base];
    }
    if (!improved) break;
  }
}

// Soma das áreas em que `box` toca nos outros (pára ao passar de `limit`)
function overlapCost(box, others, limit = Infinity) {
  let cost = 0;
  for (const other of others) {
    const [x, y] = overlapOf(box, other);
    if (x > 1e-9 && y > 1e-9) cost += x * y + 1e-6;
    if (cost >= limit) break;
  }
  return cost;
}

function overlapping(boxes) {
  return boxes.filter((a, i) => boxes.some((b, j) => {
    if (i === j) return false;
    const [x, y] = overlapOf(a, b);
    return x > 1e-9 && y > 1e-9;
  }));
}

function hasOverlaps(boxes) {
  const EPSILON = 1e-9;
  return boxes.some((a, i) => boxes.slice(i + 1).some(b => {
    const [x, y] = overlapOf(a, b);
    return x > EPSILON && y > EPSILON;
  }));
}

// Região desenhada num canvas, sem uma faixa de `margin` px junto à fronteira: consultar
// píxeis é muito mais rápido do que testar o caminho a cada movimento.
const maskContext = document.createElement("canvas").getContext("2d", {willReadFrequently: true});

// Guardada em cada item (é usada de cada vez que os grupos são arrumados)
// (com MASK_DETAIL píxeis por px: a base fica mesmo dentro, mesmo vista com mais zoom)
const MASK_DETAIL = 3;
function regionMask(item, zoom, margin) {
  item.masks ??= new Map();
  const key = `${zoom}|${margin}`;
  if (!item.masks.has(key)) item.masks.set(key, drawMask(item, zoom * MASK_DETAIL, margin * MASK_DETAIL));
  return item.masks.get(key);
}

function drawMask({area, bounds: [[x0, y0], [x1, y1]]}, zoom, margin) {
  const width = Math.ceil((x1 - x0) * zoom) + 1;
  const height = Math.ceil((y1 - y0) * zoom) + 1;
  maskContext.canvas.width = width; // também limpa o canvas
  maskContext.canvas.height = height;
  maskContext.setTransform(zoom, 0, 0, zoom, -x0 * zoom, -y0 * zoom);
  maskContext.fill(area);
  if (margin > 0) {
    maskContext.globalCompositeOperation = "destination-out";
    maskContext.lineWidth = 2 * margin / zoom;
    maskContext.stroke(area);
  }
  maskContext.globalCompositeOperation = "source-over";
  const alpha = maskContext.getImageData(0, 0, width, height).data;

  return (x, y) => {
    const i = Math.floor((x - x0) * zoom);
    const j = Math.floor((y - y0) * zoom);
    return i >= 0 && j >= 0 && i < width && j < height && alpha[(j * width + i) * 4 + 3] > 127;
  };
}
