// The data visualization, in the same page: its code loads in advance (`preload`), and the button "Explorar os dados"
// only shows it. The address gets `#map`, so going back returns to the story and the link opens the map directly
const HASH = '#map'
const MAP_TITLE = 'Interrupções de eletricidade em Portugal'

export function initMapView(button) {
  const view = document.querySelector(HASH)
  const storyTitle = document.title
  let loading = null

  const preload = () => (loading ??= import('../map/main.js'))

  function show(open) {
    if (open) preload()
    document.body.classList.toggle('map-open', open)
    view.inert = !open
    document.title = open ? MAP_TITLE : storyTitle
  }

  button.addEventListener('click', (event) => {
    event.preventDefault()
    history.pushState(null, '', HASH)
    show(true)
  })
  window.addEventListener('popstate', () => show(location.hash === HASH))
  show(location.hash === HASH)

  return { preload }
}
