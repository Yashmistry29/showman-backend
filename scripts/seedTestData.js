const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const config = require('../config');
const Customer = require('../models/customerModel');
const Employee = require('../models/employee');
const JobData = require('../models/jobData');
const Price = require('../models/price');
const User = require('../models/userModel');

const customerId = 990001;
const jobId = 990001;

const sameDatabase = (firstUri, secondUri) => {
  if (!firstUri || !secondUri) return false;

  const first = new URL(firstUri);
  const second = new URL(secondUri);
  return first.hostname.toLowerCase() === second.hostname.toLowerCase()
    && first.port === second.port
    && first.pathname === second.pathname;
};

const upsertFixture = async (model, filter, document) => {
  const result = await model.updateOne(filter, { $setOnInsert: document }, { upsert: true });
  return result.upsertedCount === 1;
};

const seedTestData = async () => {
  if (!config.testServer) {
    throw new Error('TESTSERVER must be set to the test MongoDB URI before seeding.');
  }

  if (sameDatabase(config.testServer, config.mainServer)
      || sameDatabase(config.testServer, config.backupServer)) {
    throw new Error('Refusing to seed: TESTSERVER points to MAINSERVER or BACKUPSERVER.');
  }

  await mongoose.connect(config.testServer);

  try {
    const fixtures = [
      [Customer, { c_id: customerId }, {
        c_id: customerId,
        name: 'TEST CUSTOMER',
        address: '1 TEST LANE',
        phone: '5550109001',
        phone2: '',
        job_ids: [jobId],
        latest_job_id: jobId,
        deleted_job_ids: []
      }],
      [JobData, { job_id: jobId }, {
        job_id: jobId,
        shirt_quantity: 1,
        pant_quantity: 1,
        createdAt: '2026-01-15T00:00:00.000Z',
        returnDate: '2026-02-01T00:00:00.000Z',
        totalPrice: 830,
        shirt_data: {
          s_length: '29',
          shoulder: '18',
          sleeve: '24.5',
          cuff: '8',
          chest: '43',
          waist: '45',
          seat: '44',
          pocket: '2',
          collar: '17.5',
          strip: 'in',
          shirt_type: 'Test shirt',
          description: 'Seed data',
          price: 350
        },
        pant_data: {
          p_length: '35',
          waist: '42.5',
          jholo: '11',
          seat: '44',
          thighs: '27',
          knee: '24',
          bottom: '20',
          back_pocket: '2',
          chipti: '2',
          pocket_type: 'side',
          belt_type: '1.5',
          description: 'Seed data',
          price: 480
        }
      }],
      [Employee, { e_id: 990001 }, {
        e_id: 990001,
        name: 'TEST TAILOR',
        address: '2 TEST LANE',
        phone: '5550109002',
        type: ['shirt', 'pant'],
        wages_type: 'quantity'
      }],
      [Price, { date: '2026-01-01T00:00:00.000Z' }, {
        date: '2026-01-01T00:00:00.000Z',
        shirt_price: 350,
        pant_price: 480
      }],
      [User, { username: 'test-user' }, {
        username: 'test-user',
        email: 'test-user@example.test',
        password: await bcrypt.hash('test-only-password', 12)
      }]
    ];

    let insertedCount = 0;
    for (const [model, filter, document] of fixtures) {
      if (await upsertFixture(model, filter, document)) insertedCount += 1;
    }

    console.log(`Test data seeding complete: ${insertedCount} fixture(s) inserted; existing fixtures were left unchanged.`);
    console.log('Test login: username "test-user", password "test-only-password".');
  } finally {
    await mongoose.disconnect();
  }
};

seedTestData().catch((error) => {
  console.error('Test data seeding failed:', error.message);
  process.exitCode = 1;
});
