let sdkPromise;
let loadedAk = '';

export async function renderMapPreview({ container, places, browserAk }) {
  if (!container) {
    return { status: 'fallback', userMessage: '地图容器不存在。' };
  }

  if (!Array.isArray(places) || places.length === 0) {
    container.innerHTML = '<div class="fallback-preview">选择地点后显示预览。</div>';
    return { status: 'empty', userMessage: '' };
  }

  if (!browserAk) {
    renderSvgFallback(container, places, '填写浏览器端百度地图 JS API AK 后显示百度地图底图。');
    return { status: 'fallback', userMessage: '当前显示为坐标顺序预览，未加载百度地图底图。' };
  }

  try {
    await loadBaiduSdk(browserAk);
    renderBaiduMap(container, places);
    return { status: 'ok', userMessage: '地图预览已更新。' };
  } catch {
    renderSvgFallback(container, places, '百度地图 SDK 加载失败，当前显示坐标顺序预览。');
    return { status: 'fallback', userMessage: '百度地图 SDK 加载失败，请检查浏览器端 AK 或网络。' };
  }
}

function loadBaiduSdk(ak) {
  if (window.BMapGL && loadedAk === ak) {
    return Promise.resolve();
  }

  if (sdkPromise && loadedAk === ak) {
    return sdkPromise;
  }

  loadedAk = ak;
  sdkPromise = new Promise((resolve, reject) => {
    const callbackName = `__shareYourMapBaiduReady_${Date.now()}`;
    const script = document.createElement('script');
    script.src = `https://api.map.baidu.com/api?v=1.0&type=webgl&ak=${encodeURIComponent(ak)}&callback=${callbackName}`;
    script.async = true;
    script.onerror = reject;
    window[callbackName] = () => {
      delete window[callbackName];
      resolve();
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

function renderBaiduMap(container, places) {
  container.innerHTML = '';
  const map = new window.BMapGL.Map(container);
  const points = places.map((place) => toBaiduPoint(preferredPoint(place))).filter(Boolean);
  map.centerAndZoom(points[0], 13);
  map.enableScrollWheelZoom(true);

  points.forEach((point, index) => {
    const marker = new window.BMapGL.Marker(point);
    const label = new window.BMapGL.Label(String(index + 1), {
      position: point,
      offset: new window.BMapGL.Size(-7, -30)
    });
    label.setStyle({
      color: '#fff',
      backgroundColor: '#1d6f5b',
      border: '0',
      borderRadius: '999px',
      width: '24px',
      height: '24px',
      lineHeight: '24px',
      textAlign: 'center',
      fontWeight: '700'
    });
    map.addOverlay(marker);
    map.addOverlay(label);
  });

  if (points.length > 1) {
    map.setViewport(points);
  }
}

function renderSvgFallback(container, places, message) {
  const points = places.map((place) => preferredPoint(place)).filter(Boolean);
  const bounds = boundsFor(points);
  const projected = points.map((point) => project(point, bounds));
  const markers = projected
    .map(
      (point, index) => `
        <g>
          <circle cx="${point.x}" cy="${point.y}" r="15" fill="#1d6f5b"></circle>
          <text x="${point.x}" y="${point.y + 5}" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">${index + 1}</text>
        </g>
      `
    )
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 480 300" role="img" aria-label="路线顺序坐标预览">
      <rect width="480" height="300" fill="#eef2ef"></rect>
      ${markers}
    </svg>
    <div class="fallback-preview">
      ${escapeHtml(message)}
      <ol>${places.map((place) => `<li>${escapeHtml(place.name)} · ${escapeHtml(place.area || place.city || '')}</li>`).join('')}</ol>
    </div>
  `;
}

function preferredPoint(place) {
  return place?.naviLocation || place?.location;
}

function toBaiduPoint(point) {
  if (!point) {
    return undefined;
  }
  return new window.BMapGL.Point(Number(point.lng), Number(point.lat));
}

function boundsFor(points) {
  const lngs = points.map((point) => Number(point.lng));
  const lats = points.map((point) => Number(point.lat));
  return {
    minLng: Math.min(...lngs),
    maxLng: Math.max(...lngs),
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats)
  };
}

function project(point, bounds) {
  const lngSpan = bounds.maxLng - bounds.minLng || 1;
  const latSpan = bounds.maxLat - bounds.minLat || 1;
  return {
    x: 40 + ((point.lng - bounds.minLng) / lngSpan) * 400,
    y: 260 - ((point.lat - bounds.minLat) / latSpan) * 220
  };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
