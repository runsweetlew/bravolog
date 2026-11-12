/* ============================================
   BravoLog — Application Logic
   ============================================ */

(function () {
  'use strict';

  // ---- Data Store ----
  const DB = {
    get(key, fallback = null) {
      try { const v = localStorage.getItem('bravo_' + key); return v ? JSON.parse(v) : fallback; }
      catch { return fallback; }
    },
    set(key, val) { localStorage.setItem('bravo_' + key, JSON.stringify(val)); },
    remove(key) { localStorage.removeItem('bravo_' + key); }
  };

  // ---- State ----
  let trips = DB.get('trips', []);
  let crew = DB.get('crew', []);
  let maintenance = DB.get('maintenance', []);
  let photos = DB.get('photos', []); // { id, src, tripId?, caption?, date }
  let settings = DB.get('settings', {});
  let pendingPhotos = []; // for new trip form

  // ---- Helpers ----
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function save() {
    DB.set('trips', trips);
    DB.set('crew', crew);
    DB.set('maintenance', maintenance);
    DB.set('photos', photos);
    DB.set('settings', settings);
  }

  function toast(msg, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('#toastContainer').appendChild(el);
    setTimeout(() => { el.classList.add('fade-out'); setTimeout(() => el.remove(), 300); }, 3000);
  }

  function formatDate(d) {
    if (!d) return '';
    const dt = new Date(d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatDateTime(d) {
    if (!d) return '';
    const dt = new Date(d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function weatherEmoji(w) {
    const map = { 'clear': '☀️', 'partly-cloudy': '⛅', 'overcast': '☁️', 'rain': '🌧', 'storm': '⛈', 'fog': '🌫' };
    return map[w] || '🌤';
  }

  function seaLabel(s) {
    const map = { 'calm': 'Calm', 'smooth': 'Smooth', 'slight': 'Slight', 'moderate': 'Moderate', 'rough': 'Rough', 'very-rough': 'Very Rough' };
    return map[s] || s;
  }

  function initials(name) {
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  }

  // ---- Splash ----
  setTimeout(() => {
    const splash = $('#splash');
    splash.classList.add('fade-out');
    setTimeout(() => {
      splash.style.display = 'none';
      $('#app-shell').classList.remove('hidden');
    }, 600);
  }, 1400);

  // ---- Navigation ----
  let currentView = 'dashboard';

  function navigate(view, skipPush) {
    currentView = view;
    $$('.view').forEach(v => v.classList.remove('active'));
    const target = $(`#view-${view}`);
    if (target) target.classList.add('active');

    // Update nav highlights
    $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === view));
    $$('.bnav-item').forEach(n => n.classList.toggle('active', n.dataset.view === view));

    // Close sidebar on mobile
    closeSidebar();

    // Render view
    renderView(view);

    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (!skipPush) {
      history.pushState({ view }, '', `#${view}`);
    }
  }

  function renderView(view) {
    switch (view) {
      case 'dashboard': renderDashboard(); break;
      case 'trips': renderTrips(); break;
      case 'newtrip': renderNewTrip(); break;
      case 'photos': renderPhotos(); break;
      case 'crew': renderCrew(); break;
      case 'maintenance': renderMaintenance(); break;
      case 'settings': renderSettings(); break;
    }
  }

  // Nav click handlers
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-view]');
    if (nav) { e.preventDefault(); navigate(nav.dataset.view); }

    const action = e.target.closest('[data-action]');
    if (action) {
      e.preventDefault();
      if (action.dataset.action === 'newTrip') navigate('newtrip');
    }

    const navTo = e.target.closest('[data-navigate]');
    if (navTo) { e.preventDefault(); navigate(navTo.dataset.navigate); }
  });

  // Back button
  window.addEventListener('popstate', e => {
    const view = e.state?.view || 'dashboard';
    navigate(view, true);
  });

  // ---- Sidebar ----
  function openSidebar() {
    $('#sidebar').classList.add('open');
    $('#sidebarOverlay').classList.add('active');
  }
  function closeSidebar() {
    $('#sidebar').classList.remove('open');
    $('#sidebarOverlay').classList.remove('active');
  }
  $('#menuBtn').addEventListener('click', openSidebar);
  $('#sidebarClose').addEventListener('click', closeSidebar);
  $('#sidebarOverlay').addEventListener('click', closeSidebar);

  // ---- Dashboard ----
  function renderDashboard() {
    // Greeting
    const hour = new Date().getHours();
    let greeting = 'Good evening';
    if (hour < 12) greeting = 'Good morning';
    else if (hour < 17) greeting = 'Good afternoon';
    $('#dashGreeting').textContent = `${greeting}, Captain`;

    // Stats
    $('#statTrips').textContent = trips.length;
    const totalHours = trips.reduce((s, t) => s + (parseFloat(t.portHours) || 0) + (parseFloat(t.stbdHours) || 0), 0);
    $('#statHours').textContent = totalHours.toFixed(1);
    const totalNm = trips.reduce((s, t) => s + (parseFloat(t.distance) || 0), 0);
    $('#statNm').textContent = totalNm.toFixed(1);
    $('#statPhotos').textContent = photos.length;

    // Recent trips
    const container = $('#recentTrips');
    if (trips.length === 0) {
      container.innerHTML = `<div class="empty-state"><div class="empty-icon">🧭</div><p>No voyages logged yet</p><button class="btn btn-primary" data-action="newTrip">Log Your First Voyage</button></div>`;
    } else {
      const recent = [...trips].sort((a, b) => new Date(b.startDate) - new Date(a.startDate)).slice(0, 3);
      container.innerHTML = recent.map(t => tripCardHTML(t)).join('');
    }

    // Weather
    fetchWeather();

    // Update sidebar vessel
    updateVesselBadge();
  }

  function tripCardHTML(t) {
    const tripPhotos = photos.filter(p => p.tripId === t.id);
    const photoHTML = tripPhotos.length > 0
      ? `<div class="trip-card-photos">${tripPhotos.slice(0, 4).map(p => `<img class="trip-card-thumb" src="${p.src}" alt="">`).join('')}</div>`
      : '';

    return `
      <div class="trip-card" data-tripid="${t.id}">
        <div class="trip-card-header">
          <span class="trip-card-title">${esc(t.name)}</span>
          <span class="trip-card-date">${formatDate(t.startDate)}</span>
        </div>
        <div class="trip-card-route">
          ${esc(t.from || '—')}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/><path d="M12 5l7 7-7 7"/></svg>
          ${esc(t.to || '—')}
        </div>
        <div class="trip-card-stats">
          ${t.distance ? `<div class="trip-stat"><span>Dist</span><strong>${t.distance} nm</strong></div>` : ''}
          ${t.portHours ? `<div class="trip-stat"><span>Port</span><strong>${t.portHours} hrs</strong></div>` : ''}
          ${t.stbdHours ? `<div class="trip-stat"><span>Stbd</span><strong>${t.stbdHours} hrs</strong></div>` : ''}
          ${t.wind ? `<div class="trip-stat"><span>Wind</span><strong>${t.wind} kts ${t.windDir || ''}</strong></div>` : ''}
          <div class="trip-stat"><span>Seas</span><strong>${seaLabel(t.seas) || '—'}</strong></div>
        </div>
        ${photoHTML}
      </div>`;
  }

  function esc(s) {
    if (!s) return '';
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  // Trip card click → detail
  document.addEventListener('click', e => {
    const card = e.target.closest('.trip-card');
    if (card && card.dataset.tripid) {
      showTripDetail(card.dataset.tripid);
    }
  });

  // ---- Weather ----
  function fetchWeather() {
    if (!navigator.geolocation) {
      $('#weatherLocText').textContent = 'Geolocation unavailable';
      return;
    }
    navigator.geolocation.getCurrentPosition(
      pos => {
        const { latitude: lat, longitude: lon } = pos.coords;
        $('#weatherLocText').textContent = `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°W`;

        fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,visibility&temperature_unit=fahrenheit&wind_speed_unit=knots&timezone=auto`)
          .then(r => r.json())
          .then(data => {
            if (!data.current) return;
            const c = data.current;
            $('#weatherTemp').textContent = `${Math.round(c.temperature_2m)}°F`;
            const desc = weatherCodeDesc(c.weather_code);
            $('#weatherDesc').textContent = desc.label;
            $('#weatherIcon').textContent = desc.icon;
            $('#weatherWind').textContent = `${Math.round(c.wind_speed_10m)} kts`;
            $('#weatherGusts').textContent = `${Math.round(c.wind_gusts_10m)} kts`;
            $('#weatherVis').textContent = c.visibility ? `${(c.visibility / 1609).toFixed(1)} mi` : '-- mi';
            $('#weatherSeas').textContent = '—'; // Open-Meteo doesn't have sea state in free tier
          })
          .catch(() => {
            $('#weatherDesc').textContent = 'Unable to load';
          });
      },
      () => {
        $('#weatherLocText').textContent = 'Location access denied';
        $('#weatherDesc').textContent = 'Enable location';
      }
    );
  }

  function weatherCodeDesc(code) {
    const codes = {
      0: { label: 'Clear Sky', icon: '☀️' },
      1: { label: 'Mainly Clear', icon: '🌤' },
      2: { label: 'Partly Cloudy', icon: '⛅' },
      3: { label: 'Overcast', icon: '☁️' },
      45: { label: 'Foggy', icon: '🌫' },
      48: { label: 'Rime Fog', icon: '🌫' },
      51: { label: 'Light Drizzle', icon: '🌦' },
      53: { label: 'Drizzle', icon: '🌦' },
      55: { label: 'Dense Drizzle', icon: '🌧' },
      61: { label: 'Slight Rain', icon: '🌧' },
      63: { label: 'Rain', icon: '🌧' },
      65: { label: 'Heavy Rain', icon: '🌧' },
      71: { label: 'Slight Snow', icon: '🌨' },
      73: { label: 'Snow', icon: '🌨' },
      75: { label: 'Heavy Snow', icon: '❄️' },
      80: { label: 'Rain Showers', icon: '🌦' },
      81: { label: 'Mod. Rain Showers', icon: '🌧' },
      82: { label: 'Heavy Rain Showers', icon: '⛈' },
      95: { label: 'Thunderstorm', icon: '⛈' },
      96: { label: 'T-Storm w/ Hail', icon: '⛈' },
      99: { label: 'T-Storm w/ Heavy Hail', icon: '⛈' },
    };
    return codes[code] || { label: 'Unknown', icon: '🌤' };
  }

  $('#refreshWeather')?.addEventListener('click', fetchWeather);

  // ---- Trips List ----
  function renderTrips() {
    const container = $('#tripsList');
    const sorted = [...trips].sort((a, b) => new Date(b.startDate) - new Date(a.startDate));

    if (sorted.length === 0) {
      container.innerHTML = `<div class="empty-state"><div class="empty-icon">⛵</div><p>No voyages yet. Start logging!</p></div>`;
      return;
    }

    // Apply filters
    const search = ($('#tripSearch')?.value || '').toLowerCase();
    const filter = $('#tripFilter')?.value || 'all';

    let filtered = sorted;
    if (search) {
      filtered = filtered.filter(t =>
        (t.name || '').toLowerCase().includes(search) ||
        (t.from || '').toLowerCase().includes(search) ||
        (t.to || '').toLowerCase().includes(search)
      );
    }
    if (filter === 'recent') {
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      filtered = filtered.filter(t => new Date(t.startDate) > cutoff);
    } else if (filter === 'long') {
      filtered = filtered.filter(t => (parseFloat(t.distance) || 0) > 20);
    }

    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state"><p>No matching voyages</p></div>`;
      return;
    }

    container.innerHTML = filtered.map(t => tripCardHTML(t)).join('');
  }

  $('#tripSearch')?.addEventListener('input', renderTrips);
  $('#tripFilter')?.addEventListener('change', renderTrips);

  // ---- New Trip Form ----
  function renderNewTrip() {
    pendingPhotos = [];
    $('#photoPreviewGrid').innerHTML = '';
    $('#uploadPlaceholder').style.display = '';
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    $('#tripStart').value = now.toISOString().slice(0, 16);
    renderCrewPicker();
  }

  function renderCrewPicker() {
    const container = $('#crewPicker');
    if (crew.length === 0) {
      container.innerHTML = '<p class="muted">Add crew members in the Crew section first</p>';
      return;
    }
    container.innerHTML = crew.map(c =>
      `<div class="crew-chip" data-crewid="${c.id}">${esc(c.name)}</div>`
    ).join('');
  }

  // Crew chip toggle
  document.addEventListener('click', e => {
    const chip = e.target.closest('.crew-chip');
    if (chip) chip.classList.toggle('selected');
  });

  // Photo upload - trip form
  const tripPhotoUpload = $('#tripPhotoUpload');
  const tripPhotoInput = $('#tripPhotoInput');

  if (tripPhotoUpload) {
    tripPhotoUpload.addEventListener('click', e => {
      if (!e.target.closest('.photo-preview-remove')) {
        tripPhotoInput.click();
      }
    });
    tripPhotoUpload.addEventListener('dragover', e => { e.preventDefault(); tripPhotoUpload.classList.add('drag-over'); });
    tripPhotoUpload.addEventListener('dragleave', () => tripPhotoUpload.classList.remove('drag-over'));
    tripPhotoUpload.addEventListener('drop', e => {
      e.preventDefault();
      tripPhotoUpload.classList.remove('drag-over');
      handlePhotoFiles(e.dataTransfer.files);
    });
  }

  tripPhotoInput?.addEventListener('change', e => {
    handlePhotoFiles(e.target.files);
    e.target.value = '';
  });

  function handlePhotoFiles(files) {
    Array.from(files).forEach(file => {
      if (!file.type.startsWith('image/')) return;
      if (file.size > 10 * 1024 * 1024) { toast('File too large (max 10MB)', 'error'); return; }

      const reader = new FileReader();
      reader.onload = ev => {
        const id = uid();
        pendingPhotos.push({ id, src: ev.target.result, name: file.name });
        renderPhotoPreview();
      };
      reader.readAsDataURL(file);
    });
  }

  function renderPhotoPreview() {
    const grid = $('#photoPreviewGrid');
    if (pendingPhotos.length > 0) {
      $('#uploadPlaceholder').style.display = 'none';
    } else {
      $('#uploadPlaceholder').style.display = '';
    }
    grid.innerHTML = pendingPhotos.map(p => `
      <div class="photo-preview-item">
        <img src="${p.src}" alt="">
        <button class="photo-preview-remove" data-removeid="${p.id}">✕</button>
      </div>
    `).join('') + (pendingPhotos.length > 0 ? `<div class="photo-preview-item" style="display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.03);border:1px dashed var(--border);cursor:pointer" onclick="document.getElementById('tripPhotoInput').click()"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted)"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></div>` : '');
  }

  document.addEventListener('click', e => {
    const rm = e.target.closest('.photo-preview-remove');
    if (rm) {
      e.stopPropagation();
      pendingPhotos = pendingPhotos.filter(p => p.id !== rm.dataset.removeid);
      renderPhotoPreview();
    }
  });

  // Trip form submit
  $('#tripForm')?.addEventListener('submit', e => {
    e.preventDefault();

    const trip = {
      id: uid(),
      name: $('#tripName').value.trim(),
      from: $('#tripFrom').value.trim(),
      to: $('#tripTo').value.trim(),
      startDate: $('#tripStart').value,
      endDate: $('#tripEnd').value,
      weather: $('#tripWeather').value,
      wind: $('#tripWind').value,
      windDir: $('#tripWindDir').value,
      seas: $('#tripSeas').value,
      distance: $('#tripDistance').value,
      portHours: $('#tripPortHours').value,
      stbdHours: $('#tripStbdHours').value,
      fuel: $('#tripFuel').value,
      speed: $('#tripSpeed').value,
      crew: $$('.crew-chip.selected').map(c => c.dataset.crewid),
      notes: $('#tripNotes').value.trim(),
      createdAt: new Date().toISOString()
    };

    trips.push(trip);

    // Save photos
    pendingPhotos.forEach(p => {
      photos.push({
        id: p.id,
        src: p.src,
        tripId: trip.id,
        caption: trip.name,
        date: trip.startDate || new Date().toISOString()
      });
    });

    save();
    toast('Voyage logged successfully!');

    // Reset form
    $('#tripForm').reset();
    pendingPhotos = [];
    renderPhotoPreview();

    navigate('trips');
  });

  // ---- Trip Detail ----
  function showTripDetail(tripId) {
    const trip = trips.find(t => t.id === tripId);
    if (!trip) return;

    navigate('tripdetail');
    $('#detailTitle').textContent = trip.name;

    const tripPhotos = photos.filter(p => p.tripId === tripId);
    const tripCrew = crew.filter(c => (trip.crew || []).includes(c.id));

    const content = $('#tripDetailContent');
    content.innerHTML = `
      <div class="detail-hero">
        <div class="detail-hero-overlay"></div>
        <div class="detail-route">
          ${esc(trip.from || 'Unknown')}
          <span class="arrow">→</span>
          ${esc(trip.to || 'Unknown')}
        </div>
        <div class="detail-date">
          ${formatDateTime(trip.startDate)}${trip.endDate ? ' — ' + formatDateTime(trip.endDate) : ''}
        </div>
      </div>

      <div class="detail-grid">
        <div class="detail-stat">
          <div class="detail-stat-label">Distance</div>
          <div class="detail-stat-value">${trip.distance || '—'} nm</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Port Hours</div>
          <div class="detail-stat-value">${trip.portHours || '—'} hrs</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Stbd Hours</div>
          <div class="detail-stat-value">${trip.stbdHours || '—'} hrs</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Fuel Used</div>
          <div class="detail-stat-value">${trip.fuel || '—'} gal</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Avg Speed</div>
          <div class="detail-stat-value">${trip.speed || '—'} kts</div>
        </div>
      </div>

      <div class="detail-grid" style="grid-template-columns: repeat(3, 1fr);">
        <div class="detail-stat">
          <div class="detail-stat-label">Weather</div>
          <div class="detail-stat-value">${weatherEmoji(trip.weather)} ${esc(trip.weather)}</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Wind</div>
          <div class="detail-stat-value">${trip.wind || '—'} kts ${trip.windDir || ''}</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Seas</div>
          <div class="detail-stat-value">${seaLabel(trip.seas)}</div>
        </div>
      </div>

      ${tripCrew.length > 0 ? `
        <div class="detail-section">
          <h3>Crew Aboard</h3>
          <div class="detail-crew-tags">
            ${tripCrew.map(c => `<span class="crew-tag">${esc(c.name)}</span>`).join('')}
          </div>
        </div>
      ` : ''}

      ${trip.notes ? `
        <div class="detail-section">
          <h3>Captain's Notes</h3>
          <div class="detail-notes">${esc(trip.notes)}</div>
        </div>
      ` : ''}

      ${tripPhotos.length > 0 ? `
        <div class="detail-section">
          <h3>Photos (${tripPhotos.length})</h3>
          <div class="detail-photos-grid">
            ${tripPhotos.map(p => `
              <div class="detail-photo" data-photosrc="${p.src}">
                <img src="${p.src}" alt="" loading="lazy">
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;

    // Delete trip handler
    const delBtn = $('#deleteTrip');
    delBtn.onclick = () => {
      if (confirm('Delete this voyage? This cannot be undone.')) {
        trips = trips.filter(t => t.id !== tripId);
        photos = photos.filter(p => p.tripId !== tripId);
        save();
        toast('Voyage deleted');
        navigate('trips');
      }
    };
  }

  // Photo lightbox
  document.addEventListener('click', e => {
    const dp = e.target.closest('.detail-photo, .gallery-item');
    if (dp) {
      const src = dp.dataset.photosrc;
      if (src) openLightbox(src);
    }
  });

  function openLightbox(src, caption) {
    $('#lightboxImg').src = src;
    $('#lightboxCaption').textContent = caption || '';
    $('#lightbox').classList.add('active');
  }

  $('#lightboxClose')?.addEventListener('click', () => $('#lightbox').classList.remove('active'));
  $('#lightbox')?.addEventListener('click', e => {
    if (e.target === $('#lightbox')) $('#lightbox').classList.remove('active');
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') $('#lightbox').classList.remove('active');
  });

  // ---- Photos Gallery ----
  function renderPhotos() {
    const container = $('#photoGallery');
    if (photos.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">📸</div><p>No photos yet. Upload some memories!</p></div>';
      return;
    }

    const sorted = [...photos].sort((a, b) => new Date(b.date) - new Date(a.date));
    container.innerHTML = sorted.map(p => `
      <div class="gallery-item" data-photosrc="${p.src}">
        <img src="${p.src}" alt="" loading="lazy">
        <div class="gallery-item-label">${esc(p.caption || formatDate(p.date))}</div>
      </div>
    `).join('');
  }

  // Gallery upload button
  $('#uploadPhotosBtn')?.addEventListener('click', () => $('#galleryPhotoInput').click());
  $('#galleryPhotoInput')?.addEventListener('change', e => {
    Array.from(e.target.files).forEach(file => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = ev => {
        photos.push({
          id: uid(),
          src: ev.target.result,
          caption: '',
          date: new Date().toISOString()
        });
        save();
        renderPhotos();
        toast('Photo added!');
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  });

  // ---- Crew ----
  function renderCrew() {
    const container = $('#crewList');
    if (crew.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">👥</div><p>No crew members added yet</p></div>';
      return;
    }

    container.innerHTML = crew.map(c => {
      const tripCount = trips.filter(t => (t.crew || []).includes(c.id)).length;
      const colors = ['#D1AF1C', '#f472b6', '#2dd4bf', '#e8c84a', '#a78bfa', '#f87171'];
      const color = colors[crew.indexOf(c) % colors.length];
      return `
        <div class="crew-card">
          <div class="crew-avatar" style="background:linear-gradient(135deg, ${color}, ${color}dd)">${initials(c.name)}</div>
          <div class="crew-info">
            <div class="crew-name">${esc(c.name)}</div>
            <div class="crew-role">${esc(c.role || 'Crew')}</div>
            <div class="crew-trips">${tripCount} voyage${tripCount !== 1 ? 's' : ''}</div>
          </div>
          <div class="crew-actions">
            <button class="crew-delete" data-deletecrew="${c.id}" title="Remove">✕</button>
          </div>
        </div>
      `;
    }).join('');
  }

  document.addEventListener('click', e => {
    const del = e.target.closest('[data-deletecrew]');
    if (del) {
      const id = del.dataset.deletecrew;
      if (confirm('Remove this crew member?')) {
        crew = crew.filter(c => c.id !== id);
        save();
        renderCrew();
        toast('Crew member removed');
      }
    }
  });

  $('#addCrewBtn')?.addEventListener('click', () => {
    showModal(`
      <h3>Add Crew Member</h3>
      <div class="form-group">
        <label>Name</label>
        <input type="text" id="modalCrewName" placeholder="e.g., Jane Smith" required>
      </div>
      <div class="form-group">
        <label>Role</label>
        <select id="modalCrewRole">
          <option value="Captain">Captain</option>
          <option value="First Mate">First Mate</option>
          <option value="Crew" selected>Crew</option>
          <option value="Guest">Guest</option>
          <option value="Engineer">Engineer</option>
        </select>
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="window._closeModal()">Cancel</button>
        <button class="btn btn-primary" id="modalCrewSave">Add</button>
      </div>
    `, () => {
      $('#modalCrewSave').addEventListener('click', () => {
        const name = $('#modalCrewName').value.trim();
        if (!name) { toast('Name is required', 'error'); return; }
        crew.push({ id: uid(), name, role: $('#modalCrewRole').value });
        save();
        closeModal();
        renderCrew();
        toast(`${name} added to crew!`);
      });
    });
  });

  // ---- Maintenance ----
  function renderMaintenance() {
    // Engine summary
    const totalPort = trips.reduce((s, t) => s + (parseFloat(t.portHours) || 0), 0);
    const totalStbd = trips.reduce((s, t) => s + (parseFloat(t.stbdHours) || 0), 0);
    const totalF = trips.reduce((s, t) => s + (parseFloat(t.fuel) || 0), 0);
    const totalEH = totalPort + totalStbd;
    $('#totalPortHours').textContent = totalPort.toFixed(1);
    $('#totalStbdHours').textContent = totalStbd.toFixed(1);
    $('#totalFuel').textContent = totalF.toFixed(1);
    $('#avgFuelRate').textContent = totalEH > 0 ? (totalF / totalEH).toFixed(1) : '0';

    const container = $('#maintenanceList');
    if (maintenance.length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-icon">🔧</div><p>No maintenance records yet</p></div>';
      return;
    }

    const sorted = [...maintenance].sort((a, b) => new Date(b.date) - new Date(a.date));
    container.innerHTML = sorted.map(m => {
      const icons = { 'engine': '⚙️', 'hull': '🚤', 'electrical': '⚡', 'plumbing': '🔧', 'rigging': '⛵', 'safety': '🔴', 'other': '📋' };
      return `
        <div class="maint-card">
          <div class="maint-icon">${icons[m.category] || '📋'}</div>
          <div class="maint-info">
            <div class="maint-title">${esc(m.title)}</div>
            <div class="maint-desc">${esc(m.description)}</div>
            <div class="maint-meta">
              <span>${formatDate(m.date)}</span>
              ${m.engine && m.engine !== 'na' ? `<span>${m.engine === 'port' ? 'Port' : m.engine === 'starboard' ? 'Stbd' : 'Both'} engine</span>` : ''}
              ${m.cost ? `<span>$${m.cost}</span>` : ''}
              ${m.hours ? `<span>${m.hours} hrs labor</span>` : ''}
            </div>
          </div>
          <button class="maint-delete" data-deletemaint="${m.id}">✕</button>
        </div>
      `;
    }).join('');
  }

  document.addEventListener('click', e => {
    const del = e.target.closest('[data-deletemaint]');
    if (del) {
      maintenance = maintenance.filter(m => m.id !== del.dataset.deletemaint);
      save();
      renderMaintenance();
      toast('Record removed');
    }
  });

  $('#addMaintenanceBtn')?.addEventListener('click', () => {
    showModal(`
      <h3>Log Maintenance</h3>
      <div class="form-group">
        <label>Title</label>
        <input type="text" id="modalMaintTitle" placeholder="e.g., Oil Change" required>
      </div>
      <div class="form-group">
        <label>Category</label>
        <select id="modalMaintCat">
          <option value="engine">Engine</option>
          <option value="hull">Hull</option>
          <option value="electrical">Electrical</option>
          <option value="plumbing">Plumbing</option>
          <option value="rigging">Rigging / Sails</option>
          <option value="safety">Safety Equipment</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div class="form-group">
        <label>Engine</label>
        <select id="modalMaintEngine">
          <option value="both">Both Engines</option>
          <option value="port">Port Engine</option>
          <option value="starboard">Starboard Engine</option>
          <option value="na">N/A</option>
        </select>
      </div>
      <div class="form-group">
        <label>Description</label>
        <textarea id="modalMaintDesc" rows="3" placeholder="What was done..."></textarea>
      </div>
      <div class="form-group">
        <label>Date</label>
        <input type="date" id="modalMaintDate" value="${new Date().toISOString().slice(0, 10)}">
      </div>
      <div class="form-group">
        <label>Cost ($)</label>
        <input type="number" id="modalMaintCost" placeholder="0" min="0" step="0.01">
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="window._closeModal()">Cancel</button>
        <button class="btn btn-primary" id="modalMaintSave">Save</button>
      </div>
    `, () => {
      $('#modalMaintSave').addEventListener('click', () => {
        const title = $('#modalMaintTitle').value.trim();
        if (!title) { toast('Title is required', 'error'); return; }
        maintenance.push({
          id: uid(),
          title,
          category: $('#modalMaintCat').value,
          description: $('#modalMaintDesc').value.trim(),
          date: $('#modalMaintDate').value,
          cost: $('#modalMaintCost').value,
          engine: $('#modalMaintEngine').value,
        });
        save();
        closeModal();
        renderMaintenance();
        toast('Maintenance logged!');
      });
    });
  });

  // ---- Settings ----
  function renderSettings() {
    $('#settVesselName').value = settings.vesselName || '';
    $('#settVesselType').value = settings.vesselType || 'powerboat';
    $('#settVesselLength').value = settings.vesselLength || '';
    $('#settVesselYear').value = settings.vesselYear || '';
    $('#settVesselMake').value = settings.vesselMake || '';
    $('#settVesselModel').value = settings.vesselModel || '';
    $('#settVesselHIN').value = settings.vesselHIN || '';
    $('#settHomePort').value = settings.homePort || '';
  }

  $('#saveSettings')?.addEventListener('click', () => {
    settings.vesselName = $('#settVesselName').value.trim();
    settings.vesselType = $('#settVesselType').value;
    settings.vesselLength = $('#settVesselLength').value;
    settings.vesselYear = $('#settVesselYear').value;
    settings.vesselMake = $('#settVesselMake').value.trim();
    settings.vesselModel = $('#settVesselModel').value.trim();
    settings.vesselHIN = $('#settVesselHIN').value.trim();
    settings.homePort = $('#settHomePort').value.trim();
    save();
    updateVesselBadge();
    toast('Settings saved!');
  });

  function updateVesselBadge() {
    const name = settings.vesselName || 'My Vessel';
    const type = settings.vesselType
      ? settings.vesselType.charAt(0).toUpperCase() + settings.vesselType.slice(1)
      : 'Set up in settings';
    $('#sidebarVesselName').textContent = name;
    $('#sidebarVesselType').textContent = settings.vesselLength ? `${type} · ${settings.vesselLength} ft` : type;
  }

  // Export / Import
  $('#exportData')?.addEventListener('click', () => {
    const data = { trips, crew, maintenance, photos, settings, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `bravolog-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(url);
    toast('Data exported!');
  });

  $('#importData')?.addEventListener('click', () => $('#importFileInput').click());
  $('#importFileInput')?.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const data = JSON.parse(ev.target.result);
        if (data.trips) trips = data.trips;
        if (data.crew) crew = data.crew;
        if (data.maintenance) maintenance = data.maintenance;
        if (data.photos) photos = data.photos;
        if (data.settings) settings = data.settings;
        save();
        toast('Data imported successfully!');
        navigate('dashboard');
      } catch {
        toast('Invalid file format', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // ---- Modal ----
  function showModal(html, onReady) {
    $('#modalContent').innerHTML = html;
    $('#modalOverlay').classList.add('active');
    if (onReady) setTimeout(onReady, 50);
  }

  function closeModal() {
    $('#modalOverlay').classList.remove('active');
  }
  window._closeModal = closeModal;

  $('#modalOverlay')?.addEventListener('click', e => {
    if (e.target === $('#modalOverlay')) closeModal();
  });

  // ---- Init ----
  renderDashboard();
  updateVesselBadge();

  // Register SW
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();
