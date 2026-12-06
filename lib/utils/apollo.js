'use strict';

/**
 * Shared AST helpers for the apollo-errors rules.
 *
 * Everything here is syntactic: the rules look at how a result is used, not at
 * types, so they run without type information and on plain JavaScript.
 */

const ERROR_KEYS = new Set(['error', 'errors']);

function getSourceCode(context) {
  return context.sourceCode ?? context.getSourceCode();
}

function getDeclaredVariables(context, node) {
  const sourceCode = getSourceCode(context);
  return sourceCode.getDeclaredVariables
    ? sourceCode.getDeclaredVariables(node)
    : context.getDeclaredVariables(node);
}

/** `foo` and `Apollo.foo` both count as a call to `foo`. */
function calleeName(node) {
  const callee = node.callee;
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
    return callee.property.name;
  }
  return null;
}

const TS_WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion']);

/** `x as const`, `x satisfies T`, `x!` and `<T>x` are all just `x`. */
function unwrapTS(node) {
  let current = node;
  while (current && TS_WRAPPERS.has(current.type)) current = current.expression;
  return current;
}

/**
 * The options object of a hook call. Apollo's own hooks take it second
 * (`useMutation(DOC, options)`); GraphQL Code Generator hooks take it first
 * (`useSaveUserMutation(options)`).
 */
function hookOptionsArg(node) {
  return node.arguments.slice(0, 2).map(unwrapTS).find((a) => a.type === 'ObjectExpression') ?? null;
}

const CODEGEN_MUTATION = /^use[A-Z]\w*Mutation$/;
const CODEGEN_LAZY_QUERY = /^use[A-Z]\w*LazyQuery$/;
const CODEGEN_QUERY = /^use[A-Z]\w*(Query|Subscription)$/;

/** 'mutation' | 'query' | 'lazyQuery' | null for a hook name. */
function hookKind(name, { extraMutationHooks = [], extraQueryHooks = [], codegen = true } = {}) {
  if (!name) return null;
  if (name === 'useMutation' || extraMutationHooks.includes(name)) return 'mutation';
  if (name === 'useLazyQuery') return 'lazyQuery';
  if (['useQuery', 'useSuspenseQuery', 'useBackgroundQuery', 'useSubscription'].includes(name)) return 'query';
  // A custom wrapper named like `useAppLazyQuery` returns `[execute, state]`.
  if (extraQueryHooks.includes(name)) return name.endsWith('LazyQuery') ? 'lazyQuery' : 'query';
  if (!codegen) return null;
  if (CODEGEN_MUTATION.test(name)) return 'mutation';
  if (CODEGEN_LAZY_QUERY.test(name)) return 'lazyQuery';
  if (CODEGEN_QUERY.test(name)) return 'query';
  return null;
}

const APOLLO_HOOKS = new Set(['useMutation', 'useLazyQuery', 'useQuery', 'useSuspenseQuery', 'useBackgroundQuery', 'useSubscription']);

/**
 * Where a recognised hook name comes from: 'custom' (listed in `hooks`),
 * 'apollo' (one of Apollo's own hook names) or 'codegen' (matched by name).
 */
function hookOrigin(name, { extraMutationHooks = [], extraQueryHooks = [] } = {}) {
  if (extraMutationHooks.includes(name) || extraQueryHooks.includes(name)) return 'custom';
  return APOLLO_HOOKS.has(name) ? 'apollo' : 'codegen';
}

function getScope(context, node) {
  const sourceCode = getSourceCode(context);
  return sourceCode.getScope ? sourceCode.getScope(node) : context.getScope();
}

/**
 * Where the hook a call uses is bound: `{ kind: 'import', source }` for an
 * import declaration, `{ kind: 'local' }` for any other binding, or
 * `{ kind: 'none' }` when nothing in the file binds it (a global, or a test
 * snippet). For `Apollo.useQuery(...)` the namespace `Apollo` is looked up.
 */
function hookBinding(context, callNode) {
  const callee = callNode.callee;
  const id = callee.type === 'MemberExpression' ? callee.object : callee;
  if (id.type !== 'Identifier') return { kind: 'local' };
  for (let scope = getScope(context, callNode); scope; scope = scope.upper) {
    const variable = scope.set.get(id.name);
    if (!variable) continue;
    if (variable.defs.length === 0) return { kind: 'none' };
    const source = importSource(variable.defs[0]);
    return source === null ? { kind: 'local' } : { kind: 'import', source };
  }
  return { kind: 'none' };
}

/** `require('m')` with a literal module name: the name, else null. */
function requireSource(node) {
  const call = unwrapTS(node);
  if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' || call.callee.name !== 'require') return null;
  const arg = call.arguments[0];
  return arg?.type === 'Literal' && typeof arg.value === 'string' ? arg.value : null;
}

/** The module a definition imports from, or null when it is a local binding. */
function importSource(def) {
  // CommonJS: `const { useQuery } = require('m')` and `const Apollo = require('m')`.
  if (def.type === 'Variable' && def.node.type === 'VariableDeclarator') {
    const id = def.node.id;
    const direct =
      id.type === 'Identifier' ||
      (id.type === 'ObjectPattern' && id.properties.some((p) => p.type === 'Property' && p.value === def.name));
    return direct ? requireSource(def.node.init) : null;
  }
  if (def.type !== 'ImportBinding') return null;
  // TypeScript `import X = require('m')` and `import X = Some.Namespace`.
  if (def.node.type === 'TSImportEqualsDeclaration') {
    const ref = def.node.moduleReference;
    if (ref.type === 'TSExternalModuleReference' && ref.expression.type === 'Literal') return String(ref.expression.value);
    return null;
  }
  return def.parent.source.value;
}

/**
 * A `generated` or `__generated__` path segment: GraphQL Code Generator's
 * usual output folders. Other codegen (RTK Query, TanStack Query, urql) can
 * write there too, so projects that mix them set `codegenModules`.
 */
const DEFAULT_CODEGEN_MODULES = ['(^|/)generated(/|$)', '(^|/)__generated__(/|$)'];

/**
 * The compiled `codegenModules` and `apolloModules` options:
 * `{ codegen, apollo }`, each a list of RegExps.
 */
function modulePatterns(options) {
  return {
    codegen: compilePatterns('codegenModules', options.codegenModules ?? DEFAULT_CODEGEN_MODULES),
    apollo: compilePatterns('apolloModules', options.apolloModules ?? []),
  };
}

/** Compile option entries, naming the option and entry if one is not a valid regular expression. */
function compilePatterns(option, sources) {
  return sources.map((source) => {
    try {
      return new RegExp(source);
    } catch (error) {
      throw new Error(`apollo-errors: invalid regular expression in ${option}: ${JSON.stringify(source)} (${error.message})`);
    }
  });
}

/** Packages that export Apollo's hooks: Apollo Client 3+ and the Apollo 2 era packages. */
function isApolloModule(source) {
  return (
    source === '@apollo/client' ||
    source.startsWith('@apollo/client/') ||
    source === '@apollo/react-hooks' ||
    source === 'react-apollo'
  );
}

/**
 * Whether `assumeErrorPolicyAll` applies to this hook call. Plenty of hooks
 * that are not Apollo match the names (TanStack's useQuery and
 * useInfiniteQuery, RTK Query's useGetUserQuery, MUI's useMediaQuery), so
 * without a literal errorPolicy the hook must show where it comes from:
 *
 * - a name listed in `hooks`: always;
 * - Apollo's own names: imported (or required) from an Apollo package or a
 *   module matching one of `apolloModules`, or not imported at all;
 * - names matched by the codegen pattern: imported from a module matching
 *   one of `codegenModules`.
 */
function assumedApolloHook(context, callNode, origin, patterns) {
  if (origin === 'custom') return true;
  const binding = hookBinding(context, callNode);
  if (origin === 'apollo') {
    if (binding.kind === 'none') return true;
    return (
      binding.kind === 'import' &&
      (isApolloModule(binding.source) || patterns.apollo.some((re) => re.test(binding.source)))
    );
  }
  return binding.kind === 'import' && patterns.codegen.some((re) => re.test(binding.source));
}

/** The key of a property, including computed literals like `['errors']`. */
function propertyKeyName(prop) {
  if (prop.type !== 'Property') return null;
  const key = prop.key;
  if (!prop.computed && key.type === 'Identifier') return key.name;
  if (key.type === 'Literal') return String(key.value);
  if (prop.computed && key.type === 'TemplateLiteral' && key.expressions.length === 0) return key.quasis[0].value.cooked;
  return null;
}

function findProperty(objectNode, name) {
  if (!objectNode || objectNode.type !== 'ObjectExpression') return null;
  return objectNode.properties.find((p) => propertyKeyName(p) === name) ?? null;
}

/**
 * The errorPolicy an options object sets: 'all', 'ignore', 'none', null when
 * it does not set one, or 'unknown' when it is set to something we cannot read
 * statically (a variable, a ternary).
 */
function readErrorPolicy(objectNode) {
  const prop = findProperty(objectNode, 'errorPolicy');
  if (!prop) return hasOpaqueEntry(objectNode) ? 'unknown' : null;
  // `{ errorPolicy: 'all', ...rest }`: the spread may override it.
  const index = objectNode.properties.indexOf(prop);
  if (objectNode.properties.slice(index + 1).some(isOpaque)) return 'unknown';
  const value = unwrapTS(prop.value);
  if (value.type === 'Literal' && typeof value.value === 'string') return value.value;
  if (value.type === 'TemplateLiteral' && value.expressions.length === 0) return value.quasis[0].value.cooked;
  return 'unknown';
}

function hasProperty(objectNode, name) {
  return findProperty(objectNode, name) !== null;
}

/** A spread, or a computed key we cannot read: it could hold any property. */
function isOpaque(prop) {
  if (prop.type === 'SpreadElement') return true;
  return prop.type === 'Property' && propertyKeyName(prop) === null;
}

function hasOpaqueEntry(objectNode) {
  return Boolean(objectNode && objectNode.type === 'ObjectExpression' && objectNode.properties.some(isOpaque));
}

/**
 * The options object sets `name`, or may set it through a spread
 * (`{ errorPolicy: 'all', ...withToast }`) or a computed key.
 */
function mayHaveProperty(objectNode, name) {
  return hasProperty(objectNode, name) || hasOpaqueEntry(objectNode);
}

/**
 * Call-site options the rule can read in full: none at all, or a plain
 * object literal without spreads. `save(callOpts)` or `save({ ...o })` may
 * carry onError, so such a call is left alone.
 */
function isReadableOptions(node) {
  if (!node) return true;
  const options = unwrapTS(node);
  return options.type === 'ObjectExpression' && !hasOpaqueEntry(options);
}

/** The variable an identifier refers to or declares, looked up through the scopes. */
function findVariable(context, id) {
  for (let scope = getScope(context, id); scope; scope = scope.upper) {
    const variable = scope.set.get(id.name);
    if (variable) return variable;
  }
  return null;
}

/**
 * Whether a destructuring target is read anywhere: `{ error }` binds a
 * variable, and the error is only seen if that variable has a read reference.
 * Nested patterns count when any of their bindings is read. Any other target
 * (`({ error: this.err } = ...)`) stores the value, so it counts as read.
 */
function bindingIsRead(context, node) {
  if (!node) return false;
  switch (node.type) {
    case 'Identifier': {
      const variable = findVariable(context, node);
      return !variable || variable.references.some((ref) => ref.isRead());
    }
    case 'AssignmentPattern':
      return bindingIsRead(context, node.left);
    case 'RestElement':
      return bindingIsRead(context, node.argument);
    case 'ObjectPattern':
      return node.properties.some((p) => bindingIsRead(context, p.type === 'RestElement' ? p.argument : p.value));
    case 'ArrayPattern':
      return node.elements.some((e) => bindingIsRead(context, e));
    default:
      return true;
  }
}

/**
 * An object pattern reads `error` or `errors`: it binds one of them to a
 * variable that is read, or keeps everything in a `...rest` that reads it
 * or hands it on. A key that is destructured but never used does not count.
 */
function patternReadsErrors(context, pattern) {
  if (!pattern) return false;
  if (pattern.type === 'AssignmentPattern') return patternReadsErrors(context, pattern.left);
  if (pattern.type !== 'ObjectPattern') return true; // an identifier or array pattern: checked elsewhere
  return pattern.properties.some((p) => {
    if (p.type === 'RestElement') {
      if (p.argument.type !== 'Identifier') return true;
      return variableReadsErrors(context, findVariable(context, p.argument));
    }
    return ERROR_KEYS.has(propertyKeyName(p)) && bindingIsRead(context, p.value);
  });
}

/**
 * Whether any reference to `variable` reads `.error` / `.errors`, or lets the
 * whole value escape (passed to a function, returned, spread, reassigned),
 * in which case someone else may read it and the rule stays quiet.
 */
function variableReadsErrors(context, variable) {
  if (!variable) return true;
  return variable.references.some((ref) => {
    if (ref.init) return false;
    const id = ref.identifier;
    const parent = id.parent;
    if (parent.type === 'MemberExpression' && parent.object === id) {
      if (parent.computed) return true;
      return ERROR_KEYS.has(parent.property.name);
    }
    if (parent.type === 'VariableDeclarator' && parent.init === id) return patternReadsErrors(context, parent.id);
    if (parent.type === 'AssignmentExpression' && parent.right === id) return patternReadsErrors(context, parent.left);
    // Any other use (argument, return value, JSX prop, spread, ...) lets it escape.
    return true;
  });
}

const PASS_THROUGH_METHODS = new Set(['catch', 'finally']);

/**
 * `promise.catch(fn)` / `promise.finally(fn)`: when the promise resolves,
 * the outer promise resolves with the same value, so the result passes
 * through. Returns the outer call, or null.
 */
function passThroughCall(node) {
  const member = node.parent;
  if (member?.type !== 'MemberExpression' || member.object !== node || member.computed) return null;
  if (!PASS_THROUGH_METHODS.has(member.property.name)) return null;
  const call = member.parent;
  return call?.type === 'CallExpression' && call.callee === member ? call : null;
}

/** Only the initialiser writes to the variable, so it always holds that value. */
function isNeverReassigned(variable) {
  return Boolean(variable) && variable.references.every((ref) => ref.init || !ref.isWrite());
}

/**
 * The direct calls of a function variable, following plain aliases
 * (`const doSave = save`). An alias that is reassigned later
 * (`let run = save; run = other`) may call something else, so it is not
 * followed and counts as an escape. `escapeNodes` lists the identifiers
 * where the function escapes. `escapes` is true when the function is used any
 * other way (passed on, returned, stored), so callers we cannot see exist.
 */
function callsOf(context, variable, seen = new Set()) {
  const result = { calls: [], escapes: false, escapeNodes: [] };
  if (!variable || seen.has(variable)) return result;
  seen.add(variable);
  for (const ref of variable.references) {
    if (ref.init) continue;
    const id = ref.identifier;
    const parent = id.parent;
    if (parent.type === 'CallExpression' && parent.callee === id) {
      result.calls.push(parent);
    } else if (
      parent.type === 'VariableDeclarator' &&
      parent.init === id &&
      parent.id.type === 'Identifier' &&
      isNeverReassigned(getDeclaredVariables(context, parent)[0])
    ) {
      const [alias] = getDeclaredVariables(context, parent);
      const inner = callsOf(context, alias, seen);
      result.calls.push(...inner.calls);
      result.escapes ||= inner.escapes;
      result.escapeNodes.push(...inner.escapeNodes);
    } else {
      result.escapes = true;
      result.escapeNodes.push(id);
    }
  }
  return result;
}

/** Skip wrappers that do not change what the value is. */
function climb(node) {
  let current = node;
  for (;;) {
    const parent = current.parent;
    if (!parent) return current;
    if (
      parent.type === 'AwaitExpression' ||
      TS_WRAPPERS.has(parent.type) ||
      parent.type === 'ChainExpression' ||
      (parent.type === 'SequenceExpression' && parent.expressions.at(-1) === current) ||
      // `cond && await save()`: the right operand is what the expression yields.
      (parent.type === 'LogicalExpression' && parent.right === current)
    ) {
      current = parent;
      continue;
    }
    const outer = passThroughCall(current);
    if (outer) {
      current = outer;
      continue;
    }
    return current;
  }
}

/**
 * How the result of a call (a promise of `{ data, errors }`) is used:
 * 'discarded' when nothing receives it, 'unread' when it is received but
 * its errors are never read, 'handled' otherwise.
 */
function resultUsage(context, callNode) {
  const top = climb(callNode);
  const parent = top.parent;
  if (!parent) return 'handled';
  const unread = (reads) => (reads ? 'handled' : 'unread');

  // `await mutate();` / `mutate();` / `void mutate();`
  if (parent.type === 'ExpressionStatement') return 'discarded';
  if (parent.type === 'UnaryExpression' && parent.operator === 'void') return 'discarded';

  // `const { data } = await mutate();` / `const result = await mutate();`
  if (parent.type === 'VariableDeclarator' && parent.init === top) {
    if (parent.id.type === 'Identifier') {
      const [variable] = getDeclaredVariables(context, parent);
      return unread(variableReadsErrors(context, variable));
    }
    return unread(patternReadsErrors(context, parent.id));
  }
  if (parent.type === 'AssignmentExpression' && parent.right === top) {
    return parent.left.type === 'ObjectPattern' && !patternReadsErrors(context, parent.left) ? 'unread' : 'handled';
  }

  // `mutate().then((result) => ...)`
  if (parent.type === 'MemberExpression' && parent.object === top && !parent.computed) {
    const method = parent.property.name;
    const call = parent.parent;
    if (method === 'then' && call.type === 'CallExpression' && call.callee === parent) {
      const callback = call.arguments[0];
      if (callback && (callback.type === 'ArrowFunctionExpression' || callback.type === 'FunctionExpression')) {
        const param = callback.params[0];
        if (!param) return 'unread';
        if (param.type === 'Identifier') {
          const variable = getDeclaredVariables(context, callback).find((v) => v.name === param.name);
          return unread(variableReadsErrors(context, variable));
        }
        return unread(patternReadsErrors(context, param));
      }
    }
    return 'handled';
  }

  // `onClick={() => mutate()}`: the arrow returns the result to a caller that drops it.
  if (parent.type === 'ArrowFunctionExpression' && parent.body === top) {
    return returnIsDiscarded(parent) ? 'discarded' : 'handled';
  }
  // `onClick={function () { return mutate(); }}`: the same, with a block body.
  if (parent.type === 'ReturnStatement') {
    const fn = enclosingFunction(parent);
    return fn && returnIsDiscarded(fn) ? 'discarded' : 'handled';
  }

  // `Promise.all([mutate(), ...])`
  if (parent.type === 'ArrayExpression') return combinedUsage(context, parent, top);

  // Returned, passed on, stored in an object, used in JSX: someone else decides.
  return 'handled';
}

const FUNCTION_TYPES = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'FunctionDeclaration']);

function enclosingFunction(node) {
  let current = node.parent;
  while (current && !FUNCTION_TYPES.has(current.type)) current = current.parent;
  return current ?? null;
}

const PROMISE_COMBINATORS = new Set(['all', 'allSettled', 'any', 'race']);

/**
 * A call inside the array literal handed to Promise.all / allSettled / any /
 * race. any and race resolve with one of the results, so their usage is the
 * usage of the combined call. all and allSettled resolve with an array:
 *
 * - discarded (`await Promise.all([save()])`): the errors are lost;
 * - destructured by position (`const [a] = await Promise.all([save()])`):
 *   with all, the element is the result and is checked like one; with
 *   allSettled, an element that is used at all counts as inspected;
 * - kept whole (`const results = await Promise.allSettled(...)`): read if
 *   the variable is used at all;
 * - anything else: handed on, so 'handled'.
 */
function combinedUsage(context, array, element) {
  const call = array.parent;
  const callee = call?.callee;
  if (call?.type !== 'CallExpression' || call.arguments[0] !== array) return 'handled';
  if (
    callee.type !== 'MemberExpression' ||
    callee.computed ||
    callee.object.type !== 'Identifier' ||
    callee.object.name !== 'Promise' ||
    !PROMISE_COMBINATORS.has(callee.property.name)
  ) {
    return 'handled';
  }
  const method = callee.property.name;
  if (method === 'any' || method === 'race') return resultUsage(context, call);

  const top = climb(call);
  const parent = top.parent;
  if (parent?.type === 'ExpressionStatement') return 'discarded';
  if (parent?.type === 'UnaryExpression' && parent.operator === 'void') return 'discarded';
  if (parent?.type === 'ArrowFunctionExpression' && parent.body === top) {
    return returnIsDiscarded(parent) ? 'discarded' : 'handled';
  }
  if (parent?.type !== 'VariableDeclarator' || parent.init !== top) return 'handled';

  const target = parent.id;
  if (target.type === 'Identifier') return bindingIsRead(context, target) ? 'handled' : 'unread';
  if (target.type !== 'ArrayPattern') return 'handled';
  // A spread in the array, or a rest in the pattern, shifts the positions.
  if (array.elements.some((e) => e?.type === 'SpreadElement')) return 'handled';
  const index = array.elements.indexOf(element);
  const slots = target.elements.slice(0, index + 1);
  if (slots.some((e) => e?.type === 'RestElement')) return 'handled';
  const slot = target.elements[index];
  if (!slot) return 'unread';
  if (method === 'allSettled') return bindingIsRead(context, slot) ? 'handled' : 'unread';
  if (slot.type === 'Identifier') return variableReadsErrors(context, findVariable(context, slot)) ? 'handled' : 'unread';
  return patternReadsErrors(context, slot) ? 'handled' : 'unread';
}

const DISCARDING_CALLEES = new Set(['addEventListener', 'setTimeout', 'setInterval']);

/**
 * Whether whoever calls this function (an arrow, or a reference such as
 * `save` in `<button onClick={save}>`) drops its return value. Only cases
 * that are certain: an event handler prop (`onClick={...}`) on a DOM element
 * such as `<button>`, or a callback to addEventListener / setTimeout /
 * setInterval. A component's `on*` prop (`<ConfirmButton onConfirm={...}>`)
 * may await what the handler returns, and a function that is stored,
 * returned or passed anywhere else may have its result read, so those are not.
 */
function returnIsDiscarded(fn) {
  const parent = fn?.parent;
  if (parent?.type === 'JSXExpressionContainer') {
    const attr = parent.parent;
    const element = attr?.parent;
    return (
      attr?.type === 'JSXAttribute' &&
      attr.value === parent &&
      attr.name.type === 'JSXIdentifier' &&
      /^on[A-Z]/.test(attr.name.name) &&
      element?.type === 'JSXOpeningElement' &&
      element.name.type === 'JSXIdentifier' &&
      /^[a-z]/.test(element.name.name)
    );
  }
  if (parent?.type === 'CallExpression' && parent.arguments.includes(fn)) {
    return DISCARDING_CALLEES.has(calleeName(parent));
  }
  return false;
}

/**
 * The defaultOptions of an ApolloClient created in this file with
 * `new ApolloClient({ defaultOptions: { ... } })`. Returns which of
 * `watchQuery` (query hooks), `query` (client.query) and `mutate`
 * (mutation hooks, client.mutate) default to errorPolicy 'all'. A client
 * created in another file is not seen: use assumeErrorPolicyAll for that.
 */
function clientDefaults(context) {
  const result = { watchQuery: false, query: false, mutate: false };
  const sourceCode = getSourceCode(context);
  if (!sourceCode.text.includes('ApolloClient')) return result;
  const keys = sourceCode.visitorKeys ?? {};
  const stack = [sourceCode.ast];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node.type === 'NewExpression' && calleeName(node) === 'ApolloClient') {
      const config = node.arguments[0] && unwrapTS(node.arguments[0]);
      const defaults = findProperty(config, 'defaultOptions');
      const defaultsObject = defaults && unwrapTS(defaults.value);
      for (const key of Object.keys(result)) {
        const entry = findProperty(defaultsObject, key);
        if (entry && readErrorPolicy(unwrapTS(entry.value)) === 'all') result[key] = true;
      }
    }
    for (const key of keys[node.type] ?? []) {
      const child = node[key];
      if (Array.isArray(child)) {
        for (const item of child) if (item) stack.push(item);
      } else if (child && typeof child.type === 'string') {
        stack.push(child);
      }
    }
  }
  return result;
}

module.exports = {
  clientDefaults,
  assumedApolloHook,
  modulePatterns,
  hookOrigin,
  calleeName,
  callsOf,
  hookKind,
  hookOptionsArg,
  climb,
  findProperty,
  getDeclaredVariables,
  getSourceCode,
  hasProperty,
  isReadableOptions,
  mayHaveProperty,
  patternReadsErrors,
  readErrorPolicy,
  resultUsage,
  returnIsDiscarded,
  unwrapTS,
  variableReadsErrors,
};
