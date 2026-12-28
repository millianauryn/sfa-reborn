const { withAndroidManifest } = require('@expo/config-plugins');

// Allow plain-HTTP API calls to localhost (adb reverse USB testing in
// release builds). Production builds use the HTTPS tunnel/domain URL.
function withCleartextTraffic(config) {
  return withAndroidManifest(config, async (cfg) => {
    const manifest = cfg.modResults;
    const app = manifest.manifest.application?.[0];
    if (app) {
      app.$['android:usesCleartextTraffic'] = 'true';
    }
    return cfg;
  });
}

module.exports = withCleartextTraffic;
