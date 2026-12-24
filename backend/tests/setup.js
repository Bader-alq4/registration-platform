// Loaded by Jest (see "jest.setupFiles" in package.json) before any test file
// runs, so config/db.js and friends see the test database, not the dev one.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env.test') });
