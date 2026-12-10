(async function initializeMap() {
  const status = document.getElementById('status');
  const fallbackCenter = [48.8566, 2.3522];
  const zoom = 14;

  let cartoApiKey = '';
  try {
    const response = await fetch('./config/api.json', { cache: 'no-store' });
    if (response.ok) {
      const config = await response.json();
      cartoApiKey = typeof config.CARTO_API_KEY === 'string' ? config.CARTO_API_KEY.trim() : '';
    }
  } catch (error) { console.log(error); }

  if (!cartoApiKey) {
    status.textContent = 'Clé CARTO introuvable. Vérifie config/api.json.';
    document.querySelector('.toolbar').hidden = true;
    return;
  }
  if (!window.L) {
    status.textContent = 'La carte est indisponible. Vérifie ta connexion et recharge la page.';
    return;
  }

  const map = L.map('map').setView(fallbackCenter, zoom);
  let currentPosition = null;
  let positionMarker = null;
  const tileRoot = 'https://basemaps.cartocdn.com/rastertiles';
  const tilePath = '/{z}/{x}/{y}.png?key=' + encodeURIComponent(cartoApiKey);
  const attribution = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>';

  const roads = L.tileLayer(tileRoot + '/dark_nolabels' + tilePath, {
    attribution,
    maxNativeZoom: 19
  });
  const names = L.tileLayer(tileRoot + '/dark_only_labels' + tilePath, {
    pane: 'overlayPane',
    maxNativeZoom: 19
  }).addTo(map);

  let loadedTile = false;
  roads.on('tileload', () => {
    loadedTile = true;
    status.hidden = true;
  });
  roads.on('loading', () => {
    loadedTile = false;
  });
  roads.on('load', () => {
    if (!loadedTile) {
      status.hidden = false;
      status.textContent = 'Impossible de charger le fond de carte. Vérifie ta connexion et recharge la page.';
    }
  });
  roads.addTo(map);

  const positionIcon = L.divIcon({
    className: 'icone-position',
    html: '<i class="fa-solid fa-location-arrow" aria-hidden="true"></i>',
    iconSize: [32, 32],
    iconAnchor: [16, 16]
  });

  map.on('locationfound', ({ latlng }) => {
    currentPosition = latlng;
    if (positionMarker) positionMarker.setLatLng(latlng);
    else positionMarker = L.marker(latlng, { icon: positionIcon, alt: 'Ma position' }).addTo(map);
  });

  map.locate({ setView: true, maxZoom: 16 });

  document.getElementById('labels').addEventListener('click', (event) => {
    const showLabels = !map.hasLayer(names);
    if (showLabels) names.addTo(map);
    else names.remove();
    event.currentTarget.setAttribute('aria-pressed', String(showLabels));
    event.currentTarget.textContent = showLabels ? 'Masquer les noms' : 'Afficher les noms';
  });

  document.getElementById('reset').addEventListener('click', () => {
    map.setView(currentPosition || fallbackCenter, zoom);
    if (!currentPosition) map.locate();
  });
})();

