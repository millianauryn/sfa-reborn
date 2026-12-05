const { getDefaultConfig } = require('expo/metro-config');

module.exports = (async () => {
  const config = await getDefaultConfig(__dirname);
  
  // Add support for .mjs and .cjs extensions
  config.resolver.sourceExts.push('mjs', 'cjs');
  
  return config;
})();