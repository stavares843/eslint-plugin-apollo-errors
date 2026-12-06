'use strict';

const { RuleTester } = require('../setup');
const rule = require('../../dist/rules/no-ignored-mutation-errors');

const ruleTester = new RuleTester({
  languageOptions: {
    parser: require('@typescript-eslint/parser'),
    ecmaVersion: 2022,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run('no-ignored-mutation-errors', rule, {
  valid: [
    // Default policy ('none'): errors throw, a try/catch or rejection handles them.
    `const [save] = useMutation(SAVE);
     async function go() { await save(); }`,

    // errorPolicy 'all' and `errors` read from the result.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() {
       const { errors } = await save();
       if (errors?.length) throw new Error(errors[0].message);
     }`,

    // Apollo 4 shape: `error` instead of `errors`.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const { data, error } = await save(); if (error) show(error); }`,

    // Result kept whole and `.errors` read later.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const result = await save(); if (result.errors) fail(); }`,

    // Result passed on: whoever receives it decides.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const result = await save(); return result; }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     function go() { return save(); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { handle(await save()); }`,

    // Rest element keeps errors.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const { data, ...rest } = await save(); log(rest); }`,

    // onError on the hook sees every error.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all', onError: (e) => toast(e.message) });
     async function go() { await save(); }`,

    // onError at the call site.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { await save({ onError: report }); }`,

    // The hook's own error state is read and rendered.
    `function C() {
       const [save, { error }] = useMutation(SAVE, { errorPolicy: 'all' });
       return <button onClick={() => save()}>{error?.message}</button>;
     }`,
    `function C() {
       const [save, state] = useMutation(SAVE, { errorPolicy: 'all' });
       return <button onClick={() => save()}>{state.error?.message}</button>;
     }`,

    // .then that reads errors.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     function go() { save().then(({ errors }) => errors && fail()); }`,

    // errorPolicy 'ignore' drops errors on purpose.
    `const [track] = useMutation(TRACK, { errorPolicy: 'ignore' });
     function go() { track(); }`,

    // A call-site errorPolicy of 'none' overrides the hook's 'all'.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { await save({ errorPolicy: 'none' }); }`,

    // Policy we cannot read statically: stay quiet.
    `const [save] = useMutation(SAVE, { errorPolicy: policy });
     async function go() { await save(); }`,

    // client.mutate with errors read.
    `async function go() {
       const { errors } = await client.mutate({ mutation: SAVE, errorPolicy: 'all' });
       if (errors) fail();
     }`,

    // Something that is not Apollo: no mutation/query key.
    `async function go() { await store.mutate({ errorPolicy: 'all' }); }`,

    // Codegen hook, errors read.
    `const [save] = useSaveUserMutation({ errorPolicy: 'all' });
     async function go() { const { errors } = await save(); check(errors); }`,
    // Codegen hooks off: not recognised.
    {
      code: `const [save] = useSaveUserMutation({ errorPolicy: 'all' });
             async function go() { await save(); }`,
      options: [{ codegenHooks: false }],
    },
    // A hook that is not a mutation.
    `const [value] = useMutationObserver({ errorPolicy: 'all' }); value();`,
    // No errorPolicy and no assumeErrorPolicyAll.
    `const [save] = useMutation(SAVE);
     function go() { save(); }`,

    // A spread in the hook options may carry onError (or override errorPolicy).
    `const withToast = { onError: toast };
     const [save] = useMutation(SAVE, { errorPolicy: 'all', ...withToast });
     async function go() { await save(); }`,
    `const [save] = useMutation(SAVE, { [key]: 'all', errorPolicy: 'all', ...rest });
     async function go() { await save(); }`,
    {
      code: `const [save] = useMutation(SAVE, { ...base });
             async function go() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    // Call-site options the rule cannot read in full: a variable or a spread.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go(callOpts) { await save({ variables: v, ...callOpts }); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     const callOpts = { onError: toast };
     async function go() { await save(callOpts); }`,
    // A spread after errorPolicy may override it.
    `async function go() { await client.mutate({ mutation: SAVE, errorPolicy: 'all', ...opts }); }`,

    // A computed string key reads errors too.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const { ['errors']: errs } = await save(); if (errs) fail(); }`,
    // Hook state with a default value.
    `const [save, { error } = {}] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { await save(); }
     render(error);`,

    // .catch / .finally pass the result through to code that reads it.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const { errors } = await save().catch(toastError); check(errors); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     function go() { save().finally(done).then(({ errors }) => check(errors)); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     function go() { return save().catch(toastError); }`,
    // A logical expression used as a condition: someone reads the value.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { if (cond && (await save()).errors) fail(); }`,

    // A concise arrow whose return value someone may read.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     const doSave = () => save();
     async function go() { const { errors } = await doSave(); check(errors); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     function useSaver() { return () => save(); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     const C = () => <Form onSubmit={handle(() => save())} />;`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     const C = () => <Form submit={() => save()} />;`,

    // assumeErrorPolicyAll does not cover mutation hooks from other libraries.
    {
      code: `import { useMutation } from '@tanstack/react-query';
             const [save] = useMutation({ mutationFn });
             async function go() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `import { useUpdatePostMutation } from './services/api';
             const [save] = useUpdatePostMutation();
             async function go() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
    },
    {
      code: `const [save] = useUpdatePostMutation();
             async function go() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
    },

    // Result read later: in a callback, or through an outer variable.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const r = await save(); setTimeout(() => { if (r?.errors?.length) fail(); }); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     let outer; async function go() { outer = await save(); } function later() { return outer?.errors; }`,
    // The mutate function handed on.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     run(save);`,
    // errors renamed with a default.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const { errors: e = [] } = await save(); if (e.length) fail(); }`,
    // The whole tuple returned from a custom hook.
    `function useSave() { return useMutation(SAVE, { errorPolicy: 'all' }); }`,
    // Handler references: fine when the hook reads its error, has onError, or the policy throws.
    `const [save, { error }] = useMutation(SAVE, { errorPolicy: 'all' });
     const el = <button onClick={save}>{error?.message}</button>;`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all', onError: toast });
     const el = <button onClick={save} />;`,
    `const [save] = useMutation(SAVE);
     const el = <button onClick={save} />;`,
    // Passed to something that may read the result.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     const el = <Form submit={save} />;`,
    // A component's on* prop may await the promise and read errors.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     const el = <ConfirmButton onConfirm={save} />;`,

    // Promise combinators whose results are read.
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const [{ errors }] = await Promise.all([save()]); if (errors) fail(); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const [r] = await Promise.all([save()]); if (r.errors) fail(); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const results = await Promise.allSettled([save(), other()]); check(results); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const [a] = await Promise.allSettled([save()]); log(a.status); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     function go() { return Promise.all([save()]); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const { errors } = await Promise.race([save(), timeout()]); if (errors) fail(); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const [...all] = await Promise.all([save()]); check(all); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const [a] = await Promise.all([...pending, save()]); check(a); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { await Promise.all(list.map(() => save())); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { const { 0: first } = await Promise.all([save()]); check(first); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     async function go() { await Other.all([save()]); }`,
    `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
     const go = () => Promise.all([save()]);`,
    // Client defaults that do not resolve errors, or only for other operations.
    `const client = new ApolloClient({ cache, defaultOptions: { watchQuery: { errorPolicy: 'all' } } });
     const [save] = useMutation(SAVE);
     async function go() { await save(); await client.mutate({ mutation: SAVE }); }`,
    `const client = new ApolloClient({ cache, defaultOptions: { mutate: { errorPolicy: 'none' } } });
     async function go() { await client.mutate({ mutation: SAVE }); }`,
    `const client = new ApolloClient(config);
     async function go() { await client.mutate({ mutation: SAVE }); }`,
    `const client = new ApolloClient({ defaultOptions });
     async function go() { await client.mutate({ mutation: SAVE }); }`,
    // A literal errorPolicy at the call site wins over the client default.
    `const client = new ApolloClient({ defaultOptions: { mutate: { errorPolicy: 'all' } } });
     async function go() { await client.mutate({ mutation: SAVE, errorPolicy: 'none' }); }`,
    // useMutation keeps onError in Apollo Client 4.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all', onError: toast });
             async function go() { await save(); }`,
      options: [{ apolloClientVersion: 4 }],
    },
  ],

  invalid: [
    // defaultOptions on an ApolloClient created in the same file.
    {
      code: `const client = new ApolloClient({ cache, defaultOptions: { mutate: { errorPolicy: 'all' } } });
             const [save] = useMutation(SAVE);
             async function go() { await save(); await client.mutate({ mutation: SAVE }); }`,
      errors: [{ messageId: 'ignoredResult' }, { messageId: 'ignoredResult' }],
    },
    {
      code: `import * as Apollo from '@apollo/client';
             const client = new Apollo.ApolloClient({
               cache,
               defaultOptions: { query: { errorPolicy: 'all' } } as DefaultOptions,
             });
             async function go() { const { data } = await client.query({ query: GET }); use(data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // `onClick={save}`: React drops the promise, and with it the errors.
    {
      code: `function C() {
               const [save] = useMutation(SAVE, { errorPolicy: 'all' });
               return <button onClick={save}>Save</button>;
             }`,
      errors: [{ messageId: 'handlerDropsResult', data: { name: 'save' } }],
    },
    {
      code: `const [save] = useSaveMutation({ errorPolicy: 'all' });
             const doSave = save;
             el.addEventListener('click', doSave);`,
      errors: [{ messageId: 'handlerDropsResult', data: { name: 'doSave' } }],
    },
    // Promise.all / allSettled whose result is never read.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await Promise.all([save(), refetch()]); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await Promise.allSettled([save()]); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             const el = <button onClick={() => Promise.all([save()])} />;`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const [{ data }] = await Promise.all([save()]); use(data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const [r] = await Promise.all([save()]); use(r.data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const [, b] = await Promise.all([save(), other()]); use(b); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const [a] = await Promise.allSettled([save()]); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const results = await Promise.allSettled([save()]); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { void Promise.all([save()]); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await Promise.any([save()]); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // The hook's `error` is destructured but never used, so it does not handle anything.
    {
      code: `const [save, { error }] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save, { loading, error: saveError }] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save(); }
             render(loading);`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // `errors` destructured from the result but never used.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const { data, errors } = await save(); use(data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             save().then(({ data, error }) => use(data));`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // Awaited inside try/catch, result never read: the catch never sees the error.
    {
      code: `function TodoItem() {
               const [archiveTodo] = useMutation(ARCHIVE_TODO, { errorPolicy: 'all' });
               const onArchive = async () => {
                 try {
                   setBusy(true);
                   await archiveTodo({ variables: { id } });
                   setBusy(false);
                 } catch (e) {
                   showError(e);
                 }
               };
               return <button onClick={onArchive}>Archive</button>;
             }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // A GraphQL Code Generator hook: options first, document baked in.
    {
      code: `const [archiveTodo] = useArchiveTodoMutation({
               variables: { id: todo.id },
               errorPolicy: "all",
             });
             const onArchive = async () => {
               try {
                 setBusy(true);
                 await archiveTodo();
                 await refetchTodos();
                 setBusy(false);
               } catch (error) {
                 showError(error);
               }
             };`,
      errors: [{ messageId: 'ignoredResult', line: 8 }],
    },
    // Not awaited either.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             function go() { save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             function go() { void save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // Only data destructured.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const { data } = await save(); use(data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // Whole result kept, only .data read.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const result = await save(); use(result.data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // .then that ignores errors.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             function go() { save().then(({ data }) => use(data)); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             function go() { save().then(() => done()); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // errorPolicy 'all' set at the call site.
    {
      code: `const [save] = useMutation(SAVE);
             async function go() { await save({ errorPolicy: 'all' }); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // Namespaced hook.
    {
      code: `const [save] = Apollo.useMutation(SAVE, { errorPolicy: \`all\` });
             async function go() { await save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // TypeScript wrappers.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const { data } = (await save()) as Result; use(data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // Several calls, each reported.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function a() { await save(); }
             async function b() { const { errors } = await save(); check(errors); }
             async function c() { await save(); }`,
      errors: [{ messageId: 'ignoredResult' }, { messageId: 'ignoredResult' }],
    },
    // client.mutate / client.query
    {
      code: `async function go() { await client.mutate({ mutation: SAVE, errorPolicy: 'all' }); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `async function go() {
               const { data } = await client.query({ query: GET, errorPolicy: 'all' });
               return data;
             }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // Global defaultOptions: errorPolicy 'all' everywhere.
    {
      code: `const [save] = useMutation(SAVE);
             async function go() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
    // `as const`, `satisfies` and `!` around the policy or the options object.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' as const });
             async function go() { await save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const opts = { errorPolicy: 'all' } as const;
             const [save] = useMutation(SAVE, { errorPolicy: 'all' } as const);
             async function go() { await save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useSaveMutation({ errorPolicy: 'all' } satisfies Options);
             async function go() { await save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `async function go() { await client.mutate({ mutation: SAVE, errorPolicy: 'all' as const }!); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE);
             async function go() { await save({ errorPolicy: 'all' } as const); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // A spread before an explicit errorPolicy cannot override it.
    {
      code: `async function go() { await client.mutate({ ...opts, mutation: SAVE, errorPolicy: 'all' }); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // Plain call-site options without onError are still checked.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save({ variables: { id } }); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // A computed key that is not errors.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const { ['data']: d } = await save(); use(d); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // Hook state with a default that does not read error.
    {
      code: `const [save, { loading } = {}] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // .catch only sees rejections, which errorPolicy 'all' does not produce.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save().catch(toastError); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save().finally(() => setBusy(false)); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { const { data } = await save().catch(toastError).finally(done); use(data); }`,
      errors: [{ messageId: 'ignoredErrors' }],
    },
    // Right operand of a logical expression statement.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { cond && await save(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // Concise arrow handlers: the caller drops the return value.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             const C = () => <button onClick={() => save()} />;`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             const C = () => <button onClick={async () => await save({ variables: { id } })} />;`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             el.addEventListener('click', () => save());
             setTimeout(() => save(), 100);`,
      errors: [{ messageId: 'ignoredResult' }, { messageId: 'ignoredResult' }],
    },
    // Calls through a plain alias.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             const doSave = save;
             async function go() { await doSave(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // assumeErrorPolicyAll with an imported Apollo or codegen hook.
    {
      code: `import { useMutation } from '@apollo/client';
             const [save] = useMutation(SAVE);
             async function go() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `import { useSaveUserMutation } from '../generated/graphql';
             const [save] = useSaveUserMutation();
             async function go() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
    // A literal errorPolicy at the call site counts whatever the hook's origin.
    {
      code: `import { useUpdatePostMutation } from './services/api';
             const [save] = useUpdatePostMutation();
             async function go() { await save({ errorPolicy: 'all' }); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
    // Optional call.
    {
      code: `const [save] = useMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save?.(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    // A project wrapper around useMutation.
    {
      code: `const [save] = useAppMutation(SAVE, { errorPolicy: 'all' });
             async function go() { await save(); }`,
      options: [{ hooks: ['useAppMutation'] }],
      errors: [{ messageId: 'ignoredResult' }],
    },
  ],
});

// TypeScript `import X = require(...)` has no `source`; it used to crash the rule.
ruleTester.run('no-ignored-mutation-errors: TypeScript import-equals', rule, {
  valid: [],
  invalid: [
    {
      code: `import Apollo = require('@apollo/client');
             const [save] = Apollo.useMutation(S);
             async function g() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
  ],
});

ruleTester.run('no-ignored-mutation-errors: default codegenModules', rule, {
  valid: [
    // RTK Query codegen in a generated/ folder: excluded by setting codegenModules.
    {
      code: `import { useSaveMutation } from '@/store/generated/api';
             const [save] = useSaveMutation();
             async function g() { await save({ id }); }`,
      options: [{ assumeErrorPolicyAll: true, codegenModules: ['^@/graphql/'] }],
    },
    {
      code: `import { useSaveMutation } from 'graphql-mutations';
             const [save] = useSaveMutation();
             async function g() { await save({ id }); }`,
      options: [{ assumeErrorPolicyAll: true }],
    },
  ],
  invalid: [
    {
      code: `import { useSaveMutation } from '@/store/generated/api';
             const [save] = useSaveMutation();
             async function g() { await save({ id }); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
  ],
});

ruleTester.run('no-ignored-mutation-errors: Apollo modules', rule, {
  valid: [
    {
      code: `import { useMutation } from '@/lib/apollo';
             const [save] = useMutation(S);
             async function g() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
    },
  ],
  invalid: [
    {
      code: `const { useMutation } = require('@apollo/client');
             const [save] = useMutation(S);
             async function g() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `import { useMutation } from 'react-apollo';
             const [save] = useMutation(S);
             async function g() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true }],
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `import { useMutation } from '@/lib/apollo';
             const [save] = useMutation(S);
             async function g() { await save(); }`,
      options: [{ assumeErrorPolicyAll: true, apolloModules: ['^@/lib/apollo$'] }],
      errors: [{ messageId: 'ignoredResult' }],
    },
  ],
});

// An alias reassigned after its initialiser may call something else.
ruleTester.run('no-ignored-mutation-errors: reassigned alias', rule, {
  valid: [
    `const [save] = useMutation(S, { errorPolicy: 'all' });
     let run = save; if (x) run = other;
     async function g() { await run(); }`,
    `const [save] = useMutation(S, { errorPolicy: 'all' });
     let run = save; run = async () => ({});
     async function g() { await run(); }`,
  ],
  invalid: [
    // A `let` alias that is never reassigned is still followed.
    {
      code: `const [save] = useMutation(S, { errorPolicy: 'all' });
             let run = save;
             async function g() { await run(); }`,
      errors: [{ messageId: 'ignoredResult' }],
    },
  ],
});

// on* handlers: only a DOM element certainly drops what the handler returns.
ruleTester.run('no-ignored-mutation-errors: on* handlers', rule, {
  valid: [
    `function C() { const [save] = useMutation(S, { errorPolicy: 'all' }); return <ConfirmButton onConfirm={() => save()} />; }`,
    `const [save] = useMutation(S, { errorPolicy: 'all' }); const C = () => <Formik onSubmit={(v) => save({ variables: v })} />;`,
    `const [save] = useMutation(S, { errorPolicy: 'all' }); const C = () => <UI.Button onClick={() => save()} />;`,
    `const [save] = useMutation(S, { errorPolicy: 'all' }); const C = () => <Dialog onConfirm={function () { return save(); }} />;`,
    // A returned result outside an event handler is the caller's to read.
    `const [save] = useMutation(S, { errorPolicy: 'all' }); function run() { return save(); }`,
  ],
  invalid: [
    {
      code: `const [save] = useMutation(S, { errorPolicy: 'all' }); const C = () => <b onClick={function () { return save(); }} />;`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(S, { errorPolicy: 'all' }); const C = () => <b onClick={function () { save(); }} />;`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(S, { errorPolicy: 'all' }); const C = () => <button onClick={() => { return save(); }} />;`,
      errors: [{ messageId: 'ignoredResult' }],
    },
    {
      code: `const [save] = useMutation(S, { errorPolicy: 'all' }); el.addEventListener('click', function () { return save(); });`,
      errors: [{ messageId: 'ignoredResult' }],
    },
  ],
});
