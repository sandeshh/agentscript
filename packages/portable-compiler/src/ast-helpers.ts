/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import {
  BooleanLiteral,
  Identifier,
  StringLiteral,
  SubscriptExpression,
  TemplateExpression,
} from '@agentscript/language';
import type { Expression } from '@agentscript/language';
import type { JsonValue } from '@agentscript/portable-schema';
import { compileExpression } from './compile-expression.js';
import type { PortableCompilerContext } from './context.js';

export function extractString(value: unknown): string | undefined {
  if (value instanceof StringLiteral) return value.value;
  if (value instanceof TemplateExpression) return value.content;
  if (value && typeof value === 'object' && 'value' in value) {
    const candidate = (value as { value: unknown }).value;
    if (typeof candidate === 'string') return candidate;
  }
  if (value && typeof value === 'object' && 'content' in value) {
    const candidate = (value as { content: unknown }).content;
    if (typeof candidate === 'string') return candidate;
  }
  return undefined;
}

export function extractBoolean(value: unknown): boolean | undefined {
  if (value instanceof BooleanLiteral) return value.value;
  if (value && typeof value === 'object' && 'value' in value) {
    const candidate = (value as { value: unknown }).value;
    if (typeof candidate === 'boolean') return candidate;
  }
  return undefined;
}

export function compileConstant(
  expression: Expression | undefined,
  ctx: PortableCompilerContext
): JsonValue | undefined {
  if (!expression) return undefined;
  const compiled = compileExpression(expression, ctx);
  return compiled.op === 'literal' ? compiled.value : undefined;
}

export function compileTypeSchema(type: Expression): Record<string, JsonValue> {
  if (type instanceof Identifier) {
    return primitiveTypeSchema(type.name);
  }
  if (
    type instanceof SubscriptExpression &&
    type.object instanceof Identifier &&
    type.object.name === 'list'
  ) {
    return {
      type: 'array',
      items: compileTypeSchema(type.index),
    };
  }
  return {};
}

function primitiveTypeSchema(name: string): Record<string, JsonValue> {
  switch (name) {
    case 'string':
      return { type: 'string' };
    case 'number':
      return { type: 'number' };
    case 'boolean':
      return { type: 'boolean' };
    case 'object':
      return { type: 'object' };
    case 'date':
      return { type: 'string', format: 'date' };
    case 'datetime':
      return { type: 'string', format: 'date-time' };
    case 'time':
      return { type: 'string', format: 'time' };
    default:
      return {};
  }
}
