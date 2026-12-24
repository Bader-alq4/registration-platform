// models/tryout.js

const pool = require('../config/db');

module.exports = {
  // Get all tryouts for a given user (ordered by creation date desc)
  async getTryoutsByUser(user_id) {
    const result = await pool.query(
      `SELECT *
         FROM tryouts
        WHERE user_id = $1
        ORDER BY created_at DESC`,
      [user_id]
    );
    return result.rows;
  },

  // Get the latest tryout (with season name) for dashboard
  async getTryoutByUser(user_id) {
    const result = await pool.query(
      `SELECT 
         t.payment_method,
         t.payment_status,
         t.tryout_number,
         t.attended,
         t.result,
         t.created_at,
         s.name AS season_name
       FROM tryouts t
       JOIN seasons s ON t.season_id = s.id
       WHERE t.user_id = $1
       ORDER BY t.created_at DESC
       LIMIT 1`,
      [user_id]
    );
    return result.rows[0];
  },

  // Get all tryouts for a particular season (with user details and under‐18 flag)
  async getTryoutsBySeason(season_id) {
    const result = await pool.query(
      `SELECT 
         t.id,
         t.tryout_number,
         t.attended,
         t.result,
         t.age_group,
         t.email_sent,
         t.payment_method,
         u.first_name,
         u.last_name,
         u.email,
         u.phone_number,
         u.date_of_birth,
         u.emergency_contact_name,
         u.emergency_contact_phone,
         u.emergency_contact_relationship,
         u.emergency_contact_email,
         u.parent_consent,
         CASE 
           WHEN DATE_PART('year', AGE(CURRENT_DATE, u.date_of_birth)) < 18 THEN true 
           ELSE false 
         END AS is_under_18
       FROM tryouts t
       JOIN users u ON t.user_id = u.id
       WHERE t.season_id = $1
       ORDER BY t.tryout_number ASC`,
      [season_id]
    );
    return result.rows;
  },

  // Update the "attended" flag for a given tryout ID
  async updateAttendance(tryoutId, attended) {
    const result = await pool.query(
      `UPDATE tryouts
          SET attended = $1
        WHERE id = $2
        RETURNING *`,
      [attended, tryoutId]
    );
    return result.rows[0];
  },

  // Update the "result" field for a given tryout ID
  async updateResult(tryout_id, result) {
    const resultQuery = await pool.query(
      `UPDATE tryouts
          SET result = $1
        WHERE id = $2
        RETURNING *`,
      [result, tryout_id]
    );
    return resultQuery.rows[0];
  },

  // Get all tryouts for a season where result is not NULL
  async getTryoutsWithResultsBySeason(season_id) {
    const result = await pool.query(
      `SELECT 
         t.*, 
         u.first_name, 
         u.email
       FROM tryouts t
       JOIN users u ON t.user_id = u.id
       WHERE t.season_id = $1
         AND t.result IS NOT NULL`,
      [season_id]
    );
    return result.rows;
  },

  // Get a single tryout by ID along with its user's name and email
  async getTryoutByIdWithUser(tryout_id) {
    const result = await pool.query(
      `SELECT 
         t.result, 
         u.email, 
         u.first_name
       FROM tryouts t
       JOIN users u ON t.user_id = u.id
       WHERE t.id = $1`,
      [tryout_id]
    );
    return result.rows[0];
  },
};
