import { initStory } from './story/story.js'
import { initMapView } from './story/mapView.js'

// Page: the story first; its button "Explorar os dados" opens the data visualization, which loads once the story
// is shown
const mapView = initMapView(document.querySelector('.explore'))
initStory({ onReady: mapView.preload })
