import assert from 'node:assert/strict';
import test from 'node:test';

import { renderMapPreview } from './map-preview.js';

const places = [
  {
    name: 'A',
    city: 'Beijing',
    location: { lng: 116.1, lat: 39.1 }
  },
  {
    name: 'B',
    city: 'Beijing',
    location: { lng: 116.2, lat: 39.2 }
  }
];

test('fallback preview renders numbered markers without an SVG polyline', async () => {
  const container = { innerHTML: '' };

  const result = await renderMapPreview({
    container,
    places,
    browserAk: '',
    routePreview: {
      segments: [{ polyline: [{ lng: 116.1, lat: 39.1 }, { lng: 116.2, lat: 39.2 }] }]
    }
  });

  assert.equal(result.status, 'fallback');
  assert.doesNotMatch(container.innerHTML, /<polyline\b/);
  assert.match(container.innerHTML, /<circle\b/);
  assert.match(container.innerHTML, />1<\/text>/);
  assert.match(container.innerHTML, />2<\/text>/);
});

test('BMapGL preview adds markers and labels without a Polyline overlay', async () => {
  const overlays = [];
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;

  globalThis.window = {
    BMapGL: {
      Map: class {
        constructor(container) {
          this.container = container;
        }

        centerAndZoom() {}
        enableScrollWheelZoom() {}
        setViewport() {}

        addOverlay(overlay) {
          overlays.push(overlay);
        }
      },
      Point: class {
        constructor(lng, lat) {
          this.lng = lng;
          this.lat = lat;
        }
      },
      Marker: class {
        constructor(point) {
          this.kind = 'marker';
          this.point = point;
        }
      },
      Label: class {
        constructor(text, options) {
          this.kind = 'label';
          this.text = text;
          this.options = options;
        }

        setStyle(style) {
          this.style = style;
        }
      },
      Size: class {
        constructor(width, height) {
          this.width = width;
          this.height = height;
        }
      },
      Polyline: class {
        constructor(points, options) {
          this.kind = 'polyline';
          this.points = points;
          this.options = options;
        }
      }
    }
  };

  globalThis.document = {
    createElement() {
      return {
        async: false,
        set src(value) {
          this._src = value;
        },
        get src() {
          return this._src;
        }
      };
    },
    head: {
      appendChild(script) {
        const callbackName = new URL(script.src).searchParams.get('callback');
        queueMicrotask(() => globalThis.window[callbackName]());
      }
    }
  };

  try {
    const container = { innerHTML: '' };
    const result = await renderMapPreview({
      container,
      places,
      browserAk: 'public-browser-ak',
      routePreview: {
        segments: [{ polyline: [{ lng: 116.11, lat: 39.11 }, { lng: 116.22, lat: 39.22 }] }]
      }
    });

    assert.equal(result.status, 'ok');
    assert.deepEqual(overlays.map((overlay) => overlay.kind), ['marker', 'label', 'marker', 'label']);
  } finally {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  }
});
