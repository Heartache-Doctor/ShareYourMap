import assert from 'node:assert/strict';
import test from 'node:test';

import { getPlaceDetail, previewRoute, searchPlaces, trackUsageEvent } from './api-client.js';

test('searchPlaces calls the local proxy with city and keyword only', async () => {
  const requested = [];
  const result = await searchPlaces(
    { city: '北京', keyword: '天安门' },
    {
      fetchImpl: async (url) => {
        requested.push(String(url));
        return new Response(
          JSON.stringify({
            ok: true,
            data: { results: [{ uid: 'poi-1', name: '天安门' }] }
          })
        );
      }
    }
  );

  assert.equal(result[0].uid, 'poi-1');
  assert.match(requested[0], /\/api\/places\/search/);
  assert.match(requested[0], /city=%E5%8C%97%E4%BA%AC/);
  assert.match(requested[0], /keyword=%E5%A4%A9%E5%AE%89%E9%97%A8/);
  assert.doesNotMatch(requested[0], /ak=/);
});

test('getPlaceDetail returns normalized proxy data', async () => {
  const detail = await getPlaceDetail('poi/1', {
    fetchImpl: async (url) => {
      assert.match(String(url), /\/api\/places\/poi%2F1$/);
      return new Response(
        JSON.stringify({
          ok: true,
          data: { uid: 'poi/1', name: '前门大街' }
        })
      );
    }
  });

  assert.equal(detail.name, '前门大街');
});

test('previewRoute posts selected places to the local proxy', async () => {
  const preview = await previewRoute(
    {
      mode: 'walking',
      points: [{ name: 'A', location: { lng: 1, lat: 2 } }, { name: 'B', location: { lng: 3, lat: 4 } }]
    },
    {
      fetchImpl: async (url, options) => {
        assert.equal(String(url), '/api/routes/preview');
        assert.equal(options.method, 'POST');
        assert.match(options.body, /walking/);
        return new Response(
          JSON.stringify({
            ok: true,
            data: { strategy: 'segments', segments: [] }
          })
        );
      }
    }
  );

  assert.equal(preview.strategy, 'segments');
});

test('api client surfaces proxy userMessage on failures', async () => {
  await assert.rejects(
    () =>
      searchPlaces(
        { city: '北京', keyword: '不存在' },
        {
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                ok: false,
                error: {
                  code: 'BAIDU_SEARCH_EMPTY',
                  userMessage: '没有找到匹配地点。'
                }
              }),
              { status: 404 }
            )
        }
      ),
    (error) => error.code === 'BAIDU_SEARCH_EMPTY' && error.userMessage === '没有找到匹配地点。'
  );
});

test('trackUsageEvent posts minimal analytics payload to the local proxy', async () => {
  const requested = [];
  const tracked = await trackUsageEvent(
    'route code generated',
    {
      placeCount: 3,
      cityCount: 1,
      codeLength: 160,
      routeTitle: '不应发送完整标题'
    },
    {
      fetchImpl: async (url, options) => {
        requested.push({ url: String(url), options });
        return new Response(
          JSON.stringify({
            ok: true,
            data: { accepted: true, persisted: true }
          }),
          { status: 202 }
        );
      }
    }
  );

  assert.equal(tracked, true);
  assert.equal(requested[0].url, '/api/usage/events');
  assert.equal(requested[0].options.method, 'POST');
  assert.deepEqual(JSON.parse(requested[0].options.body), {
    eventName: 'route code generated',
    properties: {
      placeCount: 3,
      cityCount: 1,
      codeLength: 160
    }
  });
});

test('trackUsageEvent never throws when analytics recording fails', async () => {
  const tracked = await trackUsageEvent(
    'places copied',
    { placeCount: 2 },
    {
      fetchImpl: async () => {
        throw new Error('network down');
      }
    }
  );

  assert.equal(tracked, false);
});
