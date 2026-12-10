// Dados da E-Redes (CSV exportados, separados por ";")
const CONTINUITY_URL = "data/12-continuidade-de-servico-indicadores-gerais-de-continuidade-de-servico.csv";
const QUALITY_URL = "data/qualidade_energia_fenomenoscontinuos-final.csv";

// Tipo de poste (n.º de travessas) → nível de tensão nas colunas
const LEVELS = {1: "bt", 2: "mt", 3: "at"};
// Interrupções longas: SAIFI (n.º) e SAIDI (min); breves: MAIFI (n.º, não há em BT nem há duração)
// Menções a "evento excecional" e "incidente de grande impacto" tiradas da causa, para ficar só o resto:
// no início ("Evento excecional - …", "Incidente de grande impacto - …", "Evento excecional de <data>") e entre parênteses no fim ("… (… evento excecional)")
const EXCEPTIONAL = [
  /^\s*evento\s+excecional\s*[-–—:]\s*/i,
  /^\s*incidente\s+de\s+grande\s+impacto\s*[-–—:]\s*/i,
  /^\s*evento\s+excecional\s+de\s+/i,
  /\s*\([^()]*evento\s+excecional\s*\)/i,
];
const cleanCause = text => EXCEPTIONAL.reduce((rest, pattern) => rest.replace(pattern, ""), text)
  .replace(/\s+/g, " ")
  .trim();
const FREQUENCY_COLUMN = {Longa: "saifi", Breve: "maifi"};
const DURATION_COLUMN = {Longa: "saidi"};

const csv = d3.dsvFormat(";");

// Liga os dados aos concelhos do mapa: pelo código do concelho e, se faltar, pelo nome
export async function loadEredes(concelhos) {
  const [continuityText, qualityText] = await Promise.all([d3.text(CONTINUITY_URL), d3.text(QUALITY_URL)]);
  const findConcelho = concelhoFinder(concelhos);

  // concelho → ano → [{coluna: valor}], uma por linha (zona rqs), sem média entre zonas
  const indicators = new Map();
  let unmatched = 0;
  const rowsByKey = d3.group(
      csv.parse(withoutBom(continuityText)),
      row => findConcelho(row["Concelho"], row["Código Concelho"])?.id,
      row => +row["Ano"]);
  for (const [id, byYear] of rowsByKey) {
    if (!id) {
      unmatched += d3.sum(byYear.values(), rows => rows.length);
      continue;
    }
    indicators.set(id, new Map([...byYear].map(([year, rows]) => [year, rows.map(readRow)])));
  }

  // concelho → ano → [observações], sem as linhas com Observações em branco
  const causes = new Map();
  const causeCheck = {withCause: 0, linked: 0, years: new Set()};
  for (const row of csv.parse(withoutBom(qualityText))) {
    const cause = row["Observações"] && cleanCause(row["Observações"]);
    if (!cause) continue;
    causeCheck.withCause++;
    const concelho = findConcelho(row["Concelho"]);
    if (!concelho) {
      unmatched++;
      continue;
    }
    causeCheck.linked++;
    causeCheck.years.add(+row["Ano"]);
    const byYear = causes.get(concelho.id) ?? causes.set(concelho.id, new Map()).get(concelho.id);
    const year = +row["Ano"];
    (byYear.get(year) ?? byYear.set(year, []).get(year)).push(cause);
  }

  // Para confirmar a ligação das causas sem abrir o ficheiro (F12 → Consola)
  console.info(`E-Redes, causas: ${causeCheck.withCause} linhas com Observações, ` +
      `${causeCheck.linked} ligadas a concelhos do mapa, anos: ${[...causeCheck.years].sort().join(", ") || "nenhum"}`);
  console.info(`E-Redes, indicadores: ${unreadable} células preenchidas que não foram lidas como número`);
  if (unmatched) console.warn(`E-Redes: ${unmatched} linhas sem concelho correspondente no mapa (ignoradas)`);

  const years = [...new Set([...indicators.values()].flatMap(byYear => [...byYear.keys()]))]
      .filter(Number.isFinite)
      .sort(d3.ascending);

  return {years, frequency, frequencies, duration, causesOf, topCauses};

  // As `n` causas que mais vezes aparecem nos anos `years` (todas as linhas), sem as de `except`
  function topCauses(n, except = [], years) {
    const skip = new Set(except.map(cause => cause.toLowerCase()));
    const all = [...causes.values()].flatMap(byYear => years.flatMap(year => byYear.get(year) ?? []));
    return d3.rollups(all, v => v.length, d => d)
        .filter(([cause]) => !skip.has(cause.toLowerCase()))
        .sort((a, b) => d3.descending(a[1], b[1]))
        .slice(0, n)
        .map(([cause]) => cause);
  }

  // Valores de uma coluna num concelho e ano, um por linha (zona rqs), sem os vazios
  function valuesOf(column, id, year, poleType) {
    if (!column) return [];
    return (indicators.get(id)?.get(year) ?? [])
        .map(row => row[`${column} ${LEVELS[poleType]}`])
        .filter(Number.isFinite);
  }

  // Frequências de um concelho num ano e tipo de poste, uma por zona rqs
  function frequencies(id, year, poleType, durationType) {
    return valuesOf(FREQUENCY_COLUMN[durationType], id, year, poleType);
  }

  // Frequência total (soma das zonas); NaN se não houver dados
  function frequency(id, year, poleType, durationType) {
    return sumOrNaN(frequencies(id, year, poleType, durationType));
  }

  // Duração total (min, soma das zonas); só existe para as interrupções longas
  function duration(id, year, poleType, durationType) {
    return sumOrNaN(valuesOf(DURATION_COLUMN[durationType], id, year, poleType));
  }

  function causesOf(id, year) {
    return causes.get(id)?.get(year) ?? [];
  }
}

const sumOrNaN = values => (values.length ? d3.sum(values) : NaN);

// Uma linha (zona rqs) → {"saifi at": valor, ...}; vazio = NaN (não entra nas contas)
let unreadable = 0; // células com texto que não é um número (DIAGNÓSTICO TEMPORÁRIO)
function readRow(row) {
  const columns = Object.keys(row).filter(column => /^(saifi|saidi|maifi) (at|mt|bt)/.test(column));
  for (const column of columns) {
    if (String(row[column] ?? "").trim() && !Number.isFinite(parseNumber(row[column]))) unreadable++;
  }
  return Object.fromEntries(columns.map(column => [
    column.split(" ").slice(0, 2).join(" "), // "saifi at num" → "saifi at"
    parseNumber(row[column]),
  ]));
}

export function concelhoFinder(concelhos) {
  const byCode = new Map(concelhos.map(c => [c.id, c]));
  const byName = new Map(concelhos.map(c => [normalize(c.properties.name), c]));
  return (name, code) => {
    const digits = String(code ?? "").replace(/\D/g, "");
    return (digits && byCode.get(digits.padStart(4, "0"))) || byName.get(normalize(name));
  };
}

// "VILA VIÇOSA" e "Vila Viçosa" → "vilavicosa"
function normalize(name = "") {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Aceita "1,25", "1.25" e "1.234,5"; vazio → NaN
export function parseNumber(value) {
  let text = String(value ?? "").trim().replace(/\s/g, "");
  if (!text) return NaN;
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  return +text;
}

const withoutBom = text => text.replace(/^﻿/, "");
