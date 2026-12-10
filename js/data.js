const DATA_URL = "portugal.json";      // CAOP (Direção-Geral do Território)
const DENSITY_URL = "data/densidade.json"; // INE, densidade populacional (scripts/densidade.py)

export async function loadData() {
  const [topo, density] = await Promise.all([d3.json(DATA_URL), d3.json(DENSITY_URL)]);
  const geometries = topo.objects.concelhos.geometries;

  const concelhos = topojson.feature(topo, topo.objects.concelhos).features.map(fixWinding);

  const districts = d3.groups(geometries, d => d.properties.district)
      .map(([name, geoms]) => mergedFeature(topo, geoms, {name}));

  const country = mergedFeature(topo, geometries);

  return {concelhos, districts, country, density};
}

function mergedFeature(topo, geometries, properties = {}) {
  return fixWinding({type: "Feature", properties, geometry: topojson.merge(topo, geometries)});
}

// Anéis no sentido errado fazem o D3 cobrir o mundo inteiro
function fixWinding(feature) {
  if (d3.geoArea(feature) > 2 * Math.PI) {
    const {type, coordinates} = feature.geometry;
    const polygons = type === "Polygon" ? [coordinates] : coordinates;
    polygons.forEach(polygon => polygon.forEach(ring => ring.reverse()));
  }
  return feature;
}
