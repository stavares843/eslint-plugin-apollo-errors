// Shared AST helpers. Everything is syntactic (no type information), so the rules also run on plain JavaScript.
import type { AstNode, Context, RuleOptions, Scope, SourceCodeLike, Variable } from './types';

export type ErrorPolicy = string | null;
export type Usage = 'handled' | 'unread' | 'discarded';
export type HookKind = 'mutation' | 'query' | 'lazyQuery';
export type HookOrigin = 'custom' | 'apollo' | 'codegen';

export interface KindOptions {
  extraMutationHooks?: string[];
  extraQueryHooks?: string[];
  codegen?: boolean;
}

export interface ModulePatterns {
  codegen: RegExp[];
  apollo: RegExp[];
}

export interface Calls {
  calls: AstNode[];
  escapes: boolean;
  escapeNodes: AstNode[];
}

const ERROR_KEYS = new Set(['error', 'errors']);

export function getSourceCode(context: Context): SourceCodeLike {
  return context.sourceCode ?? context.getSourceCode!();
}

export function getDeclaredVariables(context: Context, node: AstNode): Variable[] {
  const sourceCode = getSourceCode(context);
  return sourceCode.getDeclaredVariables
    ? sourceCode.getDeclaredVariables(node)
    : context.getDeclaredVariables!(node);
}

/** `foo` and `Apollo.foo` both count as a call to `foo`. */
export function calleeName(node: AstNode): string | null {
  const callee = node.callee;
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
    return callee.property.name;
  }
  return null;
}

const TS_WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion']);

/** `x as const`, `x satisfies T`, `x!` and `<T>x` are all just `x`. */
export function unwrapTS(node: AstNode): AstNode;
export function unwrapTS(node: AstNode | null | undefined): AstNode | null | undefined;
export function unwrapTS(node: AstNode | null | undefined): AstNode | null | undefined {
  let current = node;
  while (current && TS_WRAPPERS.has(current.type)) current = current.expression;
  return current;
}

/** Apollo's hooks take options second (`useMutation(DOC, options)`), codegen hooks first. */
export function hookOptionsArg(node: AstNode): AstNode | null {
  return (node.arguments as AstNode[]).slice(0, 2).map((a) => unwrapTS(a)).find((a) => a.type === 'ObjectExpression') ?? null;
}

const CODEGEN_MUTATION = /^use[A-Z]\w*Mutation$/;
const CODEGEN_LAZY_QUERY = /^use[A-Z]\w*LazyQuery$/;
const CODEGEN_QUERY = /^use[A-Z]\w*(Query|Subscription)$/;

export function hookKind(
  name: string | null,
  { extraMutationHooks = [], extraQueryHooks = [], codegen = true }: KindOptions = {},
): HookKind | null {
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

/** 'custom' (listed in `hooks`), 'apollo' (Apollo's own name) or 'codegen' (matched by name). */
export function hookOrigin(name: string, { extraMutationHooks = [], extraQueryHooks = [] }: KindOptions = {}): HookOrigin {
  if (extraMutationHooks.includes(name) || extraQueryHooks.includes(name)) return 'custom';
  return APOLLO_HOOKS.has(name) ? 'apollo' : 'codegen';
}

function getScope(context: Context, node: AstNode): Scope {
  const sourceCode = getSourceCode(context);
  return sourceCode.getScope ? sourceCode.getScope(node) : context.getScope!();
}

type Binding = { kind: 'import'; source: string } | { kind: 'local' } | { kind: 'none' };

/** Where the hook is bound. 'none' means a global or a test snippet; for `Apollo.useQuery` the namespace is looked up. */
function hookBinding(context: Context, callNode: AstNode): Binding {
  const callee = callNode.callee;
  const id = callee.type === 'MemberExpression' ? callee.object : callee;
  if (id.type !== 'Identifier') return { kind: 'local' };
  for (let scope: Scope | null = getScope(context, callNode); scope; scope = scope.upper) {
    const variable = scope.set.get(id.name);
    if (!variable) continue;
    if (variable.defs.length === 0) return { kind: 'none' };
    const source = importSource(variable.defs[0]);
    return source === null ? { kind: 'local' } : { kind: 'import', source };
  }
  return { kind: 'none' };
}

/** `require('m')` with a literal module name: the name, else null. */
function requireSource(node: AstNode | null | undefined): string | null {
  const call = unwrapTS(node);
  if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' || call.callee.name !== 'require') return null;
  const arg = call.arguments[0];
  return arg?.type === 'Literal' && typeof arg.value === 'string' ? arg.value : null;
}

/** The module a definition imports from, or null when it is a local binding. */
function importSource(def: Variable['defs'][number]): string | null {
  // CommonJS: `const { useQuery } = require('m')` and `const Apollo = require('m')`.
  if (def.type === 'Variable' && def.node.type === 'VariableDeclarator') {
    const id = def.node.id;
    const direct =
      id.type === 'Identifier' ||
      (id.type === 'ObjectPattern' && id.properties.some((p: AstNode) => p.type === 'Property' && p.value === def.name));
    return direct ? requireSource(def.node.init) : null;
  }
  if (def.type !== 'ImportBinding') return null;
  // TypeScript `import X = require('m')` and `import X = Some.Namespace`.
  if (def.node.type === 'TSImportEqualsDeclaration') {
    const ref = def.node.moduleReference;
    if (ref.type === 'TSExternalModuleReference' && ref.expression.type === 'Literal') return String(ref.expression.value);
    return null;
  }
  return def.parent!.source.value;
}

// GraphQL Code Generator's usual output folders. Other codegen can write there too, hence `codegenModules`.
const DEFAULT_CODEGEN_MODULES = ['(^|/)generated(/|$)', '(^|/)__generated__(/|$)'];

/** The compiled `codegenModules` and `apolloModules` options. */
export function modulePatterns(options: RuleOptions): ModulePatterns {
  return {
    codegen: compilePatterns('codegenModules', options.codegenModules ?? DEFAULT_CODEGEN_MODULES),
    apollo: compilePatterns('apolloModules', options.apolloModules ?? []),
  };
}

/** Names the option and entry when one is not a valid regular expression. */
function compilePatterns(option: string, sources: string[]): RegExp[] {
  return sources.map((source) => {
    try {
      return new RegExp(source);
    } catch (error) {
      throw new Error(
        `apollo-errors: invalid regular expression in ${option}: ${JSON.stringify(source)} (${(error as Error).message})`,
      );
    }
  });
}

/** Packages that export Apollo's hooks: Apollo Client 3+ and the Apollo 2 era packages. */
function isApolloModule(source: string): boolean {
  return (
    source === '@apollo/client' ||
    source.startsWith('@apollo/client/') ||
    source === '@apollo/react-hooks' ||
    source === 'react-apollo'
  );
}

/**
 * Whether `assumeErrorPolicyAll` applies. Many non-Apollo hooks share these names, so without a literal
 * errorPolicy the hook must come from `hooks`, an Apollo (or `apolloModules`) import, or a `codegenModules` import.
 */
export function assumedApolloHook(context: Context, callNode: AstNode, origin: HookOrigin, patterns: ModulePatterns): boolean {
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
function propertyKeyName(prop: AstNode): string | null {
  if (prop.type !== 'Property') return null;
  const key = prop.key;
  if (!prop.computed && key.type === 'Identifier') return key.name;
  if (key.type === 'Literal') return String(key.value);
  if (prop.computed && key.type === 'TemplateLiteral' && key.expressions.length === 0) return key.quasis[0].value.cooked;
  return null;
}

export function findProperty(objectNode: AstNode | null | undefined, name: string): AstNode | null {
  if (!objectNode || objectNode.type !== 'ObjectExpression') return null;
  return (objectNode.properties as AstNode[]).find((p) => propertyKeyName(p) === name) ?? null;
}

/** 'all', 'ignore', 'none', null when unset, or 'unknown' when set to something not readable statically. */
export function readErrorPolicy(objectNode: AstNode | null | undefined): ErrorPolicy {
  const prop = findProperty(objectNode, 'errorPolicy');
  if (!prop) return hasOpaqueEntry(objectNode) ? 'unknown' : null;
  // `{ errorPolicy: 'all', ...rest }`: the spread may override it.
  const properties = objectNode!.properties as AstNode[];
  const index = properties.indexOf(prop);
  if (properties.slice(index + 1).some(isOpaque)) return 'unknown';
  const value = unwrapTS(prop.value as AstNode);
  if (value.type === 'Literal' && typeof value.value === 'string') return value.value;
  if (value.type === 'TemplateLiteral' && value.expressions.length === 0) return value.quasis[0].value.cooked;
  return 'unknown';
}

export function hasProperty(objectNode: AstNode | null | undefined, name: string): boolean {
  return findProperty(objectNode, name) !== null;
}

/** A spread, or a computed key we cannot read: it could hold any property. */
function isOpaque(prop: AstNode): boolean {
  if (prop.type === 'SpreadElement') return true;
  return prop.type === 'Property' && propertyKeyName(prop) === null;
}

function hasOpaqueEntry(objectNode: AstNode | null | undefined): boolean {
  return Boolean(objectNode && objectNode.type === 'ObjectExpression' && objectNode.properties.some(isOpaque));
}

/** Sets `name`, or may set it through a spread or a computed key. */
export function mayHaveProperty(objectNode: AstNode | null | undefined, name: string): boolean {
  return hasProperty(objectNode, name) || hasOpaqueEntry(objectNode);
}

/** No options, or an object literal without spreads. `save(opts)` or `save({ ...o })` may carry onError. */
export function isReadableOptions(node: AstNode | null | undefined): boolean {
  if (!node) return true;
  const options = unwrapTS(node);
  return options.type === 'ObjectExpression' && !hasOpaqueEntry(options);
}

/** The variable an identifier refers to or declares, looked up through the scopes. */
function findVariable(context: Context, id: AstNode): Variable | null {
  for (let scope: Scope | null = getScope(context, id); scope; scope = scope.upper) {
    const variable = scope.set.get(id.name);
    if (variable) return variable;
  }
  return null;
}

/**
 * A destructured `{ error }` only counts if its variable is read; nested patterns count if any binding is.
 * Other targets (`({ error: this.err } = ...)`) store the value, so they count as read.
 */
function bindingIsRead(context: Context, node: AstNode | null | undefined): boolean {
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
      return node.properties.some((p: AstNode) => bindingIsRead(context, p.type === 'RestElement' ? p.argument : p.value));
    case 'ArrayPattern':
      return node.elements.some((e: AstNode | null) => bindingIsRead(context, e));
    default:
      return true;
  }
}

/** Binds `error`/`errors` to a variable that is read, or keeps them in a `...rest` that reads or passes them on. */
export function patternReadsErrors(context: Context, pattern: AstNode | null | undefined): boolean {
  if (!pattern) return false;
  if (pattern.type === 'AssignmentPattern') return patternReadsErrors(context, pattern.left);
  if (pattern.type !== 'ObjectPattern') return true; // an identifier or array pattern: checked elsewhere
  return pattern.properties.some((p: AstNode) => {
    if (p.type === 'RestElement') {
      if (p.argument.type !== 'Identifier') return true;
      return variableReadsErrors(context, findVariable(context, p.argument));
    }
    return ERROR_KEYS.has(propertyKeyName(p)!) && bindingIsRead(context, p.value);
  });
}

/** Some reference reads `.error`/`.errors`, or lets the value escape so someone else may read it. */
export function variableReadsErrors(context: Context, variable: Variable | null | undefined): boolean {
  if (!variable) return true;
  return variable.references.some((ref) => {
    if (ref.init) return false;
    const id = ref.identifier;
    const parent = id.parent!;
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

/** `promise.catch(fn)` / `.finally(fn)` resolve with the same value: returns the outer call, or null. */
function passThroughCall(node: AstNode): AstNode | null {
  const member = node.parent;
  if (member?.type !== 'MemberExpression' || member.object !== node || member.computed) return null;
  if (!PASS_THROUGH_METHODS.has(member.property.name)) return null;
  const call = member.parent;
  return call?.type === 'CallExpression' && call.callee === member ? call : null;
}

/** Only the initialiser writes to the variable, so it always holds that value. */
function isNeverReassigned(variable: Variable | undefined): boolean {
  return Boolean(variable) && variable!.references.every((ref) => ref.init || !ref.isWrite());
}

/**
 * Direct calls of a function variable, following never-reassigned aliases (`const doSave = save`).
 * Any other use is an escape, listed in `escapeNodes`, since callers we cannot see may exist.
 */
export function callsOf(context: Context, variable: Variable | null | undefined, seen = new Set<Variable>()): Calls {
  const result: Calls = { calls: [], escapes: false, escapeNodes: [] };
  if (!variable || seen.has(variable)) return result;
  seen.add(variable);
  for (const ref of variable.references) {
    if (ref.init) continue;
    const id = ref.identifier;
    const parent = id.parent!;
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
export function climb(node: AstNode): AstNode {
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

/** How a call's result (a promise of `{ data, errors }`) is used. */
export function resultUsage(context: Context, callNode: AstNode): Usage {
  const top = climb(callNode);
  const parent = top.parent;
  if (!parent) return 'handled';
  const unread = (reads: boolean): Usage => (reads ? 'handled' : 'unread');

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
    const call = parent.parent!;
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

function enclosingFunction(node: AstNode): AstNode | null {
  let current = node.parent;
  while (current && !FUNCTION_TYPES.has(current.type)) current = current.parent;
  return current ?? null;
}

const PROMISE_COMBINATORS = new Set(['all', 'allSettled', 'any', 'race']);

/**
 * A call inside the array handed to a Promise combinator. any/race take the combined call's usage;
 * all/allSettled are checked per destructured slot, and a whole-array variable counts if used at all.
 */
function combinedUsage(context: Context, array: AstNode, element: AstNode): Usage {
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
  if (array.elements.some((e: AstNode | null) => e?.type === 'SpreadElement')) return 'handled';
  const index = array.elements.indexOf(element);
  const slots = target.elements.slice(0, index + 1);
  if (slots.some((e: AstNode | null) => e?.type === 'RestElement')) return 'handled';
  const slot = target.elements[index];
  if (!slot) return 'unread';
  if (method === 'allSettled') return bindingIsRead(context, slot) ? 'handled' : 'unread';
  if (slot.type === 'Identifier') return variableReadsErrors(context, findVariable(context, slot)) ? 'handled' : 'unread';
  return patternReadsErrors(context, slot) ? 'handled' : 'unread';
}

const DISCARDING_CALLEES = new Set(['addEventListener', 'setTimeout', 'setInterval']);

/**
 * Only certain cases: an `on*` prop on a DOM element, or an addEventListener/setTimeout/setInterval callback.
 * A component's `on*` prop may await the result, so it does not count.
 */
export function returnIsDiscarded(fn: AstNode | null | undefined): boolean {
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
    return DISCARDING_CALLEES.has(calleeName(parent)!);
  }
  return false;
}

export interface ClientDefaults {
  watchQuery: boolean;
  query: boolean;
  mutate: boolean;
}

/** Which defaultOptions of a `new ApolloClient(...)` in this file set errorPolicy 'all'. Other files are not seen. */
export function clientDefaults(context: Context): ClientDefaults {
  const result: ClientDefaults = { watchQuery: false, query: false, mutate: false };
  const sourceCode = getSourceCode(context);
  if (!sourceCode.text.includes('ApolloClient')) return result;
  const keys = sourceCode.visitorKeys ?? {};
  const stack: AstNode[] = [sourceCode.ast];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.type === 'NewExpression' && calleeName(node) === 'ApolloClient') {
      const config = node.arguments[0] && unwrapTS(node.arguments[0]);
      const defaults = findProperty(config, 'defaultOptions');
      const defaultsObject = defaults && unwrapTS(defaults.value);
      for (const key of Object.keys(result) as (keyof ClientDefaults)[]) {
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
