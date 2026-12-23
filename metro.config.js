const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Modern ESM packages rely on the "exports" field with conditional subpaths.
// Expo's Metro resolver ignores the "exports" map by default.
config.resolver.unstable_enablePackageExports = true;
config.resolver.unstable_conditionNames = [
  "require",
  "browser",
  "react-native",
  "default",
];

module.exports = config;
