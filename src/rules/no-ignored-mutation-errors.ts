import type { Rule } from 'eslint';
import {
  assumedApolloHook,
  calleeName,
  callsOf,
  clientDefaults,
  modulePatterns,
  hookKind,
  hookOrigin,
  hookOptionsArg,
  getDeclaredVariables,
  hasProperty,
  isReadableOptions,
  mayHaveProperty,
  patternReadsErrors,
  readErrorPolicy,
  resultUsage,
  returnIsDiscarded,
  unwrapTS,
  variableReadsErrors,
} from '../utils/apollo';
import type { AstNode, Context, RuleOptions } from '../utils/types';
import type { ErrorPolicy } from '../utils/apollo';

const CLIENT_METHODS = new Set(['mutate', 'query']);

const rule: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        "Disallow ignoring the errors of an Apollo mutation or query that uses errorPolicy 'all', where errors resolve instead of throwing",
      recommended: true,
      url: 'https://github.com/stavares843/eslint-plugin-apollo-errors/blob/main/docs/rules/no-ignored-mutation-errors.md',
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
          // Accepted so both rules share one config. useMutation keeps onError in 4, so it changes nothing here.
          apolloClientVersion: { enum: [3, 4] },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      ignoredResult:
        "This call uses errorPolicy 'all', so a GraphQL error resolves instead of throwing. Its result is ignored, so the error is lost. Read `errors` (or `error`) from the result, or add onError.",
      handlerDropsResult:
        "`{{name}}` uses errorPolicy 'all', so a GraphQL error resolves instead of throwing. Passed as an event handler, its result is dropped, so the error is lost. Call it from a function that reads `errors` (or `error`), or add onError.",
      ignoredErrors:
        "This call uses errorPolicy 'all', so a GraphQL error resolves instead of throwing, but `errors` is never read from the result. Read `errors` (or `error`), or add onError.",
    },
  },

  create(eslintContext) {
    const context = eslintContext as unknown as Context;
    const options = (context.options[0] ?? {}) as RuleOptions;
    const assumeAll = options.assumeErrorPolicyAll === true;
    const modules = modulePatterns(options);
    const kindOptions = { extraMutationHooks: options.hooks ?? [], codegen: options.codegenHooks !== false };
    // `new ApolloClient({ defaultOptions })` in this file counts like assumeErrorPolicyAll.
    const defaults = clientDefaults(context);

    /** Does this policy mean errors resolve? `assumed` says whether a missing policy defaults to 'all' here. */
    function resolvesErrors(policy: ErrorPolicy, assumed: boolean) {
      if (policy === 'all') return true;
      if (policy === null) return assumed;
      return false; // 'none' throws, 'ignore' drops errors on purpose, 'unknown' we cannot tell
    }

    function report(callNode: AstNode) {
      const usage = resultUsage(context, callNode);
      if (usage === 'handled') return;
      context.report({ node: callNode, messageId: usage === 'discarded' ? 'ignoredResult' : 'ignoredErrors' });
    }

    function checkHook(node: AstNode, name: string) {
      const hookOptions = hookOptionsArg(node);
      const hookPolicy = readErrorPolicy(hookOptions);
      const declarator = node.parent;
      if (declarator?.type !== 'VariableDeclarator' || declarator.init !== node) return;
      if (declarator.id.type !== 'ArrayPattern') return;

      const [mutateEl, resultWithDefault] = declarator.id.elements;
      // `[save, { error } = {}]`: look through the default.
      const resultEl = resultWithDefault?.type === 'AssignmentPattern' ? resultWithDefault.left : resultWithDefault;
      if (!mutateEl || mutateEl.type !== 'Identifier') return;

      // onError on the hook sees every error, whatever the call site does.
      // A spread in the options may carry one, so that counts too.
      if (mayHaveProperty(hookOptions, 'onError')) return;

      // `const [mutate, { error }] = useMutation(...)`: the hook's error state is read.
      if (resultEl) {
        if (resultEl.type === 'ObjectPattern' && patternReadsErrors(context, resultEl)) return;
        if (resultEl.type === 'Identifier') {
          const resultVar = getDeclaredVariables(context, declarator).find((v) => v.name === resultEl.name);
          if (variableReadsErrors(context, resultVar)) return;
        }
      }

      const mutateVar = getDeclaredVariables(context, declarator).find((v) => v.name === mutateEl.name);
      if (!mutateVar) return;
      const assumeApplies =
        (assumeAll || defaults.mutate) && assumedApolloHook(context, node, hookOrigin(name, kindOptions), modules);

      const { calls, escapeNodes } = callsOf(context, mutateVar);
      // `<button onClick={save}>`: the handler's caller drops the promise, so its errors are lost.
      if (resolvesErrors(hookPolicy, assumeApplies)) {
        for (const ref of escapeNodes.filter(returnIsDiscarded)) {
          context.report({ node: ref, messageId: 'handlerDropsResult', data: { name: ref.name } });
        }
      }

      for (const call of calls) {
        // `save(callOpts)` / `save({ ...o })`: the options may carry onError.
        if (!isReadableOptions(call.arguments[0])) continue;
        const callOptions = unwrapTS(call.arguments[0]);
        if (hasProperty(callOptions, 'onError')) continue;
        const callPolicy = readErrorPolicy(callOptions);
        const policy = callPolicy ?? hookPolicy;
        if (!resolvesErrors(policy, assumeApplies)) continue;
        report(call);
      }
    }

    function checkClientCall(node: AstNode) {
      if (node.callee.type !== 'MemberExpression') return;
      const opts = unwrapTS(node.arguments[0]);
      if (!opts || opts.type !== 'ObjectExpression') return;
      // Only calls that look like Apollo: an options object with `mutation` or `query`.
      const isMutation = hasProperty(opts, 'mutation');
      if (!isMutation && !hasProperty(opts, 'query')) return;
      const assumed = assumeAll || (isMutation ? defaults.mutate : defaults.query);
      if (!resolvesErrors(readErrorPolicy(opts), assumed)) return;
      report(node);
    }

    return {
      CallExpression(callNode) {
        const node = callNode as unknown as AstNode;
        const name = calleeName(node);
        if (hookKind(name, kindOptions) === 'mutation') checkHook(node, name!);
        else if (name && CLIENT_METHODS.has(name)) checkClientCall(node);
      },
    };
  },
};

export = rule;
