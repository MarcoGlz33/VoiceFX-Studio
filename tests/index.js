'use strict';
const fs = require('node:fs');
const path = require('node:path');

for (const file of fs.readdirSync(__dirname)) {
  if (file.endsWith('.test.js')) {
    require(path.join(__dirname, file));
  }
}
