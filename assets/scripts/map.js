(async function initializeMap() {
  const status = document.getElementById('status');
  const splash = document.getElementById('splash');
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

  const MAX_MAP_ZOOM = 18;
  const LOCATION_ZOOM = 18;
  const map = L.map('map', {
    rotate: true, rotateControl: false, touchRotate: true, shiftKeyRotate: false,
    preferCanvas: true, minZoom: 2, maxZoom: MAX_MAP_ZOOM, maxBoundsViscosity: 1
  }).setView([46.6, 2.4], 6);
  const worldBounds = L.latLngBounds([[-85.051129, -180], [85.051129, 180]]);
  map.setMaxBounds(worldBounds);
  let followLocation = true;
  let centeringOnGPS = false;
  function pauseTracking() {
    followLocation = false;
    cancelAnimationFrame(rotationFrame);
    rotationFrame = null;
    renderArrow();
  }
  map.on('zoomstart dragstart', () => {
    if (currentPosition && !centeringOnGPS) pauseTracking();
  });
  map.getContainer().addEventListener('touchstart', (event) => {
    // Une rotation pure ne déclenche pas forcément zoomstart.
    if (event.touches.length === 2) pauseTracking();
  }, { passive: true, capture: true });
  map.on('rotate', () => {
    if (!followLocation) renderArrow();
  });
  let currentPosition = null;
  let positionMarker = null;
  let routeTarget = null;
  let routeLine = null;
  let distanceDisplay = null;
  let routeRequestId = 0;
  let savedMarkers = new Map();
  function centerOnLocation() {
    if (!currentPosition) return;
    const zoom = Math.min(LOCATION_ZOOM, map.getMaxZoom() ?? LOCATION_ZOOM);
    // Leaflet émet aussi zoomstart pendant ce changement de zoom synchrone.
    centeringOnGPS = true;
    try {
      map.setView(currentPosition, zoom, { animate: false });
    } finally {
      centeringOnGPS = false;
    }
  }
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
      maxNativeZoom: MAX_MAP_ZOOM,
      noWrap: true,
      bounds: worldBounds
    });
    const names = L.tileLayer(tileRoot + '/dark_only_labels' + tilePath, {
      pane: 'overlayPane',
      maxNativeZoom: MAX_MAP_ZOOM,
      noWrap: true,
      bounds: worldBounds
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
    if (Number.isFinite(place.time)) {
      const time = document.createElement('p');
      time.textContent = new Date(place.time).toLocaleString('fr-FR');
      dialog.append(title, coordinates, time);
    } else dialog.append(title, coordinates);
    const goButton = document.createElement('button');
    goButton.className = 'go-button';
    const isRouteTarget = () => routeTarget &&
      Math.abs(routeTarget.lat - place.lat) < 0.000001 &&
      Math.abs(routeTarget.lng - place.lng) < 0.000001;
    const updateRouteButton = () => {
      const active = isRouteTarget();
      goButton.textContent = active ? 'Annuler' : 'Y aller';
      goButton.setAttribute('aria-label', active ? 'Annuler le trajet vers ce point' : 'Y aller vers ce point');
    };
    updateRouteButton();
    goButton.addEventListener('click', () => {
      // Leaflet peut déplacer la carte quand le marqueur récupère le focus.
      dialog.close();
      dialog.remove();
      if (isRouteTarget()) {
        routeTarget = null;
        routeRequestId++;
        if (routeLine) {
          routeLine.remove();
          routeLine = null;
        }
        if (distanceDisplay) {
          distanceDisplay.remove();
          distanceDisplay = null;
        }
      } else {
        routeTarget = L.latLng(place.lat, place.lng);
        resumeTracking();
        updateRoute();
      }
    });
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
      if (place.name) url.searchParams.set('name', place.name);
      if (Number.isFinite(place.time)) {
        const date = new Date(place.time);
        const pad = (value) => String(value).padStart(2, '0');
        url.searchParams.set('time', `${pad(date.getDate())}${pad(date.getMonth() + 1)}${date.getFullYear()}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`);
      }
      await shareLink(url, place.name || 'Position Maplà', () => {
        shareButton.textContent = 'Lien copié';
      });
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
    actions.append(goButton, nameButton, shareButton, deleteButton, closeButton);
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

  function formatDistance(meters) {
    if (meters < 1000) return `${Math.max(1, Math.round(meters))} m`;
    const kilometers = meters / 1000;
    return `${kilometers.toFixed(1).replace('.', ',')} km`;
  }

  function showDistance(meters) {
    if (!distanceDisplay) {
      distanceDisplay = document.createElement('div');
      distanceDisplay.className = 'route-distance';
      distanceDisplay.setAttribute('role', 'status');
      distanceDisplay.setAttribute('aria-live', 'polite');
      document.body.append(distanceDisplay);
    }
    distanceDisplay.textContent = formatDistance(meters);
  }

  let lastRouteStart;
  let lastRouteTime = 0;
  async function updateRoute(force = true) {
    if (!routeTarget || !currentPosition) return;
    const now = performance.now();
    if (!force && lastRouteStart && (now - lastRouteTime < 5000 ||
        (routeLine && map.distance(lastRouteStart, currentPosition) < 10))) return;
    lastRouteStart = currentPosition;
    lastRouteTime = now;

    const requestId = ++routeRequestId;
    const straightDistance = map.distance(currentPosition, routeTarget);
    if (!routeLine) showDistance(straightDistance);

    const shortestLongitudeOffset = ((routeTarget.lng - currentPosition.lng + 540) % 360) - 180;
    const routeTargetLongitude = currentPosition.lng + shortestLongitudeOffset;
    const coordinates = `${currentPosition.lng},${currentPosition.lat};${routeTargetLongitude},${routeTarget.lat}`;
    const url = `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson`;

    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Échec du calcul de l’itinéraire.');
      const result = await response.json();
      if (requestId !== routeRequestId || !routeTarget) return;
      if (result.code !== 'Ok' || !result.routes?.length) throw new Error('Aucun itinéraire routier trouvé.');

      const route = result.routes[0];
      const latlngs = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      if (routeLine) routeLine.setLatLngs(latlngs);
      else {
        routeLine = L.polyline(latlngs, {
          color: '#a44cf2',
          weight: 8,
          opacity: 1
        }).addTo(map);
      }
      showDistance(route.distance);
    } catch (error) {
      if (requestId !== routeRequestId) return;
      console.error(error);
      if (routeLine) {
        routeLine.remove();
        routeLine = null;
      }
      showDistance(straightDistance);
      if (distanceDisplay) distanceDisplay.title = 'Itinéraire routier indisponible : distance directe affichée';
    }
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
      if (place.name) {
        const label = document.createElement('span');
        label.textContent = place.name;
        marker.bindTooltip(label, { direction: 'top', offset: [0, -28] });
      }
      savedMarkers.set(place.id, marker);
    });
  }

  function mergePlace(places, latlng, name, time) {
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
      name,
      time
    };
    places.push(place);
    return place;
  }

  function addSavedPlace(latlng, name = '') {
    const places = readSavedPlaces();
    const place = mergePlace(places, latlng, name, Date.now());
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

  async function shareLink(url, title, onCopied) {
    try {
      if (navigator.share) return await navigator.share({ title, url: url.href });
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url.href);
        onCopied();
        return;
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
    window.prompt('Copie ce lien :', url.href);
  }

  const collectionPrefix = '#points=';
  const shareAll = document.getElementById('share-all');
  const copyFeedback = document.getElementById('copy-feedback');
  let copyTimer;
  shareAll.addEventListener('click', () => {
    const points = readSavedPlaces().map(({ lat, lng, name, time }) =>
      [lat, lng, name || '', time ?? null]);
    if (!points.length) return window.alert('Aucun point à partager.');
    const url = new URL(window.location.pathname, window.location.href);
    url.hash = collectionPrefix + encodeURIComponent(JSON.stringify(points));
    shareLink(url, 'Mes points Maplà', () => {
      clearTimeout(copyTimer);
      copyFeedback.textContent = 'Lien copié';
      shareAll.classList.add('is-copied');
      copyTimer = setTimeout(() => shareAll.classList.remove('is-copied'), 2200);
    });
  });

  function importCollection() {
    const hash = window.location.hash;
    if (!hash.startsWith(collectionPrefix)) return;
    const places = readSavedPlaces();
    let points;
    try {
      points = JSON.parse(decodeURIComponent(hash.slice(collectionPrefix.length)));
      if (!Array.isArray(points) || !points.length) throw new Error();
      for (const point of points) {
        if (!Array.isArray(point) || point.length !== 4) throw new Error();
        const [lat, lng, name, time] = point;
        if (!Number.isFinite(lat) || Math.abs(lat) > 90 ||
            !Number.isFinite(lng) || Math.abs(lng) > 180 ||
            typeof name !== 'string' ||
            (time !== null && (!Number.isInteger(time) || Math.abs(time) > 8.64e15))) {
          throw new Error();
        }
        mergePlace(places, { lat, lng }, name, time);
      }
    } catch {
      return window.alert('Le lien de partage est invalide ou incomplet.');
    }
    try {
      savePlaces(places);
    } catch {
      return window.alert('Impossible d’enregistrer les points sur cet appareil.');
    }
    window.history.replaceState({}, '', window.location.pathname);
    followLocation = false;
    renderSavedPlaces();
    map.fitBounds(points.map(([lat, lng]) => [lat, lng]), {
      paddingTopLeft: [40, 80], paddingBottomRight: [40, 230], maxZoom: 16
    });
  }

  renderSavedPlaces();
  window.addEventListener('hashchange', importCollection);
  const searchParams = new URLSearchParams(window.location.search);
  const sharedWhere = searchParams.get('where');
  if (window.location.hash.startsWith(collectionPrefix)) {
    importCollection();
  } else if (sharedWhere) {
    const match = sharedWhere.trim().match(
      /^\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*$/
    );
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        const savedPlace = addSavedPlace({ lat, lng }, searchParams.get('name') || '');
        const sharedTime = searchParams.get('time') || '';
        const timeMatch = sharedTime.match(/^(\d{2})(\d{2})(\d{4})-(\d{2})(\d{2})(\d{2})$/);
        let timestamp = savedPlace.time || Date.now();
        if (timeMatch) {
          const [, day, month, year, hours, minutes, seconds] = timeMatch;
          const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes), Number(seconds));
          if (parsed.getFullYear() === Number(year) && parsed.getMonth() === Number(month) - 1 && parsed.getDate() === Number(day) && parsed.getHours() === Number(hours) && parsed.getMinutes() === Number(minutes) && parsed.getSeconds() === Number(seconds)) timestamp = parsed.getTime();
        }
        const place = { ...savedPlace, name: searchParams.get('name') || savedPlace.name || '', time: timestamp };
        savePlaces(readSavedPlaces().map((item) => item.id === savedPlace.id ? place : item));
        renderSavedPlaces();
        followLocation = false;
        map.setView([lat, lng], 16, { animate: false });
        showPlaceDialog(place);
        window.history.replaceState({}, '', window.location.pathname);
      } else showError('Le lien reçu contient des coordonnées invalides.');
    } else showError('Le lien reçu contient des coordonnées invalides.');
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let movementFrame;
  let lastMovement;
  let courseOrigin;
  let lastTimestamp = -Infinity;

  function moveToFix(target) {
    const now = performance.now();
    const interval = now - lastMovement;
    lastMovement = now;
    cancelAnimationFrame(movementFrame);
    if (!positionMarker) {
      positionMarker = L.marker(target, { icon: positionIcon, alt: 'Ma position' }).addTo(map);
    }
    const start = positionMarker.getLatLng();
    if (!interval || interval > 10000 || document.hidden || reducedMotion.matches ||
        (followLocation && map.getZoom() !== Math.min(LOCATION_ZOOM, map.getMaxZoom())) ||
        Math.abs(target.lng - start.lng) > 180 || map.distance(start, target) > 250) {
      positionMarker.setLatLng(target);
      if (followLocation) centerOnLocation();
      return;
    }

    // Même courbe de décélération que le panoramique Leaflet.
    const duration = Math.max(200, Math.min(interval, 1200));
    if (followLocation) {
      map.panTo(target, { animate: true, duration: duration / 1000, easeLinearity: 0.8 });
    }
    function draw(time) {
      const progress = Math.max(0, Math.min(1, (time - now) / duration));
      const fraction = 1 - (1 - progress) ** 1.25;
      positionMarker.setLatLng([
        start.lat + (target.lat - start.lat) * fraction,
        start.lng + (target.lng - start.lng) * fraction
      ]);
      if (progress < 1) movementFrame = requestAnimationFrame(draw);
    }
    movementFrame = requestAnimationFrame(draw);
  }

  function receiveFix({ latlng, heading: course, speed, accuracy, timestamp }) {
    if (timestamp <= lastTimestamp) return;
    lastTimestamp = timestamp;
    scheduleRefresh();
    if (gpsMessage && status.textContent === gpsMessage) status.hidden = true;
    gpsMessage = '';
    const moving = speed >= 0.5;
    const threshold = moving ? 0.5 : Math.max(1.5, Math.min(accuracy * 0.3, 10));
    const changed = !currentPosition || map.distance(currentPosition, latlng) >= threshold;
    if (changed) {
      currentPosition = latlng;
      moveToFix(latlng);
    }
    const displacement = courseOrigin ? map.distance(courseOrigin, latlng) : 0;
    const reliableMovement = changed && displacement >= Math.max(5, threshold, accuracy || 0);
    if (speed != null && !moving) {
      courseOrigin = latlng;
    } else if (Number.isFinite(course) && (moving || reliableMovement)) {
      applyHeading(course);
      courseOrigin = latlng;
    } else if (!courseOrigin) {
      courseOrigin = latlng;
    } else if (reliableMovement) {
      applyHeading(bearingBetween(courseOrigin, latlng));
      courseOrigin = latlng;
    }
    updateRoute(false);
    hideSplash();
  }
  map.on('locationfound', receiveFix);
  let gpsMessage = '';
  function showGPSMessage(message) {
    gpsMessage = message;
    status.textContent = message;
    status.hidden = false;
  }
  map.on('locationerror', ({ code }) => {
    if (code === 1) {
      denied = true;
      clearTimeout(refreshTimer);
    }
    hideSplash();
    if (!status.hidden && !cartoApiKey) return;
    showGPSMessage('Position GPS indisponible. Vérifie que la géolocalisation est autorisée.');
  });
  const GPS_REFRESH_MS = 5000;
  const gpsOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 };
  let refreshTimer;
  let refreshing = false;
  let denied = false;
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    if (!document.hidden && !denied && navigator.geolocation) {
      refreshTimer = setTimeout(refreshPosition, GPS_REFRESH_MS);
    }
  }
  function refreshPosition() {
    if (refreshing || document.hidden || denied || !navigator.geolocation) return;
    refreshing = true;
    navigator.geolocation.getCurrentPosition(({ coords, timestamp }) => {
      refreshing = false;
      if (timestamp <= lastTimestamp) scheduleRefresh();
      receiveFix({
        latlng: L.latLng(coords.latitude, coords.longitude), timestamp,
        heading: coords.heading, speed: coords.speed, accuracy: coords.accuracy
      });
    }, ({ code }) => {
      refreshing = false;
      if (code === 1) denied = true;
      scheduleRefresh();
    }, gpsOptions);
  }
  function startTracking() {
    denied = false;
    map.locate({ ...gpsOptions, watch: true, setView: false });
    scheduleRefresh();
  }
  document.addEventListener('visibilitychange', () => {
    clearTimeout(refreshTimer);
    if (!document.hidden) refreshPosition();
  });
  startTracking();

  function resumeTracking() {
    followLocation = true;
    if (currentPosition && !denied) {
      cancelAnimationFrame(movementFrame);
      positionMarker.setLatLng(currentPosition);
      centerOnLocation();
      alignMap();
    } else {
      showGPSMessage('En attente de la position GPS.');
      map.stopLocate();
      startTracking();
    }
  }
  document.getElementById('reset').addEventListener('click', resumeTracking);

  let heading = 0;
  let rotationFrame = null;
  let arrowAngle = 0;
  function shortestTurn(angle) {
    return ((angle % 360 + 540) % 360) - 180;
  }
  function renderArrow() {
    const arrow = positionMarker?.getElement();
    if (!arrow) return;
    const angle = followLocation && map.setBearing ? 0 : heading + (map.getBearing?.() || 0);
    arrowAngle += shortestTurn(angle - arrowAngle);
    arrow.style.setProperty('--heading', `${arrowAngle - 45}deg`);
  }
  function alignMap() {
    renderArrow();
    if (!followLocation || !map.setBearing) return;
    if (reducedMotion.matches) {
      cancelAnimationFrame(rotationFrame);
      rotationFrame = null;
      map.setBearing(-heading);
      return;
    }
    if (rotationFrame !== null || !shortestTurn(-heading - map.getBearing())) return;
    let previous = performance.now();
    let velocity = 0;
    function rotate(time) {
      rotationFrame = null;
      if (!followLocation) return;
      const bearing = map.getBearing();
      const delta = shortestTurn(-heading - bearing);
      if (Math.abs(delta) < 0.05 && Math.abs(velocity) < 0.5) {
        map.setBearing(-heading);
        return;
      }
      // Amortissement critique : conserver la vitesse si le cap change en cours de virage.
      const dt = Math.min(0.064, Math.max(0, time - previous) / 1000);
      previous = time;
      const rate = 10;
      const decay = Math.exp(-rate * dt);
      const change = (velocity - rate * delta) * dt;
      velocity = (velocity - rate * change) * decay;
      map.setBearing(bearing + delta + (change - delta) * decay);
      rotationFrame = requestAnimationFrame(rotate);
    }
    rotationFrame = requestAnimationFrame(rotate);
  }
  function applyHeading(value) {
    heading = value;
    alignMap();
  }
  function bearingBetween(from, to) {
    const radians = (degrees) => degrees * Math.PI / 180;
    const lat1 = radians(from.lat);
    const lat2 = radians(to.lat);
    const deltaLng = radians(to.lng - from.lng);
    const y = Math.sin(deltaLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
})();
