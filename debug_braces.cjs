const fs = require("fs");
const content = fs.readFileSync(
  "/Users/adeabdurahman/Documents/project/wiku_web/backend_wiku/src/controller/vendor/dashboardController.js",
  "utf8",
);
const lines = content.split("\n");

let openBraces = 0;
lines.forEach((line, index) => {
  const matchedOpen = line.match(/{/g);
  const matchedClose = line.match(/}/g);
  if (matchedOpen) openBraces += matchedOpen.length;
  if (matchedClose) openBraces -= matchedClose.length;
  console.log(`${index + 1}: ${openBraces} | ${line}`);
});
