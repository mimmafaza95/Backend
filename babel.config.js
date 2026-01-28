export default {
  presets: [
    [
      "@babel/preset-env",
      {
        targets: {
          node: "18",
        },
        modules: false,
      },
    ],
  ],
  plugins: [
    [
      "module-resolver",
      {
        root: ["./src"],
        alias: {
          "@": "./src",
        },
      },
    ],
  ],
};
