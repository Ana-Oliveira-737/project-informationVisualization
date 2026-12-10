// Mercator → rotação à volta do eixo horizontal + perspetiva → ajuste ao retângulo pedido.

const TILT_ANGLE = 40 * Math.PI / 180; // 0 = visto de cima
const CAMERA_DISTANCE = 4;             // menor = perspetiva mais forte

export function tiltedProjection(country, [[left, top], [right, bottom]]) {
  const mercator = d3.geoMercator().fitExtent([[-0.5, -0.5], [0.5, 0.5]], country);

  // y < 0 (norte) fica mais longe da câmara
  const tilt = ([x, y]) => {
    const depth = -y * Math.sin(TILT_ANGLE);
    const scale = CAMERA_DISTANCE / (CAMERA_DISTANCE + depth);
    return [x * scale, y * Math.cos(TILT_ANGLE) * scale];
  };

  const tilted = lonLat => tilt(mercator(lonLat));
  const [[x0, y0], [x1, y1]] = planarPath(tilted).bounds(country);
  const k = Math.min((right - left) / (x1 - x0), (bottom - top) / (y1 - y0));
  const dx = (left + right) / 2 - k * (x0 + x1) / 2;
  const dy = (top + bottom) / 2 - k * (y0 + y1) / 2;

  const project = lonLat => {
    const [x, y] = tilted(lonLat);
    return [dx + k * x, dy + k * y];
  };

  return {project, path: planarPath(project)};
}

// Planar: a geometria esférica do D3 não aceitaria a perspetiva
function planarPath(project) {
  return d3.geoPath(d3.geoTransform({
    point(lon, lat) {
      this.stream.point(...project([lon, lat]));
    },
  }));
}
