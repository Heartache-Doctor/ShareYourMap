import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, extname, relative, resolve } from 'node:path';

const DEFAULT_PORT = 5174;
const DEFAULT_BAIDU_API_BASE_URL = 'https://api.map.baidu.com';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_CORS_ORIGIN = 'http://localhost:5173';
const DEFAULT_USAGE_EVENTS_FILE = 'server/data/usage-events.jsonl';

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

const USAGE_STRING_FIELDS = new Set(['path', 'city', 'errorCode', 'preference', 'source', 'mode']);
const USAGE_BOOLEAN_FIELDS = new Set(['hasCodeParam']);

class ApiError extends Error {
  constructor({ code, message, userMessage, status = 500, retryable = false, baiduStatus }) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.userMessage = userMessage;
    this.status = status;
    this.retryable = retryable;
    this.baiduStatus = baiduStatus;
  }
}

export function parseServerConfig(env = process.env) {
  const baiduServerAk = readEnv(env, 'BAIDU_MAP_SERVER_AK');
  if (!baiduServerAk) {
    throw new ApiError({
      code: 'CONFIG_BAIDU_AK_MISSING',
      message: 'BAIDU_MAP_SERVER_AK is required.',
      userMessage: '服务端百度地图 AK 未配置，请先设置 BAIDU_MAP_SERVER_AK。',
      status: 500,
      retryable: false
    });
  }

  return {
    baiduServerAk,
    baiduBrowserAk: readEnv(env, 'BAIDU_MAP_BROWSER_AK'),
    port: parsePositiveInteger(readEnv(env, 'PORT'), DEFAULT_PORT),
    corsOrigin: readEnv(env, 'CORS_ORIGIN') || DEFAULT_CORS_ORIGIN,
    baiduApiBaseUrl: readEnv(env, 'BAIDU_API_BASE_URL') || DEFAULT_BAIDU_API_BASE_URL,
    apiTimeoutMs: parsePositiveInteger(readEnv(env, 'API_TIMEOUT_MS'), DEFAULT_TIMEOUT_MS),
    usageEventsFile: resolve(readEnv(env, 'USAGE_EVENTS_FILE') || DEFAULT_USAGE_EVENTS_FILE)
  };
}

export function mapBaiduError(status) {
  const baiduStatus = Number(status);
  const known = {
    2: {
      code: 'BAIDU_INVALID_PARAMETER',
      message: 'Baidu Maps API rejected invalid parameters.',
      userMessage: '百度地图 API 参数不正确，请检查城市、关键词或坐标。',
      retryable: false
    },
    3: {
      code: 'BAIDU_PERMISSION_DENIED',
      message: 'Baidu Maps API permission check failed.',
      userMessage: '百度地图 AK 权限校验失败，请检查已开通的服务权限。',
      retryable: false
    },
    4: {
      code: 'BAIDU_QUOTA_EXCEEDED',
      message: 'Baidu Maps API quota check failed.',
      userMessage: '百度地图 API 配额校验失败，请检查配额设置。',
      retryable: false
    },
    5: {
      code: 'BAIDU_INVALID_AK',
      message: 'Baidu Maps API AK is invalid or does not exist.',
      userMessage: '百度地图 AK 不存在或无效，请检查服务端配置。',
      retryable: false
    },
    9: {
      code: 'BAIDU_ADVANCED_PERMISSION_REQUIRED',
      message: 'Baidu Maps API advanced permission check failed.',
      userMessage: '当前百度地图能力需要额外权限，请检查开放平台服务配置。',
      retryable: false
    },
    101: {
      code: 'CONFIG_BAIDU_AK_MISSING',
      message: 'Baidu Maps API AK parameter is missing.',
      userMessage: '服务端百度地图 AK 未配置，请先设置 BAIDU_MAP_SERVER_AK。',
      retryable: false
    },
    203: {
      code: 'BAIDU_PERMISSION_DENIED',
      message: 'Baidu Maps API application type is invalid.',
      userMessage: '百度地图 AK 的应用类型不匹配，请检查 Web 服务 API 配置。',
      retryable: false
    },
    210: {
      code: 'BAIDU_PERMISSION_DENIED',
      message: 'Baidu Maps API IP validation failed.',
      userMessage: '百度地图 AK 的 IP 白名单校验失败，请检查服务端部署地址配置。',
      retryable: false
    },
    211: {
      code: 'BAIDU_PERMISSION_DENIED',
      message: 'Baidu Maps API SN validation failed.',
      userMessage: '百度地图 AK 的 SN 校验失败，请检查签名配置。',
      retryable: false
    },
    240: {
      code: 'BAIDU_PERMISSION_DENIED',
      message: 'Baidu Maps API service is disabled.',
      userMessage: '百度地图开放平台服务未启用，请检查应用服务开关。',
      retryable: false
    },
    302: {
      code: 'BAIDU_QUOTA_EXCEEDED',
      message: 'Baidu Maps API daily quota exceeded.',
      userMessage: '百度地图 API 今日配额已用完，请稍后再试或检查配额设置。',
      retryable: false
    },
    401: {
      code: 'BAIDU_QUOTA_EXCEEDED',
      message: 'Baidu Maps API concurrency limit exceeded.',
      userMessage: '百度地图 API 并发量超限，请稍后再试。',
      retryable: true
    }
  };

  const mapped = known[baiduStatus] || {
    code: 'BAIDU_NETWORK_ERROR',
    message: `Baidu Maps API returned status ${baiduStatus}.`,
    userMessage: '百度地图 API 暂时不可用，请稍后再试。',
    retryable: true
  };

  return {
    code: mapped.code,
    message: mapped.message,
    userMessage: mapped.userMessage,
    retryable: mapped.retryable,
    baiduStatus
  };
}

export function normalizePlaceSearchResult(raw = {}) {
  const detailInfo = raw.detail_info || {};
  return {
    uid: raw.uid || '',
    name: raw.name || '',
    address: raw.address || '',
    province: raw.province || '',
    city: raw.city || '',
    area: raw.area || '',
    adcode: raw.adcode || '',
    tag: detailInfo.tag || '',
    type: detailInfo.type || '',
    location: normalizePoint(raw.location),
    hasDetail: Boolean(raw.detail)
  };
}

export function normalizePlaceDetail(raw = {}) {
  const base = normalizePlaceSearchResult({ ...raw, detail: 1 });
  const detailInfo = raw.detail_info || {};
  return {
    ...base,
    classifiedPoiTag: detailInfo.classified_poi_tag || '',
    naviLocation: detailInfo.navi_location ? normalizePoint(detailInfo.navi_location) : undefined,
    detailUrl: detailInfo.detail_url || '',
    shopHours: detailInfo.shop_hours || '',
    overallRating: detailInfo.overall_rating || '',
    price: detailInfo.price || ''
  };
}

export function createApp({ config, fetchImpl = fetch, publicDir } = {}) {
  if (!config) {
    config = parseServerConfig();
  }

  return {
    async handle(request) {
      try {
        if (request.method === 'OPTIONS') {
          return new Response(null, { status: 204, headers: corsHeaders(config) });
        }

        const url = new URL(request.url);
        if (request.method === 'GET' && url.pathname === '/config.js') {
          return runtimeConfigResponse(config);
        }

        if (request.method === 'GET' && url.pathname === '/api/health') {
          return jsonResponse({ ok: true, data: { status: 'ok' }, meta: meta() }, 200, config);
        }

        if (request.method === 'GET' && url.pathname === '/api/places/search') {
          const data = await handlePlaceSearch(url, config, fetchImpl);
          return jsonResponse({ ok: true, data, meta: meta() }, 200, config);
        }

        const detailMatch = url.pathname.match(/^\/api\/places\/([^/]+)$/);
        if (request.method === 'GET' && detailMatch) {
          const data = await handlePlaceDetail(detailMatch[1], config, fetchImpl);
          return jsonResponse({ ok: true, data, meta: meta() }, 200, config);
        }

        if (request.method === 'POST' && url.pathname === '/api/routes/preview') {
          const data = await handleRoutePreview(request, config, fetchImpl);
          return jsonResponse({ ok: true, data, meta: meta() }, 200, config);
        }

        if (request.method === 'POST' && url.pathname === '/api/usage/events') {
          const data = await handleUsageEvent(request, config);
          return jsonResponse({ ok: true, data, meta: meta('local') }, 202, config);
        }

        if (request.method === 'GET' && url.pathname === '/api/usage/events') {
          const data = await handleUsageEventsList(url, config);
          return jsonResponse({ ok: true, data, meta: meta('local') }, 200, config);
        }

        if ((request.method === 'GET' || request.method === 'HEAD') && publicDir) {
          const staticResponse = await serveStaticFile(url.pathname, publicDir, config, request.method);
          if (staticResponse) {
            return staticResponse;
          }
        }

        throw new ApiError({
          code: 'NOT_FOUND',
          message: `Route ${request.method} ${url.pathname} not found.`,
          userMessage: '请求的接口不存在。',
          status: 404
        });
      } catch (error) {
        return errorResponse(error, config);
      }
    }
  };
}

async function serveStaticFile(pathname, publicDir, config, method) {
  const cleanPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
  const relativePath = cleanPath.replace(/^\/+/, '');
  const absolutePublicDir = resolve(publicDir);
  const filePath = resolve(absolutePublicDir, relativePath);
  const fileRelativePath = relative(absolutePublicDir, filePath);

  if (fileRelativePath.startsWith('..') || fileRelativePath === '' || fileRelativePath.startsWith('/') || fileRelativePath.startsWith('\\')) {
    return undefined;
  }

  try {
    const body = method === 'HEAD' ? undefined : await readFile(filePath);
    return new Response(body, {
      status: 200,
      headers: {
        ...corsHeaders(config),
        'content-type': contentType(filePath)
      }
    });
  } catch {
    return undefined;
  }
}

function contentType(filePath) {
  const extension = extname(filePath).toLowerCase();
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg'
  };
  return types[extension] || 'application/octet-stream';
}

function runtimeConfigResponse(config) {
  const body = `window.SHARE_YOUR_MAP_CONFIG = Object.freeze(${JSON.stringify({
    baiduMapBrowserAk: config.baiduBrowserAk || ''
  })});\n`;

  return new Response(body, {
    status: 200,
    headers: {
      ...corsHeaders(config),
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

async function handlePlaceSearch(url, config, fetchImpl) {
  const city = cleanString(url.searchParams.get('city'));
  const keyword = cleanString(url.searchParams.get('keyword'));
  const page = clampInteger(url.searchParams.get('page'), 0, 0, 100);
  const pageSize = clampInteger(url.searchParams.get('pageSize'), 10, 1, 20);

  if (!city || !keyword) {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: 'city and keyword are required.',
      userMessage: '请输入城市和搜索关键词。',
      status: 400
    });
  }

  const apiUrl = buildBaiduUrl(config, '/place/v2/search', {
    query: keyword,
    region: city,
    city_limit: 'true',
    output: 'json',
    scope: '2',
    page_num: String(page),
    page_size: String(pageSize),
    extensions_adcode: 'true'
  });

  const baidu = await fetchBaiduJson(apiUrl, fetchImpl, config);
  const results = Array.isArray(baidu.results)
    ? baidu.results.map(normalizePlaceSearchResult)
    : [];

  if (results.length === 0) {
    throw new ApiError({
      code: 'BAIDU_SEARCH_EMPTY',
      message: 'Baidu place search returned no results.',
      userMessage: '没有找到匹配地点，请调整关键词或城市后重试。',
      status: 404,
      baiduStatus: 0
    });
  }

  return {
    city,
    keyword,
    page,
    pageSize,
    results
  };
}

async function handlePlaceDetail(uid, config, fetchImpl) {
  const decodedUid = cleanString(decodeURIComponent(uid || ''));
  if (!decodedUid) {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: 'uid is required.',
      userMessage: '缺少地点 uid，无法获取地点详情。',
      status: 400
    });
  }

  const apiUrl = buildBaiduUrl(config, '/place/v2/detail', {
    uid: decodedUid,
    output: 'json',
    scope: '2',
    extensions_adcode: 'true'
  });

  const baidu = await fetchBaiduJson(apiUrl, fetchImpl, config);
  if (!baidu.result) {
    throw new ApiError({
      code: 'BAIDU_DETAIL_FAILED',
      message: 'Baidu place detail response did not include result.',
      userMessage: '百度地图未返回地点详情，请稍后重试。',
      status: 502,
      baiduStatus: 0
    });
  }

  return normalizePlaceDetail(baidu.result);
}

async function handleRoutePreview(request, config, fetchImpl) {
  const body = await readJsonBody(request);
  const mode = ['walking', 'driving', 'transit'].includes(body.mode) ? body.mode : 'walking';
  const points = Array.isArray(body.points) ? body.points : [];

  if (points.length < 2) {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: 'At least two points are required for route preview.',
      userMessage: '路线预览至少需要 2 个地点。',
      status: 400
    });
  }

  points.forEach((point, index) => assertPreviewPoint(point, index));

  const segments = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    segments.push(await fetchRouteSegment(points[index], points[index + 1], mode, config, fetchImpl, index));
  }

  return {
    mode,
    strategy: 'segments',
    segments
  };
}

async function fetchRouteSegment(origin, destination, mode, config, fetchImpl, index) {
  const originPoint = preferredPoint(origin);
  const destinationPoint = preferredPoint(destination);
  const apiUrl = buildBaiduUrl(config, `/directionlite/v1/${mode}`, {
    origin: formatPointForDirection(originPoint),
    destination: formatPointForDirection(destinationPoint),
    coord_type: 'bd09ll',
    tactics: mode === 'driving' ? '0' : undefined,
    region: origin.city || destination.city || undefined
  });

  try {
    const baidu = await fetchBaiduJson(apiUrl, fetchImpl, config);
    const route = baidu.result?.routes?.[0];
    if (!route) {
      throw new ApiError({
        code: 'BAIDU_ROUTE_PREVIEW_FAILED',
        message: 'Baidu direction response did not include a route.',
        userMessage: '百度地图未返回该分段的路线预览。',
        status: 502,
        baiduStatus: 0
      });
    }

    return {
      index,
      status: 'ok',
      origin: previewPlace(origin),
      destination: previewPlace(destination),
      distance: route.distance ?? null,
      duration: route.duration ?? null,
      polyline: extractPolyline(route),
      steps: Array.isArray(route.steps)
        ? route.steps.map((step) => ({
            instruction: stripHtml(step.instruction || ''),
            distance: step.distance ?? null,
            duration: step.duration ?? null
          }))
        : []
    };
  } catch (error) {
    const normalized = normalizeCaughtError(error, 'BAIDU_ROUTE_PREVIEW_FAILED');
    return {
      index,
      status: 'fallback',
      origin: previewPlace(origin),
      destination: previewPlace(destination),
      distance: null,
      duration: null,
      polyline: [originPoint, destinationPoint],
      steps: [],
      fallbackReason: {
        code: normalized.code,
        userMessage: normalized.userMessage,
        baiduStatus: normalized.baiduStatus
      }
    };
  }
}

async function handleUsageEvent(request, config) {
  const body = await readJsonBody(request);
  const eventName = cleanString(body.eventName);
  if (!eventName) {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: 'eventName is required.',
      userMessage: '缺少事件名称。',
      status: 400
    });
  }

  if (!USAGE_EVENT_SCHEMAS[eventName]) {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: `Unsupported usage event: ${eventName}.`,
      userMessage: '使用数据事件未在当前方案中定义。',
      status: 400
    });
  }

  const entry = {
    timestamp: new Date().toISOString(),
    eventName,
    properties: sanitizeUsageProperties(eventName, body.properties)
  };

  try {
    await persistUsageEvent(config.usageEventsFile, entry);
  } catch {
    return {
      accepted: true,
      persisted: false,
      errorCode: 'USAGE_EVENT_PERSIST_FAILED'
    };
  }

  return {
    accepted: true,
    persisted: true
  };
}

async function handleUsageEventsList(url, config) {
  const limit = clampInteger(url.searchParams.get('limit'), 100, 1, 500);
  let text = '';
  try {
    text = await readFile(config.usageEventsFile, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw error;
    }
  }

  const events = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return undefined;
      }
    })
    .filter(Boolean);

  return {
    total: events.length,
    events: events.slice(-limit)
  };
}

async function persistUsageEvent(filePath, entry) {
  await mkdir(dirname(filePath), { recursive: true });
  await appendFile(filePath, `${JSON.stringify(entry)}\n`, 'utf8');
}

function sanitizeUsageProperties(eventName, properties = {}) {
  const allowed = USAGE_EVENT_SCHEMAS[eventName] || [];
  const sanitized = {};
  allowed.forEach((field) => {
    const value = properties[field];
    if (USAGE_BOOLEAN_FIELDS.has(field)) {
      sanitized[field] = Boolean(value);
      return;
    }
    if (USAGE_STRING_FIELDS.has(field)) {
      const cleaned = cleanString(value);
      if (cleaned) {
        sanitized[field] = cleaned.slice(0, 120);
      }
      return;
    }
    const number = Number(value);
    if (Number.isFinite(number)) {
      sanitized[field] = Math.max(0, Math.trunc(number));
    }
  });
  return sanitized;
}

async function fetchBaiduJson(url, fetchImpl, config) {
  let response;
  try {
    response = await fetchWithTimeout(url, fetchImpl, config.apiTimeoutMs);
  } catch (error) {
    throw new ApiError({
      code: 'BAIDU_NETWORK_ERROR',
      message: `Baidu Maps API network error: ${error.message}`,
      userMessage: '无法连接百度地图 API，请检查网络后重试。',
      status: 502,
      retryable: true
    });
  }

  if (!response.ok) {
    throw new ApiError({
      code: 'BAIDU_NETWORK_ERROR',
      message: `Baidu Maps API HTTP ${response.status}.`,
      userMessage: '百度地图 API 请求失败，请稍后重试。',
      status: 502,
      retryable: true
    });
  }

  const payload = await response.json();
  const baiduStatus = Number(payload.status);
  if (baiduStatus !== 0) {
    const mapped = mapBaiduError(baiduStatus);
    throw new ApiError({
      ...mapped,
      status: mapped.code === 'CONFIG_BAIDU_AK_MISSING' ? 500 : 502
    });
  }

  return payload;
}

async function fetchWithTimeout(url, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function buildBaiduUrl(config, pathname, params) {
  const url = new URL(pathname, config.baiduApiBaseUrl);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  });
  url.searchParams.set('ak', config.baiduServerAk);
  return url;
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: 'Request body must be valid JSON.',
      userMessage: '请求体不是合法 JSON。',
      status: 400
    });
  }
}

function assertPreviewPoint(point, index) {
  if (!point || !cleanString(point.name) || !preferredPoint(point)) {
    throw new ApiError({
      code: 'VALIDATION_ERROR',
      message: `Route preview point at index ${index} is invalid.`,
      userMessage: '路线预览地点缺少名称或坐标。',
      status: 400
    });
  }
}

function previewPlace(point) {
  return {
    uid: point.uid || '',
    name: point.name || '',
    city: point.city || '',
    location: normalizePoint(point.location),
    naviLocation: point.naviLocation ? normalizePoint(point.naviLocation) : undefined
  };
}

function preferredPoint(point) {
  if (point?.naviLocation) {
    return normalizePoint(point.naviLocation);
  }
  if (point?.location) {
    return normalizePoint(point.location);
  }
  return undefined;
}

function extractPolyline(route) {
  const points = [];
  if (Array.isArray(route.steps)) {
    route.steps.forEach((step) => {
      parsePath(step.path).forEach((point) => points.push(point));
    });
  }
  if (points.length > 0) {
    return points;
  }
  return parsePath(route.path);
}

function parsePath(path = '') {
  return String(path)
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [lng, lat] = part.split(',').map(Number);
      return Number.isFinite(lng) && Number.isFinite(lat) ? { lng, lat } : undefined;
    })
    .filter(Boolean);
}

function normalizePoint(point = {}) {
  const lng = Number(point.lng);
  const lat = Number(point.lat);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return undefined;
  }
  return { lng, lat };
}

function formatPointForDirection(point) {
  return `${point.lat},${point.lng}`;
}

function stripHtml(value) {
  return String(value).replace(/<[^>]*>/g, '');
}

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function readEnv(env, key) {
  return typeof env[key] === 'string' ? env[key].trim() : '';
}

function parsePositiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function clampInteger(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, parsed));
}

function jsonResponse(body, status, config) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(config),
      'content-type': 'application/json; charset=utf-8'
    }
  });
}

function errorResponse(error, config) {
  const normalized = normalizeCaughtError(error);
  return jsonResponse(
    {
      ok: false,
      error: {
        code: normalized.code,
        message: normalized.message,
        userMessage: normalized.userMessage,
        retryable: normalized.retryable,
        baiduStatus: normalized.baiduStatus
      }
    },
    normalized.status,
    config
  );
}

function normalizeCaughtError(error, fallbackCode = 'BAIDU_NETWORK_ERROR') {
  if (error instanceof ApiError) {
    return error;
  }

  return new ApiError({
    code: fallbackCode,
    message: error?.message || 'Unknown server error.',
    userMessage: '服务暂时不可用，请稍后重试。',
    status: 500,
    retryable: true
  });
}

function meta(source = 'baidu') {
  return {
    requestId: crypto.randomUUID(),
    source
  };
}

function corsHeaders(config = {}) {
  return {
    'access-control-allow-origin': config.corsOrigin || DEFAULT_CORS_ORIGIN,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type'
  };
}
