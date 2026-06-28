export class ClientApiError extends Error {
  constructor(error) {
    super(error?.message || error?.userMessage || 'API request failed.');
    this.name = 'ClientApiError';
    this.code = error?.code || 'API_REQUEST_FAILED';
    this.userMessage = error?.userMessage || '服务暂时不可用，请稍后重试。';
    this.retryable = Boolean(error?.retryable);
    this.baiduStatus = error?.baiduStatus;
  }
}

const USAGE_EVENT_SCHEMAS = {
  'home viewed': ['path'],
  'author viewed': ['path'],
  'place search submitted': ['city', 'keywordLength'],
  'place search succeeded': ['city', 'resultCount'],
  'place search empty': ['city'],
  'place search failed': ['errorCode'],
  'place selected': ['city', 'placeIndex', 'placeCount'],
  'route code generated': ['placeCount', 'cityCount', 'codeLength', 'shareUrlLength', 'preference'],
  'route code generate failed': ['errorCode', 'placeCount'],
  'route code copied': ['codeLength'],
  'share link copied': ['shareUrlLength'],
  'viewer viewed': ['path', 'hasCodeParam'],
  'route code parse attempted': ['source', 'codeLength'],
  'route code parse succeeded': ['placeCount', 'cityCount', 'segmentCount'],
  'route code parse failed': ['errorCode', 'codeLength'],
  'segment navigation clicked': ['segmentIndex', 'segmentCount', 'mode'],
  'places copied': ['placeCount']
};

export async function searchPlaces({ city, keyword, page = 0, pageSize = 10 }, options = {}) {
  const url = new URL('/api/places/search', browserOrigin());
  url.searchParams.set('city', city);
  url.searchParams.set('keyword', keyword);
  url.searchParams.set('page', String(page));
  url.searchParams.set('pageSize', String(pageSize));
  const data = await requestJson(relativeUrl(url), options);
  return data.results || [];
}

export async function getPlaceDetail(uid, options = {}) {
  return requestJson(`/api/places/${encodeURIComponent(uid)}`, options);
}

export async function previewRoute({ mode = 'walking', points }, options = {}) {
  return requestJson('/api/routes/preview', {
    ...options,
    method: 'POST',
    body: JSON.stringify({ mode, points })
  });
}

export async function trackUsageEvent(eventName, properties = {}, options = {}) {
  try {
    const data = await requestJson('/api/usage/events', {
      ...options,
      method: 'POST',
      body: JSON.stringify({
        eventName,
        properties: sanitizeUsageProperties(eventName, properties)
      })
    });
    return Boolean(data.accepted);
  } catch (error) {
    if (options.debugUsageEvents && typeof console !== 'undefined' && console.debug) {
      console.debug('Usage event was not recorded.', error);
    }
    return false;
  }
}

async function requestJson(url, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const response = await fetchImpl(url, {
    method: options.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {})
    },
    body: options.body
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ClientApiError({
      code: 'API_INVALID_RESPONSE',
      userMessage: '服务返回内容无法解析，请稍后重试。'
    });
  }

  if (!response.ok || payload.ok === false) {
    throw new ClientApiError(payload.error);
  }

  return payload.data;
}

function browserOrigin() {
  return typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
}

function relativeUrl(url) {
  return `${url.pathname}${url.search}`;
}

function sanitizeUsageProperties(eventName, properties) {
  const allowed = USAGE_EVENT_SCHEMAS[eventName] || [];
  return allowed.reduce((result, field) => {
    if (Object.hasOwn(properties || {}, field)) {
      result[field] = properties[field];
    }
    return result;
  }, {});
}
