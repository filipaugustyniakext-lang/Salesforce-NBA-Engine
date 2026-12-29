const { jestConfig } = require('@salesforce/sfdx-lwc-jest/config');

module.exports = {
    ...jestConfig,
    // The LWC Jest transformer does not instrument code for the default Babel provider.
    coverageProvider: 'v8',
    modulePathIgnorePatterns: ['<rootDir>/.localdevserver'],
    // Helper components under __tests__/stubs are not test suites.
    testPathIgnorePatterns: [...(jestConfig.testPathIgnorePatterns || []), '/__tests__/stubs/']
};
