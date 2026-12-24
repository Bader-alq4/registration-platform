/** @param { import('node-pg-migrate').MigrationBuilder } pgm */
exports.up = pgm => {
    // Ensure pgcrypto for gen_random_uuid()
    pgm.sql(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);
  
    // users table
    pgm.createTable('users', {
      id:                             { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
      first_name:                     { type: 'varchar(255)', notNull: true },
      last_name:                      { type: 'varchar(255)', notNull: true },
      email:                          { type: 'varchar(255)', notNull: true, unique: true },
      phone_number:                   { type: 'varchar(20)' },
      password:                       { type: 'varchar(255)', notNull: true },
      is_admin:                       { type: 'boolean', default: false },
      is_verified:                    { type: 'boolean', default: false },
      created_at:                     { type: 'timestamp', default: pgm.func('current_timestamp') },
      last_verification_sent:         { type: 'timestamp', default: pgm.func('now()') },
      reset_token_used:               { type: 'boolean', default: false },
      reset_requested_at:             { type: 'timestamp' },
      reset_token:                    { type: 'text' },
      reset_token_expires:            { type: 'timestamp' },
      guardian_email:                 { type: 'varchar(255)' },
      date_of_birth:                  { type: 'date' },
      emergency_contact_email:        { type: 'varchar(255)' },
      emergency_contact_name:         { type: 'varchar(255)' },
      emergency_contact_phone:        { type: 'varchar(20)' },
      emergency_contact_relationship: { type: 'varchar(50)' },
      parent_consent:                 { type: 'boolean', default: false },
      email_verification_token:       { type: 'text' },
      email_verification_expires:     { type: 'timestamptz' }
    });
  
    // seasons table
    pgm.createTable('seasons', {
      id:           { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
      name:         { type: 'text', notNull: true },
      is_active:    { type: 'boolean', default: true },
      created_at:   { type: 'timestamp', default: pgm.func('now()') },
      results_sent: { type: 'boolean', default: false }
    });
  
    // tryouts table
    pgm.createTable('tryouts', {
      id:                    { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
      user_id:               { type: 'uuid', references: 'users(id)',   onDelete: 'CASCADE' },
      season_id:             { type: 'uuid', references: 'seasons(id)', onDelete: 'CASCADE' },
      payment_method:        { type: 'text', notNull: true },
      payment_status:        { type: 'text', notNull: true, default: 'pending' },
      created_at:            { type: 'timestamp', default: pgm.func('now()') },
      tryout_number:         { type: 'integer' },
      attended:              { type: 'boolean', default: false },
      result:                { type: 'text', default: 'pending' },
      email_sent:            { type: 'boolean', default: false },
      age_group:             { type: 'text' },
      stripe_payment_intent: { type: 'text' }
    });
  
    // duplicate user-season unique constraints
    pgm.addConstraint('tryouts', 'unique_user_per_season', {
      unique: ['user_id', 'season_id'],
    });
    pgm.addConstraint('tryouts', 'unique_user_season', {
      unique: ['user_id', 'season_id'],
    });
  
    // unique tryout number per season
    pgm.addConstraint('tryouts', 'unique_tryout_number_per_season', {
      unique: ['season_id', 'tryout_number'],
    });
  
    // check constraints
    pgm.addConstraint('tryouts', 'tryouts_payment_method_check', {
      check: "payment_method IN ('cash','stripe')"
    });
    pgm.addConstraint('tryouts', 'tryouts_payment_status_check', {
      check: "payment_status IN ('pending','paid')"
    });
    pgm.addConstraint('tryouts', 'tryouts_result_check', {
      check: "result IN ('pending','selected','not_selected')"
    });
  };
  
  exports.down = pgm => {
    pgm.dropTable('tryouts');
    pgm.dropTable('seasons');
    pgm.dropTable('users');
  };
  