export const ROUTE_CODE_VERSION = 'rc1';
export const MIN_ROUTE_PLACES = 2;
export const MAX_ROUTE_PLACES = 15;

const SUPPORTED_PREFERENCES = new Set(['none', 'walk', 'transit', 'drive']);

export class RouteCodeError extends Error {
  constructor(code, userMessage, details = {}) {
    super(userMessage);
    this.name = 'RouteCodeError';
    this.code = code;
    this.userMessage = userMessage;
    this.details = details;
  }
}

export function encodeRouteCode(routeDraft) {
  const validation = validateRouteDraft(routeDraft);
  if (!validation.ok) {
    const first = validation.errors[0];
    throw new RouteCodeError(first.code, first.userMessage, first);
  }

  const payload = {
    v: ROUTE_CODE_VERSION,
    title: cleanString(routeDraft.title),
    city: cleanString(routeDraft.city),
    preference: normalizePreference(routeDraft.preference),
    places: routeDraft.places.map(normalizePlaceForCode)
  };

  return encodeBase64Url(JSON.stringify(payload));
}

export function decodeRouteCode(code) {
  const trimmed = cleanString(code);
  if (!trimmed) {
    throw new RouteCodeError('ROUTE_CODE_EMPTY', '请先粘贴路线码。');
  }

  let payload;
  try {
    payload = JSON.parse(decodeBase64Url(trimmed));
  } catch {
    throw new RouteCodeError('ROUTE_CODE_INVALID', '路线码格式不正确，可能已被截断或改动。');
  }

  if (payload?.v !== ROUTE_CODE_VERSION) {
    throw new RouteCodeError(
      'ROUTE_CODE_UNSUPPORTED_VERSION',
      '当前版本暂不支持这个路线码，请确认路线码来自本工具的最新版本。',
      { version: payload?.v || '' }
    );
  }

  const validation = validateRouteDraft(payload);
  if (!validation.ok) {
    const first = validation.errors[0];
    throw new RouteCodeError(first.code, first.userMessage, first);
  }

  return {
    v: ROUTE_CODE_VERSION,
    title: cleanString(payload.title),
    city: cleanString(payload.city),
    preference: normalizePreference(payload.preference),
    places: payload.places.map(normalizePlaceForCode)
  };
}

export function validateRouteDraft(routeDraft) {
  const errors = [];

  if (!routeDraft || typeof routeDraft !== 'object') {
    return {
      ok: false,
      errors: [
        {
          code: 'ROUTE_EMPTY',
          userMessage: '路线内容为空，无法生成路线码。'
        }
      ]
    };
  }

  if (!cleanString(routeDraft.title)) {
    errors.push({
      code: 'ROUTE_TITLE_REQUIRED',
      userMessage: '请输入路线标题。'
    });
  }

  if (!cleanString(routeDraft.city)) {
    errors.push({
      code: 'ROUTE_CITY_REQUIRED',
      userMessage: '请输入当前搜索城市。'
    });
  }

  const places = Array.isArray(routeDraft.places) ? routeDraft.places : [];
  if (places.length < MIN_ROUTE_PLACES) {
    errors.push({
      code: 'ROUTE_TOO_FEW_PLACES',
      userMessage: `路线至少需要 ${MIN_ROUTE_PLACES} 个来自地图搜索结果的地点。`
    });
  }

  if (places.length > MAX_ROUTE_PLACES) {
    errors.push({
      code: 'ROUTE_TOO_MANY_PLACES',
      userMessage: `第一版最多支持 ${MAX_ROUTE_PLACES} 个地点，请删减后再生成路线码。`
    });
  }

  places.forEach((place, index) => {
    if (!place || !cleanString(place.uid) || !cleanString(place.name) || !validPoint(place.location)) {
      errors.push({
        code: 'PLACE_NOT_FROM_SEARCH_RESULT',
        userMessage: `第 ${index + 1} 个地点缺少地图搜索结果中的必要字段，请重新从搜索结果选择。`,
        index
      });
      return;
    }

    if (place.naviLocation && !validPoint(place.naviLocation)) {
      errors.push({
        code: 'PLACE_COORDINATE_INVALID',
        userMessage: `第 ${index + 1} 个地点的导航坐标格式不正确。`,
        index
      });
    }
  });

  return {
    ok: errors.length === 0,
    errors
  };
}

export function estimateShareUrlLength(baseUrl, code) {
  const url = new URL(baseUrl || window.location.href);
  url.searchParams.set('code', code);
  return url.toString().length;
}

function normalizePlaceForCode(place) {
  const normalized = {
    uid: cleanString(place.uid),
    name: cleanString(place.name),
    address: cleanString(place.address),
    province: cleanString(place.province),
    city: cleanString(place.city),
    area: cleanString(place.area),
    adcode: cleanString(place.adcode),
    tag: cleanString(place.tag || place.classifiedPoiTag),
    type: cleanString(place.type),
    location: normalizePoint(place.location)
  };

  const naviLocation = normalizePoint(place.naviLocation);
  if (naviLocation) {
    normalized.naviLocation = naviLocation;
  }

  return normalized;
}

function normalizePreference(value) {
  const preference = cleanString(value);
  return SUPPORTED_PREFERENCES.has(preference) ? preference : 'none';
}

function normalizePoint(point) {
  if (!validPoint(point)) {
    return undefined;
  }
  return {
    lng: Number(point.lng),
    lat: Number(point.lat)
  };
}

function validPoint(point) {
  if (!point || typeof point !== 'object') {
    return false;
  }
  const lng = Number(point.lng);
  const lat = Number(point.lat);
  return Number.isFinite(lng) && Number.isFinite(lat);
}

function encodeBase64Url(value) {
  const bytes = new TextEncoder().encode(value);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64url');
  }

  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(value, 'base64url').toString('utf8');
  }

  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}
