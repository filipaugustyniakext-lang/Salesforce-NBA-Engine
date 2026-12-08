const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    modulePathIgnorePatterns: ['<rootDir>/.localdevserver'],
    // Helper components under __tests__/stubs are not test suites.
    testPathIgnorePatterns: [...(jestConfig.testPathIgnorePatterns || []), '/__tests__/stubs/']
};
