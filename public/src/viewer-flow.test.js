import assert from 'node:assert/strict';
import test from 'node:test';

import { encodeRouteCode } from './route-code.js';
import {
  buildNavigationSegments,
  buildPlaceListText,
  getRouteCodeFromUrl,
  parseViewerRoute
} from './viewer-flow.js';

const routeDraft = {
  title: '北京胡同路线',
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
      tag: '街区',
      type: 'scope',
      location: { lng: 116.397895, lat: 39.899247 }
    },
    {
      uid: 'poi-3',
      name: '北京坊',
      address: '北京市西城区煤市街',
      province: '北京市',
      city: '北京市',
      area: '西城区',
      adcode: '110102',
      tag: '购物',
      type: 'scope',
      location: { lng: 116.391451, lat: 39.899943 }
    }
  ]
};

test('getRouteCodeFromUrl reads the confirmed code query parameter', () => {
  const routeCode = encodeRouteCode(routeDraft);
  const url = new URL(`https://example.test/viewer.html?code=${routeCode}`);

  assert.equal(getRouteCodeFromUrl(url), routeCode);
});

test('parseViewerRoute decodes route metadata, ordered places and adjacent navigation segments', () => {
  const routeCode = encodeRouteCode(routeDraft);
  const parsed = parseViewerRoute(routeCode);

  assert.equal(parsed.route.title, '北京胡同路线');
  assert.deepEqual(parsed.cities, ['北京市']);
  assert.deepEqual(parsed.route.places.map((place) => place.name), ['天安门', '前门大街', '北京坊']);
  assert.equal(parsed.segments.length, 2);
  assert.equal(parsed.segments[0].index, 1);
  assert.equal(parsed.segments[0].origin.name, '天安门');
  assert.equal(parsed.segments[0].destination.name, '前门大街');
});

test('buildNavigationSegments prefers naviLocation and creates Baidu segment direction URLs', () => {
  const segments = buildNavigationSegments(routeDraft);
  const firstUrl = new URL(segments[0].url);

  assert.equal(segments.length, 2);
  assert.equal(firstUrl.origin, 'https://api.map.baidu.com');
  assert.equal(firstUrl.pathname, '/direction');
  assert.equal(firstUrl.searchParams.get('mode'), 'walking');
  assert.equal(firstUrl.searchParams.get('region'), '北京');
  assert.equal(firstUrl.searchParams.get('output'), 'html');
  assert.equal(firstUrl.searchParams.get('src'), 'webapp.shareyourmap.mvp');
  assert.equal(firstUrl.searchParams.get('origin'), 'latlng:39.915,116.404|name:天安门');
  assert.equal(firstUrl.searchParams.get('destination'), 'latlng:39.899247,116.397895|name:前门大街');
});

test('buildPlaceListText copies numbered place names in viewer order', () => {
  assert.equal(buildPlaceListText(routeDraft.places), '1. 天安门\n2. 前门大街\n3. 北京坊');
});

test('parseViewerRoute surfaces empty and invalid route code errors without crashing', () => {
  assert.throws(
    () => parseViewerRoute(''),
    (error) => error.code === 'ROUTE_CODE_EMPTY' && /粘贴路线码/.test(error.userMessage)
  );

  assert.throws(
    () => parseViewerRoute('broken'),
    (error) => error.code === 'ROUTE_CODE_INVALID'
  );
});
