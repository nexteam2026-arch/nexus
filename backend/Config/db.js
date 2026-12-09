import mariadb from 'mariadb'
import dotenv from 'dotenv'

dotenv.config()

console.log('[NEXUS DB] TLS enabled: true')

export const pool = mariadb.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 4000,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'nexus_db',

  ssl: {
    rejectUnauthorized: true
  },

  connectionLimit: 5,
  connectTimeout: 15000,
})
export async function initDatabase() {

  let conn

  try {

    conn = await pool.getConnection()

    // ==============================
    // TELEMETRY TABLE
    // ==============================

    await conn.query(`
      CREATE TABLE IF NOT EXISTS telemetry_logs (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        mode VARCHAR(32) DEFAULT 'house',
        battery DECIMAL(5,2),
        gas INT,
        flame BOOLEAN DEFAULT FALSE,
        distance DECIMAL(6,2),
        robot_state VARCHAR(32),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `)

    // ==============================
    // EMPLOYEES TABLE
    // ==============================

    await conn.query(`
      CREATE TABLE IF NOT EXISTS employees (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        employee_id VARCHAR(20) NOT NULL UNIQUE,
        name VARCHAR(120) NOT NULL,
        uid VARCHAR(64) NULL UNIQUE,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        removed_at TIMESTAMP NULL DEFAULT NULL
      )
    `)

    // ==============================
    // ALLOW RFID CARD UNASSIGNMENT
    // ==============================

    const uidColumns = await conn.query(`
      SELECT IS_NULLABLE
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'employees'
        AND COLUMN_NAME = 'uid'
    `)

    if (
      uidColumns.length > 0 &&
      uidColumns[0].IS_NULLABLE === 'NO'
    ) {

      await conn.query(`
        ALTER TABLE employees
        MODIFY COLUMN uid VARCHAR(64) NULL
      `)

      console.log('RFID unassignment enabled')

    }

    // ==============================
    // ADD REMOVAL TIMESTAMP
    // ==============================

    const removedColumns = await conn.query(`
      SELECT COLUMN_NAME
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'employees'
        AND COLUMN_NAME = 'removed_at'
    `)

    if (removedColumns.length === 0) {

      await conn.query(`
        ALTER TABLE employees
        ADD COLUMN removed_at
        TIMESTAMP NULL DEFAULT NULL
      `)

      console.log('Removal timestamp added')

    }

    // ==============================
    // MIGRATE EXISTING EMPLOYEE IDS
    // ==============================

    const conflicts = await conn.query(`
      SELECT old.employee_id
      FROM employees old
      JOIN employees existing
        ON existing.employee_id =
          CONCAT('EMP-', old.employee_id)
      WHERE old.employee_id REGEXP '^[0-9]{5}$'
    `)

    if (conflicts.length > 0) {

      throw new Error(
        'Employee ID migration conflict. ' +
        'Resolve duplicate employee IDs before continuing.'
      )

    }

    const migration = await conn.query(`
      UPDATE employees
      SET employee_id = CONCAT('EMP-', employee_id)
      WHERE employee_id REGEXP '^[0-9]{5}$'
    `)

    if (migration.affectedRows > 0) {

      console.log(
        'Employee IDs migrated:',
        migration.affectedRows
      )

    }

    // ==============================
    // ATTENDANCE TABLE
    // ==============================

    await conn.query(`
      CREATE TABLE IF NOT EXISTS attendance_logs (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        uid VARCHAR(64) NOT NULL,
        name VARCHAR(120),
        event_type ENUM('Entry', 'Exit') NOT NULL,
        recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `)

    // ==============================
    // EMPLOYEE REFERENCE COLUMN
    // ==============================

    const columns = await conn.query(`
      SELECT COLUMN_NAME
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'attendance_logs'
        AND COLUMN_NAME = 'employee_ref'
    `)

    if (columns.length === 0) {

      await conn.query(`
        ALTER TABLE attendance_logs
        ADD COLUMN employee_ref BIGINT NULL
      `)

    }

    // ==============================
    // FOREIGN KEY
    // ==============================

    const constraints = await conn.query(`
      SELECT CONSTRAINT_NAME
      FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'attendance_logs'
        AND CONSTRAINT_NAME = 'fk_attendance_employee'
        AND CONSTRAINT_TYPE = 'FOREIGN KEY'
    `)

    if (constraints.length === 0) {

      await conn.query(`
        ALTER TABLE attendance_logs
        ADD CONSTRAINT fk_attendance_employee
        FOREIGN KEY (employee_ref)
        REFERENCES employees(id)
        ON DELETE RESTRICT
      `)

    }

    // ==============================
    // HAZARD ALERTS TABLE
    // ==============================

    await conn.query(`
      CREATE TABLE IF NOT EXISTS hazard_alerts (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        level VARCHAR(24) DEFAULT 'critical',
        message VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `)

      // ==============================
// HAZARD CLEAR STATUS TABLE
// ==============================

await conn.query(`
  CREATE TABLE IF NOT EXISTS hazard_clear_status (
    user_id VARCHAR(64) NOT NULL PRIMARY KEY,
    cleared_at DATETIME(3) NOT NULL
      DEFAULT CURRENT_TIMESTAMP(3)
  )
`)

    // ==============================
    // DATABASE STATUS
    // ==============================

    console.log('================================')
    console.log('NEXUS DATABASE INITIALIZED')
    console.log('================================')
    console.log('Telemetry table: Ready')
    console.log('Employees table: Ready')
    console.log('Attendance table: Ready')
    console.log('Employee reference: Ready')
    console.log('Foreign key: Ready')
    console.log('Hazard alerts table: Ready')
    console.log('RFID unassignment: Enabled')
    console.log('Employee ID format: EMP-00001')
    console.log('Removal timestamp: Ready')
    console.log('Hazard clear status table: Ready')
    console.log('================================')

  } finally {

    if (conn) conn.release()

  }

}