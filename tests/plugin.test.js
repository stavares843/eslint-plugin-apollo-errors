'use strict';

// Plugin-level checks that RuleTester cannot express: configuration errors.
const { test } = require('node:test');
const assert = require('node:assert');
const { Linter } = require('eslint');
const plugin = require('../lib');

const eslintMajor = Number(require('eslint/package.json').version.split('.')[0]);

function lintWith(rule, options) {
  const linter = eslintMajor >= 9 ? new Linter() : new Linter({ configType: 'flat' });
  return linter.verify('const x = 1;', [
    { plugins: { 'apollo-errors': plugin }, rules: { [`apollo-errors/${rule}`]: ['error', options] } },
  ]);
}

for (const rule of Object.keys(plugin.rules)) {
  for (const option of ['codegenModules', 'apolloModules']) {
    test(`${rule}: an invalid ${option} entry is a clear config error`, () => {
      assert.throws(
        () => lintWith(rule, { assumeErrorPolicyAll: true, [option]: ['^ok$', '@/generated/(index'] }),
        (error) => error.message.includes(`invalid regular expression in ${option}: "@/generated/(index"`),
      );
    });
  }

  test(`${rule}: valid patterns do not throw`, () => {
    assert.deepStrictEqual(lintWith(rule, { codegenModules: ['^@app/gql$'], apolloModules: ['^@/lib/apollo$'] }), []);
  });
}
