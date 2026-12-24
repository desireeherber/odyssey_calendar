(function () {
  function hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }

  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    return [h, max === 0 ? 0 : d / max, max];
  }

  function toHex(r, g, b) {
    return '#' + [r, g, b].map(function (n) { return n.toString(16).padStart(2, '0'); }).join('');
  }

  function parseHex(str) {
    const m = String(str).trim().match(/^#?([0-9a-fA-F]{6})$/);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  document.querySelectorAll('[data-colorpicker]').forEach(function (root) {
    const canvas = root.querySelector('.cp-wheel');
    const slider = root.querySelector('.cp-value');
    const hexInput = root.querySelector('.cp-hex');
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const cx = size / 2, cy = size / 2, radius = size / 2 - 5;
    let h = 0, s = 1, v = 1;

    function draw() {
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = x - cx, dy = y - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const idx = (y * size + x) * 4;
          if (dist > radius) { img.data[idx + 3] = 0; continue; }
          const hue = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
          const sat = Math.min(dist / radius, 1);
          const rgb = hsvToRgb(hue, sat, v);
          img.data[idx] = rgb[0];
          img.data[idx + 1] = rgb[1];
          img.data[idx + 2] = rgb[2];
          img.data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const angle = h * Math.PI / 180;
      const rr = s * radius;
      const mx = cx + Math.cos(angle) * rr;
      const my = cy + Math.sin(angle) * rr;
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#3a2c22';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    function syncHex() {
      const rgb = hsvToRgb(h, s, v);
      hexInput.value = toHex(rgb[0], rgb[1], rgb[2]);
    }

    function setFromHex() {
      const rgb = parseHex(hexInput.value);
      if (!rgb) return;
      const hsv = rgbToHsv(rgb[0], rgb[1], rgb[2]);
      h = hsv[0]; s = hsv[1]; v = hsv[2];
      slider.value = Math.round(v * 100);
    }

    function pick(ev) {
      const rect = canvas.getBoundingClientRect();
      const x = (ev.clientX - rect.left) * (size / rect.width);
      const y = (ev.clientY - rect.top) * (size / rect.height);
      const dx = x - cx, dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      s = Math.min(dist / radius, 1);
      draw();
      syncHex();
    }

    let dragging = false;
    canvas.addEventListener('pointerdown', function (ev) {
      dragging = true;
      canvas.setPointerCapture(ev.pointerId);
      pick(ev);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (dragging) pick(ev);
    });
    canvas.addEventListener('pointerup', function () { dragging = false; });
    slider.addEventListener('input', function () {
      v = Number(slider.value) / 100;
      draw();
      syncHex();
    });
    hexInput.addEventListener('change', function () {
      setFromHex();
      draw();
      syncHex();
    });

    setFromHex();
    draw();
    syncHex();
  });
})();
