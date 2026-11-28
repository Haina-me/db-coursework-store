const db = require('./db/knex');

async function main() {
    try {
        await db.raw('SELECT 1');
        console.log('Successfully connected to PostgreSQL!');
    } catch (err) {
        console.error('Database connection failed:', err);
        process.exit(1);
    } finally {
        await db.destroy();
    }
}

main();