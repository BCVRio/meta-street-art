// Camera feed and motion sensors without Zappar: the rear camera plays in a <video> behind the transparent
// A-Frame scene, and A-Frame's look-controls turn the camera with the phone (magic-window tracking). The
// compass (js/nav.js) gives absolute heading as before. Used by ar-web.html (the spraypath.bcvr.io build).
window.WEBCAM = (function () {
  'use strict';
  var state = { frames: 0, started: false, error: '', stream: null };
  var video = null;
  function countFrames() {
    if (!video) return;
    if (video.requestVideoFrameCallback) {
      var tick = function () { state.frames++; video.requestVideoFrameCallback(tick); };
      video.requestVideoFrameCallback(tick);
    } else {
      setInterval(function () { if (!video.paused && video.readyState >= 2) state.frames++; }, 33);
    }
  }
  function start() {
    if (state.started) return Promise.resolve();
    video = document.getElementById('feed');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { state.error = 'no camera access in this browser'; return Promise.reject(new Error(state.error)); }
    var want = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
    return navigator.mediaDevices.getUserMedia(want).then(function (stream) {
      state.stream = stream; video.srcObject = stream;
      return video.play().catch(function () {});
    }).then(function () {
      state.started = true; countFrames();
      document.body.classList.add('camera-on');
    }).catch(function (e) { state.error = e && e.name === 'NotAllowedError' ? 'camera permission denied' : (e && e.message) || 'camera failed'; throw e; });
  }
  // iOS needs a tap for motion sensors; tell A-Frame's look-controls once we have them.
  function motion() {
    var sc = document.querySelector('a-scene');
    if (window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission) {
      return DeviceOrientationEvent.requestPermission().then(function (r) {
        if (r === 'granted') { sc.emit('deviceorientationpermissiongranted'); var c = sc.components['device-orientation-permission-ui']; if (c) c.permissionGranted = true; }
        return r;
      }).catch(function () { return 'denied'; });
    }
    return Promise.resolve('granted');
  }
  // Pause the camera when the page is hidden (battery), resume when back.
  document.addEventListener('visibilitychange', function () {
    if (!video || !state.stream) return;
    state.stream.getVideoTracks().forEach(function (t) { t.enabled = !document.hidden; });
    if (!document.hidden) video.play().catch(function () {});
  });
  return { state: state, start: start, motion: motion };
})();
