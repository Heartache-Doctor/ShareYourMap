import { buildPlaceListText, getRouteCodeFromUrl, parseViewerRoute } from './viewer-flow.js';
import { trackUsageEvent } from './api-client.js';

const els = {
  codeInput: document.querySelector('#route-code-input'),
  parseCode: document.querySelector('#parse-code'),
  parseStatus: document.querySelector('#parse-status'),
  routeOutput: document.querySelector('#route-output'),
  routeTitle: document.querySelector('#route-title'),
  routeMeta: document.querySelector('#route-meta'),
  placesList: document.querySelector('#viewer-places-list'),
  segmentsList: document.querySelector('#navigation-segments'),
  copyPlaces: document.querySelector('#copy-places'),
  copyStatus: document.querySelector('#copy-status')
};

const state = {
  parsed: undefined
};

const initialRouteCode = getRouteCodeFromUrl(new URL(window.location.href));

bindEvents();
trackUsageEvent('viewer viewed', {
  path: window.location.pathname,
  hasCodeParam: Boolean(initialRouteCode)
});
hydrateFromUrl(initialRouteCode);
if (!initialRouteCode) {
  setStatus(els.parseStatus, '从作者分享链接打开会自动解析，也可以在这里手动粘贴路线码。');
}

function bindEvents() {
  els.parseCode.addEventListener('click', () => parseAndRender(els.codeInput.value, 'manual'));
  els.copyPlaces.addEventListener('click', copyAllPlaces);
}

function hydrateFromUrl(routeCode) {
  if (!routeCode) {
    return;
  }
  els.codeInput.value = routeCode;
  parseAndRender(routeCode, 'url');
}

function parseAndRender(routeCode, source) {
  trackUsageEvent('route code parse attempted', {
    source,
    codeLength: routeCode.trim().length
  });
  try {
    state.parsed = parseViewerRoute(routeCode);
    renderRoute(state.parsed);
    trackUsageEvent('route code parse succeeded', {
      placeCount: state.parsed.route.places.length,
      cityCount: state.parsed.cities.length,
      segmentCount: state.parsed.segments.length
    });
    setStatus(els.parseStatus, '路线码已解析。');
  } catch (error) {
    state.parsed = undefined;
    clearRoute();
    trackUsageEvent('route code parse failed', {
      errorCode: error.code || 'ROUTE_CODE_PARSE_FAILED',
      codeLength: routeCode.trim().length
    });
    setStatus(els.parseStatus, error.userMessage || '路线码解析失败，请检查后重新粘贴。', true);
  }
}

function renderRoute(parsed) {
  const { route, cities, segments } = parsed;
  els.routeOutput.classList.remove('hidden');
  els.routeTitle.textContent = route.title;
  els.routeMeta.innerHTML = [
    ['城市', cities.join('、')],
    ['地点数', `${route.places.length} 个`],
    ['导航方式', '相邻地点分段']
  ]
    .map(
      ([label, value]) => `
        <div class="summary-item">
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(value)}</strong>
        </div>
      `
    )
    .join('');
  renderPlaces(route.places);
  renderSegments(segments);
  setStatus(els.copyStatus, '');
}

function renderPlaces(places) {
  els.placesList.innerHTML = places
    .map(
      (place, index) => `
        <article class="place-card">
          <span class="order-badge">${index + 1}</span>
          <div>
            <strong>${escapeHtml(place.name)}</strong>
            <div class="meta">${escapeHtml(place.address || '地址未返回')}</div>
            <div class="meta">${escapeHtml([place.area || place.city, place.tag || place.type, place.uid].filter(Boolean).join(' · '))}</div>
          </div>
        </article>
      `
    )
    .join('');
}

function renderSegments(segments) {
  els.segmentsList.innerHTML = segments
    .map(
      (segment) => `
        <article class="segment-card">
          <span class="order-badge">${segment.index}</span>
          <div>
            <strong>${escapeHtml(segment.origin.name)} → ${escapeHtml(segment.destination.name)}</strong>
            <div class="meta">第 ${segment.index} 段</div>
          </div>
          <a class="primary-link" href="${escapeHtml(segment.url)}" target="_blank" rel="noopener noreferrer" data-segment-index="${segment.index}" data-segment-mode="${escapeHtml(segment.mode)}">打开百度地图</a>
        </article>
      `
    )
    .join('');

  els.segmentsList.querySelectorAll('[data-segment-index]').forEach((link) => {
    link.addEventListener('click', () => {
      trackUsageEvent('segment navigation clicked', {
        segmentIndex: Number(link.dataset.segmentIndex),
        segmentCount: segments.length,
        mode: link.dataset.segmentMode || 'walking'
      });
    });
  });
}

async function copyAllPlaces() {
  if (!state.parsed) {
    setStatus(els.copyStatus, '请先解析路线码。', true);
    return;
  }

  const text = buildPlaceListText(state.parsed.route.places);
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error('clipboard unavailable');
    }
    await navigator.clipboard.writeText(text);
    trackUsageEvent('places copied', {
      placeCount: state.parsed.route.places.length
    });
    setStatus(els.copyStatus, '地点列表已复制。');
  } catch {
    setStatus(els.copyStatus, '当前浏览器无法直接复制，请手动复制页面中的地点列表。', true);
  }
}

function clearRoute() {
  els.routeOutput.classList.add('hidden');
  els.routeTitle.textContent = '路线';
  els.routeMeta.innerHTML = '';
  els.placesList.innerHTML = '<div class="empty-state">解析成功后会显示地点顺序。</div>';
  els.segmentsList.innerHTML = '<div class="empty-state">解析成功后会显示相邻地点分段导航。</div>';
}

function setStatus(element, message, isError = false) {
  element.textContent = message || '';
  element.classList.toggle('error-text', Boolean(isError));
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
