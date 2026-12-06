// The few Node APIs the plugin uses, declared here so @types/node is not needed.
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
}
declare module 'node:path' {
  export function join(...parts: string[]): string;
  export function dirname(path: string): string;
  export function resolve(...parts: string[]): string;
}
declare const process: { cwd(): string };
declare function require(id: string): unknown;
