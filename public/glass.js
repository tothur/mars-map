// Refracting glass. Each .glass element gets its own displacement map: flat in the middle,
// bending the backdrop inwards along a rounded bezel. Only Chromium runs SVG filters on
// backdrops; everywhere else the CSS blur in style.css is used unchanged.
{
  const chromium = !!navigator.userAgentData?.brands?.some(b => b.brand === 'Chromium');
  const calm = matchMedia('(prefers-reduced-transparency: reduce)').matches;
  const defs = document.getElementById('lenses');
  let n = 0;

  function bezel(w, h, r) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
    const edge = Math.min(20, w / 2, h / 2);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const depth = r - len - Math.min(Math.max(qx, qy), 0); // distance in from the rim
      const t = Math.min(1, Math.max(0, 1 - depth / edge)), bend = t * t * t;
      let nx = 0, ny = 0;
      if (len > 0) { nx = ox / len; ny = oy / len; } else if (qx > qy) nx = 1; else ny = 1;
      d[i] = 128 - Math.sign(px) * nx * bend * 127;
      d[i + 1] = 128 - Math.sign(py) * ny * bend * 127;
      d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return c.toDataURL();
  }

  function fit(el) {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h || el._lens === w + 'x' + h) return;
    el._lens = w + 'x' + h;
    const id = el._id ||= 'lens' + ++n;
    const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    document.getElementById(id)?.remove();
    defs.insertAdjacentHTML('beforeend', `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${bezel(w, h, r)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="56" xChannelSelector="R" yChannelSelector="G"/></filter>`);
    el.style.backdropFilter = `blur(7px) url(#${id}) saturate(1.7) brightness(.82)`;
  }
  if (chromium && !calm) {
    const lensRO = new ResizeObserver(es => es.forEach(e => fit(e.target)));
    document.querySelectorAll('.glass').forEach(el => lensRO.observe(el));
  }
  // The rim's highlight leans towards the pointer, as if it were the light.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
    addEventListener('pointermove', e => {
      const a = Math.atan2(e.clientY - innerHeight / 2, e.clientX - innerWidth / 2) * 180 / Math.PI;
      document.documentElement.style.setProperty('--sun', (a + 90).toFixed(0) + 'deg');
    }, { passive: true });
}
