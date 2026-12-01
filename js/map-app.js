// SprayPath map page: OpenStreetMap + GPS + turn-by-turn walking directions (OSRM).
// Runs once js/data.js has loaded the chosen city's spots and tours (see DATA.ready).
window.DATA.ready(function () {
  'use strict';
  var N = window.NAV, DATA = window.DATA;
  var $ = function (id) { return document.getElementById(id); };
  var spotById = {};
  function indexSpots() { spotById = {}; window.SPOTS.forEach(function (s) { spotById[s.id] = s; }); }
  indexSpots();
  var params = new URLSearchParams(location.search);
  var userPickedCity = params.has('city');

  // ---------- Settings & saved trip (best effort) ----------
  function load(k, d) { try { var v = localStorage.getItem('spraypath.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem('spraypath.' + k, JSON.stringify(v)); } catch (e) {} }
  var opts = { voice: load('voice', true), demo: params.has('demo') || load('demo', false) };
  // Hold voice lines until the page has had a tap and the title page has gone (and its welcome sound has
  // played, see splash.js), so nothing is spoken over the ZapWorks loading screen.
  var touched = false;
  ['pointerdown', 'keydown'].forEach(function (ev) { addEventListener(ev, function () { touched = true; }, { capture: true, once: true }); });
  var speaker = N.createSpeaker({ enabled: function () { return opts.voice; },
    ready: function () { return touched && !document.getElementById('splash'); } });
  var say = function (t, o) { if (!arOpen) speaker.say(t, o); };

  // ---------- Map ----------
  var map = L.map('map', { zoomControl: false }).setView([51.515, -0.095], 13);
  var tileOpts = {
    maxZoom: 19, className: 'dark-tiles',
    // OpenStreetMap asks for a Referer; some hosts send none by default, which gets tiles refused.
    referrerPolicy: 'strict-origin-when-cross-origin',
    // ZapWorks pages are cross-origin isolated (COEP: require-corp): images from other sites only load
    // as CORS requests. OSM tile servers allow that (Access-Control-Allow-Origin: *).
    crossOrigin: 'anonymous',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  };
  var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', tileOpts).addTo(map);
  var tileErrors = 0, fallback = false;
  osm.on('tileerror', function () {
    // If the main OSM tile server refuses us, switch to the OSM France (Humanitarian) tiles.
    if (++tileErrors > 4 && !fallback) {
      fallback = true;
      map.removeLayer(osm);
      L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', Object.assign({}, tileOpts, { subdomains: 'abc' })).addTo(map);
    }
  });

  var spotMarkers = {}, markerLayer = L.layerGroup().addTo(map);
  function pinIcon(s) { return L.divIcon({ className: '', html: '<div class="spot-pin' + (window.REPORT.isGone(s) ? ' gone' : '') + '"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }); }
  function renderMarkers() {
    markerLayer.clearLayers(); spotMarkers = {};
    window.SPOTS.forEach(function (s) {
      var m = L.marker([s.lat, s.lng], { icon: pinIcon(s) }).addTo(markerLayer);
      var el = document.createElement('div');
      el.innerHTML = '<b></b><small></small><div class="pbtns"><button class="primary">Directions</button><a>📷 AR</a></div>';
      el.querySelector('b').textContent = s.name;
      el.querySelector('small').textContent = s.area;
      el.querySelector('button').onclick = function () { map.closePopup(); startTrip([s.id]); };
      el.querySelector('a').onclick = function (ev) { ev.preventDefault(); map.closePopup(); openAR(arLink(s.id)); };
      m.on('click', function () { openDetail(s); });
      spotMarkers[s.id] = m;
    });
  }
  renderMarkers();

  // ---------- Cities ----------
  // One city is loaded at a time. On the first real GPS fix we switch to the nearest city with data
  // (unless you picked one or a walk is under way); the city button opens a searchable list.
  function cityLabel() { var c = DATA.current(); $('city-btn').textContent = (c ? c.name : 'London') + ' ▾'; }
  function switchCity(id, fly) {
    if (trip.active) endTrip();
    return DATA.load(id).then(function (c) {
      indexSpots(); renderMarkers(); renderTours(); renderSpots(true); cityLabel();
      if (fly) { centredOnce = true; followPausedUntil = Date.now() + 20000; map.setView([c.lat, c.lng], 13); }
      setGps(c.name + ' · ' + c.spots + ' spots · ' + c.tours + ' tours');
      return c;
    });
  }
  function maybeSwitchCity() {
    if (!pos || opts.demo || userPickedCity || trip.active || maybeSwitchCity.done) return;
    maybeSwitchCity.done = true;
    var near = DATA.nearestCity(pos), cur = DATA.current();
    if (near && cur && near.id !== cur.id && DATA.dist(pos, near) < 60000 && DATA.dist(pos, near) < DATA.dist(pos, cur)) switchCity(near.id, false);
  }
  function renderCityList(q) {
    var list = DATA.all().slice(), ref = pos || DATA.current();
    q = (q || '').trim().toLowerCase();
    if (q) list = list.filter(function (c) { return (c.name + ' ' + c.country).toLowerCase().indexOf(q) >= 0; });
    else if (ref) list.sort(function (a, b) { return DATA.dist(ref, a) - DATA.dist(ref, b); });
    $('city-list').innerHTML = '';
    list.slice(0, 60).forEach(function (c) {
      var b = document.createElement('button');
      b.innerHTML = '<b></b><small></small>';
      b.querySelector('b').textContent = c.name + (c.country ? ', ' + c.country : '');
      b.querySelector('small').textContent = c.spots + ' spots · ' + c.tours + ' tours' + (ref ? ' · ' + N.fmtDist(DATA.dist(ref, c)) + ' away' : '');
      b.onclick = function () { userPickedCity = true; $('city-picker').classList.add('hidden'); switchCity(c.id, true); };
      $('city-list').appendChild(b);
    });
    if (!list.length) $('city-list').innerHTML = '<p class="credit">No city found. Street art is added from OpenStreetMap: map some in your city and it will appear here.</p>';
  }
  $('city-btn').onclick = function () { $('city-picker').classList.remove('hidden'); $('city-search').value = ''; renderCityList(''); $('city-search').focus(); };
  $('city-close').onclick = function () { $('city-picker').classList.add('hidden'); };
  $('city-search').oninput = function () { renderCityList($('city-search').value); };

  var you = null, youAcc = null, routeLine = null, routeCasing = null;
  var follow = true, followPausedUntil = 0, centredOnce = false;
  map.on('dragstart', function () { followPausedUntil = Date.now() + 15000; });
  $('btn-locate').onclick = function () {
    followPausedUntil = 0; follow = true;
    if (pos) centreOn([pos.lat, pos.lng], Math.max(map.getZoom(), 17), true);
  };

  // Centre a point in the part of the map you can see (above the bottom panel).
  function centreOn(ll, zoom, animate) {
    zoom = zoom || map.getZoom();
    var sheetH = sheetHidden ? 0 : ($('sheet').offsetHeight || 0);
    var pt = map.project(ll, zoom).add([0, sheetH / 2]);
    map.setView(map.unproject(pt, zoom), zoom, { animate: !!animate });
  }

  function drawYou() {
    if (!pos) return;
    var ll = [pos.lat, pos.lng];
    if (!you) {
      you = L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="you"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 1000 }).addTo(map);
      youAcc = L.circle(ll, { radius: pos.acc || 20, color: '#3dd6ff', weight: 1, fillOpacity: 0.1 }).addTo(map);
    } else { you.setLatLng(ll); youAcc.setLatLng(ll).setRadius(Math.min(pos.acc || 20, 200)); }
    // Centre on you at the first fix, then keep following you (paused for 15 s whenever you drag the map).
    if (!centredOnce) { centredOnce = true; centreOn(ll, trip.active ? Math.max(map.getZoom(), 16) : 16); return; }
    if (follow && Date.now() > followPausedUntil) centreOn(ll, null, true);
  }

  // ---------- Position: GPS or demo walk ----------
  var pos = null, watchId = null;
  function setGps(t) { $('gps-chip').textContent = t; }
  function emit(p) { pos = p; drawYou(); onPosition(); maybeSwitchCity(); }
  function startGPS() {
    if (watchId !== null) return;
    if (!('geolocation' in navigator)) { setGps('No GPS on this device: try Demo walk'); return; }
    watchId = navigator.geolocation.watchPosition(function (g) {
      emit({ lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy,
        heading: g.coords.speed > 0.6 && isFinite(g.coords.heading) ? g.coords.heading : null });
    }, function (err) { setGps('Location unavailable: ' + err.message); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  }
  function stopGPS() { if (watchId !== null) navigator.geolocation.clearWatch(watchId); watchId = null; }

  var sim = { timer: null, path: [], i: 0, speed: 1.4 * 4 };
  function simStart(start) { clearInterval(sim.timer); emit({ lat: start.lat, lng: start.lng, acc: 5, heading: null }); sim.timer = setInterval(simTick, 1000); }
  function simFollow(coords) { sim.path = coords.map(N.ll); sim.i = 0; }
  function simTick() {
    if (!pos || sim.i >= sim.path.length) return;
    var left = sim.speed, cur = { lat: pos.lat, lng: pos.lng }, h = pos.heading;
    while (left > 0 && sim.i < sim.path.length) {
      var tgt = sim.path[sim.i], d = N.dist(cur, tgt);
      if (d <= left) { left -= d; cur = tgt; sim.i++; continue; }
      h = N.bearing(cur, tgt);
      cur = { lat: cur.lat + (tgt.lat - cur.lat) * left / d, lng: cur.lng + (tgt.lng - cur.lng) * left / d };
      left = 0;
    }
    emit({ lat: cur.lat, lng: cur.lng, acc: 5, heading: h });
  }
  function simStop() { clearInterval(sim.timer); sim.timer = null; sim.path = []; }

  // ---------- Trip / turn-by-turn ----------
  var trip = { active: false, queue: [], idx: 0, route: null, step: 1, announced: {}, arrived: false, routing: false, rerouteAt: 0, offCount: 0 };
  function currentSpot() { return spotById[trip.queue[trip.idx]]; }
  // ---------- Reports: gone / changed / wrong place ----------
  var reportSpot = null, reportKind = null;
  function openReport(spot) {
    reportSpot = spot; reportKind = null;
    $('report-title').textContent = 'What’s happened to “' + spot.name + '”?';
    var box = $('report-kinds'); box.innerHTML = '';
    Object.keys(window.REPORT.KINDS).forEach(function (k) {
      var b = document.createElement('button'); b.textContent = window.REPORT.KINDS[k].label; b.setAttribute('aria-pressed', 'false');
      b.onclick = function () { reportKind = k; [].forEach.call(box.children, function (c) { c.setAttribute('aria-pressed', c === b); }); };
      box.appendChild(b);
    });
    $('report-extra').value = ''; $('report-done').classList.add('hidden'); $('report-send').disabled = false; $('report-send').textContent = 'Send report';
    $('report').classList.remove('hidden');
  }
  function closeReport() { $('report').classList.add('hidden'); reportSpot = null; }
  function afterReport(spot) {
    if (spotMarkers[spot.id]) spotMarkers[spot.id].setIcon(pinIcon(spot));
    renderSpots(true);
    if (detailSpot === spot) { var rs = window.REPORT.status(spot); $('detail-status').textContent = rs ? '⚑ ' + rs : ''; $('detail-status').classList.toggle('hidden', !rs); }
  }
  $('report-cancel').onclick = closeReport;
  $('report-send').onclick = function () {
    if (!reportSpot || !reportKind) { $('report-done').textContent = 'Pick one of the options first.'; $('report-done').classList.remove('hidden'); return; }
    var spot = reportSpot, kind = reportKind, extra = $('report-extra').value.trim();
    $('report-send').disabled = true; $('report-send').textContent = 'Sending…';
    var already = window.REPORT.get(spot.id);
    var p = (already && already.note) ? Promise.resolve(already.note) : window.REPORT.send(spot, kind, extra);
    p.then(function (noteId) {
      window.REPORT.remember(spot.id, kind, noteId);
      $('report-done').textContent = kind === 'ok' ? 'Thanks! Good to know it’s still there.' : 'Thanks, reported. Local mappers will check it and the map will update.';
      $('report-done').classList.remove('hidden'); $('report-send').textContent = 'Sent ✓';
      afterReport(spot);
      setTimeout(closeReport, 1800);
    }).catch(function (e) {
      window.REPORT.remember(spot.id, kind, null);          // keep it on this phone even if OSM was unreachable
      $('report-done').textContent = 'Saved on this phone; OpenStreetMap could not be reached (' + (e.message || e) + ').';
      $('report-done').classList.remove('hidden'); $('report-send').textContent = 'Saved';
      afterReport(spot);
      setTimeout(closeReport, 2500);
    });
  };
  // the AR view (in its frame) asks us to open the dialog for its target
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'spraypath-report') return;
    var spot = spotById[e.data.spot]; if (spot) openReport(spot);
  });

  // ---------- One piece of art: picture, paragraph, find out more ----------
  var detailSpot = null;
  function showArt(spot, els) {
    // els: { pic, img, credit, text, src, more }
    var intro = els === detailEls ? spot.blurb.replace(/^You've reached /, '').replace(/^You're at /, '') : spot.blurb;
    els.text.textContent = intro; els.text.classList.add('loading');
    els.pic.classList.add('hidden'); if (els.src) els.src.textContent = ''; els.more.classList.add('hidden');
    window.WIKI.lookup(spot).then(function (info) {
      if (detailSpot !== spot && els === detailEls) return;          // user moved on
      els.text.classList.remove('loading');
      els.text.textContent = info.text && info.text !== spot.blurb ? info.text : intro;
      if (info.artistText && info.text === spot.blurb) els.text.textContent = intro + ' About the artist: ' + info.artistText;
      if (info.image) {
        els.img.onload = function () { els.pic.classList.remove('hidden'); };
        els.img.onerror = function () { els.pic.classList.add('hidden'); };
        els.img.src = info.image; els.credit.textContent = info.credit || (info.source === 'Wikipedia' ? 'Wikipedia' : '');
      }
      if (els.src) els.src.textContent = info.source === 'Wikipedia' ? 'From Wikipedia (CC BY-SA)' : info.source === 'Wikimedia Commons' || info.source === 'Wikidata' ? 'Picture: Wikimedia Commons' : info.source === 'Wikipedia (artist)' ? 'Artist: Wikipedia (CC BY-SA)' : 'Street art changes fast; details from OpenStreetMap';
      els.more.href = info.url; els.more.textContent = (info.source === 'Search the web' ? 'Search the web' : 'Find out more') + ' ↗'; els.more.classList.remove('hidden');
    });
  }
  var detailEls = { pic: $('detail-pic'), img: $('detail-img'), credit: $('detail-credit'), text: $('detail-text'), src: $('detail-src'), more: $('detail-more') };
  function openDetail(spot) {
    detailSpot = spot;
    $('detail-name').textContent = spot.name;
    var meta = [spot.area].concat(spot.tags || []).filter(Boolean).join(' · ');
    $('detail-meta').textContent = meta;
    showArt(spot, detailEls);
    $('browse').classList.add('hidden'); $('nav').classList.add('hidden'); $('detail').classList.remove('hidden');
    $('detail-back').textContent = trip.active ? '← Back to directions' : '← Back';
    var rs = window.REPORT.status(spot);
    $('detail-status').textContent = rs ? '⚑ ' + rs : ''; $('detail-status').classList.toggle('hidden', !rs);
    $('detail-report').onclick = function () { openReport(spot); };
    setSheet(false); sheet.scrollTop = 0;
    // keep the chosen pin, and its neighbours, in the part of the map above the panel
    setTimeout(function () { centreOn([spot.lat, spot.lng], Math.max(map.getZoom(), 16), true); }, 50);
  }
  function closeDetail() {
    $('detail').classList.add('hidden');
    if (trip.active) $('nav').classList.remove('hidden'); else $('browse').classList.remove('hidden');
    detailSpot = null;
  }
  $('detail-back').onclick = closeDetail;
  $('detail-go').onclick = function () { var s = detailSpot; closeDetail(); if (s) startTrip([s.id]); };
  $('detail-ar').onclick = function () { if (detailSpot) openAR(arLink(detailSpot.id)); };
  $('nav-target').onclick = function () { if (trip.active) openDetail(currentSpot()); };

  // AR opens in a frame over the map (no page reload, so ZapWorks' screen stays away); closing it brings
  // the SprayPath title back with a "Next tour" button.
  var arOpen = false;
  function openAR(url) {
    var f = $('ar-frame');
    f.src = url + '&embed=1'; f.hidden = false; arOpen = true;
    speaker.cancel();
  }
  function closeAR() {
    var f = $('ar-frame');
    f.hidden = true; f.src = 'about:blank'; arOpen = false;
    if (!window.spraySplash) { if (trip.active) endTrip(); return; }
    window.spraySplash.show({
      eyebrow: 'WELCOME BACK', sub: 'Pick your next walk', button: 'Next tour',
      onBegin: function () { if (trip.active) endTrip(); setSheet(false); },
      onBack: trip.active ? function () {} : null,
    });
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'spraypath-close') return;
    closeAR();
  });

  function arLink(id) {
    var q = (window.SP_ENGINE === 'zappar' ? 'ar.html' : 'ar-web.html') + '?spot=' + encodeURIComponent(id) + '&city=' + encodeURIComponent(DATA.current().id);
    if (pos) q += '&lat=' + pos.lat.toFixed(6) + '&lng=' + pos.lng.toFixed(6);
    if (opts.demo) q += '&demo=1';
    return q;
  }

  function startTrip(ids, resumeIdx) {
    $('detail').classList.add('hidden'); detailSpot = null;
    $('story-pic').classList.add('hidden'); $('story-more').classList.add('hidden'); $('story-report').classList.add('hidden');
    trip.active = true; trip.queue = ids; trip.idx = resumeIdx || 0;
    save('trip', { queue: ids, idx: trip.idx });
    $('browse').classList.add('hidden');
    $('nav').classList.remove('hidden');
    follow = true; followPausedUntil = 0;
    if (!resumeIdx) say(ids.length > 1 ? 'Starting a ' + ids.length + ' stop street art walk.' : "Let's go to " + spotById[ids[0]].name + '.', { interrupt: true });
    if (opts.demo && !pos) {
      var first = currentSpot();
      simStart(window.DEMO_STARTS.reduce(function (a, b) { return N.dist(b, first) < N.dist(a, first) ? b : a; }));
    }
    beginLeg();
  }

  function beginLeg() {
    var spot = currentSpot();
    Object.assign(trip, { route: null, step: 1, announced: {}, arrived: false, offCount: 0, rerouteAt: 0 });
    save('trip', { queue: trip.queue, idx: trip.idx });
    $('nav-target').textContent = (trip.queue.length > 1 ? 'STOP ' + (trip.idx + 1) + ' OF ' + trip.queue.length + ' · ' : '') + spot.name.toUpperCase();
    $('story').classList.add('hidden'); $('story-pic').classList.add('hidden'); $('story-more').classList.add('hidden');
    $('btn-next').classList.add('hidden');
    $('turn-instr').textContent = pos ? 'Finding a walking route…' : 'Waiting for GPS…';
    $('turn-dist').textContent = '–';
    $('nav-summary').textContent = '';
    $('btn-ar').href = arLink(spot.id);
    $('btn-ar').onclick = function (ev) { ev.preventDefault(); openAR(arLink(spot.id)); };
    Object.keys(spotMarkers).forEach(function (id) {
      spotMarkers[id].setIcon(L.divIcon({ className: '', html: '<div class="spot-pin' + (id === spot.id ? ' target' : '') + '"></div>',
        iconSize: id === spot.id ? [22, 22] : [16, 16], iconAnchor: id === spot.id ? [11, 11] : [8, 8] }));
    });
    clearRoute();
    if (pos) reroute(true);
  }

  function clearRoute() {
    if (routeLine) { map.removeLayer(routeLine); map.removeLayer(routeCasing); routeLine = routeCasing = null; }
    $('steps').innerHTML = '';
  }

  function reroute(first) {
    if (trip.routing || !pos) return;
    trip.routing = true; trip.rerouteAt = Date.now();
    var spot = currentSpot();
    N.fetchRoute(pos, spot).then(function (route) {
      if (!trip.active || currentSpot() !== spot) return;
      Object.assign(trip, { route: route, step: 1, announced: {}, offCount: 0 });
      // hand the route to the AR view (same session storage), so it never has to ask the routing server itself
      try { sessionStorage.setItem('spraypath.route.' + spot.id, JSON.stringify({ at: Date.now(), route: route })); } catch (e) {}
      clearRoute();
      var latlngs = route.geometry.coordinates.map(function (c) { return [c[1], c[0]]; });
      routeCasing = L.polyline(latlngs, { color: '#000', weight: 10, opacity: 0.5 }).addTo(map);
      routeLine = L.polyline(latlngs, { color: '#ff3d7f', weight: 6, opacity: 0.95 }).addTo(map);
      if (first) { map.fitBounds(routeLine.getBounds(), { paddingTopLeft: [30, 90], paddingBottomRight: [30, Math.round(innerHeight * 0.45)] }); followPausedUntil = Date.now() + 6000; }
      renderSteps();
      if (opts.demo) simFollow(route.geometry.coordinates);
      var s0 = route.legs[0].steps[0];
      say(first ? spot.name + ' is ' + N.sayDist(route.distance) + ' away, about ' + N.walkMins(route.distance) + ' minutes. ' + N.stepText(s0) + '.'
                : 'Rerouting. ' + N.stepText(s0) + '.');
    }).catch(function () {
      trip.route = null;
      clearRoute();
      routeLine = L.polyline([[pos.lat, pos.lng], [spot.lat, spot.lng]], { color: '#ff3d7f', weight: 4, dashArray: '8 8' }).addTo(map);
      routeCasing = L.polyline([], {}).addTo(map);
      if (opts.demo) simFollow([[spot.lng, spot.lat]]);
      if (first) say(spot.name + ' is ' + N.sayDist(N.dist(pos, spot)) + ' away, to the ' + N.compassWord(N.bearing(pos, spot)) + '.');
    }).then(function () { trip.routing = false; onPosition(); });
  }

  function renderSteps() {
    var ol = $('steps');
    ol.innerHTML = '';
    trip.route.legs[0].steps.forEach(function (s, i) {
      if (i === 0) return;
      var li = document.createElement('li');
      li.innerHTML = '<span class="t"></span><span class="d"></span>';
      li.querySelector('.t').textContent = N.stepText(s);
      li.querySelector('.d').textContent = i < trip.route.legs[0].steps.length - 1 ? N.fmtDist(s.distance) : '';
      ol.appendChild(li);
    });
  }
  function highlightStep() {
    var lis = $('steps').children;
    for (var i = 0; i < lis.length; i++) {
      lis[i].className = i + 1 < trip.step ? 'done' : i + 1 === trip.step ? 'current' : '';
    }
  }

  var TURN_ANGLE = { 'sharp left': -135, left: -90, 'slight left': -45, straight: 0, 'slight right': 45, right: 90, 'sharp right': 135, uturn: 180 };
  function setTurnIcon(step) {
    var m = step && step.maneuver, a = 0;
    if (m && m.type !== 'arrive') a = TURN_ANGLE[m.modifier || 'straight'] || 0;
    $('turn-icon').querySelector('svg').style.transform = 'rotate(' + a + 'deg)';
    $('turn-icon').style.background = m && m.type === 'arrive' ? 'var(--ok)' : 'var(--accent)';
  }

  function onPosition() {
    if (!pos) return;
    setGps(opts.demo ? 'Demo walk' : 'GPS ±' + Math.round(pos.acc) + ' m');
    if (!trip.active) { renderSpots(); if (!renderTours.live) { renderTours.live = true; renderTours(); } return; }
    if (trip.arrived) return;
    if (!trip.route && !trip.routing && !trip.rerouteAt) { reroute(true); return; }

    var spot = currentSpot(), toSpot = N.dist(pos, spot);
    var steps = trip.route && trip.route.legs[0].steps;
    // Arrived: close to the wall, or standing at the end of the route (the road can be 20-40 m from the wall).
    var atEnd = steps && N.dist(pos, N.ll(steps[steps.length - 1].maneuver.location)) < 12;
    if (toSpot < 25 || (atEnd && toSpot < 60)) { arrive(spot); return; }
    if (steps) {
      while (trip.step < steps.length - 1 && N.dist(pos, N.ll(steps[trip.step].maneuver.location)) < 15) trip.step++;
      var s = steps[trip.step], dNext = N.dist(pos, N.ll(s.maneuver.location));
      var rem = N.remainingOnRoute(pos, steps, trip.step), instr = N.stepText(s);
      $('turn-dist').textContent = N.fmtDist(dNext);
      $('turn-instr').textContent = instr;
      $('nav-summary').textContent = N.fmtDist(rem) + ' to go · ' + N.fmtMins(rem) + ' · arrive ' +
        new Date(Date.now() + rem / 1.3 * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      setTurnIcon(s);
      highlightStep();
      if (dNext > 60 && !trip.announced[trip.step + 'far'] && s.maneuver.type !== 'arrive' && steps[trip.step - 1].distance > 120) {
        trip.announced[trip.step + 'far'] = true;
        say('In ' + N.sayDist(dNext) + ', ' + N.lc(instr) + '.');
      }
      if (dNext <= 30 && !trip.announced[trip.step + 'now']) {
        trip.announced[trip.step + 'now'] = trip.announced[trip.step + 'far'] = true;
        say(s.maneuver.type === 'arrive' ? spot.name + ' is just ahead.' : instr + ' now.');
        N.buzz([80, 60, 80]);
      }
      // More than 40 m off the route for three fixes in a row → new route.
      var c = trip.route.geometry.coordinates, off = Infinity;
      for (var i = 1; i < c.length; i++) off = Math.min(off, N.distToSeg(pos, N.ll(c[i - 1]), N.ll(c[i])));
      trip.offCount = off > 40 && pos.acc < 35 ? trip.offCount + 1 : 0;
      if (trip.offCount >= 3 && Date.now() - trip.rerouteAt > 20000) reroute(false);
    } else {
      $('turn-dist').textContent = N.fmtDist(toSpot);
      $('turn-instr').textContent = 'Head ' + N.compassWord(N.bearing(pos, spot)) + ' (straight line)';
      $('nav-summary').textContent = N.fmtMins(toSpot * 1.3);
      setTurnIcon(null);
    }
  }

  function arrive(spot) {
    trip.arrived = true;
    showArt(spot, { pic: $('story-pic'), img: $('story-img'), credit: $('story-credit'), text: $('story'), src: null, more: $('story-more') });
    $('story-report').classList.remove('hidden'); $('story-report').onclick = function () { openReport(spot); };
    N.buzz([200, 100, 200]);
    $('turn-dist').textContent = "You've arrived";
    $('turn-instr').textContent = spot.name;
    $('nav-summary').textContent = spot.area;
    setTurnIcon({ maneuver: { type: 'arrive' } });
    $('story').textContent = spot.blurb;
    $('story').classList.remove('hidden');
    var more = trip.idx < trip.queue.length - 1;
    $('btn-next').classList.toggle('hidden', !more);
    say(spot.blurb, { interrupt: true });
    if (more) say('Tap next stop when you are ready for ' + spotById[trip.queue[trip.idx + 1]].name + '.');
    else if (trip.queue.length > 1) say("That's the end of the walk. Thanks for exploring London's street art.");
    if (opts.demo) sim.path = [];
  }

  function nextStop(skip) {
    if (trip.idx >= trip.queue.length - 1) { if (skip) say('That was the last stop.'); return; }
    trip.idx++;
    say('Next stop: ' + currentSpot().name + '.', { interrupt: true });
    beginLeg();
  }

  function endTrip() {
    trip.active = false; trip.route = null; trip.rerouteAt = 0;
    save('trip', null);
    speaker.cancel();
    clearRoute();
    if (opts.demo) { simStop(); pos = null; if (you) { map.removeLayer(you); map.removeLayer(youAcc); you = youAcc = null; } }
    Object.keys(spotMarkers).forEach(function (id) {
      spotMarkers[id].setIcon(L.divIcon({ className: '', html: '<div class="spot-pin"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }));
    });
    $('nav').classList.add('hidden');
    $('browse').classList.remove('hidden');
    renderSpots();
  }

  $('btn-next').onclick = function () { nextStop(); };
  $('btn-skip').onclick = function () { nextStop(true); };
  $('btn-end').onclick = endTrip;
  $('btn-steps').onclick = function () { $('steps').classList.toggle('hidden'); };

  // ---------- Browse ----------
  function syncSettings() {
    $('opt-voice').setAttribute('aria-pressed', opts.voice);
    $('opt-voice').textContent = opts.voice ? '🔊' : '🔇';
    $('opt-demo').setAttribute('aria-pressed', opts.demo);
  }
  $('opt-voice').onclick = function () { opts.voice = !opts.voice; save('voice', opts.voice); syncSettings(); if (opts.voice) say('Voice directions on.', { interrupt: true }); else speaker.cancel(); };
  $('opt-demo').onclick = function () {
    opts.demo = !opts.demo; save('demo', opts.demo); syncSettings();
    centredOnce = false;
    if (opts.demo) { stopGPS(); pos = null; setGps('Demo walk: pick a tour or spot'); }
    else { setGps('Finding your location…'); startGPS(); }
    renderSpots();
  };

  // Tours nearest to you (or to the city centre) first; big cities have many, so show 24 and a "more" button.
  var toursShown = 24;
  function renderTours() {
    var ref = (pos && !opts.demo) ? pos : DATA.current();
    var tours = window.TOURS.map(function (t) {
      var first = spotById[t.stops[0]];
      return { t: t, d: ref && first ? N.dist(ref, first) : 0 };
    });
    tours.sort(function (a, b) { return a.d - b.d; });
    $('tours').innerHTML = '';
    tours.slice(0, toursShown).forEach(function (x) {
      var t = x.t, b = document.createElement('button');
      b.className = 'tour';
      b.innerHTML = '<b></b><small></small>';
      b.querySelector('b').textContent = t.name;
      b.querySelector('small').textContent = t.stops.length + ' stops · ' + t.desc;
      b.onclick = function () { startTrip(t.stops); };
      $('tours').appendChild(b);
    });
    if (tours.length > toursShown) {
      var more = document.createElement('button');
      more.className = 'tour more';
      more.textContent = 'Show ' + (tours.length - toursShown) + ' more tours';
      more.onclick = function () { toursShown += 48; renderTours(); };
      $('tours').appendChild(more);
    }
    $('tours-h').textContent = 'Walking tours' + (tours.length ? ' · ' + tours.length : '');
  }
  renderTours();

  var lastListAt = 0, lastListLive = false;
  function renderSpots(force) {
    var live = !!pos && !opts.demo;
    // Re-sort at most every 3 s, but always redraw when distances first become available.
    if (!force && live === lastListLive && Date.now() - lastListAt < 3000 && $('spots').children.length) return;
    lastListAt = Date.now(); lastListLive = live;
    var ref = live ? pos : DATA.current();
    var list = window.SPOTS.map(function (s) { return { s: s, d: ref ? N.dist(ref, s) : null }; });
    if (ref) list.sort(function (a, b) { return a.d - b.d; });
    $('spots').innerHTML = '';
    list.slice(0, 40).forEach(function (x) {
      var b = document.createElement('button');
      b.className = 'spot';
      b.innerHTML = '<div class="meta"><b></b><small></small></div><span class="dist"></span>';
      b.querySelector('b').textContent = x.s.name;
      b.querySelector('small').textContent = x.s.area + ' · ' + x.s.tags.join(', ');
      var rs = window.REPORT.status(x.s);
      if (rs) { var st = document.createElement('div'); st.className = 'status'; st.textContent = '⚑ ' + rs; b.querySelector('.meta').appendChild(st); }
      b.querySelector('.dist').textContent = live ? N.fmtDist(x.d) : '→';
      b.onclick = function () { openDetail(x.s); };
      $('spots').appendChild(b);
    });
    if (list.length > 40) {
      var p = document.createElement('p'); p.className = 'credit';
      p.textContent = 'Showing the nearest 40 of ' + list.length + ' spots in ' + DATA.current().name + '. All of them are on the map.';
      $('spots').appendChild(p);
    }
    $('spots-h').textContent = live ? 'Nearest street art' : 'Street art in ' + DATA.current().name;
  }

  // ---------- Bottom sheet: swipe down to hide ----------
  var sheetHidden = false, sheet = $('sheet');
  function setSheet(hidden) {
    sheetHidden = hidden;
    sheet.classList.toggle('hidden-sheet', hidden);
    $('sheet-tab').classList.toggle('show', hidden);
    sheet.style.transform = '';
  }
  (function () {
    var y0 = null, dy = 0, dragging = false;
    sheet.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; dy = 0; dragging = sheet.scrollTop <= 0; }, { passive: true });
    sheet.addEventListener('touchmove', function (e) {
      if (y0 === null || !dragging) return;
      dy = e.touches[0].clientY - y0;
      if (dy > 0) { sheet.classList.add('dragging'); sheet.style.transform = 'translateY(' + dy + 'px)'; if (e.cancelable) e.preventDefault(); }
    }, { passive: false });
    sheet.addEventListener('touchend', function () {
      sheet.classList.remove('dragging');
      if (dragging && dy > 70) setSheet(true); else sheet.style.transform = '';
      y0 = null; dragging = false;
    });
    var ty = null;
    $('sheet-tab').addEventListener('touchstart', function (e) { ty = e.touches[0].clientY; }, { passive: true });
    $('sheet-tab').addEventListener('touchmove', function (e) { if (ty !== null && ty - e.touches[0].clientY > 30) { setSheet(false); ty = null; } }, { passive: true });
    $('sheet-tab').onclick = function () { setSheet(false); };
    $('sheet').querySelector('.grab-area').onclick = function () { setSheet(true); };
  })();

  // ---------- Start ----------
  syncSettings(); cityLabel();
  renderSpots();
  if (opts.demo) setGps('Demo walk: pick a tour or spot'); else startGPS();
  var saved = load('trip', null);
  var pre = params.get('tour') ? (window.TOURS.find(function (t) { return t.id === params.get('tour'); }) || {}).stops
          : spotById[params.get('spot')] ? [params.get('spot')] : null;
  if (pre) startTrip(pre);
  else if (saved && saved.queue && saved.queue.every(function (id) { return spotById[id]; })) startTrip(saved.queue, saved.idx);
  window.sprayReady = true;
});
