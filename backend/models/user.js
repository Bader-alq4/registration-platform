// user.js — Database helper functions for users

const pool = require('../config/db');
const bcrypt = require('bcryptjs');

class User {
  static async createUser(
    first_name,
    last_name,
    email,
    phone_number,
    password,
    date_of_birth,
    emergency_contact_name,
    emergency_contact_phone,
    emergency_contact_relationship,
    emergency_contact_email,
    parent_consent
  ) {
    const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10);
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    
    const result = await pool.query(
      `INSERT INTO users (
        first_name, last_name, email, phone_number, password,
        date_of_birth, emergency_contact_name, emergency_contact_phone,
        emergency_contact_relationship, emergency_contact_email,
        is_verified, is_admin, parent_consent
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false, false, $11)
      RETURNING id, email, token_version`,
      [
        first_name,
        last_name,
        email.toLowerCase(),
        phone_number,
        hashedPassword,
        date_of_birth,
        emergency_contact_name,
        emergency_contact_phone,
        emergency_contact_relationship,
        emergency_contact_email,
        parent_consent,
      ]
    );

    return result.rows[0];
  }

  static async findUserByEmail(email) {
    const result = await pool.query(
      `SELECT 
        id, first_name, last_name, email, password, is_verified, is_admin,
        email_verification_token, email_verification_expires, token_version
      FROM users 
      WHERE email = $1`,
      [email.toLowerCase()]
    );
    return result.rows[0];
  }

  static async findUserById(id) {
    const result = await pool.query(
      `SELECT 
        id, first_name, last_name, email, is_verified, is_admin, token_version
      FROM users 
      WHERE id = $1`,
      [id]
    );
    return result.rows[0];
  }

  static async verifyUser(id) {
    const result = await pool.query(
      'UPDATE users SET is_verified = true WHERE id = $1 RETURNING *',
      [id]
    );
    return result.rows[0];
  }

  static async updateLastVerificationSent(id) {
    const result = await pool.query(
      'UPDATE users SET last_verification_sent = NOW() WHERE id = $1 RETURNING *',
      [id]
    );
    return result.rows[0];
  }

  static async updateEmergencyContact(
    id,
    emergency_contact_name,
    emergency_contact_phone,
    emergency_contact_relationship,
    emergency_contact_email
  ) {
    const result = await pool.query(
      `UPDATE users 
      SET 
        emergency_contact_name = $2,
        emergency_contact_phone = $3,
        emergency_contact_relationship = $4,
        emergency_contact_email = $5
      WHERE id = $1
      RETURNING *`,
      [id, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, emergency_contact_email]
    );
    return result.rows[0];
  }

  static async updatePassword(id, newPassword) {
    const SALT_ROUNDS = parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10);
    const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
    const result = await pool.query(
      'UPDATE users SET password = $1 WHERE id = $2 RETURNING *',
      [hashedPassword, id]
    );
    return result.rows[0];
  }
  

  static async hasUsedResetToken(userId) {
    const res = await pool.query(
      'SELECT reset_token_used FROM users WHERE id = $1',
      [userId]
    );
  return res.rows[0]?.reset_token_used;
  }

  static async markResetTokenUsed(userId) {
    await pool.query(
      'UPDATE users SET reset_token_used = true WHERE id = $1',
      [userId]
    );
}

  static async verifyEmailToken(hashedToken) {
    const res = await pool.query(
      `UPDATE users
       SET is_verified = true,
           email_verification_token = NULL,
           email_verification_expires = NULL
       WHERE email_verification_token = $1
       RETURNING *`,
      [hashedToken]
    );
    return res.rows[0];
  }

  static async setVerificationToken(userId, hashedToken) {
    const result = await pool.query(
      `UPDATE users 
       SET email_verification_token = $1,
           email_verification_expires = NOW() + INTERVAL '24 hours'
       WHERE id = $2 
       RETURNING *`,
      [hashedToken, userId]
    );
    return result.rows[0];
  }

  static async findOneByHashedToken(hashedToken) {
    const result = await pool.query(
      `SELECT * FROM users 
       WHERE email_verification_token = $1 
       AND email_verification_expires > NOW()`,
      [hashedToken]
    );
    return result.rows[0];
  }
}

module.exports = User;
