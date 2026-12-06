# apollo-errors/no-ignored-mutation-errors

Disallow ignoring the errors of an Apollo mutation or query call that uses `errorPolicy: 'all'`.

## Why

With `errorPolicy: 'all'`, a GraphQL error does not reject the promise. It
resolves with `{ data, errors }` (Apollo 3) or `{ data, error }` (Apollo 4).
A `try/catch` around the call never sees it. If the result is not read, the
error is lost and the UI carries on as if the call succeeded.

## Incorrect

```js
const [save] = useMutation(SAVE, { errorPolicy: 'all' });

await save();                              // result discarded
const { data } = await save();             // errors never read
save().then(({ data }) => use(data));      // errors never read
const { data, errors } = await save();     // errors destructured but never used
const [save, { error }] = useMutation(SAVE, { errorPolicy: 'all' }); // hook error never used

await save().catch(showToast);             // .catch never runs: the promise resolves
<button onClick={() => save()} />          // React drops the returned result
<button onClick={function () { return save(); }} />
<button onClick={save} />                  // same: the handler's promise is dropped
await Promise.all([save(), refetch()]);    // combined result discarded
const [{ data }] = await Promise.all([save()]); // errors never read

await client.mutate({ mutation: SAVE, errorPolicy: 'all' });
```

## Correct

```js
const { data, errors } = await save();
if (errors?.length) throw new Error(errors[0].message);

const [save] = useMutation(SAVE, { errorPolicy: 'all', onError: showToast });
await save();

const [save, { error }] = useMutation(SAVE, { errorPolicy: 'all' });
// ...render error

return save(); // the caller decides

<ConfirmButton onConfirm={() => save()} /> // the component may read the result
<ConfirmButton onConfirm={save} />

const [{ errors }] = await Promise.all([save(), refetch()]);
const results = await Promise.allSettled([save()]); // used later: counts as inspected

const [save] = useMutation(SAVE); // default policy: errors throw
```

## Options

- `assumeErrorPolicyAll` (default `false`): treat calls without an explicit `errorPolicy` as `'all'`, for clients that set it in `defaultOptions`. An `ApolloClient` created in the same file with `defaultOptions.mutate` (or `defaultOptions.query`, for `client.query`) set to `errorPolicy: 'all'` is picked up without the option.
- `codegenHooks` (default `true`): recognise GraphQL Code Generator hooks named `use*Mutation`.
- `hooks` (default `[]`): extra mutation hook names, for your own wrappers.
- `codegenModules` (default `['(^|/)generated(/|$)', '(^|/)__generated__(/|$)']`, a `generated` or `__generated__` path segment): regular expression sources for the modules generated hooks are imported from. Non-Apollo codegen (RTK Query, urql, TanStack Query) that writes to those folders matches the default too, so a project that has it there must set this option explicitly. With `assumeErrorPolicyAll` and no literal `errorPolicy`, a hook is checked only if it is listed in `hooks`, is one of Apollo's own hooks imported from an Apollo package or a module matching `apolloModules` (or not imported at all), or is a generated hook imported from a module matching one of these. This keeps hooks from other libraries (TanStack Query, RTK Query) out. See the [README](../../README.md#assumeerrorpolicyall-and-hooks-from-other-libraries).
- `apolloModules` (default `[]`): regular expression sources for your own modules that re-export Apollo's hooks, such as `['^@/lib/apollo$']`. With `assumeErrorPolicyAll`, Apollo's own hook names (`useMutation`, `useQuery`, ...) imported from a matching module are checked. Without it, those names count only when imported from `@apollo/client` (or a subpath), `@apollo/react-hooks` or `react-apollo`, by `import` or `require`.

- `apolloClientVersion` (`3` or `4`, read from the project by default): accepted so both rules can share one config. `useMutation` keeps `onError` in Apollo Client 4, so it does not change this rule. See the [README](../../README.md#apollo-client-3-and-4).

Hook options or call-site options the rule cannot read in full (a spread
such as `{ errorPolicy: 'all', ...withToast }`, or `save(callOpts)`) may carry
`onError`, so they are not reported.

### Event handlers

A handler that returns the call (`() => save()`, `() => { return save(); }`,
`function () { return save(); }`), or the mutate function passed as is
(`onClick={save}`, `addEventListener('click', save)`), passes the result to
whoever calls it.
The rule reports it only when that caller certainly drops the value: an
`on*` prop of a DOM element written in lowercase (`<button>`, `<form>`), or
a callback to `addEventListener`, `setTimeout` or `setInterval`. An `on*`
prop of a component (`<ConfirmButton onConfirm={...}>`, `<UI.Button>`) is
not reported, because the component may await the promise and read
`errors`. If yours does not, read the result inside the handler.

`errorPolicy: 'ignore'` is treated as a deliberate choice and not reported. An
`errorPolicy` that is not a literal is not reported either.
