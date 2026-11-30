const jobData = require('../models/jobData');
const Customer = require('../models/customerModel');
const Price = require('../models/price');
const User = require('../models/userModel');
const mongoose = require("mongoose");
const fs = require('fs');
const JSZip = require('jszip');
const requireAdmin = require('../middleware/requireAdmin');

const router = require("express").Router();
const db = mongoose.connection;

const removeDuplicateRecords = (records, field) => {
  const seen = new Set();
  const duplicates = [];
  const uniqueRecords = records.filter((record) => {
    const value = record[field];
    if (value === undefined || value === null || value === '') {
      return true;
    }

    const numericValue = Number(value);
    const duplicateKey = Number.isFinite(numericValue) ? numericValue : value;
    if (seen.has(duplicateKey)) {
      duplicates.push(value);
      return false;
    }

    seen.add(duplicateKey);
    return true;
  });

  return { uniqueRecords, duplicates };
};

router.get("/", async (req, res, next) => {
  return res.status(200).send({
    success: true,
    message: "Welcome to the SHOWMAN Backend",
  });
});

router.post("/db/backup", requireAdmin, async (req, res, next) => {
  try {
    const Price_Collection = await Price.find({});
    const Customer_Collection = await Customer.find({});
    const JobData_Collection = await jobData.find({});
    const Admin_Collection = await User.find({});
    const data = {
      priceCollection: Price_Collection,
      customerCollection: Customer_Collection,
      jobDataCollection: JobData_Collection,
      adminCollection: Admin_Collection,
    };

    return res.status(200).send({
      success: true,
      message: "Data Backed up Successfully",
      data,
    });
  } catch (err) {
    return res.status(500).send({ success: false, message: err.message });
  }
});

router.post("/db/restore", requireAdmin, async (req, res, next) => {
  const archivePath = req.body && req.body.path;
  if (typeof archivePath !== "string" || !archivePath.trim()) {
    return res.status(400).send({ success: false, message: "A ZIP archive path is required" });
  }

  let priceCollection;
  let jobDataCollection;
  let customerCollection;
  let adminCollection;

  try {
    const fileData = fs.readFileSync(archivePath, 'binary');
    const zipData = await new JSZip().loadAsync(fileData);
    const dataFile = zipData.file('data.json');
    if (!dataFile) {
      return res.status(400).send({
        success: false,
        message: "The ZIP archive must contain data.json",
      });
    }

    ({
      priceCollection,
      jobDataCollection,
      customerCollection,
      adminCollection,
    } = JSON.parse(await dataFile.async('string')));
  } catch (err) {
    return res.status(400).send({
      success: false,
      message: "The supplied backup archive is invalid",
    });
  }

  if (
    !Array.isArray(priceCollection) ||
    !Array.isArray(jobDataCollection) ||
    !Array.isArray(customerCollection) ||
    !Array.isArray(adminCollection)
  ) {
    return res.status(400).send({
      success: false,
      message: "Backup data must contain all collection arrays",
    });
  }

  const jobDataResult = removeDuplicateRecords(jobDataCollection, 'job_id');
  const customerResult = removeDuplicateRecords(customerCollection, 'c_id');
  jobDataCollection = jobDataResult.uniqueRecords;
  customerCollection = customerResult.uniqueRecords;

  console.log("Duplicate records removed during restore:", {
    jobData: jobDataResult.duplicates,
    customers: customerResult.duplicates,
  });

  try {
    await Price.deleteMany({});
    await jobData.deleteMany({});
    await Customer.deleteMany({});
    await User.deleteMany({});

    await Price.insertMany(priceCollection);
    await jobData.insertMany(jobDataCollection);
    await Customer.insertMany(customerCollection);
    await User.insertMany(adminCollection);

    console.log("Data Restored....");
    return res.status(200).send({
      success: true,
      message: "Data Restored Successfully",
    });
  } catch (err) {
    return res.status(500).send({ success: false, message: err.message });
  }
});

module.exports = router;
