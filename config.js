const dotenv = require("dotenv");

dotenv.config();

// const {
//   PORT,
//   API_KEY,
//   AUTHDOMAIN,
//   PROJECT_ID,
//   STORAGEBUCKET,
//   MESSAGING_SENDER_ID,
//   APP_ID,
//   MEASUREMENT_ID,
// } = process.env;

const { TESTSERVER, PORT, MAINSERVER, BACKUPSERVER, CURRENTSERVER, JWT_SECRET } = process.env;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET must be set");
}

module.exports = {
  port: PORT,
  jwtSecret: JWT_SECRET,
  testServer: TESTSERVER,
  mainServer: MAINSERVER,
  backupServer: BACKUPSERVER,
  server: CURRENTSERVER,
};
