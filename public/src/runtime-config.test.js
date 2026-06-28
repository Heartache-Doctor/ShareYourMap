import assert from 'node:assert/strict';
import test from 'node:test';

import { getPublicBaiduBrowserAk } from './runtime-config.js';

test('getPublicBaiduBrowserAk reads only the public browser map AK', () => {
  const source = {
    SHARE_YOUR_MAP_CONFIG: {
      baiduMapBrowserAk: ' public-browser-ak ',
      baiduMapServerAk: 'fake-server-only-ak'
    }
  };

  assert.equal(getPublicBaiduBrowserAk(source), 'public-browser-ak');
});

test('getPublicBaiduBrowserAk returns empty string when public config is absent', () => {
  assert.equal(getPublicBaiduBrowserAk({}), '');
});
