'use strict';

const { RuleTester } = require('../setup');
const path = require('node:path');
const rule = require('../../dist/rules/no-unread-query-error');

const apollo4File = path.join(__dirname, '../fixtures/apollo4/src/App.tsx');
const apollo3File = path.join(__dirname, '../fixtures/apollo3-dev/src/App.tsx');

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
    `const { data, error } = useQuery(GET, { errorPolicy: 'all' }); render(error);`,
    `const { data, ...rest } = useQuery(GET, { errorPolicy: 'all' }); show(rest);`,
    `const result = useQuery(GET, { errorPolicy: 'all' }); if (result.error) fail();`,
    `const result = useQuery(GET, { errorPolicy: 'all' }); return result;`,
    `const { data } = useQuery(GET, { errorPolicy: 'all', onError: report });`,
    `const { data } = useQuery(GET);`,
    `const { data } = useQuery(GET, { errorPolicy: 'ignore' });`,
    `const { data } = useQuery(GET, { errorPolicy: policy });`,
    `const [load, { data, error }] = useLazyQuery(GET, { errorPolicy: 'all' }); render(error);`,
    `const { data, error } = Apollo.useQuery(GET, { errorPolicy: 'all' }); if (error) fail();`,
    `const { data, error } = useGetUserQuery({ errorPolicy: 'all' }); render(error);`,
    `const [load, { data, error }] = useGetUserLazyQuery({ errorPolicy: 'all' }); render(error);`,
    // A spread may carry onError, or override errorPolicy.
    `const { data } = useQuery(Q, { errorPolicy: 'all', ...withErrorToast });`,
    `const { data } = useGetUserQuery({ ...withErrorToast, errorPolicy: 'all' });`,
    // Lazy query: every execute call reads its result.
    `const [load] = useLazyQuery(Q, { errorPolicy: 'all' });
     async function go() { const { data, error } = await load(); if (error) show(error); }`,
    `const [load] = useGetUserLazyQuery({ errorPolicy: 'all' });
     const go = () => load().then(({ error }) => error && toast(error.message));`,
    `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
     async function a() { const r = await load(); if (r.error) fail(); }
     function b() { return load(); }`,
    // Lazy state with a default.
    `const [load, { error } = {}] = useLazyQuery(Q, { errorPolicy: 'all' });
     render(error);`,
    // A custom lazy wrapper: the tuple's state reads error.
    {
      code: `const [load, { data, error }] = useAppLazyQuery(Q, { errorPolicy: 'all' }); render(error);`,
      options: [{ hooks: ['useAppLazyQuery'] }],
    },
    // assumeErrorPolicyAll only covers hooks that come from Apollo or codegen.
    { code: `const { data } = useInfiniteQuery({ queryKey: ['x'], queryFn });`, options: [{ assumeErrorPolicyAll: true }] },
    { code: `const { data, isError } = useSearchQuery(term);`, options: [{ assumeErrorPolicyAll: true }] },
    {
      code: `import { useQuery } from '@tanstack/react-query';
             const { data } = useQuery({ queryKey: ['x'], queryFn });`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `import { useGetUserQuery } from './services/api';
             const { data } = useGetUserQuery(id);`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `import useMediaQuery from '@mui/material/useMediaQuery';
             const wide = useMediaQuery('(min-width:600px)');`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `function useQuery() { return {}; }
             const { data } = useQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    // codegenModules replaces the default patterns.
    {
      code: `import { useGetUserQuery } from '../generated/graphql';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true, codegenModules: ['^@app/gql$'] }],
    },
    // A literal errorPolicy still counts, wherever the hook comes from.
    `import { useGetUserQuery } from './services/api';
     const { data, error } = useGetUserQuery({ errorPolicy: 'all' }); render(error);`,
    `const { data, error: queryError } = useQuery(Q, { errorPolicy: 'all' }); log(queryError);`,
    // A destructured error counts once it is read, also through a default or a nested pattern.
    `const { data, error = null } = useQuery(Q, { errorPolicy: 'all' }); log(error);`,
    `const { data, error: { message } = {} } = useQuery(Q, { errorPolicy: 'all' }); log(message);`,
    `const { data, ...rest } = useQuery(Q, { errorPolicy: 'all' }); if (rest.error) fail();`,
    // Client defaults that do not cover watchQuery.
    `const client = new ApolloClient({ defaultOptions: { query: { errorPolicy: 'all' } } });
     const { data } = useQuery(GET);`,
    `const client = new ApolloClient({ defaultOptions: { watchQuery: { errorPolicy: 'all' } } });
     const { data } = useQuery(GET, { errorPolicy: 'none' });`,
    // Apollo Client 3: onError on useQuery / useLazyQuery handles the error.
    {
      code: `const { data } = useQuery(GET, { errorPolicy: 'all', onError: report });`,
      options: [{ apolloClientVersion: 3 }],
    },
    {
      code: `const { data } = useQuery(GET, { errorPolicy: 'all', onError: report });`,
      filename: apollo3File,
    },
    // Apollo Client 4: subscriptions keep onError, and so do wrappers listed in `hooks`.
    {
      code: `const { data } = useSubscription(ON_MSG, { errorPolicy: 'all', onError: report });`,
      options: [{ apolloClientVersion: 4 }],
    },
    {
      code: `const { data } = useAppQuery(GET, { errorPolicy: 'all', onError: report });`,
      options: [{ apolloClientVersion: 4, hooks: ['useAppQuery'] }],
    },
    {
      code: `const { data, error } = useQuery(GET, { errorPolicy: 'all' }); render(error);`,
      options: [{ apolloClientVersion: 4 }],
    },
  ],
  invalid: [
    // Apollo Client 4 removed onError from useQuery and useLazyQuery, so it handles nothing.
    {
      code: `const { data } = useQuery(GET, { errorPolicy: 'all', onError: report });`,
      options: [{ apolloClientVersion: 4 }],
      errors: [{ messageId: 'unreadErrorV4' }],
    },
    {
      code: `const { data } = useGetUserQuery({ ...withToast, errorPolicy: 'all' });`,
      options: [{ apolloClientVersion: 4 }],
      errors: [{ messageId: 'unreadErrorV4' }],
    },
    {
      code: `const [load] = useLazyQuery(GET, { errorPolicy: 'all', onError: report });
             async function go() { await load({ onError: report }); }`,
      options: [{ apolloClientVersion: 4 }],
      errors: [{ messageId: 'unreadErrorV4' }],
    },
    {
      code: `const [load] = useLazyQuery(GET, { errorPolicy: 'all' });
             async function go() { await load(opts); }`,
      options: [{ apolloClientVersion: 4 }],
      errors: [{ messageId: 'unreadErrorV4' }],
    },
    // Detected from the package.json of the linted project.
    {
      code: `const { data } = useQuery(GET, { errorPolicy: 'all', onError: report });`,
      filename: apollo4File,
      errors: [{ messageId: 'unreadErrorV4' }],
    },
    // defaultOptions.watchQuery on an ApolloClient created in the same file.
    {
      code: `const client = new ApolloClient({ cache, defaultOptions: { watchQuery: { errorPolicy: 'all' } } });
             function C() { const { data } = useQuery(GET); return data; }`,
      errors: [{ messageId: 'unreadError' }],
    },
    // Some calls read their result, but `onClick={load}` drops one.
    {
      code: `function C() {
               const [load] = useLazyQuery(Q, { errorPolicy: 'all' });
               async function go() { const { error } = await load(); if (error) show(error); }
               return <button onClick={load} />;
             }`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load] = useLazyQuery(Q, { errorPolicy: 'all' });
             async function go() { await Promise.all([load()]); }`,
      errors: [{ messageId: 'unreadError' }],
    },
    // `error` destructured but never used: the error is still lost.
    {
      code: `const { data, error } = useQuery(Q, { errorPolicy: 'all' }); render(data);`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data, error: queryError } = useGetUserQuery({ errorPolicy: 'all' });`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load, { data, error }] = useLazyQuery(Q, { errorPolicy: 'all' });
             async function go() { const { data } = await load(); }`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { data, ...rest } = useQuery(Q, { errorPolicy: 'all' }); log(rest.data);`,
      errors: [{ messageId: 'unreadError' }],
    },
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
    // Lazy query: one execute call ignores its result.
    {
      code: `const [load] = useLazyQuery(Q, { errorPolicy: 'all' });
             async function a() { const { error } = await load(); check(error); }
             async function b() { await load(); }`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
             const C = () => <button onClick={() => load()}>{data?.name}</button>;`,
      errors: [{ messageId: 'unreadError' }],
    },
    // Passed on only: the handler drops the result, and the state never reads error.
    {
      code: `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
             const C = () => <button onClick={load}>{data?.name}</button>;`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load, { data } = {}] = useLazyQuery(Q, { errorPolicy: 'all' });
             async function go() { const { data: d } = await load(); use(d); }`,
      errors: [{ messageId: 'unreadError' }],
    },
    // A custom hook ending in LazyQuery is treated as lazy.
    {
      code: `const [load, { data }] = useAppLazyQuery(Q, { errorPolicy: 'all' });`,
      options: [{ hooks: ['useAppLazyQuery'] }],
      errors: [{ messageId: 'unreadError' }],
    },
    // assumeErrorPolicyAll with hooks that show they are Apollo.
    {
      code: `import { useQuery } from '@apollo/client';
             const { data } = useQuery(GET);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useSuspenseQuery } from '@apollo/client/react';
             const { data } = useSuspenseQuery(GET);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import * as Apollo from '@apollo/client';
             const { data } = Apollo.useQuery(GET);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useGetUserQuery } from '../__generated__/types';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useGetUserQuery } from '@/generated/hooks';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useGetUserQuery } from 'generated';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useGetUserQuery } from '@app/gql';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true, codegenModules: ['^@app/gql$'] }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useAppQuery } from './anywhere';
             const { data } = useAppQuery(GET);`,
      options: [{ assumeErrorPolicyAll: true, hooks: ['useAppQuery'] }],
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});

// TypeScript `import X = require(...)` has no `source`; it used to crash the rule.
ruleTester.run('no-unread-query-error: TypeScript import-equals', rule, {
  valid: [
    // `import G = Gen.Hooks` is a namespace alias, not a module: a local binding.
    { code: `import G = Gen.Hooks; const { data } = G.useGetUserQuery();`, options: [{ assumeErrorPolicyAll: true }] },
  ],
  invalid: [
    {
      code: `import Apollo = require('@apollo/client'); const { data } = Apollo.useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});

// The default codegenModules match whole `generated` / `__generated__` path
// segments only, not any module whose name contains the word.
ruleTester.run('no-unread-query-error: default codegenModules', rule, {
  valid: [
    {
      code: `import { useInfiniteQuery as useGetUserQuery } from 'my-graphql-utils';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `import { useGetUserQuery } from '@/graphql/hooks';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `import { useGetUserQuery } from 'pregenerated-hooks';
             const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    // TanStack codegen writing to generated/: set codegenModules to tell them apart.
    {
      code: `import { useGetUserQuery } from './generated/graphql';
             const { data } = useGetUserQuery(client, { id });`,
      options: [{ assumeErrorPolicyAll: true, codegenModules: ['(^|/)__generated__(/|$)'] }],
    },
  ],
  invalid: [
    // Non-Apollo codegen inside a generated/ folder still matches the default.
    {
      code: `import { useGetUserQuery } from './generated/graphql';
             const { data } = useGetUserQuery(client, { id });`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});

// Where Apollo's own hook names may come from under assumeErrorPolicyAll.
ruleTester.run('no-unread-query-error: Apollo modules', rule, {
  valid: [
    // A local re-export is not trusted until apolloModules lists it.
    {
      code: `import { useQuery } from '@/lib/apollo'; const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    // codegenModules covers generated names, not Apollo's own.
    {
      code: `import { useQuery } from '@/lib/apollo'; const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true, codegenModules: ['lib/apollo'] }],
    },
    // apolloModules covers Apollo's own names, not generated ones.
    {
      code: `import { useGetUserQuery } from '@/lib/apollo'; const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true, apolloModules: ['^@/lib/apollo$'] }],
    },
    // A barrel of generated hooks is silent unless configured.
    {
      code: `import { useGetUserQuery } from '@/hooks'; const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `const { useQuery } = require('@tanstack/react-query'); const { data } = useQuery({ queryKey: ['x'], queryFn });`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    // Nested destructuring of a require is not a direct export.
    {
      code: `const { hooks: { useQuery } } = require('@apollo/client'); const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
    },
  ],
  invalid: [
    {
      code: `import { useQuery } from '@apollo/react-hooks'; const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useQuery } from 'react-apollo'; const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useQuery } from '@apollo/client/react/hooks'; const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const { useQuery } = require('@apollo/client'); const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const Apollo = require('@apollo/client'); const { data } = Apollo.useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useQuery } from '@/lib/apollo'; const { data } = useQuery(S);`,
      options: [{ assumeErrorPolicyAll: true, apolloModules: ['^@/lib/apollo$'] }],
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `import { useGetUserQuery } from '@/hooks'; const { data } = useGetUserQuery();`,
      options: [{ assumeErrorPolicyAll: true, codegenModules: ['^@/hooks$'] }],
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});

// An alias reassigned after its initialiser may call something else.
ruleTester.run('no-unread-query-error: reassigned alias', rule, {
  valid: [
    `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
     let run = load; run = other;
     async function g() { await run(); }`,
  ],
  invalid: [
    {
      code: `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
             let run = load;
             async function g() { await run(); }`,
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});

// A lazy execute function that is never called here, only handed on.
ruleTester.run('no-unread-query-error: lazy execute handed on', rule, {
  valid: [
    `function useThing() { const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' }); return { load, data }; }`,
    `function C() { const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' }); return <Child load={load} data={data} />; }`,
    `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' }); register(load);`,
    // One escape the receiver may read is enough.
    `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
     const C = () => <button onClick={load}>{data?.name}</button>;
     export const api = { load };`,
  ],
  invalid: [
    {
      code: `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
             el.addEventListener('click', load);
             setTimeout(load, 100);`,
      errors: [{ messageId: 'unreadError' }],
    },
    {
      code: `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' });
             const run = load;
             const C = () => <button onClick={run}>{data?.name}</button>;`,
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});

ruleTester.run('no-unread-query-error: on* handlers', rule, {
  valid: [
    `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' }); const C = () => <Search onSubmit={load} />;`,
    `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' }); const C = () => <Search onSubmit={() => load()} />;`,
  ],
  invalid: [
    {
      code: `const [load, { data }] = useLazyQuery(Q, { errorPolicy: 'all' }); const C = () => <button onClick={function () { return load(); }} />;`,
      errors: [{ messageId: 'unreadError' }],
    },
  ],
});
