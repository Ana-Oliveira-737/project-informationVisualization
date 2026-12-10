const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function smoothPath(pts) {
    const f = (n) => n.toFixed(1);
    let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[i + 2] || p2;
        const c1x = p1.x + (p2.x - p0.x) / 6;
        const c1y = p1.y + (p2.y - p0.y) / 6;
        const c2x = p2.x - (p3.x - p1.x) / 6;
        const c2y = p2.y - (p3.y - p1.y) / 6;
        d += ` C ${f(c1x)} ${f(c1y)}, ${f(c2x)} ${f(c2y)}, ${f(p2.x)} ${f(p2.y)}`;
    }
    return d;
}

function lengthAt(path, x, y) {
    const total = path.getTotalLength();
    const dist = (l) => {
        const p = path.getPointAtLength(l);
        return (p.x - x) ** 2 + (p.y - y) ** 2;
    };
    let best = 0;
    let bestD = Infinity;
    for (let l = 0; l <= total; l += 8) {
        const d = dist(l);
        if (d < bestD) { bestD = d; best = l; }
    }
    const from = Math.max(0, best - 8);
    const to = Math.min(total, best + 8);
    for (let l = from; l <= to; l += 0.5) {
        const d = dist(l);
        if (d < bestD) { bestD = d; best = l; }
    }
    return best;
}

function makeImage(href, x, y, w, h, cls) {
    const img = document.createElementNS(SVG_NS, "image");
    img.setAttribute("href", href);
    img.setAttribute("x", x);
    img.setAttribute("y", y);
    img.setAttribute("width", w);
    img.setAttribute("height", h);
    img.setAttribute("class", cls);
    return img;
}

function makePath(d, cls) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("class", cls);
    const isEnergy = cls === "branch-energy";
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", isEnergy ? "#facc15" : "#d1d5db");
    path.setAttribute("stroke-width", isEnergy ? "8" : "6");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    return path;
}