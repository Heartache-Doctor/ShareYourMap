import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_ROUTE_PLACES,
  decodeRouteCode,
  encodeRouteCode,
  validateRouteDraft
} from './route-code.js';

const validRoute = {
  title: '北京胡同 & 咖啡路线',
  city: '北京',
  preference: 'walk',
  places: [
    {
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
      naviLocation: { lng: 116.404, lat: 39.915 }
    },
    {
      uid: 'poi-2',
      name: '前门大街',
      address: '北京市东城区前门大街',
      province: '北京市',
      city: '北京市',
      area: '东城区',
      adcode: '110101',
      tag: '购物;街区',
      type: 'scope',
      location: { lng: 116.397895, lat: 39.899247 }
    }
  ]
};

test('encodeRouteCode preserves rc1 version, Chinese text, special characters, order and coordinates', () => {
  const code = encodeRouteCode(validRoute);
  const decoded = decodeRouteCode(code);

  assert.equal(decoded.v, 'rc1');
  assert.equal(decoded.title, '北京胡同 & 咖啡路线');
  assert.equal(decoded.city, '北京');
  assert.equal(decoded.preference, 'walk');
  assert.deepEqual(decoded.places.map((place) => place.name), ['天安门', '前门大街']);
  assert.deepEqual(decoded.places[0].naviLocation, { lng: 116.404, lat: 39.915 });
});

test('validateRouteDraft rejects routes with fewer than two real search places', () => {
  const result = validateRouteDraft({
    title: '单点路线',
    city: '北京',
    places: [validRoute.places[0]]
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'ROUTE_TOO_FEW_PLACES');
});

test('validateRouteDraft rejects places missing uid or usable coordinates', () => {
  const result = validateRouteDraft({
    ...validRoute,
    places: [
      validRoute.places[0],
      {
        name: '手写地点',
        address: '没有来自搜索结果',
        city: '北京',
        location: { lng: 116.4, lat: Number.NaN }
      }
    ]
  });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'PLACE_NOT_FROM_SEARCH_RESULT');
});

test('validateRouteDraft enforces the confirmed 15 place limit', () => {
  const places = Array.from({ length: MAX_ROUTE_PLACES + 1 }, (_, index) => ({
    ...validRoute.places[index % 2],
    uid: `poi-${index}`,
    name: `地点 ${index + 1}`
  }));
  const result = validateRouteDraft({ ...validRoute, places });

  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'ROUTE_TOO_MANY_PLACES');
});

test('decodeRouteCode reports invalid or unsupported route codes', () => {
  assert.throws(
    () => decodeRouteCode('not-valid-base64url'),
    (error) => error.code === 'ROUTE_CODE_INVALID'
  );

  const unsupported = Buffer.from(
    JSON.stringify({ ...validRoute, v: 'future' }),
    'utf8'
  ).toString('base64url');
  assert.throws(
    () => decodeRouteCode(unsupported),
    (error) => error.code === 'ROUTE_CODE_UNSUPPORTED_VERSION'
  );
});
