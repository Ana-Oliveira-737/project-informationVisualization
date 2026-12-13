// Current E-Redes network per municipality: low-voltage poles and transformer stations
import { municipalityFinder, parseNumber, csv, withoutBom } from './eredes.js'
import { getOrSet } from './utils.js'

const POLES_URL = 'data/apoios-baixa-tensao.csv'
const TRANSFORMERS_URL = 'data/postos-transformacao-distribuicao.csv'

export async function loadNetwork(municipalities) {
  const findMunicipality = municipalityFinder(municipalities)
  const [poleCounts, transformerText] = await Promise.all([
    countPolesByMunicipality(),
    d3.text(TRANSFORMERS_URL),
  ])

  const poles = new Map()
  let unmatched = 0
  const unmatchedNames = []
  for (const [name, count] of poleCounts) {
    const municipality = findMunicipality(name, /^\d{3,6}$/.test(name) ? name : undefined)
    if (!municipality) {
      unmatched += count
      unmatchedNames.push(name)
      continue
    }
    poles.set(municipality.id, (poles.get(municipality.id) ?? 0) + count)
  }

  const transformers = new Map()
  for (const row of csv.parse(withoutBom(transformerText))) {
    const municipality = findMunicipality(row['Concelho'], row['CodDistritoConcelho'])
    if (!municipality) {
      unmatched++
      continue
    }
    const totals = getOrSet(transformers, municipality.id, () => ({ count: 0, clients: 0 }))
    totals.count++
    const clients = parseNumber(row['Número de Clientes'])
    if (Number.isFinite(clients)) totals.clients += clients
  }

  console.info(
    `E-Redes, network: low-voltage poles in ${poles.size} municipalities, transformer stations in ${transformers.size}`,
  )
  if (unmatched)
    console.warn(
      `E-Redes, network: ${unmatched} rows without a matching municipality on the map (ignored)`,
    )
  // Municipality names that did not match the map
  if (unmatchedNames.length) {
    console.warn(
      `E-Redes, low-voltage poles: ${unmatchedNames.length} unmatched municipality names. First ones:`,
      unmatchedNames.slice(0, 10),
    )
  }

  const withoutPoles = municipalities.filter((c) => !poles.has(c.id)).map((c) => c.properties.name)
  if (withoutPoles.length)
    console.warn(
      `E-Redes, low-voltage poles: ${withoutPoles.length} map municipalities without data:`,
      withoutPoles,
    )

  return {
    // NaN = municipality without data
    lowVoltagePoles: (id) => poles.get(id) ?? NaN,
    transformers: (id) => transformers.get(id)?.count ?? NaN,
    clients: (id) => transformers.get(id)?.clients ?? NaN,
  }
}

// Counts each municipality's rows as the (large) file streams in, without keeping them
async function countPolesByMunicipality() {
  const response = await fetch(POLES_URL)
  if (!response.ok) throw new Error(`${POLES_URL}: ${response.status}`)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const counts = new Map()
  let rest = ''
  let header = null

  const countLine = (line) => {
    line = withoutBom(line).replace(/\r$/, '')
    if (!header) {
      const separator =
        (line.match(/;/g) ?? []).length >= (line.match(/,/g) ?? []).length ? ';' : ','
      const columns = splitLine(line, separator).map((column) => column.trim().toLowerCase())
      header = { separator, column: columns.indexOf('concelho'), size: columns.length }
      return
    }
    const fields = splitLine(line, header.separator)
    // Extra columns (unquoted separator): the municipality is the last one
    const name = (fields.length === header.size ? fields[header.column] : fields.at(-1))?.trim()
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  }

  for (;;) {
    const { done, value } = await reader.read()
    const text = rest + (done ? decoder.decode() : decoder.decode(value, { stream: true }))
    const lines = text.split('\n')
    rest = done ? '' : lines.pop()
    for (const line of lines) if (line.trim()) countLine(line)
    if (done) break
  }
  return counts
}

// 'a;"b;c";d' → ["a", "b;c", "d"]
function splitLine(line, separator) {
  const fields = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"'
        i++
      } else {
        quoted = !quoted
      }
    } else if (char === separator && !quoted) {
      fields.push(field)
      field = ''
    } else {
      field += char
    }
  }
  fields.push(field)
  return fields
}
