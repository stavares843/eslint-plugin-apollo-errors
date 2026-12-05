'use strict';

// Run ESLint's RuleTester under node:test.
const test = require('node:test');
const { RuleTester } = require('eslint');

RuleTester.describe = (text, fn) => test.describe(text, fn);
RuleTester.it = (text, fn) => test.it(text, fn);
RuleTester.itOnly = (text, fn) => test.it(text, { only: true }, fn);
