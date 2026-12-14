import { getOrSet, sumOrNaN } from './utils.js'

const CONTINUITY_URL =
  'data/12-continuidade-de-servico-indicadores-gerais-de-continuidade-de-servico.csv'
const QUALITY_URL = 'data/qualidade_energia_fenomenoscontinuos-final.csv'

// Pole type (number of crossbars) → voltage level in the column names
const LEVELS = { 1: 'bt', 2: 'mt', 3: 'at' }
// "Exceptional event" and "major incident" mentions removed from the cause
const EXCEPTIONAL = [
  /^\s*evento\s+excecional\s*[-–—:]\s*/i,
  /^\s*incidente\s+de\s+grande\s+impacto\s*[-–—:]\s*/i,
  /^\s*evento\s+excecional\s+de\s+/i,
  /\s*\([^()]*evento\s+excecional\s*\)/i,
]
// Planned maintenance: not an accidental cause, left out of the data
const MAINTENANCE = 'manutenção'
// Long: SAIFI (count) and SAIDI (min); short: MAIFI (count, no duration)
const FREQUENCY_COLUMN = { long: 'saifi', short: 'maifi' }
const DURATION_COLUMN = { long: 'saidi' }

export const csv = d3.dsvFormat(';')

// Links the data to the municipalities by code or, if missing, by name
export async function loadEredes(municipalities) {
  const [continuityText, qualityText] = await Promise.all([
    d3.text(CONTINUITY_URL),
    d3.text(QUALITY_URL),
  ])
  const findMunicipality = municipalityFinder(municipalities)

  // municipality → year → [{column: value}], one per RQS zone
  const indicators = new Map()
  let unmatched = 0
  const continuity = csv.parse(withoutBom(continuityText))
  const columns = continuity.columns
    .filter((column) => /^(saifi|saidi|maifi) (at|mt|bt)/.test(column))
    .map((column) => [column, column.split(' ').slice(0, 2).join(' ')])
  const readRow = (row) =>
    Object.fromEntries(columns.map(([column, key]) => [key, parseNumber(row[column])]))
  const rowsByKey = d3.group(
    continuity,
    (row) => findMunicipality(row['Concelho'], row['Código Concelho'])?.id,
    (row) => +row['Ano'],
  )
  for (const [id, byYear] of rowsByKey) {
    if (!id) {
      unmatched += d3.sum(byYear.values(), (rows) => rows.length)
      continue
    }
    indicators.set(id, new Map([...byYear].map(([year, rows]) => [year, rows.map(readRow)])))
  }

  // municipality → year → [causes]
  const causes = new Map()
  for (const row of csv.parse(withoutBom(qualityText))) {
    const cause = row['Observações'] && cleanCause(row['Observações'])
    if (!cause || cause.toLowerCase() === MAINTENANCE) continue
    const municipality = findMunicipality(row['Concelho'])
    if (!municipality) {
      unmatched++
      continue
    }
    getOrSet(
      getOrSet(causes, municipality.id, () => new Map()),
      +row['Ano'],
      () => [],
    ).push(cause)
  }

  if (unmatched)
    console.warn(`E-Redes: ${unmatched} rows without a matching municipality on the map (ignored)`)

  const years = [...new Set([...indicators.values()].flatMap((byYear) => [...byYear.keys()]))]
    .filter(Number.isFinite)
    .sort(d3.ascending)

  return { years, frequency, frequencies, yearFrequency, duration, causesOf, topCauses }

  function frequencies(id, year, poleType, durationType) {
    return valuesOf(FREQUENCY_COLUMN[durationType], id, year, poleType)
  }

  // Frequencies of the municipalities (one per RQS zone and pole type) in a year, combined by `combine`
  // (d3.sum: total, d3.mean: mean); NaN without data. Used by the timeline and the story's chart
  function yearFrequency(ids, year, poleTypes, durationType, combine) {
    const values = ids.flatMap((id) =>
      poleTypes.flatMap((type) => frequencies(id, year, type, durationType)),
    )
    return values.length ? combine(values) : NaN
  }

  // Sum of the zones; NaN without data
  function frequency(id, year, poleType, durationType) {
    return sumOrNaN(frequencies(id, year, poleType, durationType))
  }

  function duration(id, year, poleType, durationType) {
    return sumOrNaN(valuesOf(DURATION_COLUMN[durationType], id, year, poleType))
  }

  function causesOf(id, year) {
    return causes.get(id)?.get(year) ?? []
  }

  // The `n` most frequent causes in `years`
  function topCauses(n, years) {
    const all = [...causes.values()].flatMap((byYear) =>
      years.flatMap((year) => byYear.get(year) ?? []),
    )
    return d3
      .rollups(
        all,
        (v) => v.length,
        (d) => d,
      )
      .sort((a, b) => d3.descending(a[1], b[1]))
      .slice(0, n)
      .map(([cause]) => cause)
  }

  // Values of a column for a municipality and year, one per RQS zone
  function valuesOf(column, id, year, poleType) {
    if (!column) return []
    return (indicators.get(id)?.get(year) ?? [])
      .map((row) => row[`${column} ${LEVELS[poleType]}`])
      .filter(Number.isFinite)
  }
}

export function municipalityFinder(municipalities) {
  const byCode = new Map(municipalities.map((c) => [c.id, c]))
  const byName = new Map(municipalities.map((c) => [normalize(c.properties.name), c]))
  return (name, code) => {
    const digits = String(code ?? '').replace(/\D/g, '')
    return (digits && byCode.get(digits.padStart(4, '0'))) || byName.get(normalize(name))
  }
}

// Accepts "1,25", "1.25" and "1.234,5"; empty → NaN
export function parseNumber(value) {
  let text = String(value ?? '')
    .trim()
    .replace(/\s/g, '')
  if (!text) return NaN
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.')
  return +text
}

// "Vila Viçosa" → "vilavicosa"
function normalize(name = '') {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function withoutBom(text) {
  return text.replace(/^\uFEFF/, '')
}

function cleanCause(text) {
  return EXCEPTIONAL.reduce((rest, pattern) => rest.replace(pattern, ''), text)
    .replace(/\s+/g, ' ')
    .trim()
}
