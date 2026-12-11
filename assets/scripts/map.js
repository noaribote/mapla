(async function initializeMap() {
  const status = document.getElementById('status');
  const splash = document.getElementById('splash');
  const zoom = 14;
  const STORAGE_KEY = 'mapla.saved-places';
  const hideSplash = () => splash.classList.add('splash--hidden');
  const showError = (message) => {
    status.textContent = message;
    status.hidden = false;
    hideSplash();
  };

  let cartoApiKey = '';
  try {
    const response = await fetch('./config/api.json', { cache: 'no-store' });
    if (response.ok) {
      const config = await response.json();
      cartoApiKey = typeof config.CARTO_API_KEY === 'string' ? config.CARTO_API_KEY.trim() : '';
    }
  } catch (error) {
    console.log(error);
  }

  if (!window.L) {
    showError('La carte est indisponible. Vérifie ta connexion et recharge la page.');
    return;
  }

  const map = L.map('map');
  let currentPosition = null;
  let positionMarker = null;
  let savedMarkers = new Map();
  const readSavedPlaces = () => {
    try {
      const places = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(places)
        ? places.filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lng))
        : [];
    } catch {
      return [];
    }
  };
  const savePlaces = (places) => localStorage.setItem(STORAGE_KEY, JSON.stringify(places));

  if (cartoApiKey) {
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
      hideSplash();
    });
    roads.on('loading', () => {
      loadedTile = false;
    });
    roads.on('load', () => {
      if (!loadedTile) showError('Impossible de charger le fond de carte. Vérifie ta connexion et recharge la page.');
    });
    roads.addTo(map);

    document.getElementById('labels').addEventListener('click', (event) => {
      const showLabels = !map.hasLayer(names);
      if (showLabels) {
        names.addTo(map);
      } else {
        names.remove();
      }
      event.currentTarget.setAttribute('aria-pressed', String(showLabels));
      event.currentTarget.innerHTML = showLabels ? '<i class="fa-solid fa-eye-slash"></i> Masquer les noms' : '<i class="fa-solid fa-eye"></i> Afficher les noms';
    });
  } else {
    status.textContent = 'Clé CARTO introuvable. Vérifie config/api.json.';
    status.hidden = false;
    document.getElementById('labels').hidden = true;
  }

  const positionIcon = L.divIcon({
    className: 'icone-position',
    html: '<i class="fa-solid fa-location-arrow" aria-hidden="true"></i>',
    iconSize: [36, 36],
    iconAnchor: [18, 18]
  });
  const savedIcon = L.divIcon({
    className: 'icone-sauvegardee',
    html: '<i class="fa-solid fa-location-dot" aria-hidden="true"></i>',
    iconSize: [32, 38],
    iconAnchor: [16, 34]
  });

  function showPlaceDialog(place) {
    const dialog = document.createElement('dialog');
    dialog.className = 'place-dialog';
    const title = document.createElement('h2');
    title.textContent = place.name || 'Position enregistrée';
    const coordinates = document.createElement('p');
    coordinates.textContent = `${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`;
    const actions = document.createElement('div');
    actions.className = 'dialog-actions';
    const nameButton = document.createElement('button');
    nameButton.textContent = 'Nommer';
    nameButton.addEventListener('click', () => {
      const name = window.prompt('Nom de cette position :', place.name || '');
      if (name === null) return;
      const places = readSavedPlaces().map((item) =>
        item.id === place.id ? { ...item, name: name.trim() } : item
      );
      savePlaces(places);
      renderSavedPlaces();
      dialog.close();
      dialog.remove();
    });
    const shareButton = document.createElement('button');
    shareButton.textContent = 'Partager';
    shareButton.addEventListener('click', async () => {
      const url = new URL(window.location.href);
      url.search = '';
      url.hash = '';
      url.searchParams.set('where', `${place.lat},${place.lng}`);
      try {
        if (navigator.share) {
          await navigator.share({ title: place.name || 'Position Maplà', url: url.href });
        } else if (navigator.clipboard) {
          await navigator.clipboard.writeText(url.href);
          shareButton.textContent = 'Lien copié';
        } else {
          window.prompt('Copie ce lien :', url.href);
        }
      } catch (error) {
        if (error.name !== 'AbortError') window.prompt('Copie ce lien :', url.href);
      }
    });
    const deleteButton = document.createElement('button');
    deleteButton.textContent = 'Supprimer';
    deleteButton.className = 'danger-button';
    deleteButton.addEventListener('click', () => {
      savePlaces(readSavedPlaces().filter((item) => item.id !== place.id));
      renderSavedPlaces();
      dialog.close();
      dialog.remove();
    });
    const closeButton = document.createElement('button');
    closeButton.textContent = 'Fermer';
    closeButton.addEventListener('click', () => {
      dialog.close();
      dialog.remove();
    });
    actions.append(nameButton, shareButton, deleteButton, closeButton);
    dialog.append(title, coordinates, actions);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) {
        dialog.close();
        dialog.remove();
      }
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  function renderSavedPlaces() {
    for (const marker of savedMarkers.values()) marker.remove();
    savedMarkers = new Map();
    readSavedPlaces().forEach((place) => {
      const marker = L.marker([place.lat, place.lng], {
        icon: savedIcon,
        alt: place.name || 'Position enregistrée'
      }).addTo(map);
      marker.on('click', () => showPlaceDialog(place));
      if (place.name) marker.bindTooltip(place.name, { direction: 'top', offset: [0, -28] });
      savedMarkers.set(place.id, marker);
    });
  }

  function addSavedPlace(latlng, name = '') {
    const places = readSavedPlaces();
    const duplicate = places.find((place) =>
      Math.abs(place.lat - latlng.lat) < 0.000001 &&
      Math.abs(place.lng - latlng.lng) < 0.000001
    );
    if (duplicate) return duplicate;
    const place = {
      id: window.crypto && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,
      lat: latlng.lat,
      lng: latlng.lng,
      name
    };
    places.push(place);
    savePlaces(places);
    renderSavedPlaces();
    return place;
  }

  document.getElementById('mark').addEventListener('click', () => {
    if (!currentPosition) {
      status.textContent = 'Active ta position GPS pour enregistrer ta position actuelle.';
      status.hidden = false;
      return;
    }
    const place = addSavedPlace(currentPosition);
    showPlaceDialog(place);
  });

  renderSavedPlaces();
  const sharedWhere = new URLSearchParams(window.location.search).get('where');
  if (sharedWhere) {
    const match = sharedWhere.trim().match(
      /^\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*$/
    );
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        addSavedPlace({ lat, lng });
        map.setView([lat, lng], 16);
        window.history.replaceState({}, '', window.location.pathname);
      } else showError('Le lien reçu contient des coordonnées invalides.');
    } else showError('Le lien reçu contient des coordonnées invalides.');
  }

  map.on('locationfound', ({ latlng }) => {
    currentPosition = latlng;
    if (!sharedWhere) map.setView(latlng, 16);
    if (positionMarker) positionMarker.setLatLng(latlng);
    else positionMarker = L.marker(latlng, { icon: positionIcon, alt: 'Ma position' }).addTo(map);
    hideSplash();
  });
  map.on('locationerror', () => {
    hideSplash();
    if (!status.hidden && !cartoApiKey) return;
    status.textContent = sharedWhere
      ? 'Position GPS indisponible. La carte reste centrée sur la position partagée.'
      : 'Position indisponible. Autorise la géolocalisation puis recharge la page.';
    status.hidden = false;
  });
  map.locate({ setView: false, maxZoom: 16, watch: true, enableHighAccuracy: true });

  document.getElementById('reset').addEventListener('click', () => {
    if (currentPosition) map.setView(currentPosition, zoom);
    else {
      status.textContent = 'En attente de la position GPS.';
      status.hidden = false;
      map.locate({ setView: false, maxZoom: 16, watch: true, enableHighAccuracy: true });
    }
  });

  let heading = 0;
  function applyHeading(value) {
    heading = ((value % 360) + 360) % 360;
    const arrow = positionMarker && positionMarker.getElement();
    if (arrow) arrow.style.setProperty('--heading', `${heading - 45}deg`);
  }
  function handleOrientation(event) {
    let angle;
    if (Number.isFinite(event.webkitCompassHeading)) {
      angle = event.webkitCompassHeading;
    } else if (Number.isFinite(event.alpha)) {
      angle = 360 - event.alpha + (screen.orientation?.angle || 0);
    }
    if (Number.isFinite(angle)) applyHeading(angle);
  }
  if ('DeviceOrientationEvent' in window) {
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      const enableOrientation = async () => {
        try {
          if (await DeviceOrientationEvent.requestPermission() === 'granted') {
            window.addEventListener('deviceorientation', handleOrientation, true);
          }
        } catch {
          console.log('Le navigateur a refusé la permission du capteur.');
        }
        document.removeEventListener('pointerdown', enableOrientation);
      };
      document.addEventListener('pointerdown', enableOrientation, { once: true });
    } else window.addEventListener('deviceorientation', handleOrientation, true);
  }
  map.on('layeradd', () => {
    if (positionMarker) applyHeading(heading);
  });
})();
