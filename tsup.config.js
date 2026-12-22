export default {
  entry: {
    index: "src/index.js",
    browser: "src/adapters/browser.js"
  },
  format: ["esm"],
  platform: "neutral",
  target: "es2022",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  dts: false,
  splitting: false,
  bundle: true,
  external: ["systeminformation"]
};
