document.addEventListener("DOMContentLoaded", () => {
    // Valores estimados a partir da tua imagem: SUBSTITUI pelos reais
    const OUTAGE_DATA = [
        { label: "2015", value: 35 },
        { label: "2016", value: 45, style: "bold" },
        { label: "2017", value: 45 },
        { label: "2018", value: 12, style: "dim" },
        { label: "2019", value: 55 },
        { label: "2020", value: 55 },
        { label: "2021", value: 80, style: "bold" },
        { label: "2022", value: 62 },
        { label: "2023", value: 125, style: "bold" },
        { label: "2024", value: 105, style: "bold" }
    ];

    const card = document.getElementById("popup-grafico");
    const trigger = document.getElementById("popup-avaria");
    const chart = document.getElementById("bar-chart");
    if (!card || !trigger || !chart) return;

    const maxValue = Math.max(...OUTAGE_DATA.map((d) => d.value));

    OUTAGE_DATA.forEach((d) => {
        const col = document.createElement("div");
        col.className = "bar-col" + (d.style ? " " + d.style : "");
        col.innerHTML =
            `<div class="bar" data-h="${(d.value / maxValue) * 100}"></div>` +
            `<span class="bar-label">${d.label}</span>`;
        chart.appendChild(col);
    });

    const bars = chart.querySelectorAll(".bar");

    function show(on) {
        card.classList.toggle("active", on);
        bars.forEach((b, i) => {
            b.style.transitionDelay = on ? `${i * 80 + 250}ms` : "0ms";
            b.style.height = on ? `${b.dataset.h}%` : "0";
        });
    }

    const sync = () => show(document.body.classList.contains("show-chart"));
    new MutationObserver(sync).observe(document.body, {
        attributes: true,
        attributeFilter: ["class"]
    });
    sync();
});