import { MAX_ROUTE_PLACES } from './route-code.js';

export function addSelectedPlace(places, place) {
  const currentPlaces = Array.isArray(places) ? places : [];
  if (currentPlaces.length >= MAX_ROUTE_PLACES) {
    return {
      ok: false,
      error: {
        code: 'ROUTE_TOO_MANY_PLACES',
        userMessage: `第一版最多支持 ${MAX_ROUTE_PLACES} 个地点。`
      },
      places: currentPlaces
    };
  }

  if (!place?.uid) {
    return {
      ok: false,
      error: {
        code: 'PLACE_NOT_FROM_SEARCH_RESULT',
        userMessage: '请从真实地图搜索结果中选择地点。'
      },
      places: currentPlaces
    };
  }

  if (currentPlaces.some((item) => item.uid === place.uid)) {
    return {
      ok: false,
      error: {
        code: 'DUPLICATE_PLACE',
        userMessage: '这个地点已经在路线中，请不要重复添加。'
      },
      places: currentPlaces
    };
  }

  return {
    ok: true,
    places: [...currentPlaces, { ...place }]
  };
}

export function movePlace(places, fromIndex, toIndex) {
  const nextPlaces = Array.isArray(places) ? [...places] : [];
  if (!validIndex(nextPlaces, fromIndex) || !validIndex(nextPlaces, toIndex) || fromIndex === toIndex) {
    return nextPlaces;
  }

  const [moved] = nextPlaces.splice(fromIndex, 1);
  nextPlaces.splice(toIndex, 0, moved);
  return nextPlaces;
}

export function removePlace(places, index) {
  const nextPlaces = Array.isArray(places) ? [...places] : [];
  if (!validIndex(nextPlaces, index)) {
    return nextPlaces;
  }
  nextPlaces.splice(index, 1);
  return nextPlaces;
}

function validIndex(places, index) {
  return Number.isInteger(index) && index >= 0 && index < places.length;
}
