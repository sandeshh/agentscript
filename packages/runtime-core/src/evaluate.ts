/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import type {
  JsonValue,
  PortableExpression,
  PortableScope,
} from '@agentscript/portable-schema';
import type { EvaluationContext } from './types.js';

export type RuntimeValue = JsonValue | undefined;

export function evaluateExpression(
  expression: PortableExpression,
  context: EvaluationContext
): RuntimeValue {
  switch (expression.op) {
    case 'literal':
      return expression.value;
    case 'get':
      return readPath(scopeValue(expression.scope, context), expression.path);
    case 'unary': {
      const operand = evaluateExpression(expression.operand, context);
      switch (expression.operator) {
        case 'not':
          return !isTruthy(operand);
        case 'negative':
          return -toNumber(operand);
        case 'positive':
          return toNumber(operand);
      }
    }
    case 'binary': {
      if (expression.operator === 'and') {
        return (
          isTruthy(evaluateExpression(expression.left, context)) &&
          isTruthy(evaluateExpression(expression.right, context))
        );
      }
      if (expression.operator === 'or') {
        return (
          isTruthy(evaluateExpression(expression.left, context)) ||
          isTruthy(evaluateExpression(expression.right, context))
        );
      }
      const left = evaluateExpression(expression.left, context);
      const right = evaluateExpression(expression.right, context);
      switch (expression.operator) {
        case 'add':
          if (typeof left === 'string' && typeof right === 'string') {
            return left + right;
          }
          if (Array.isArray(left) && Array.isArray(right)) {
            return [...left, ...right];
          }
          return toNumber(left) + toNumber(right);
        case 'subtract':
          return toNumber(left) - toNumber(right);
        case 'multiply':
          return toNumber(left) * toNumber(right);
        case 'divide':
          return toNumber(left) / toNumber(right);
        case 'modulo':
          return toNumber(left) % toNumber(right);
      }
      break;
    }
    case 'compare': {
      const left = evaluateExpression(expression.left, context);
      const right = evaluateExpression(expression.right, context);
      switch (expression.operator) {
        case 'eq':
        case 'is':
          return equalValues(left, right);
        case 'ne':
        case 'isNot':
          return !equalValues(left, right);
        case 'lt':
          return compareValues(left, right) < 0;
        case 'lte':
          return compareValues(left, right) <= 0;
        case 'gt':
          return compareValues(left, right) > 0;
        case 'gte':
          return compareValues(left, right) >= 0;
        case 'in':
          return containsValue(right, left);
        case 'notIn':
          return !containsValue(right, left);
      }
    }
    case 'list':
      return expression.items.map(
        item => evaluateExpression(item, context) ?? null
      );
    case 'object':
      return Object.fromEntries(
        Object.entries(expression.entries).map(([key, value]) => [
          key,
          evaluateExpression(value, context) ?? null,
        ])
      );
    case 'call':
      return callBuiltin(
        expression.function,
        expression.arguments.map(argument =>
          evaluateExpression(argument, context)
        )
      );
    case 'conditional':
      return evaluateExpression(
        isTruthy(evaluateExpression(expression.condition, context))
          ? expression.whenTrue
          : expression.whenFalse,
        context
      );
  }
  throw new Error(`Unsupported expression operation.`);
}

export function isTruthy(value: RuntimeValue): boolean {
  if (value === undefined || value === null || value === false) return false;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  if (typeof value === 'string' || Array.isArray(value))
    return value.length > 0;
  return true;
}

function scopeValue(
  scope: PortableScope,
  context: EvaluationContext
): RuntimeValue {
  switch (scope) {
    case 'state':
      return context.state;
    case 'system':
      return context.system;
    case 'input':
      return context.input;
    case 'actionOutput':
      return context.actionOutput;
    case 'context':
      return context.context;
    default:
      return undefined;
  }
}

function readPath(
  root: RuntimeValue,
  path: Array<string | number>
): RuntimeValue {
  let current: RuntimeValue = root;
  for (const segment of path) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current) && typeof segment === 'number') {
      current = current[segment];
    } else if (
      typeof current === 'object' &&
      !Array.isArray(current) &&
      typeof segment === 'string'
    ) {
      current = current[segment];
    } else {
      return undefined;
    }
  }
  return current;
}

function toNumber(value: RuntimeValue): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  throw new TypeError(`Expected a numeric value, received ${typeof value}.`);
}

function equalValues(left: RuntimeValue, right: RuntimeValue): boolean {
  if (
    (left && typeof left === 'object') ||
    (right && typeof right === 'object')
  ) {
    return JSON.stringify(left) === JSON.stringify(right);
  }
  return Object.is(left, right);
}

function compareValues(left: RuntimeValue, right: RuntimeValue): number {
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right;
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return left.localeCompare(right);
  }
  throw new TypeError('Values are not order-comparable.');
}

function containsValue(container: RuntimeValue, value: RuntimeValue): boolean {
  if (typeof container === 'string' && typeof value === 'string') {
    return container.includes(value);
  }
  if (Array.isArray(container)) {
    return container.some(item => equalValues(item, value));
  }
  if (
    container &&
    typeof container === 'object' &&
    !Array.isArray(container) &&
    typeof value === 'string'
  ) {
    return value in container;
  }
  return false;
}

function callBuiltin(name: string, args: RuntimeValue[]): RuntimeValue {
  switch (name) {
    case 'len': {
      const value = args[0];
      if (typeof value === 'string' || Array.isArray(value))
        return value.length;
      if (value && typeof value === 'object') return Object.keys(value).length;
      return 0;
    }
    case 'str':
      return renderValue(args[0]);
    case 'int':
      return Math.trunc(toNumber(args[0]));
    case 'float':
      return toNumber(args[0]);
    case 'bool':
      return isTruthy(args[0]);
    default:
      throw new Error(`Unsupported portable builtin '${name}'.`);
  }
}

export function renderValue(value: RuntimeValue): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
