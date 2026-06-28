import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  createApp,
  mapBaiduError,
  normalizePlaceDetail,
  normalizePlaceSearchResult,
  parseServerConfig
} from '../src/app.js';

test('parseServerConfig reports missing Baidu server AK before upstream calls', () => {
  assert.throws(
    () => parseServerConfig({}),
    (error) =>
      error.code === 'CONFIG_BAIDU_AK_MISSING' &&
      error.userMessage === '服务端百度地图 AK 未配置，请先设置 BAIDU_MAP_SERVER_AK。'
  );
});

test('mapBaiduError standardizes quota and permission errors', () => {
  assert.deepEqual(mapBaiduError(302), {
    code: 'BAIDU_QUOTA_EXCEEDED',
    message: 'Baidu Maps API daily quota exceeded.',
    userMessage: '百度地图 API 今日配额已用完，请稍后再试或检查配额设置。',
    retryable: false,
    baiduStatus: 302
  });

  assert.deepEqual(mapBaiduError(210), {
    code: 'BAIDU_PERMISSION_DENIED',
    message: 'Baidu Maps API IP validation failed.',
    userMessage: '百度地图 AK 的 IP 白名单校验失败，请检查服务端部署地址配置。',
    retryable: false,
    baiduStatus: 210
  });
});

test('normalizePlaceSearchResult keeps stable display and coordinate fields', () => {
  const result = normalizePlaceSearchResult({
    uid: 'poi-1',
    name: '天安门',
    address: '北京市东城区东长安街',
    province: '北京市',
    city: '北京市',
    area: '东城区',
    adcode: '110101',
    detail: 1,
    location: { lng: 116.403963, lat: 39.915119 },
    detail_info: { tag: '旅游景点', type: 'scope' }
  });

  assert.deepEqual(result, {
    uid: 'poi-1',
    name: '天安门',
    address: '北京市东城区东长安街',
    province: '北京市',
    city: '北京市',
    area: '东城区',
    adcode: '110101',
    tag: '旅游景点',
    type: 'scope',
    location: { lng: 116.403963, lat: 39.915119 },
    hasDetail: true
  });
});

test('normalizePlaceDetail prefers navi_location while keeping optional fields optional', () => {
  const detail = normalizePlaceDetail({
    uid: 'poi-1',
    name: '天安门',
    address: '北京市东城区东长安街',
    province: '北京市',
    city: '北京市',
    area: '东城区',
    adcode: '110101',
    location: { lng: 116.403963, lat: 39.915119 },
    detail_info: {
      tag: '旅游景点',
      type: 'scope',
      classified_poi_tag: '旅游景点;文物古迹',
      navi_location: { lng: 116.404, lat: 39.915 },
      detail_url: 'https://example.test/detail',
      shop_hours: '全天',
      overall_rating: '4.8',
      price: '免费'
    }
  });

  assert.equal(detail.naviLocation.lng, 116.404);
  assert.equal(detail.naviLocation.lat, 39.915);
  assert.equal(detail.classifiedPoiTag, '旅游景点;文物古迹');
  assert.equal(detail.detailUrl, 'https://example.test/detail');
  assert.equal(detail.shopHours, '全天');
  assert.equal(detail.overallRating, '4.8');
  assert.equal(detail.price, '免费');
});

test('createApp returns standardized validation errors without calling Baidu', async () => {
  const app = createApp({
    config: parseServerConfig({ BAIDU_MAP_SERVER_AK: 'test-ak' }),
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    }
  });

  const response = await app.handle(
    new Request('http://localhost/api/places/search?city=北京')
  );
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.equal(body.error.userMessage, '请输入城市和搜索关键词。');
});

test('search endpoint calls Baidu place search and returns normalized results', async () => {
  const requestedUrls = [];
  const app = createApp({
    config: parseServerConfig({ BAIDU_MAP_SERVER_AK: 'test-ak' }),
    fetchImpl: async (url) => {
      requestedUrls.push(String(url));
      return new Response(
        JSON.stringify({
          status: 0,
          message: 'ok',
          results: [
            {
              uid: 'poi-1',
              name: '天安门',
              address: '北京市东城区东长安街',
              province: '北京市',
              city: '北京市',
              area: '东城区',
              adcode: '110101',
              detail: 1,
              location: { lng: 116.403963, lat: 39.915119 },
              detail_info: { tag: '旅游景点', type: 'scope' }
            }
          ]
        })
      );
    }
  });

  const response = await app.handle(
    new Request(
      'http://localhost/api/places/search?city=%E5%8C%97%E4%BA%AC&keyword=%E5%A4%A9%E5%AE%89%E9%97%A8&pageSize=5'
    )
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.results[0].uid, 'poi-1');
  assert.match(requestedUrls[0], /place\/v2\/search/);
  assert.match(requestedUrls[0], /city_limit=true/);
  assert.match(requestedUrls[0], /extensions_adcode=true/);
  assert.match(requestedUrls[0], /ak=test-ak/);
});

test('detail endpoint calls Baidu place detail and returns naviLocation', async () => {
  const app = createApp({
    config: parseServerConfig({ BAIDU_MAP_SERVER_AK: 'test-ak' }),
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          status: 0,
          message: 'ok',
          result: {
            uid: 'poi-1',
            name: '西湖风景区',
            address: '浙江省杭州市西湖区',
            province: '浙江省',
            city: '杭州市',
            area: '西湖区',
            adcode: '330106',
            location: { lng: 120.143, lat: 30.236 },
            detail_info: {
              tag: '旅游景点',
              type: 'scope',
              navi_location: { lng: 120.144, lat: 30.237 }
            }
          }
        })
      )
  });

  const response = await app.handle(new Request('http://localhost/api/places/poi-1'));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.uid, 'poi-1');
  assert.deepEqual(body.data.naviLocation, { lng: 120.144, lat: 30.237 });
});

test('route preview endpoint returns segment previews and falls back per segment', async () => {
  let callCount = 0;
  const app = createApp({
    config: parseServerConfig({ BAIDU_MAP_SERVER_AK: 'test-ak' }),
    fetchImpl: async () => {
      callCount += 1;
      if (callCount === 2) {
        return new Response(JSON.stringify({ status: 302, message: 'quota exceeded' }));
      }
      return new Response(
        JSON.stringify({
          status: 0,
          message: 'ok',
          result: {
            routes: [
              {
                distance: 100,
                duration: 80,
                steps: [
                  {
                    path: '116.1,39.1;116.2,39.2',
                    instruction: '步行'
                  }
                ]
              }
            ]
          }
        })
      );
    }
  });

  const response = await app.handle(
    new Request('http://localhost/api/routes/preview', {
      method: 'POST',
      body: JSON.stringify({
        mode: 'walking',
        points: [
          { name: 'A', city: '北京', location: { lng: 116.1, lat: 39.1 } },
          { name: 'B', city: '北京', location: { lng: 116.2, lat: 39.2 } },
          { name: 'C', city: '北京', location: { lng: 116.3, lat: 39.3 } }
        ]
      })
    })
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.strategy, 'segments');
  assert.equal(body.data.segments.length, 2);
  assert.equal(body.data.segments[0].status, 'ok');
  assert.deepEqual(body.data.segments[0].polyline[0], { lng: 116.1, lat: 39.1 });
  assert.equal(body.data.segments[1].status, 'fallback');
  assert.equal(body.data.segments[1].fallbackReason.code, 'BAIDU_QUOTA_EXCEEDED');
});

test('createApp serves public author files without routing them through the API', async () => {
  const publicDir = await mkdtemp(join(tmpdir(), 'share-your-map-public-'));
  await writeFile(join(publicDir, 'author.html'), '<main>author flow</main>', 'utf8');

  const app = createApp({
    config: parseServerConfig({ BAIDU_MAP_SERVER_AK: 'test-ak' }),
    publicDir,
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    }
  });

  const response = await app.handle(new Request('http://localhost/author.html'));
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(body, '<main>author flow</main>');
});

test('runtime config exposes only the public browser map AK', async () => {
  const app = createApp({
    config: parseServerConfig({
      BAIDU_MAP_SERVER_AK: 'fake-server-only-ak',
      BAIDU_MAP_BROWSER_AK: 'public-browser-ak'
    }),
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    }
  });

  const response = await app.handle(new Request('http://localhost/config.js'));
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/javascript/);
  assert.match(body, /public-browser-ak/);
  assert.doesNotMatch(body, /fake-server-only-ak/);
  assert.match(body, /SHARE_YOUR_MAP_CONFIG/);
});

test('usage event endpoint persists whitelisted event fields to local JSONL', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'share-your-map-usage-'));
  const usageEventsFile = join(dataDir, 'usage-events.jsonl');
  const app = createApp({
    config: parseServerConfig({
      BAIDU_MAP_SERVER_AK: 'test-ak',
      USAGE_EVENTS_FILE: usageEventsFile
    }),
    fetchImpl: async () => {
      throw new Error('fetch should not be called');
    }
  });

  const response = await app.handle(
    new Request('http://localhost/api/usage/events', {
      method: 'POST',
      body: JSON.stringify({
        eventName: 'place selected',
        properties: {
          city: '北京',
          placeIndex: 2,
          placeCount: 3,
          placeName: '天安门',
          uid: 'sensitive-poi-uid',
          address: '北京市东城区东长安街'
        }
      })
    })
  );
  const body = await response.json();
  const lines = (await readFile(usageEventsFile, 'utf8')).trim().split('\n');
  const stored = JSON.parse(lines[0]);

  assert.equal(response.status, 202);
  assert.equal(body.data.accepted, true);
  assert.equal(body.data.persisted, true);
  assert.equal(stored.eventName, 'place selected');
  assert.deepEqual(stored.properties, {
    city: '北京',
    placeIndex: 2,
    placeCount: 3
  });
  assert.equal(stored.placeName, undefined);
  assert.equal(stored.uid, undefined);
  assert.equal(stored.address, undefined);
  assert.match(stored.timestamp, /^\d{4}-\d{2}-\d{2}T/);
});

test('usage event listing returns recent local JSONL events without requiring analysis UI', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'share-your-map-usage-'));
  const usageEventsFile = join(dataDir, 'usage-events.jsonl');
  await writeFile(
    usageEventsFile,
    [
      JSON.stringify({ timestamp: '2026-06-25T01:00:00.000Z', eventName: 'home viewed', properties: { path: '/' } }),
      JSON.stringify({ timestamp: '2026-06-25T01:01:00.000Z', eventName: 'viewer viewed', properties: { path: '/viewer.html', hasCodeParam: true } })
    ].join('\n') + '\n',
    'utf8'
  );

  const app = createApp({
    config: parseServerConfig({
      BAIDU_MAP_SERVER_AK: 'test-ak',
      USAGE_EVENTS_FILE: usageEventsFile
    })
  });

  const response = await app.handle(new Request('http://localhost/api/usage/events?limit=1'));
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.total, 2);
  assert.equal(body.data.events.length, 1);
  assert.equal(body.data.events[0].eventName, 'viewer viewed');
});

test('usage event write failures are isolated from the main flow', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'share-your-map-usage-'));
  const app = createApp({
    config: parseServerConfig({
      BAIDU_MAP_SERVER_AK: 'test-ak',
      USAGE_EVENTS_FILE: dataDir
    })
  });

  const response = await app.handle(
    new Request('http://localhost/api/usage/events', {
      method: 'POST',
      body: JSON.stringify({
        eventName: 'route code copied',
        properties: { codeLength: 120 }
      })
    })
  );
  const body = await response.json();

  assert.equal(response.status, 202);
  assert.equal(body.data.accepted, true);
  assert.equal(body.data.persisted, false);
  assert.equal(body.data.errorCode, 'USAGE_EVENT_PERSIST_FAILED');
});
