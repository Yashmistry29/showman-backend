const mongoose = require('mongoose');

const typeObj = {
  type: String,
  required: true,
}
const userSchema = new mongoose.Schema({
  email: { ...typeObj, unique: true },
  password: typeObj,
  username: { ...typeObj, unique: true },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
}, { versionKey: false, autoIndex: true })

const dbModels = mongoose.model('User', userSchema, "Admin");

module.exports = dbModels

