const DATA_URL = 'data/portugal.json' // CAOP
const DENSITY_URL = 'data/densidade.json' // INE

export async function loadData() {
  const [topo, density] = await Promise.all([d3.json(DATA_URL), d3.json(DENSITY_URL)])
  const geometries = topo.objects.concelhos.geometries // `concelhos`: object name in the TopoJSON file

  const municipalities = topojson.feature(topo, topo.objects.concelhos).features.map(fixWinding)

  const districts = d3
    .groups(geometries, (d) => d.properties.district)
    .map(([name, geoms]) => mergedFeature(topo, geoms, { name }))

  const country = mergedFeature(topo, geometries)

  return { municipalities, districts, country, density }
}

// Municipalities without their shapes (code in `id`, name in `properties`): enough to link the E-Redes data
export async function loadMunicipalityList() {
  const topo = await d3.json(DATA_URL)
  return topo.objects.concelhos.geometries
}

function mergedFeature(topo, geometries, properties = {}) {
  return fixWinding({ type: 'Feature', properties, geometry: topojson.merge(topo, geometries) })
}

// Rings in the wrong direction make D3 cover the whole globe
function fixWinding(feature) {
  if (d3.geoArea(feature) > 2 * Math.PI) {
    const { type, coordinates } = feature.geometry
    const polygons = type === 'Polygon' ? [coordinates] : coordinates
    polygons.forEach((polygon) => polygon.forEach((ring) => ring.reverse()))
  }
  return feature
}
