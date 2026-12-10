if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.scrollTo(0, 0);

(function () {
    const hero = document.getElementById("intro-hero");
    if (!hero) return;
    const toggleIntro = () => {
        const on = window.scrollY < window.innerHeight * 0.1;
        hero.classList.toggle("visible", on);
        document.body.classList.toggle("intro-on", on);
    };
    window.addEventListener("scroll", toggleIntro, { passive: true });
    toggleIntro();
})();

let lastScale = 0;
let camX = null;
let camY = null;

function updateCamera(tip, pan) {
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;

    const viewWidth = SCENE_W / CAM_ZOOM;
    const scale = sw / viewWidth;
    const viewHeight = sh / scale;

    const e = pan * pan * (3 - 2 * pan);
    const anchor = 0.45 - (0.45 - END_ANCHOR) * e;

    const minY = -TOP_OFFSET / scale;
    const targetY = clamp(tip.y - viewHeight * anchor, minY, SCENE_H - viewHeight);
    const targetX = clamp(tip.x - viewWidth / 2, 0, SCENE_W - viewWidth);

    if (camX === null) {
        camX = targetX;
        camY = targetY;
    } else {
        camX += (targetX - camX) * CAMERA_EASE;
        camY += (targetY - camY) * CAMERA_EASE;
    }

    scene.setAttribute(
        "viewBox",
        `${camX.toFixed(2)} ${camY.toFixed(2)} ${viewWidth.toFixed(2)} ${viewHeight.toFixed(2)}`
    );

    if (scale !== lastScale) {
        bg.style.width = `${SCENE_W * scale}px`;
        bg.style.height = `${SCENE_H * scale}px`;
        lastScale = scale;
    }
    bg.style.transform = `translate3d(${(-camX * scale).toFixed(1)}px, ${(-camY * scale).toFixed(1)}px, 0)`;

    return Math.abs(targetX - camX) > 0.05 || Math.abs(targetY - camY) > 0.05;
}

function resetCamera() {
    camX = null;
    lastScale = 0;
}

function setActivePopup(key) {
    Object.entries(popups).forEach(([name, el]) => {
        el.classList.toggle("active", name === key);
    });
}

function render(progress) {
    const lineP = clamp(progress / LINE_END, 0, 1);
    const post = clamp((progress - LINE_END) / (1 - LINE_END), 0, 1);
    const drawn = lineP * totalLength;
    cableEnergy.style.strokeDashoffset = `${totalLength - drawn}`;

    const tip = cableEnergy.getPointAtLength(drawn);

    branches.forEach((b) => {
        const bp = clamp((drawn - b.startLen) / BRANCH_WINDOW, 0, 1);
        b.energy.style.strokeDashoffset = `${b.len - bp * b.len}`;
        b.energy.style.opacity = bp > 0 ? 1 : 0;
    });

    const camMoving = updateCamera(tip, clamp(post / 0.5, 0, 1));
    const showChart = post > CHART_AT;
    document.body.classList.toggle("show-chart", showChart);
    document.body.classList.toggle("show-data-button", showChart);


    POLES.forEach((p) => {
        p.el.classList.toggle("visible", drawn >= p.revealAt);

        if (p.litAt !== null) {
            const shouldLight = drawn >= p.litAt - 1;
            if (shouldLight !== p.lit) {
                const t = TYPES[p.type];
                p.el.setAttribute("href", shouldLight ? t.on : t.off);
                p.lit = shouldLight;
            }
        }
    });

    if (drawn >= totalLength - 2) {
        setActivePopup("avaria");
        faultMarker.classList.remove("fault-hidden");
        faultMarker.classList.add("fault-visible");
    } else {
        faultMarker.classList.remove("fault-visible");
        faultMarker.classList.add("fault-hidden");

        if (drawn >= mark.baixa) setActivePopup("baixa");
        else if (drawn >= mark.media) setActivePopup("media");
        else if (drawn >= mark.alta) setActivePopup("alta");
        else setActivePopup(null);
    }

    return camMoving;
}