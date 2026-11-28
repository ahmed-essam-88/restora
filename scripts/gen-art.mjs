// Generates simple labelled illustrations for the demo menu (no external images, no licences needed).
import fs from "node:fs";
const items = { "mezze-platter": ["🥙", "#f6c9a5"], "crispy-calamari": ["🦑", "#fbe6d3"], "garden-salad": ["🥗", "#cfe8c4"], "grilled-chicken-plate": ["🍗", "#f0a46c"], "beef-burger": ["🍔", "#f6c9a5"], "mixed-grill": ["🍖", "#e97d3a"], "margherita-pizza": ["🍕", "#fbe6d3"], "creamy-chicken-pasta": ["🍝", "#f9e3b0"], "arrabbiata-pasta": ["🌶️", "#f4b9a0"], "chocolate-lava-cake": ["🍫", "#d9b8a0"], "om-ali": ["🍮", "#f9e3b0"], "fresh-lemon-mint": ["🍋", "#e2f0b8"], "espresso": ["☕", "#d9c3ad"], "sparkling-water": ["💧", "#cfe6f0"] };
fs.mkdirSync("public/food", { recursive: true });
for (const [k, [e, c]] of Object.entries(items))
  fs.writeFileSync(`public/food/${k}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><radialGradient id="g" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#fffaf3"/><stop offset="1" stop-color="${c}"/></radialGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="200" cy="150" r="100" fill="#fff" fill-opacity=".55"/><text x="200" y="185" font-size="110" text-anchor="middle">${e}</text><text x="390" y="290" font-size="10" fill="#6c2815" fill-opacity=".6" text-anchor="end">sample illustration</text></svg>`);
console.log("art generated");
