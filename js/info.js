import {drawPoleIcon} from "./poles.js";

// Popup da região como lista de indicadores: cada linha com nome e explicação, e à direita o valor grande.
// No fim, as causas registadas. `show(null)` esconde-o.
// `region`: {name, kind, rows: [{title, subtitle, value, poleType?}],
// causes: [{name, color}]}
export function initInfoPanel(panel) {
  const heading = d3.select(panel).select("h3");
  const body = d3.select(panel).select(".info-body");
  const kind = d3.select(panel).insert("p", ".info-body").attr("class", "info-kind");

  function show(region) {
    panel.hidden = !region;
    if (!region) return;

    heading.text(region.name);
    kind.text(region.kind);
    body.selectChildren().remove();

    drawRows(body, region.rows);

    // Causas: no lugar do valor, os nomes, cada um com o retângulo da cor do filtro
    const causes = body.append("div").attr("class", "info-causes-row");
    causes.append("span").attr("class", "info-title").text("Causas registadas");
    const list = causes.append("ul").attr("class", "info-causes")
      .selectAll("li")
      .data(region.causes)
      .join("li");
    list.append("span")
        .attr("class", "info-cause-color")
        .attr("aria-hidden", true)
        .style("background", d => d.color ?? "#bdbdbd");
    list.append("span").text(d => d.name);
  }

  return {show};
}

// Linhas de indicadores (nome e explicação à esquerda, valor à direita): também usadas nas dicas
export function drawRows(parent, data) {
  const rows = parent.append("ul").attr("class", "info-rows")
    .selectAll("li")
    .data(data)
    .join("li");
  const text = rows.append("div").attr("class", "info-text");
  text.append("span").attr("class", "info-title").text(d => d.title);
  text.filter(d => d.subtitle).append("span").attr("class", "info-subtitle").text(d => d.subtitle);
  rows.append("div").attr("class", "info-value")
    .append("span").attr("class", "info-number")
      .each(function(d) {
        if (d.poleType) d3.select(this).append("span").attr("class", "info-icon").each(function() {
          drawPoleIcon(this, d.poleType);
        });
      })
    .append("span").text(d => d.value);
}
