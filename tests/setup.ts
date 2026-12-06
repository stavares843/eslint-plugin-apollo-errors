// Run ESLint's RuleTester under node:test, on ESLint 9 and on ESLint 8.
// ESLint 8's default RuleTester takes eslintrc-style config; its flat
// config tester (same API as ESLint 9's RuleTester) lives under
// eslint/use-at-your-own-risk.
import test = require('node:test');
import type { RuleTester as ESLintRuleTester } from 'eslint';

type Fn = () => void;
type Tester = typeof ESLintRuleTester & { describe: unknown; it: unknown; itOnly: unknown };

const eslintMajor = Number(require('eslint/package.json').version.split('.')[0]);
const RuleTester: Tester =
  eslintMajor >= 9 ? require('eslint').RuleTester : require('eslint/use-at-your-own-risk').FlatRuleTester;

RuleTester.describe = (text: string, fn: Fn) => test.describe(text, fn);
RuleTester.it = (text: string, fn: Fn) => test.it(text, fn);
RuleTester.itOnly = (text: string, fn: Fn) => test.it(text, { only: true }, fn);

export { RuleTester };
