'use strict';

const { calleeName, getDeclaredVariables, hookKind, hookOptionsArg, mayHaveProperty, patternReadsErrors, readErrorPolicy, variableReadsErrors } = require('../utils/apollo');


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
        },
        additionalProperties: false,
      },
    ],
    messages: {
      unreadError:
        "This query uses errorPolicy 'all', so a GraphQL error comes back next to partial data instead of failing. `error` is never read, so the screen shows partial or empty data with no sign that something failed. Read `error`, or add onError.",
    },
  },

  create(context) {
    const options = context.options[0] ?? {};
    const assumeAll = options.assumeErrorPolicyAll === true;
    const kindOptions = { extraQueryHooks: options.hooks ?? [], codegen: options.codegenHooks !== false };

    function resolvesErrors(policy) {
      if (policy === 'all') return true;
      if (policy === null) return assumeAll;
      return false;
    }

    function checkResult(node, declarator, pattern) {
      if (!pattern) {
        context.report({ node, messageId: 'unreadError' });
        return;
      }
      if (pattern.type === 'ObjectPattern') {
        if (!patternReadsErrors(pattern)) context.report({ node, messageId: 'unreadError' });
        return;
      }
      if (pattern.type === 'Identifier') {
        const variable = getDeclaredVariables(context, declarator).find((v) => v.name === pattern.name);
        if (!variableReadsErrors(variable)) context.report({ node, messageId: 'unreadError' });
      }
    }

    return {
      CallExpression(node) {
        const name = calleeName(node);
        const kind = hookKind(name, kindOptions);
        const isQuery = kind === 'query';
        const isLazy = kind === 'lazyQuery';
        if (!isQuery && !isLazy) return;

        const hookOptions = hookOptionsArg(node);
        if (!resolvesErrors(readErrorPolicy(hookOptions))) return;
        if (mayHaveProperty(hookOptions, 'onError')) return; // a spread may carry onError

        const declarator = node.parent;
        if (declarator?.type === 'ExpressionStatement') {
          // `useQuery(Q, { errorPolicy: 'all' })` with the result thrown away: nothing renders it either.
          return;
        }
        if (declarator?.type !== 'VariableDeclarator' || declarator.init !== node) return;

        if (isQuery) {
          checkResult(node, declarator, declarator.id);
          return;
        }
        // useLazyQuery: `const [run, { data, error }] = useLazyQuery(...)`
        if (declarator.id.type === 'ArrayPattern') {
          checkResult(node, declarator, declarator.id.elements[1] ?? null);
        }
      },
    };
  },
};
