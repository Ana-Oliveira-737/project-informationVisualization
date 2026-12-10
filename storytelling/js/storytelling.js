const stage = document.getElementById("stage");
const bg = document.getElementById("bg");
const scrollTrack = document.getElementById("scroll-track");
const scene = document.getElementById("scene");
const faultMarker = document.getElementById("fault-marker");
const popups = {
    alta: document.getElementById("popup-alta"),
    media: document.getElementById("popup-media"),
    baixa: document.getElementById("popup-baixa"),
    avaria: document.getElementById("popup-avaria")
};

const cableBase = document.getElementById("cable-base");
const cableEnergy = document.getElementById("cable-energy");
const layerBranches = document.getElementById("layer-branches");
const layerPoles = document.getElementById("layer-poles");

const poleById = {};
POLES.forEach((p) => (poleById[p.id] = p));
const resolve = (pt) => (typeof pt === "string" ? poleById[pt].conn : pt);

POLES.forEach((p) => {
    const t = TYPES[p.type];
    const bw = t.w * ZOOM;
    const bh = t.h * ZOOM;
    p.conn = { x: p.cx, y: p.top + t.wireOffsetY };
    p.el = makeImage(t.off, p.cx - bw / 2, p.top + t.h / 2 - bh / 2, bw, bh, "scene-element pole");
    p.lit = false;
    layerPoles.appendChild(p.el);
});

const faultRoutes = [
    { from: "bt6", to: "bt8", curveOffset: { x: 0, y: 16 } },
    { from: "bt6", to: "bt10", curveOffset: { x: -15, y: 65 } },
    { from: "bt10", to: "bt9", curveOffset: { x: 15, y: 70 } }
];

const faultLines = faultMarker.querySelectorAll(".fault-line");
faultRoutes.forEach((route, index) => {
    const start = poleById[route.from].conn;
    const end = poleById[route.to].conn;
    const controlX = (start.x + end.x) / 2 + route.curveOffset.x;
    const controlY = (start.y + end.y) / 2 + route.curveOffset.y;
    faultLines[index].setAttribute(
        "d",
        `M ${start.x} ${start.y} Q ${controlX} ${controlY} ${end.x} ${end.y}`
    );
});

["fault-ring", "fault-core"].forEach((id) => {
    document.getElementById(id).setAttribute("cx", poleById.bt6.conn.x);
    document.getElementById(id).setAttribute("cy", poleById.bt6.conn.y);
});

const mainD = smoothPath(MAIN_ROUTE.map(resolve));
cableBase.setAttribute("d", mainD);
cableEnergy.setAttribute("d", mainD);

const totalLength = cableEnergy.getTotalLength();
cableEnergy.style.strokeDasharray = `${totalLength}`;
cableEnergy.style.strokeDashoffset = `${totalLength}`;

MAIN_ROUTE.forEach((pt) => {
    if (typeof pt === "string") {
        const p = poleById[pt];
        p.litAt = lengthAt(cableEnergy, p.conn.x, p.conn.y);
        p.revealAt = Math.max(1, p.litAt - 120);
    }
});

const branches = BRANCHES.map((route) => {
    const startLen = poleById[route[0]].litAt;
    const d = smoothPath(route.map(resolve));
    const base = makePath(d, "branch-base");
    const energy = makePath(d, "branch-energy");
    layerBranches.appendChild(base);
    layerBranches.appendChild(energy);

    const len = energy.getTotalLength();
    energy.style.strokeDasharray = `${len}`;
    energy.style.strokeDashoffset = `${len}`;

    route.slice(1).forEach((pt) => {
        if (typeof pt === "string") {
            const p = poleById[pt];
            const at = lengthAt(energy, p.conn.x, p.conn.y);
            p.litAt = startLen + BRANCH_WINDOW * (at / len);
            p.revealAt = startLen;
        }
    });

    return { energy, len, startLen };
});

DEAD_POLES.forEach((id) => {
    poleById[id].litAt = null;
    poleById[id].revealAt = totalLength - 300;
});

const mark = {
    alta: poleById.at1.litAt,
    media: poleById.mt1.litAt,
    baixa: poleById.bt1.litAt
};