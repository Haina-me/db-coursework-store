require("dotenv").config({ quiet: true });

const baseConfig = {
  client: "pg",
  connection: {
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_EXTERNAL_PORT || process.env.DB_PORT) || 5433,
    user: process.env.DB_USER || process.env.POSTGRES_USER || "postgres",
    password:
      process.env.DB_PASSWORD || process.env.POSTGRES_PASSWORD || "password",
  },
  migrations: {
    directory: "./migrations",
  },
};

module.exports = {
  development: {
    ...baseConfig,
    connection: {
      ...baseConfig.connection,
      database: process.env.DB_NAME || process.env.POSTGRES_DB || "store_db",
    },
  },
  test: {
    ...baseConfig,
    connection: {
      ...baseConfig.connection,
      database: process.env.TEST_DB_NAME || "store_test",
    },
  },
};
