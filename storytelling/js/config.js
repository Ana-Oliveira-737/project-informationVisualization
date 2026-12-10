const SVG_NS = "http://www.w3.org/2000/svg";
const SCENE_W = 1200;
const SCENE_H = 3164;
const BRANCH_WINDOW = 260;
const CAM_ZOOM = 1.0;
const PROGRESS_EASE = 0.08;
const CAMERA_EASE = 0.2;
const TOP_OFFSET = 50;
const LINE_END = 0.7;
const END_ANCHOR = 0.18;
const CHART_AT = 0.70;
const ZOOM = 1.5;

const TYPES = {
    alta: { w: 100, h: 208, wireOffsetY: 5.3, off: "image/highVoltage.svg", on: "image/highVoltageActivated.svg" },
    media: { w: 100, h: 165, wireOffsetY: 10.4, off: "image/mediumVoltage.svg", on: "image/mediumVoltageActivated.svg" },
    baixa: { w: 100, h: 133, wireOffsetY: 15, off: "image/lowVoltage.svg", on: "image/lowVoltageActivated.svg" }
};

Object.values(TYPES).forEach((t) => { new Image().src = t.on; });

// cx = centro do poste, top = topo do poste
const POLES = [
    { id: "at1", type: "alta", cx: 135, top: 155 },
    { id: "at2", type: "alta", cx: 581, top: 254 },
    { id: "at3", type: "alta", cx: 1030, top: 390 },
    { id: "at4", type: "alta", cx: 783, top: 645 },
    { id: "at5", type: "alta", cx: 282, top: 838 },
    { id: "mt1", type: "media", cx: 211, top: 1036 },
    { id: "mt2", type: "media", cx: 460, top: 1253 },
    { id: "mt3", type: "media", cx: 926, top: 1485 },
    { id: "mt4", type: "media", cx: 876, top: 1685 },
    { id: "bt1", type: "baixa", cx: 558, top: 1808 },
    { id: "bt2", type: "baixa", cx: 366, top: 2051 },
    { id: "bt3", type: "baixa", cx: 638, top: 2234 },
    { id: "bt4", type: "baixa", cx: 908, top: 2159 },
    { id: "bt5", type: "baixa", cx: 314, top: 2381 },
    { id: "bt6", type: "baixa", cx: 686, top: 2477 }, //avaria
    { id: "bt7", type: "baixa", cx: 112, top: 2623 },
    { id: "bt8", type: "baixa", cx: 514, top: 2693 }, // sem energia
    { id: "bt9", type: "baixa", cx: 1112, top: 2448 }, // sem energia
    { id: "bt10", type: "baixa", cx: 957, top: 2772 }  // sem energia
];

const DEAD_POLES = ["bt8", "bt9", "bt10"];

const MAIN_ROUTE = [
    { x: -400, y: -8 },
    "at1", "at2", "at3", "at4", "at5",
    "mt1", "mt2", "mt3", "mt4",
    "bt1", "bt2", "bt5", "bt6"
];

const BRANCHES = [
    ["mt2"],
    ["mt2"],
    ["bt2", { x: 480, y: 2165 }, "bt3", { x: 900, y: 2200 }, "bt4"],
    ["bt5", { x: 330, y: 2398 }],
    ["bt5", { x: 260, y: 2560 }, "bt7"]
];

/*
const SCENERY = [
    { href: "image/factory.svg", x: 508, y: 1146, w: 600, h: 370 },
    { href: "image/factory.svg", x: 552, y: 1288, w: 600, h: 370 },
    { href: "image/house.svg", x: 564, y: 2108, w: 120, h: 122 },
    { href: "image/house.svg", x: 127, y: 2345, w: 120, h: 122 },
    { href: "image/house.svg", x: 137, y: 2406, w: 120, h: 122 },
    { href: "image/house.svg", x: 524, y: 2329, w: 120, h: 122 },
    { href: "image/house.svg", x: 575, y: 2390, w: 120, h: 122 },
    { href: "image/house.svg", x: 907, y: 2316, w: 120, h: 122 },
    { href: "image/house.svg", x: 984, y: 2378, w: 120, h: 122 },
    { href: "image/house.svg", x: 836, y: 2497, w: 120, h: 122 },
    { href: "image/house.svg", x: 236, y: 2589, w: 120, h: 122 },
    { href: "image/house.svg", x: 319, y: 2638, w: 120, h: 122 },
    { href: "image/house.svg", x: 197, y: 2710, w: 120, h: 122 },
    { href: "image/house.svg", x: 575, y: 2641, w: 120, h: 122 },
    { href: "image/house.svg", x: 733, y: 2696, w: 120, h: 122 }
];
*/
