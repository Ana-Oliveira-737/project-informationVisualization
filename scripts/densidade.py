"""Densidade populacional por concelho (hab./km²), da API do INE.

Estimativas anuais da população residente, dois indicadores (os mesmos concelhos, versões NUTS diferentes):
  0013189 "Densidade populacional (N.º/ km²) por Local de residência (NUTS - 2024); Anual", 2018 em diante
  0008337 "Densidade populacional (N.º/ km²) por Local de residência (NUTS - 2013); Anual", anos anteriores
Guarda de FIRST_YEAR ao último ano publicado. A API do INE não permite pedidos a partir do browser
(sem CORS), por isso os dados são guardados em data/densidade.json.

Uso, na pasta do projeto:  python scripts/densidade.py
"""
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

INDICATORS = ["0013189", "0008337"]  # o mais recente primeiro: nos anos em comum, fica o seu valor
FIRST_YEAR = 2014
API = "https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd={}&Dim1=S7A{}&lang=PT"
META = "https://www.ine.pt/ine/json_indicador/pindicaMeta.jsp?varcd={}&lang=PT"
OUT = Path(__file__).resolve().parent.parent / "data" / "densidade.json"


def get_json(url, attempts=5):
    # A API limita o n.º de pedidos (erro 429): espera entre pedidos e volta a tentar
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(attempts):
        time.sleep(1)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except urllib.error.HTTPError as error:
            if error.code != 429 or attempt == attempts - 1:
                raise
            time.sleep(10 * (attempt + 1))


def main():
    years = {}
    for indicator in INDICATORS:
        meta = get_json(META.format(indicator))[0]
        first, last = max(FIRST_YEAR, int(meta["PrimeiroPeriodo"])), int(meta["UltimoPeriodo"])
        for year in range(first, last + 1):
            if year in years:
                continue
            response = get_json(API.format(indicator, year))[0]
            if "Dados" not in response:  # ano sem dados neste indicador: fica para o seguinte
                continue
            rows = response["Dados"][str(year)]
            # Concelhos: código de 7 caracteres (NUTS III + DICO); os 4 últimos são o código do concelho
            years[year] = {
                row["geocod"][-4:]: float(row["valor"])
                for row in rows
                if len(row["geocod"]) == 7 and row.get("valor") not in (None, "")
            }
            print(indicator, year, len(years[year]), "concelhos")

    OUT.write_text(json.dumps({
        "fonte": "INE, Estimativas anuais da população residente (indicadores 0013189 e 0008337)",
        "unidade": "hab./km²",
        "anos": dict(sorted(years.items())),
    }, ensure_ascii=False), encoding="utf-8")
    print("Guardado em", OUT)


if __name__ == "__main__":
    main()
