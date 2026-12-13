// Retain the deployed entry-point filename and existing npm start command.
require('dotenv').config();
const { createAuthApp } = require('./auth-app');
const app = createAuthApp();
if (require.main === module) app.listen(process.env.PORT || 10000, () => console.log('Cold State Google authentication ready'));
module.exports = app;
