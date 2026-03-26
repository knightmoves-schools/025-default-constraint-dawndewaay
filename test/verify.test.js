const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();

function runScript(db, script) {
  const sql = fs.readFileSync(script, 'utf8');
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => { 
      if (err) reject(err);
      else resolve();
    });
  });
}

function tableExistsInDatabase(db, tableName) {
  return new Promise((resolve, reject) => {
    db.get(`SELECT name FROM sqlite_master WHERE type='table' AND name=?`, [tableName], (err, row) => {
      if (err) reject(err);
      else resolve(!!row);
    });
  });
}

function getColumns(db, tableName) {
  return new Promise((resolve, reject) => {
    db.all(`PRAGMA table_info(${tableName});`, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function checkUniqueConstraint(db, tableName, columnName) {
  return new Promise((resolve, reject) => {
    db.all(`PRAGMA index_list(${tableName});`, (err, indexes) => {
      if (err) reject(err);
      else {
        const uniqueIndexesPromises = indexes.filter(index => index.unique)
          .map(index => new Promise((resolveIndex, rejectIndex) => {
            db.all(`PRAGMA index_info(${index.name});`, (err, columns) => {
              if (err) rejectIndex(err);
              else resolveIndex(columns.some(col => col.name === columnName));
            });
          }));
        Promise.all(uniqueIndexesPromises).then(results => {
          resolve(results.includes(true));
        }).catch(reject);
      }
    });
  });
}

describe('the SQL in the `exercise.sql` file', () => {
  let db;
  let cleanup;
  let scriptPath;

  beforeAll(async () => {
    const dbPath = path.resolve(__dirname, '..', 'lesson25.db');
    scriptPath = path.resolve(__dirname, '..', 'exercise.sql');
    cleanup = path.resolve(__dirname, './cleanup.sql');
    db = new sqlite3.Database(dbPath);
    await runScript(db, cleanup);
  });

  afterAll(async () => {
    await runScript(db,cleanup)
    db.close();
  });

  test('Should have a table named Customers with specified columns, a unique EMAIL, NOT NULL constraints on FIRST_NAME, LAST_NAME, EMAIL, ADDRESS, and CITY, and a DEFAULT value for REGISTRATION_DATE', async () => {
    await runScript(db, scriptPath);
    const tableName = "Customers";
    const tableExists = await tableExistsInDatabase(db, tableName);
    expect(tableExists).toBe(true);

    const columnInfo = await getColumns(db, tableName);

    expect(columnInfo.find(col => col.name === 'REGISTRATION_DATE').type).toBe('TEXT');

    const expectedColumnNames = ['ID', 'FIRST_NAME', 'LAST_NAME', 'EMAIL', 'PHONE', 'ADDRESS', 'CITY', 'REGISTRATION_DATE'];
    const existingColumnNames = columnInfo.map(row => row.name);
    expect(expectedColumnNames.sort()).toEqual(existingColumnNames.sort());

    const hasUniqueEmail = await checkUniqueConstraint(db, tableName, 'EMAIL');
    expect(hasUniqueEmail).toBe(true);

    const notNullColumns = columnInfo.filter(col => col.notnull === 1).map(col => col.name);
    const expectedNotNullColumns = ['FIRST_NAME', 'LAST_NAME', 'EMAIL', 'ADDRESS', 'CITY'];
    expectedNotNullColumns.forEach(column => {
      expect(notNullColumns).toContain(column);
    });

    const testEmail = `test${Date.now()}@example.com`; 
    await new Promise((resolve, reject) => {
      db.run(`INSERT INTO Customers (FIRST_NAME, LAST_NAME, EMAIL, ADDRESS, CITY) VALUES (?, ?, ?, ?, ?)`, ['Test', 'User', testEmail, '123 Test St', 'Testville'], (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    
    const defaultDateCheck = await new Promise((resolve, reject) => {
      db.get(`SELECT REGISTRATION_DATE FROM Customers WHERE EMAIL = ?`, [testEmail], (err, row) => {
        if (err) reject(err);
        else resolve(row.REGISTRATION_DATE);
      });
    });
    expect(defaultDateCheck).toBe('1995-03-05');
  });
});
