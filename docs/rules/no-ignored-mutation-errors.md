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

const [save] = useMutation(SAVE); // default policy: errors throw
```

## Options

- `assumeErrorPolicyAll` (default `false`): treat calls without an explicit `errorPolicy` as `'all'`, for clients that set it in `defaultOptions`.
- `codegenHooks` (default `true`): recognise GraphQL Code Generator hooks named `use*Mutation`.
- `hooks` (default `[]`): extra mutation hook names, for your own wrappers.

`errorPolicy: 'ignore'` is treated as a deliberate choice and not reported. An
`errorPolicy` that is not a literal is not reported either.
