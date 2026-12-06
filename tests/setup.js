'use strict';

// Run ESLint's RuleTester under node:test, on ESLint 9 and on ESLint 8.
// ESLint 8's default RuleTester takes eslintrc-style config; its flat
// config tester (same API as ESLint 9's RuleTester) lives under
// eslint/use-at-your-own-risk.
const test = require('node:test');
const eslintMajor = Number(require('eslint/package.json').version.split('.')[0]);
const RuleTester =
  eslintMajor >= 9 ? require('eslint').RuleTester : require('eslint/use-at-your-own-risk').FlatRuleTester;

RuleTester.describe = (text, fn) => test.describe(text, fn);
RuleTester.it = (text, fn) => test.it(text, fn);
RuleTester.itOnly = (text, fn) => test.it(text, { only: true }, fn);

module.exports = { RuleTester };
