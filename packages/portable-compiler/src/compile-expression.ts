/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import {
  AtIdentifier,
  BinaryExpression,
  BooleanLiteral,
  CallExpression,
  ComparisonExpression,
  DictLiteral,
  Identifier,
  ListLiteral,
  MemberExpression,
  NoneLiteral,
  NumberLiteral,
  StringLiteral,
  TernaryExpression,
  UnaryExpression,
} from '@agentscript/language';
import type { Expression } from '@agentscript/language';
import type {
  JsonValue,
  PortableExpression,
  PortableScope,
} from '@agentscript/portable-schema';
import type { PortableCompilerContext } from './context.js';

const binaryOperators = {
  '+': 'add',
  '-': 'subtract',
  '*': 'multiply',
  '/': 'divide',
  and: 'and',
  or: 'or',
} as const;

const unaryOperators = {
  not: 'not',
  '-': 'negative',
  '+': 'positive',
} as const;

const comparisonOperators = {
  '==': 'eq',
  '!=': 'ne',
  '<': 'lt',
  '<=': 'lte',
  '>': 'gt',
  '>=': 'gte',
  is: 'is',
  'is not': 'isNot',
} as const;

const scopeMap: Record<string, PortableScope | undefined> = {
  variables: 'state',
  outputs: 'actionOutput',
  system_variables: 'system',
  input: 'input',
  context: 'context',
};

export function compileExpression(
  expression: Expression,
  ctx: PortableCompilerContext
): PortableExpression {
  if (expression instanceof StringLiteral) {
    return { op: 'literal', value: expression.value };
  }
  if (expression instanceof NumberLiteral) {
    return { op: 'literal', value: expression.value };
  }
  if (expression instanceof BooleanLiteral) {
    return { op: 'literal', value: expression.value };
  }
  if (expression instanceof NoneLiteral) {
    return { op: 'literal', value: null };
  }

  const reference = decomposePortableReference(expression);
  if (reference) {
    const scope = scopeMap[reference.namespace];
    if (scope) {
      return { op: 'get', scope, path: reference.path };
    }
    ctx.error(
      `Unsupported reference namespace '@${reference.namespace}'.`,
      'portable-expression-reference'
    );
    return { op: 'literal', value: null };
  }

  if (expression instanceof BinaryExpression) {
    return {
      op: 'binary',
      operator: binaryOperators[expression.operator],
      left: compileExpression(expression.left, ctx),
      right: compileExpression(expression.right, ctx),
    };
  }
  if (expression instanceof UnaryExpression) {
    return {
      op: 'unary',
      operator: unaryOperators[expression.operator],
      operand: compileExpression(expression.operand, ctx),
    };
  }
  if (expression instanceof ComparisonExpression) {
    const operator = comparisonOperators[expression.operator];
    if (!operator) {
      ctx.error(
        `Unsupported comparison operator '${expression.operator}'.`,
        'portable-expression-operator'
      );
      return { op: 'literal', value: false };
    }
    return {
      op: 'compare',
      operator,
      left: compileExpression(expression.left, ctx),
      right: compileExpression(expression.right, ctx),
    };
  }
  if (expression instanceof ListLiteral) {
    return {
      op: 'list',
      items: expression.elements.map(element =>
        compileExpression(element, ctx)
      ),
    };
  }
  if (expression instanceof DictLiteral) {
    const entries: Record<string, PortableExpression> = {};
    for (const entry of expression.entries) {
      const key = literalKey(entry.key);
      if (key === undefined) {
        ctx.error(
          'Portable object keys must be string literals or identifiers.',
          'portable-object-key'
        );
        continue;
      }
      entries[key] = compileExpression(entry.value, ctx);
    }
    return { op: 'object', entries };
  }
  if (expression instanceof CallExpression) {
    if (!(expression.func instanceof Identifier)) {
      ctx.error(
        'Portable function calls require a named builtin.',
        'portable-call-target'
      );
      return { op: 'literal', value: null };
    }
    return {
      op: 'call',
      function: expression.func.name,
      arguments: expression.args.map(argument =>
        compileExpression(argument, ctx)
      ),
    };
  }
  if (expression instanceof TernaryExpression) {
    return {
      op: 'conditional',
      condition: compileExpression(expression.condition, ctx),
      whenTrue: compileExpression(expression.consequence, ctx),
      whenFalse: compileExpression(expression.alternative, ctx),
    };
  }
  if (expression instanceof Identifier) {
    return { op: 'literal', value: expression.name };
  }
  if (expression instanceof AtIdentifier) {
    ctx.error(
      `Incomplete portable reference '@${expression.name}'.`,
      'portable-expression-reference'
    );
    return { op: 'literal', value: null };
  }

  ctx.error(
    `Unsupported expression '${expression.__kind}'.`,
    'portable-expression-unsupported'
  );
  return { op: 'literal', value: null };
}

export function decomposePortableReference(
  expression: unknown
): { namespace: string; path: string[] } | null {
  const path: string[] = [];
  let current = expression;
  while (current instanceof MemberExpression) {
    path.unshift(current.property);
    current = current.object;
  }
  if (!(current instanceof AtIdentifier) || path.length === 0) return null;
  return { namespace: current.name, path };
}

function literalKey(expression: Expression): string | undefined {
  if (expression instanceof StringLiteral) return expression.value;
  if (expression instanceof Identifier) return expression.name;
  return undefined;
}

export function expressionToJsonValue(
  expression: PortableExpression
): JsonValue | undefined {
  return expression.op === 'literal' ? expression.value : undefined;
}
