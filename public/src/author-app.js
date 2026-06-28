import { getPlaceDetail, previewRoute, searchPlaces, trackUsageEvent } from './api-client.js';
import { addSelectedPlace, movePlace, removePlace } from './place-list.js';
import { MAX_ROUTE_PLACES, encodeRouteCode, estimateShareUrlLength, validateRouteDraft } from './route-code.js';
import { draftStorageAvailable, loadDraft, saveDraft } from './draft-storage.js';
import { renderMapPreview } from './map-preview.js';
import { getPublicBaiduBrowserAk } from './runtime-config.js';

const els = {
  title: document.querySelector('#route-title'),
  city: document.querySelector('#route-city'),
  preference: document.querySelector('#route-preference'),
  browserAk: document.querySelector('#browser-ak'),
  browserAkStatus: document.querySelector('#browser-ak-status'),
  cityWarning: document.querySelector('#city-warning'),
  searchForm: document.querySelector('#search-form'),
  keyword: document.querySelector('#place-keyword'),
  searchStatus: document.querySelector('#search-status'),
  searchResults: document.querySelector('#search-results'),
  placesList: document.querySelector('#places-list'),
  placeCount: document.querySelector('#place-count'),
  mapPreview: document.querySelector('#map-preview'),
  previewStatus: document.querySelector('#preview-status'),
  refreshPreview: document.querySelector('#refresh-preview'),
  generateCode: document.querySelector('#generate-code'),
  routeCodeOutput: document.querySelector('#route-code-output'),
  shareLinkOutput: document.querySelector('#share-link-output'),
  copyCode: document.querySelector('#copy-code'),
  copyLink: document.querySelector('#copy-link'),
  outputStatus: document.querySelector('#output-status')
};

const publicBrowserAk = getPublicBaiduBrowserAk();

const state = {
  title: '',
  city: '',
  preference: 'none',
  browserAk: publicBrowserAk,
  places: [],
  results: [],
  routePreview: undefined,
  routeCode: '',
  shareLink: '',
  draggingIndex: undefined
};

hydrate();
bindEvents();
trackUsageEvent('author viewed', { path: window.location.pathname });
if (!draftStorageAvailable()) {
  showText(els.cityWarning, '当前浏览器无法使用 localStorage，本机草稿不会自动保存。');
}
render();
updatePreview();

function hydrate() {
  Object.assign(state, loadDraft());
  state.browserAk = publicBrowserAk;
  els.title.value = state.title || '';
  els.city.value = state.city || '';
  els.preference.value = state.preference || 'none';
  els.browserAk.value = state.browserAk || '';
  els.routeCodeOutput.value = state.routeCode || '';
  els.shareLinkOutput.value = state.shareLink || '';
  els.browserAkStatus.textContent = publicBrowserAk
    ? '已通过公开前端配置加载浏览器端 JS API AK。不要在这里填写 BAIDU_MAP_SERVER_AK。'
    : '未配置公开浏览器 AK 时仍可生成路线码，地图预览会使用坐标顺序预览。';
}

function bindEvents() {
  els.title.addEventListener('input', () => updateDraftField('title', els.title.value));
  els.preference.addEventListener('change', () => {
    updateDraftField('preference', els.preference.value);
    updatePreview();
  });
  els.browserAk.addEventListener('input', () => updateDraftField('browserAk', els.browserAk.value));
  els.city.addEventListener('change', () => {
    const previous = state.city;
    updateDraftField('city', els.city.value);
    if (previous && previous !== state.city && state.places.length > 0) {
      showText(els.cityWarning, '当前搜索城市已切换，后续地点搜索结果会受新城市影响。');
    }
  });

  els.searchForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await handleSearch();
  });
  els.refreshPreview.addEventListener('click', updatePreview);
  els.generateCode.addEventListener('click', generateRouteCode);
  els.copyCode.addEventListener('click', () => copyOutput(state.routeCode, els.outputStatus, '路线码已复制。'));
  els.copyLink.addEventListener('click', () => copyOutput(state.shareLink, els.outputStatus, '分享链接已复制。'));
}

async function handleSearch() {
  const city = els.city.value.trim();
  const keyword = els.keyword.value.trim();
  updateDraftField('city', city);

  if (!city || !keyword) {
    setStatus(els.searchStatus, '请输入城市和地点关键词。', true);
    return;
  }

  setStatus(els.searchStatus, '正在搜索真实百度地图地点...');
  els.searchResults.innerHTML = '';
  trackUsageEvent('place search submitted', {
    city,
    keywordLength: keyword.length
  });

  try {
    state.results = await searchPlaces({ city, keyword, pageSize: 10 });
    setStatus(els.searchStatus, state.results.length ? `找到 ${state.results.length} 个结果。` : '没有找到匹配地点。');
    trackUsageEvent(state.results.length ? 'place search succeeded' : 'place search empty', {
      city,
      resultCount: state.results.length
    });
    renderSearchResults();
  } catch (error) {
    state.results = [];
    trackUsageEvent(error.code === 'BAIDU_SEARCH_EMPTY' ? 'place search empty' : 'place search failed', {
      city,
      errorCode: error.code || 'API_REQUEST_FAILED'
    });
    setStatus(els.searchStatus, error.userMessage || '地点搜索失败，请稍后重试。', true);
    renderSearchResults();
  }
}

function renderSearchResults() {
  if (state.results.length === 0) {
    els.searchResults.innerHTML = '<div class="empty-state">没有可加入的搜索结果。请调整城市或关键词后重试。</div>';
    return;
  }

  els.searchResults.innerHTML = state.results
    .map(
      (place, index) => `
        <article class="result-card">
          <div>
            <strong>${escapeHtml(place.name)}</strong>
            <div class="meta">${escapeHtml(place.address || '地址未返回')}</div>
            <div class="meta">${escapeHtml([place.area, place.tag || place.type, place.uid].filter(Boolean).join(' · '))}</div>
          </div>
          <button type="button" data-select-result="${index}">加入路线</button>
        </article>
      `
    )
    .join('');

  els.searchResults.querySelectorAll('[data-select-result]').forEach((button) => {
    button.addEventListener('click', async () => {
      const index = Number(button.dataset.selectResult);
      await selectResult(index);
    });
  });
}

async function selectResult(index) {
  const selected = state.results[index];
  if (!selected) {
    return;
  }

  setStatus(els.searchStatus, '正在补全地点详情...');
  try {
    const detail = await getPlaceDetail(selected.uid);
    const result = addSelectedPlace(state.places, { ...selected, ...detail });
    if (!result.ok) {
      setStatus(els.searchStatus, result.error.userMessage, true);
      return;
    }
    state.places = result.places;
    setStatus(els.searchStatus, '已加入路线。');
    trackUsageEvent('place selected', {
      city: state.city || detail.city || selected.city,
      placeIndex: state.places.length,
      placeCount: state.places.length
    });
    persistAndRender();
    await updatePreview();
  } catch (error) {
    setStatus(els.searchStatus, error.userMessage || '地点详情补全失败，请稍后重试。', true);
  }
}

function render() {
  els.placeCount.textContent = `${state.places.length} / ${MAX_ROUTE_PLACES}`;
  if (state.places.length === 0) {
    els.placesList.innerHTML = '<p class="meta">从搜索结果中选择地点后，会在这里管理路线顺序。</p>';
    return;
  }

  els.placesList.innerHTML = state.places
    .map(
      (place, index) => `
        <article class="place-card" draggable="true" data-place-index="${index}">
          <span class="order-badge">${index + 1}</span>
          <div>
            <strong>${escapeHtml(place.name)}</strong>
            <div class="meta">${escapeHtml(place.address || '地址未返回')}</div>
            <div class="meta">${escapeHtml([place.area || place.city, place.tag || place.type, place.uid].filter(Boolean).join(' · '))}</div>
          </div>
          <div class="place-actions">
            <button type="button" data-move-up="${index}">上移</button>
            <button type="button" data-move-down="${index}">下移</button>
            <button type="button" data-remove="${index}">删除</button>
          </div>
        </article>
      `
    )
    .join('');

  bindPlaceListEvents();
}

function bindPlaceListEvents() {
  els.placesList.querySelectorAll('.place-card').forEach((card) => {
    card.addEventListener('dragstart', () => {
      state.draggingIndex = Number(card.dataset.placeIndex);
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => {
      state.draggingIndex = undefined;
      card.classList.remove('dragging');
    });
    card.addEventListener('dragover', (event) => event.preventDefault());
    card.addEventListener('drop', async (event) => {
      event.preventDefault();
      const targetIndex = Number(card.dataset.placeIndex);
      if (Number.isInteger(state.draggingIndex)) {
        state.places = movePlace(state.places, state.draggingIndex, targetIndex);
        persistAndRender();
        await updatePreview();
      }
    });
  });

  els.placesList.querySelectorAll('[data-move-up]').forEach((button) => {
    button.addEventListener('click', () => moveByButton(Number(button.dataset.moveUp), -1));
  });
  els.placesList.querySelectorAll('[data-move-down]').forEach((button) => {
    button.addEventListener('click', () => moveByButton(Number(button.dataset.moveDown), 1));
  });
  els.placesList.querySelectorAll('[data-remove]').forEach((button) => {
    button.addEventListener('click', async () => {
      state.places = removePlace(state.places, Number(button.dataset.remove));
      persistAndRender();
      await updatePreview();
    });
  });
}

async function moveByButton(index, delta) {
  state.places = movePlace(state.places, index, index + delta);
  persistAndRender();
  await updatePreview();
}

async function updatePreview() {
  const points = state.places.map((place) => ({
    uid: place.uid,
    name: place.name,
    city: place.city || state.city,
    location: place.location,
    naviLocation: place.naviLocation
  }));

  state.routePreview = undefined;
  let previewFailureMessage = '';
  setStatus(els.previewStatus, '');
  if (points.length >= 2) {
    try {
      state.routePreview = await previewRoute({ mode: preferenceToMode(state.preference), points });
    } catch (error) {
      previewFailureMessage = error.userMessage || '路线预览失败，仍显示地点编号预览。';
    }
  }

  const result = await renderMapPreview({
    container: els.mapPreview,
    places: state.places,
    browserAk: state.browserAk,
    routePreview: state.routePreview
  });
  if (result.userMessage) {
    const message = previewFailureMessage
      ? `${previewFailureMessage} ${result.userMessage}`
      : result.userMessage;
    setStatus(els.previewStatus, message, Boolean(previewFailureMessage) || result.status === 'fallback');
  } else if (previewFailureMessage) {
    setStatus(els.previewStatus, previewFailureMessage, true);
  }
}

function generateRouteCode() {
  state.title = els.title.value.trim();
  state.city = els.city.value.trim();
  state.preference = els.preference.value;
  state.browserAk = els.browserAk.value.trim();

  const validation = validateRouteDraft(state);
  if (!validation.ok) {
    trackUsageEvent('route code generate failed', {
      errorCode: validation.errors[0].code,
      placeCount: state.places.length
    });
    setStatus(els.outputStatus, validation.errors[0].userMessage, true);
    return;
  }

  try {
    state.routeCode = encodeRouteCode(state);
    state.shareLink = buildShareLink(state.routeCode);
    els.routeCodeOutput.value = state.routeCode;
    els.shareLinkOutput.value = state.shareLink;
    const length = estimateShareUrlLength(state.shareLink, state.routeCode);
    trackUsageEvent('route code generated', {
      placeCount: state.places.length,
      cityCount: countRouteCities(state),
      codeLength: state.routeCode.length,
      shareUrlLength: state.shareLink.length,
      preference: state.preference
    });
    setStatus(
      els.outputStatus,
      length > 1800
        ? '路线码已生成。分享链接较长，建议优先复制纯路线码。'
        : '路线码已生成。'
    );
    persistAndRender();
  } catch (error) {
    trackUsageEvent('route code generate failed', {
      errorCode: error.code || 'ROUTE_CODE_GENERATE_FAILED',
      placeCount: state.places.length
    });
    setStatus(els.outputStatus, error.userMessage || '路线码生成失败。', true);
  }
}

function buildShareLink(code) {
  const url = new URL('/viewer.html', window.location.origin);
  url.searchParams.set('code', code);
  return url.toString();
}

async function copyOutput(value, statusElement, successMessage) {
  if (!value) {
    setStatus(statusElement, '请先生成路线码。', true);
    return;
  }

  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error('clipboard unavailable');
    }
    await navigator.clipboard.writeText(value);
    if (value === state.routeCode) {
      trackUsageEvent('route code copied', { codeLength: value.length });
    }
    if (value === state.shareLink) {
      trackUsageEvent('share link copied', { shareUrlLength: value.length });
    }
    setStatus(statusElement, successMessage);
  } catch {
    setStatus(statusElement, '当前浏览器无法直接复制，请手动选中文本复制。', true);
  }
}

function updateDraftField(field, value) {
  state[field] = value.trim ? value.trim() : value;
  if (!saveDraft(state)) {
    showText(els.cityWarning, '当前浏览器无法保存本机草稿，请在离开页面前复制路线码。');
  }
}

function persistAndRender() {
  if (!saveDraft(state)) {
    showText(els.cityWarning, '当前浏览器无法保存本机草稿，请在离开页面前复制路线码。');
  }
  render();
}

function preferenceToMode(preference) {
  if (preference === 'drive') {
    return 'driving';
  }
  if (preference === 'transit') {
    return 'transit';
  }
  return 'walking';
}

function countRouteCities(route) {
  const cities = route.places.map((place) => place.city || route.city).filter(Boolean);
  return new Set(cities).size || 1;
}

function setStatus(element, message, isError = false) {
  element.textContent = message || '';
  element.classList.toggle('error-text', Boolean(isError));
}

function showText(element, message) {
  element.textContent = message;
  element.classList.remove('hidden');
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
