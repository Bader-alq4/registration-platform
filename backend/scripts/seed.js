// scripts/seed.js — populates local Postgres with fake demo data.
// Run after the containers are up and migrations have run:
//   npm run seed

require('dotenv').config();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const pool = require('../config/db');

const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10);

// Fake players for the admin dashboard — not real people. Phone numbers use
// the 555-01XX range, reserved by NANP for fictional use.
const FAKE_PLAYERS = [
  { first_name: 'Jordan', last_name: 'Baker', age_group: 'U15 Boys', result: 'selected', payment_method: 'stripe' },
  { first_name: 'Casey', last_name: 'Nguyen', age_group: 'U15 Boys', result: 'not_selected', payment_method: 'cash' },
  { first_name: 'Riley', last_name: 'Thompson', age_group: 'U17 Girls', result: 'selected', payment_method: 'stripe' },
  { first_name: 'Morgan', last_name: 'Diaz', age_group: 'U13 Boys', result: 'pending', payment_method: 'cash' },
  { first_name: 'Taylor', last_name: 'Reed', age_group: 'U17 Boys', result: 'pending', payment_method: 'stripe' },
];

async function createUser({ first_name, last_name, email, password, phoneSuffix, is_admin = false }) {
  const hashed = await bcrypt.hash(password, SALT_ROUNDS);
  const { rows } = await pool.query(
    `INSERT INTO users (
       first_name, last_name, email, phone_number, password,
       date_of_birth, emergency_contact_name, emergency_contact_phone,
       emergency_contact_relationship, emergency_contact_email,
       is_verified, is_admin, parent_consent
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11,true)
     RETURNING id`,
    [
      first_name, last_name, email, `+1555010${phoneSuffix}`, hashed,
      '2010-01-01', 'Jamie Parent', '+15550100199',
      'Parent', 'parent@example.com',
      is_admin,
    ]
  );
  return rows[0].id;
}

async function main() {
  console.log('🌱 Seeding database...');

  await pool.query('TRUNCATE TABLE webhook_events, tryouts, seasons, users RESTART IDENTITY CASCADE');

  const { rows: seasonRows } = await pool.query(
    `INSERT INTO seasons (name, is_active, is_registration_open)
     VALUES ($1, true, true)
     RETURNING id`,
    ['2026 Spring Tryouts']
  );
  const seasonId = seasonRows[0].id;

  // Test admin login
  await createUser({
    first_name: 'Admin',
    last_name: 'User',
    email: 'admin@example.com',
    password: 'AdminPass123!',
    phoneSuffix: '0',
    is_admin: true,
  });

  // Test player login — already registered, so you can log in immediately
  // and see the dashboard without having to register a fresh account.
  const demoPlayerId = await createUser({
    first_name: 'Demo',
    last_name: 'Player',
    email: 'player@example.com',
    password: 'PlayerPass123!',
    phoneSuffix: '1',
  });
  await pool.query(
    `INSERT INTO tryouts
       (id, user_id, season_id, tryout_number, payment_method, payment_status, attended, result, age_group)
     VALUES ($1,$2,$3,$4,'cash','pending',false,'pending',$5)`,
    [uuidv4(), demoPlayerId, seasonId, 1, 'U15 Boys']
  );

  // A handful of fake players with varied results, so the admin dashboard
  // has something to show.
  let tryoutNumber = 2;
  for (const [i, player] of FAKE_PLAYERS.entries()) {
    const userId = await createUser({
      first_name: player.first_name,
      last_name: player.last_name,
      email: `${player.first_name.toLowerCase()}.${player.last_name.toLowerCase()}@example.com`,
      password: 'PlayerPass123!',
      phoneSuffix: String(i + 2),
    });

    const paymentStatus = player.payment_method === 'cash' ? 'pending' : 'paid';
    const attended = player.result !== 'pending';

    await pool.query(
      `INSERT INTO tryouts
         (id, user_id, season_id, tryout_number, payment_method, payment_status, attended, result, age_group)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [uuidv4(), userId, seasonId, tryoutNumber, player.payment_method, paymentStatus, attended, player.result, player.age_group]
    );
    tryoutNumber += 1;
  }

  console.log('✅ Seed complete.');
  console.log('   Admin login:  admin@example.com / AdminPass123!');
  console.log('   Player login: player@example.com / PlayerPass123!');

  await pool.end();
}

main().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exitCode = 1;
});
