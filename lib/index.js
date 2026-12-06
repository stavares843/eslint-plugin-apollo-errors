'use strict';

const { name, version } = require('../package.json');

const rules = {
  'no-ignored-mutation-errors': require('./rules/no-ignored-mutation-errors'),
  'no-unread-query-error': require('./rules/no-unread-query-error'),
};

const plugin = {
  meta: { name, version },
  rules,
  configs: {},
};

const recommendedRules = {
  'apollo-errors/no-ignored-mutation-errors': 'error',
  'apollo-errors/no-unread-query-error': 'error',
};

// Flat config (ESLint 9+): put `apolloErrors.configs.recommended` in the config array as is.
// It is one config object, not an array, so do not spread it.
plugin.configs.recommended = {
  name: 'apollo-errors/recommended',
  plugins: { 'apollo-errors': plugin },
  rules: recommendedRules,
};

// eslintrc (ESLint 8): `extends: ['plugin:apollo-errors/legacy-recommended']`
plugin.configs['legacy-recommended'] = {
  plugins: ['apollo-errors'],
  rules: recommendedRules,
};

module.exports = plugin;
