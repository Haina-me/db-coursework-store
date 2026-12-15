const fs = require('fs');
const path = require('path');

module.exports = async () => {
    const { db, assertTestDatabase } = require('../helpers/db');
    try {
        await assertTestDatabase();

        const migrationFiles = [
            '../../migrations/001_initial_schema.sql',
            '../../migrations/003_add_indexes.sql',
        ];

        for (const file of migrationFiles) {
            const sql = fs.readFileSync(path.join(__dirname, file), 'utf8');
            await db.raw(sql);
        }
    } finally {
        await db.destroy();
    }
};
