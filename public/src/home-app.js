import { trackUsageEvent } from './api-client.js';

trackUsageEvent('home viewed', {
  path: window.location.pathname
});
