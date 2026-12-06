// AST nodes come from espree or @typescript-eslint/parser (TS and JSX nodes included), so they stay loosely typed.
export type AstNode = { type: string; parent?: AstNode | null; [key: string]: any };

export interface Reference {
  identifier: AstNode;
  init?: boolean | null;
  isRead(): boolean;
  isWrite(): boolean;
}

export interface Variable {
  name: string;
  defs: { type: string; name: AstNode; node: AstNode; parent?: AstNode | null }[];
  references: Reference[];
}

export interface Scope {
  set: Map<string, Variable>;
  upper: Scope | null;
}

export interface SourceCodeLike {
  text: string;
  ast: AstNode;
  visitorKeys?: Record<string, string[]>;
  getDeclaredVariables?(node: AstNode): Variable[];
  getScope?(node: AstNode): Scope;
}

/** The parts of a rule context used here, including the ESLint 8 methods that 9 removed. */
export interface Context {
  options: unknown[];
  sourceCode?: SourceCodeLike;
  getSourceCode?(): SourceCodeLike;
  getDeclaredVariables?(node: AstNode): Variable[];
  getScope?(): Scope;
  cwd?: string;
  getCwd?(): string;
  filename?: string;
  getFilename?(): string;
  report(descriptor: { node: AstNode; messageId: string; data?: Record<string, string> }): void;
}

export interface RuleOptions {
  assumeErrorPolicyAll?: boolean;
  codegenHooks?: boolean;
  hooks?: string[];
  codegenModules?: string[];
  apolloModules?: string[];
  apolloClientVersion?: 3 | 4;
}
