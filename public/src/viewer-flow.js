import { decodeRouteCode } from './route-code.js';

const BAIDU_DIRECTION_URL = 'https://api.map.baidu.com/direction';
const BAIDU_URI_SRC = 'webapp.shareyourmap.mvp';

export function getRouteCodeFromUrl(urlLike) {
  const url = typeof urlLike === 'string' ? new URL(urlLike) : urlLike;
  return url.searchParams.get('code')?.trim() || '';
}

export function parseViewerRoute(routeCode) {
  const route = decodeRouteCode(routeCode);
  return {
    route,
    cities: getRouteCities(route),
    segments: buildNavigationSegments(route)
  };
}

export function buildNavigationSegments(route) {
  const mode = preferenceToBaiduMode(route.preference);
  return route.places.slice(0, -1).map((origin, index) => {
    const destination = route.places[index + 1];
    return {
      index: index + 1,
      origin,
      destination,
      mode,
      url: buildBaiduDirectionUrl({
        origin,
        destination,
        mode,
        region: route.city
      })
    };
  });
}

export function buildPlaceListText(places) {
  return places.map((place, index) => `${index + 1}. ${place.name}`).join('\n');
}

function buildBaiduDirectionUrl({ origin, destination, mode, region }) {
  const url = new URL(BAIDU_DIRECTION_URL);
  url.searchParams.set('origin', formatBaiduPoint(origin));
  url.searchParams.set('destination', formatBaiduPoint(destination));
  url.searchParams.set('mode', mode);
  url.searchParams.set('region', region);
  url.searchParams.set('output', 'html');
  url.searchParams.set('src', BAIDU_URI_SRC);
  return url.toString();
}

function formatBaiduPoint(place) {
  const point = place.naviLocation || place.location;
  return `latlng:${point.lat},${point.lng}|name:${place.name}`;
}

function getRouteCities(route) {
  const cities = route.places
    .map((place) => place.city || route.city)
    .filter(Boolean);
  return Array.from(new Set(cities.length ? cities : [route.city]));
}

function preferenceToBaiduMode(preference) {
  if (preference === 'drive') {
    return 'driving';
  }
  if (preference === 'transit') {
    return 'transit';
  }
  return 'walking';
}
