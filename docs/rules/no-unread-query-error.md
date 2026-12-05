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
```

## Correct

```js
const { data, loading, error } = useQuery(GET_ITEMS, { errorPolicy: 'all' });
if (error) return <ErrorState error={error} />;

const { data } = useQuery(GET_ITEMS, { errorPolicy: 'all', onError: report });

const result = useQuery(GET_ITEMS, { errorPolicy: 'all' });
return result; // a custom hook handing the whole result to its caller
```

## Options

Same as [`no-ignored-mutation-errors`](no-ignored-mutation-errors.md): `assumeErrorPolicyAll`, `codegenHooks` (`use*Query`, `use*LazyQuery`, `use*Subscription`), `hooks`.
