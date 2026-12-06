'use strict';

const {
  assumedApolloHook,
  calleeName,
  callsOf,
  clientDefaults,
  getDeclaredVariables,
  hasProperty,
  modulePatterns,
  hookKind,
  hookOrigin,
  hookOptionsArg,
  isReadableOptions,
  mayHaveProperty,
  patternReadsErrors,
  readErrorPolicy,
  resultUsage,
  returnIsDiscarded,
  unwrapTS,
  variableReadsErrors,
} = require('../utils/apollo');
const { apolloClientVersion } = require('../utils/version');

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        "Disallow an Apollo query hook with errorPolicy 'all' whose `error` is never read, so a failed query renders as partial or empty data",
      recommended: true,
      url: 'https://github.com/stavares843/eslint-plugin-apollo-errors/blob/main/docs/rules/no-unread-query-error.md',
    },
    schema: [
      {
        type: 'object',
        properties: {
          assumeErrorPolicyAll: { type: 'boolean' },
          codegenHooks: { type: 'boolean' },
          hooks: { type: 'array', items: { type: 'string' } },
          codegenModules: { type: 'array', items: { type: 'string' } },
          apolloModules: { type: 'array', items: { type: 'string' } },
          apolloClientVersion: { enum: [3, 4] },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unreadError:
        "This query uses errorPolicy 'all', so a GraphQL error comes back next to partial data instead of failing. `error` is never read, so the screen shows partial or empty data with no sign that something failed. Read `error`, or add onError.",
      unreadErrorV4:
        "This query uses errorPolicy 'all', so a GraphQL error comes back next to partial data instead of failing. `error` is never read, so the screen shows partial or empty data with no sign that something failed. Read `error` (Apollo Client 4 has no onError on query hooks).",
    },
  },

  create(context) {
    const options = context.options[0] ?? {};
    const assumeAll = options.assumeErrorPolicyAll === true;
    const modules = modulePatterns(options);
    const kindOptions = { extraQueryHooks: options.hooks ?? [], codegen: options.codegenHooks !== false };
    // Apollo Client 4 removed onError from useQuery and useLazyQuery, so it no longer handles anything there.
    const isV4 = apolloClientVersion(context, options.apolloClientVersion) === 4;
    const messageId = isV4 ? 'unreadErrorV4' : 'unreadError';

    /** Whether onError on this hook (or its execute calls) still exists and sees errors. */
    function onErrorCounts(name) {
      if (!isV4) return true;
      // Subscriptions keep onError in 4, and a wrapper in `hooks` may take its own.
      return /Subscription$/.test(name) || hookOrigin(name, kindOptions) === 'custom';
    }

    // `new ApolloClient({ defaultOptions: { watchQuery } })` in this file counts like assumeErrorPolicyAll.
    const assumed = assumeAll || clientDefaults(context).watchQuery;

    function resolvesErrors(policy) {
      if (policy === 'all') return true;
      if (policy === null) return assumed;
      return false;
    }

    /** The hook's result (or lazy state) reads `error`, or hands it on. */
    function stateReadsError(declarator, pattern) {
      if (!pattern) return false;
      if (pattern.type === 'AssignmentPattern') return stateReadsError(declarator, pattern.left);
      if (pattern.type === 'ObjectPattern') return patternReadsErrors(context, pattern);
      if (pattern.type === 'Identifier') {
        const variable = getDeclaredVariables(context, declarator).find((v) => v.name === pattern.name);
        return variableReadsErrors(context, variable);
      }
      return true;
    }

    /**
     * `const [load, state] = useLazyQuery(...)`. The error reaches the code
     * through the state or through what each `load()` call resolves to. Like
     * the mutation rule, which reports per call, one call that ignores its
     * result is enough: the error of that run is lost. So the hook is
     * reported when the state does not read `error` and either some call
     * ignores its result, or nothing calls `load` directly and every place
     * it is handed on certainly drops the result (an `on*` prop of a DOM
     * element, an addEventListener / setTimeout / setInterval callback).
     * Handed on anywhere else (returned, passed as a prop to a component),
     * the receiver may read what it resolves to, so it is left alone, the
     * same way the mutation rule treats a mutate function it cannot follow.
     */
    function lazyErrorIsLost(declarator, onError) {
      const [execEl, stateEl] = declarator.id.elements;
      if (stateReadsError(declarator, stateEl)) return false;
      if (execEl?.type !== 'Identifier') return true;
      const execVar = getDeclaredVariables(context, declarator).find((v) => v.name === execEl.name);
      const { calls, escapeNodes } = callsOf(context, execVar);
      if (calls.length === 0) return escapeNodes.every(returnIsDiscarded);
      // `onClick={load}` on a DOM element drops that run's result, whatever the other calls do.
      if (escapeNodes.some(returnIsDiscarded)) return true;
      return calls.some((call) => {
        if (onError && !isReadableOptions(call.arguments[0])) return false;
        if (onError && hasProperty(unwrapTS(call.arguments[0]), 'onError')) return false;
        return resultUsage(context, call) !== 'handled';
      });
    }

    return {
      CallExpression(node) {
        const name = calleeName(node);
        const kind = hookKind(name, kindOptions);
        const isQuery = kind === 'query';
        const isLazy = kind === 'lazyQuery';
        if (!isQuery && !isLazy) return;

        const hookOptions = hookOptionsArg(node);
        const policy = readErrorPolicy(hookOptions);
        if (!resolvesErrors(policy)) return;
        // Policy only from assumeErrorPolicyAll: the hook must look like Apollo.
        if (policy === null && !assumedApolloHook(context, node, hookOrigin(name, kindOptions), modules)) return;
        const onError = onErrorCounts(name);
        if (onError && mayHaveProperty(hookOptions, 'onError')) return; // a spread may carry onError

        const declarator = node.parent;
        if (declarator?.type === 'ExpressionStatement') {
          // `useQuery(Q, { errorPolicy: 'all' })` with the result thrown away: nothing renders it either.
          return;
        }
        if (declarator?.type !== 'VariableDeclarator' || declarator.init !== node) return;

        if (isQuery) {
          if (!stateReadsError(declarator, declarator.id)) context.report({ node, messageId });
          return;
        }
        // useLazyQuery: `const [run, { data, error }] = useLazyQuery(...)`
        if (declarator.id.type === 'ArrayPattern' && lazyErrorIsLost(declarator, onError)) {
          context.report({ node, messageId });
        }
      },
    };
  },
};
