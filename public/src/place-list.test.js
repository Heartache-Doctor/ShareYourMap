import assert from 'node:assert/strict';
import test from 'node:test';

import { addSelectedPlace, movePlace, removePlace } from './place-list.js';
import { MAX_ROUTE_PLACES } from './route-code.js';

const basePlace = {
  uid: 'poi-1',
  name: '天安门',
  address: '北京市东城区东长安街',
  city: '北京市',
  area: '东城区',
  tag: '旅游景点',
  location: { lng: 116.403963, lat: 39.915119 }
};

test('addSelectedPlace appends a place selected from search results', () => {
  const result = addSelectedPlace([], basePlace);

  assert.equal(result.ok, true);
  assert.equal(result.places.length, 1);
  assert.equal(result.places[0].uid, 'poi-1');
});

test('addSelectedPlace rejects duplicate Baidu uid values', () => {
  const result = addSelectedPlace([basePlace], { ...basePlace, name: '重复地点' });

  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'DUPLICATE_PLACE');
});

test('addSelectedPlace enforces confirmed maximum place count', () => {
  const places = Array.from({ length: MAX_ROUTE_PLACES }, (_, index) => ({
    ...basePlace,
    uid: `poi-${index}`
  }));
  const result = addSelectedPlace(places, { ...basePlace, uid: 'poi-overflow' });

  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'ROUTE_TOO_MANY_PLACES');
});

test('movePlace reorders places and clamps invalid moves to the original order', () => {
  const places = [
    { ...basePlace, uid: 'a', name: 'A' },
    { ...basePlace, uid: 'b', name: 'B' },
    { ...basePlace, uid: 'c', name: 'C' }
  ];

  assert.deepEqual(movePlace(places, 2, 0).map((place) => place.uid), ['c', 'a', 'b']);
  assert.deepEqual(movePlace(places, -1, 2).map((place) => place.uid), ['a', 'b', 'c']);
});

test('removePlace removes by index without mutating the original array', () => {
  const places = [
    { ...basePlace, uid: 'a' },
    { ...basePlace, uid: 'b' }
  ];
  const result = removePlace(places, 0);

  assert.deepEqual(result.map((place) => place.uid), ['b']);
  assert.deepEqual(places.map((place) => place.uid), ['a', 'b']);
});
