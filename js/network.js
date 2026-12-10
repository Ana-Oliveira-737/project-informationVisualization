// Rede da E-Redes (dados abertos, rede atual, sem ano), por concelho:
// - apoios de Baixa Tensão: um poste por linha (ficheiro grande: lido aos bocados, sem guardar as linhas)
// - postos de transformação (Média → Baixa Tensão): um por linha, com o n.º de clientes que alimenta
import {concelhoFinder, parseNumber} from "./eredes.js";

const POLES_URL = "data/apoios-baixa-tensao.csv";
const TRANSFORMERS_URL = "data/postos-transformacao-distribuicao.csv";

const csv = d3.dsvFormat(";");

export async function loadNetwork(concelhos) {
  const findConcelho = concelhoFinder(concelhos);
  const [poleCounts, transformerText] = await Promise.all([countPolesByConcelho(), d3.text(TRANSFORMERS_URL)]);

  // concelho → n.º de postes de Baixa Tensão
  const poles = new Map();
  let unmatched = 0;
  const unmatchedNames = [];
  for (const [name, count] of poleCounts) {
    // Pelo nome ou, se a coluna tiver o código do concelho, pelo código
    const concelho = findConcelho(name, /^\d{3,6}$/.test(name) ? name : undefined);
    if (!concelho) {
      unmatched += count;
      unmatchedNames.push(name);
      continue;
    }
    poles.set(concelho.id, (poles.get(concelho.id) ?? 0) + count);
  }

  // concelho → {n.º de postos de transformação, n.º de clientes}
  const transformers = new Map();
  for (const row of csv.parse(withoutBom(transformerText))) {
    const concelho = findConcelho(row["Concelho"], row["CodDistritoConcelho"]);
    if (!concelho) {
      unmatched++;
      continue;
    }
    const totals = transformers.get(concelho.id) ?? transformers.set(concelho.id, {count: 0, clients: 0}).get(concelho.id);
    totals.count++;
    const clients = parseNumber(row["Número de Clientes"]);
    if (Number.isFinite(clients)) totals.clients += clients;
  }

  // Só contagens, para confirmar a ligação sem abrir os ficheiros (F12 → Consola)
  console.info(`E-Redes, rede: postes de BT em ${poles.size} concelhos, postos de transformação em ${transformers.size} concelhos`);
  if (unmatched) console.warn(`E-Redes, rede: ${unmatched} linhas sem concelho correspondente no mapa (ignoradas)`);
  // PARA A UTILIZADORA LER (não lido pelo assistente): nomes de concelho dos postes que não ligaram ao mapa
  if (unmatchedNames.length) {
    console.warn(`E-Redes, postes de BT: ${unmatchedNames.length} nomes de concelho sem correspondência. Primeiros:`,
        unmatchedNames.slice(0, 10));
  }

  // PARA A UTILIZADORA LER: concelhos do mapa sem postes de BT no ficheiro
  const withoutPoles = concelhos.filter(c => !poles.has(c.id)).map(c => c.properties.name);
  if (withoutPoles.length) console.warn(`E-Redes, postes de BT: ${withoutPoles.length} concelhos do mapa sem dados:`, withoutPoles);

  return {
    // NaN = concelho sem dados no ficheiro
    lowVoltagePoles: id => poles.get(id) ?? NaN,
    transformers: id => transformers.get(id)?.count ?? NaN,
    clients: id => transformers.get(id)?.clients ?? NaN,
  };
}

// Conta as linhas de cada concelho à medida que o ficheiro chega. O separador e a coluna "Concelho"
// vêm do cabeçalho; as aspas são respeitadas (ex.: coordenadas "lat, lon")
async function countPolesByConcelho() {
  const response = await fetch(POLES_URL);
  if (!response.ok) throw new Error(`${POLES_URL}: ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const counts = new Map();
  let rest = "";
  let header = null;

  const countLine = line => {
    line = withoutBom(line).replace(/\r$/, "");
    if (!header) {
      const separator = (line.match(/;/g) ?? []).length >= (line.match(/,/g) ?? []).length ? ";" : ",";
      const columns = splitLine(line, separator).map(column => column.trim().toLowerCase());
      header = {separator, column: columns.indexOf("concelho"), size: columns.length};
      return;
    }
    const fields = splitLine(line, header.separator);
    // Se a linha tiver colunas a mais (separador dentro de um valor sem aspas), o concelho é a última
    const name = (fields.length === header.size ? fields[header.column] : fields.at(-1))?.trim();
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  };

  for (;;) {
    const {done, value} = await reader.read();
    const text = rest + (done ? decoder.decode() : decoder.decode(value, {stream: true}));
    const lines = text.split("\n");
    rest = done ? "" : lines.pop();
    for (const line of lines) if (line.trim()) countLine(line);
    if (done) break;
  }
  return counts;
}

// 'a;"b;c";d' → ["a", "b;c", "d"]
function splitLine(line, separator) {
  const fields = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === separator && !quoted) {
      fields.push(field);
      field = "";
    } else {
      field += char;
    }
  }
  fields.push(field);
  return fields;
}

const withoutBom = text => text.replace(/^﻿/, "");
