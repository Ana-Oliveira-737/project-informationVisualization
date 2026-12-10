import {drawRows} from "./info.js";

// Dica ao passar o rato, com o mesmo aspeto do popup da região (cartão com linhas de indicadores),
// em vez da dica do browser. Uma só para a página, junto ao cursor e sempre dentro da janela.
const GAP = 14; // distância ao cursor (px)
let card;

function tooltipCard() {
  if (card) return card;
  card = d3.select("body").append("div")
      .attr("class", "panel info-panel tooltip")
      .attr("role", "tooltip")
      .property("hidden", true);
  return card;
}

// `content(d)`: {kind?, title, rows: [{title, subtitle?, value}]}, ou null para não mostrar
export function setTooltip(selection, content) {
  selection
      .attr("title", null)
      .on("mouseenter.tooltip", (event, d) => show(event, content(d)))
      .on("mousemove.tooltip", place)
      .on("mouseleave.tooltip", hide);
}

function show(event, info) {
  const tip = tooltipCard();
  if (!info) return hide();
  tip.selectChildren().remove();
  if (info.kind) tip.append("p").attr("class", "info-kind").text(info.kind);
  tip.append("h3").text(info.title);
  drawRows(tip, info.rows);
  tip.property("hidden", false);
  place(event);
}

// Por cima e à direita do cursor; se não couber, do outro lado (o zoom do cartão divide as posições)
function place(event) {
  const tip = tooltipCard().node();
  if (tip.hidden) return;
  const scale = parseFloat(getComputedStyle(tip).zoom) || 1;
  const {width, height} = tip.getBoundingClientRect();
  let x = event.clientX + GAP;
  let y = event.clientY - GAP - height;
  if (x + width > innerWidth - 4) x = event.clientX - GAP - width;
  if (y < 4) y = event.clientY + GAP;
  tip.style.left = `${Math.max(4, x) / scale}px`;
  tip.style.top = `${Math.min(y, innerHeight - height - 4) / scale}px`;
}

function hide() {
  tooltipCard().property("hidden", true);
}
