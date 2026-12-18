'use strict';
// Defaults to the offline dataset, so a refresh cannot change the regression baseline.
// Set FATHOM_TEST_DATA=local to replay the original tests with a local historical snapshot.
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const local = process.env.FATHOM_TEST_DATA === 'local';
const dir = path.join(root, local ? 'data' : 'dist/demo');
module.exports = {
  page: path.join(root, local ? 'dist' : 'dist/demo', 'Fathom.html'),
  get market() { return require(path.join(dir, 'market.json')); },
  get hours() { return require(path.join(dir, 'intraday.json')); },
};
