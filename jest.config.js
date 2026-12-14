module.exports = {
    testEnvironment: 'node',
    testMatch: ['**/test/**/*.test.js'],
    globalSetup: '<rootDir>/test/setup/globalSetup.js',
    maxWorkers: 1,
    testTimeout: 15000,
};
