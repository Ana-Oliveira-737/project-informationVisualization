let targetProgress = 0;
let currentProgress = 0;
let raf = null;

function readScroll() {
  const rect = scrollTrack.getBoundingClientRect();
  const maxScroll = rect.height - window.innerHeight;
  const raw = maxScroll > 0 ? -rect.top / maxScroll : 0;
  targetProgress = clamp(raw, 0, 1);
}

function tick() {
  currentProgress += (targetProgress - currentProgress) * PROGRESS_EASE;
  if (Math.abs(targetProgress - currentProgress) < 0.00002) {
    currentProgress = targetProgress;
  }

  const camMoving = render(currentProgress);

  if (currentProgress !== targetProgress || camMoving) {
    raf = requestAnimationFrame(tick);
  } else {
    raf = null;
  }
}

function requestUpdate() {
  readScroll();
  if (!raf) raf = requestAnimationFrame(tick);
}

window.addEventListener("scroll", requestUpdate, { passive: true });
window.addEventListener("resize", () => {
  resetCamera();
  requestUpdate();
});

readScroll();
currentProgress = targetProgress;
render(currentProgress);

const showPage = () => document.body.classList.add("ready");
if (bg.decode) bg.decode().then(showPage, showPage);
else bg.addEventListener("load", showPage);
setTimeout(showPage, 4000);

