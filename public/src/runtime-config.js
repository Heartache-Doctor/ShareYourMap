export function getPublicBaiduBrowserAk(source = globalThis) {
  const value = source?.SHARE_YOUR_MAP_CONFIG?.baiduMapBrowserAk;
  return typeof value === 'string' ? value.trim() : '';
}
