// Plugin-level checks that RuleTester cannot express: configuration errors.
import { test } from 'node:test';
import assert = require('node:assert');
import { Linter } from 'eslint';
import plugin = require('../dist');

const eslintMajor = Number(require('eslint/package.json').version.split('.')[0]);

function lintWith(rule: string, options: Record<string, unknown>): Linter.LintMessage[] {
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
        (error: Error) => error.message.includes(`invalid regular expression in ${option}: "@/generated/(index"`),
      );
    });
  }

  test(`${rule}: valid patterns do not throw`, () => {
    assert.deepStrictEqual(lintWith(rule, { codegenModules: ['^@app/gql$'], apolloModules: ['^@/lib/apollo$'] }), []);
  });
}

// The eslintrc config (ESLint 8's default, and ESLint 9's legacy mode):
// `extends: ['plugin:apollo-errors/legacy-recommended']` must load and run both rules.
test('legacy-recommended works through eslintrc', async () => {
  const { loadESLint } = require('eslint');
  const LegacyESLint = await loadESLint({ useFlatConfig: false });
  const eslint = new LegacyESLint({
    cwd: __dirname,
    useEslintrc: false,
    plugins: { 'apollo-errors': plugin },
    overrideConfig: {
      extends: ['plugin:apollo-errors/legacy-recommended'],
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    },
  });
  const code = `
    const [save] = useMutation(SAVE, { errorPolicy: 'all' });
    async function go() { await save(); }
    const { data } = useQuery(GET, { errorPolicy: 'all' });
  `;
  const [result] = await eslint.lintText(code, { filePath: 'example.js' });
  assert.deepStrictEqual(
    result.messages.map((m: Linter.LintMessage) => m.ruleId).sort(),
    ['apollo-errors/no-ignored-mutation-errors', 'apollo-errors/no-unread-query-error'],
  );
});
