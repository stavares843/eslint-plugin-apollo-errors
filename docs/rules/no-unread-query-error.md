# apollo-errors/no-unread-query-error

Disallow an Apollo query hook with `errorPolicy: 'all'` whose `error` is never read.

## Why

With `errorPolicy: 'all'`, a query that fails returns `error` next to whatever
partial `data` came back. If the component never reads `error`, a failure
looks exactly like "no data": an empty list, a missing banner, a permission
check that quietly passes.

## Incorrect

```js
const { data, loading } = useQuery(GET_ITEMS, { errorPolicy: 'all' });

const { data } = useGetTodosQuery({ errorPolicy: 'all' });

const [load, { data }] = useLazyQuery(GET_ITEMS, { errorPolicy: 'all' });

const { data, error } = useQuery(GET_ITEMS, { errorPolicy: 'all' }); // error never used
```

## Correct

```js
const { data, loading, error } = useQuery(GET_ITEMS, { errorPolicy: 'all' });
if (error) return <ErrorState error={error} />;

const { data } = useQuery(GET_ITEMS, { errorPolicy: 'all', onError: report });

const result = useQuery(GET_ITEMS, { errorPolicy: 'all' });
return result; // a custom hook handing the whole result to its caller
```

## Lazy queries

With `useLazyQuery`, the error reaches your code in two places: the hook's
state (`const [load, { error }] = useLazyQuery(...)`) and the result each
`load()` call resolves to. The rule reports the hook when the state does not
read `error` and either:

- at least one `load()` call ignores its result (discards it, or reads it
  without `error`), or
- `load` is passed where the result is certainly dropped: an `on*` prop of
  a DOM element (`<button onClick={load}>`), or a callback to
  `addEventListener`, `setTimeout` or `setInterval`. This counts even when
  other calls read the result, or
- `load` is never called directly and is not handed on anywhere else.

If `load` is handed on anywhere else (returned from a custom hook, passed
as a prop to a component, given to another function), the receiver may
read what it resolves to, so that use alone is not reported. The mutation
rule treats a mutate function it cannot follow the same way.

One ignoring call is enough, the same way `no-ignored-mutation-errors` reports
each call on its own: the error of that run is lost even if other calls read
theirs.

```js
// Correct: every call reads its result.
const [load] = useLazyQuery(GET_ITEMS, { errorPolicy: 'all' });
const { data, error } = await load();

// Incorrect: the second call drops its result.
const [load] = useLazyQuery(GET_ITEMS, { errorPolicy: 'all' });
const { error } = await load();
await load();
```

## Options

Same as [`no-ignored-mutation-errors`](no-ignored-mutation-errors.md): `assumeErrorPolicyAll`, `codegenHooks` (`use*Query`, `use*LazyQuery`, `use*Subscription`), `hooks`, `codegenModules`, `apolloModules`. A name in `hooks` that ends in `LazyQuery` is treated as a lazy query (`[execute, state]`); any other name as a plain query. An `ApolloClient` created in the same file with `defaultOptions.watchQuery.errorPolicy` set to `'all'` counts like `assumeErrorPolicyAll`.

With `assumeErrorPolicyAll`, a hook without a literal `errorPolicy` is only
checked when it comes from Apollo: one of Apollo's own hooks imported from
`@apollo/client` (or a subpath), `@apollo/react-hooks`, `react-apollo` or
a module matching `apolloModules` (or not imported at all), a generated hook imported from a
module matching `codegenModules`, or a name in `hooks`. So TanStack Query's
`useInfiniteQuery`, an RTK Query `useSearchQuery` or MUI's `useMediaQuery`
are left alone.
