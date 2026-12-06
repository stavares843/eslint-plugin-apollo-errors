import type { ESLint, Linter, Rule } from 'eslint';
import noIgnoredMutationErrors = require('./rules/no-ignored-mutation-errors');
import noUnreadQueryError = require('./rules/no-unread-query-error');

// Read at run time so the version always matches the published package.
const { name, version } = require('../package.json') as { name: string; version: string };

const rules: Record<string, Rule.RuleModule> = {
  'no-ignored-mutation-errors': noIgnoredMutationErrors,
  'no-unread-query-error': noUnreadQueryError,
};

const recommendedRules: Linter.RulesRecord = {
  'apollo-errors/no-ignored-mutation-errors': 'error',
  'apollo-errors/no-unread-query-error': 'error',
};

interface ApolloErrorsPlugin extends ESLint.Plugin {
  meta: { name: string; version: string };
  rules: Record<string, Rule.RuleModule>;
  configs: {
    recommended: Linter.Config;
    'legacy-recommended': Linter.LegacyConfig;
  };
}

const plugin = {
  meta: { name, version },
  rules,
  configs: {},
} as ApolloErrorsPlugin;

// Flat config (ESLint 9+): one config object, not an array, so do not spread it.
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

export = plugin;
