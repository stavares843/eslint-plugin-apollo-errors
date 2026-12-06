'use strict';

const { RuleTester } = require('eslint');
const rule = require('../../lib/rules/no-unread-query-error');
require('../setup');

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
    ecmaVersion: 2022,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run('no-unread-query-error', rule, {
  valid: [
    `const { data, error } = useQuery(GET, { errorPolicy: 'all' });`,
    `const { data, ...rest } = useQuery(GET, { errorPolicy: 'all' }); show(rest);`,
    `const result = useQuery(GET, { errorPolicy: 'all' }); if (result.error) fail();`,
    `const result = useQuery(GET, { errorPolicy: 'all' }); return result;`,
    `const { data } = useQuery(GET, { errorPolicy: 'all', onError: report });`,
    `const { data } = useQuery(GET);`,
    `const { data } = useQuery(GET, { errorPolicy: 'ignore' });`,
    `const { data } = useQuery(GET, { errorPolicy: policy });`,
    `const [load, { data, error }] = useLazyQuery(GET, { errorPolicy: 'all' });`,
    `const { data, error } = Apollo.useQuery(GET, { errorPolicy: 'all' });`,
    `const { data, error } = useGetUserQuery({ errorPolicy: 'all' });`,
    `const [load, { data, error }] = useGetUserLazyQuery({ errorPolicy: 'all' });`,
    // A spread may carry onError, or override errorPolicy.
    `const { data } = useQuery(Q, { errorPolicy: 'all', ...withErrorToast });`,
    `const { data } = useGetUserQuery({ ...withErrorToast, errorPolicy: 'all' });`,
  ],
  invalid: [
    {
      code: `const { data, loading } = useQuery(GET, { errorPolicy: 'all' });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const result = useQuery(GET, { errorPolicy: 'all' }); render(result.data);`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load, { data }] = useLazyQuery(GET, { errorPolicy: 'all' });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load] = useLazyQuery(GET, { errorPolicy: 'all' });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data, loading } = useGetTodosQuery({ skip: !ready, errorPolicy: "all" });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load, { data }] = useGetUserLazyQuery({ errorPolicy: 'all' });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data } = useSuspenseQuery(GET, { errorPolicy: 'all' });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data } = useQuery(GET);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data } = useAppQuery(GET, { errorPolicy: 'all' });`,
      options: [{ hooks: ['useAppQuery'] }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data } = useQuery(Q, { errorPolicy: 'all' as const });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data } = useGetUserQuery({ errorPolicy: 'all' } satisfies QueryOptions);`,
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});
