/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import type {
  JsonValue,
  PortableOperation,
} from '@agentscript/portable-schema';
import { evaluateExpression, isTruthy, renderValue } from './evaluate.js';
import type {
  EvaluationContext,
  ExecutionSignal,
  OperationExecutionContext,
  OperationExecutionResult,
} from './types.js';

export async function executeOperations(
  operations: PortableOperation[],
  context: OperationExecutionContext
): Promise<OperationExecutionResult> {
  const prompts: string[] = [];
  const signal = await executeSequence(operations, context, prompts, undefined);
  return { prompts, signal };
}

async function executeSequence(
  operations: PortableOperation[],
  context: OperationExecutionContext,
  prompts: string[],
  actionOutput: JsonValue | undefined
): Promise<ExecutionSignal> {
  for (const operation of operations) {
    const evaluationContext = toEvaluationContext(context, actionOutput);
    switch (operation.op) {
      case 'prompt':
        prompts.push(
          operation.template
            .map(segment =>
              segment.type === 'text'
                ? segment.value
                : renderValue(
                    evaluateExpression(segment.value, evaluationContext)
                  )
            )
            .join('')
        );
        break;
      case 'set':
        writeStatePath(
          context.session.variables,
          operation.target.path,
          evaluateExpression(operation.value, evaluationContext) ?? null
        );
        break;
      case 'if': {
        const branch = isTruthy(
          evaluateExpression(operation.condition, evaluationContext)
        )
          ? operation.then
          : (operation.else ?? []);
        const branchSignal = await executeSequence(
          branch,
          context,
          prompts,
          actionOutput
        );
        if (branchSignal.type !== 'continue') return branchSignal;
        break;
      }
      case 'run': {
        const inputs = Object.fromEntries(
          Object.entries(operation.inputs ?? {}).map(([name, expression]) => [
            name,
            evaluateExpression(expression, evaluationContext),
          ])
        );
        const output = await context.invokeAction(operation.action, inputs);
        const callbackSignal = await executeSequence(
          operation.after ?? [],
          context,
          prompts,
          output
        );
        if (callbackSignal.type !== 'continue') return callbackSignal;
        break;
      }
      case 'transition':
        return { type: 'transition', target: operation.target };
      case 'escalate': {
        const reason = operation.reason
          ? evaluateExpression(operation.reason, evaluationContext)
          : undefined;
        context.session.status = 'escalated';
        return {
          type: 'escalate',
          ...(reason !== undefined ? { reason } : {}),
        };
      }
      case 'endSession':
        context.session.status = 'ended';
        return { type: 'endSession' };
    }
  }
  return { type: 'continue' };
}

function toEvaluationContext(
  context: OperationExecutionContext,
  actionOutput: JsonValue | undefined
): EvaluationContext {
  return {
    state: context.session.variables,
    system: context.system,
    input: context.input,
    context: context.context,
    actionOutput,
  };
}

function writeStatePath(
  state: Record<string, JsonValue>,
  path: Array<string | number>,
  value: JsonValue
): void {
  const first = path[0];
  if (typeof first !== 'string') {
    throw new TypeError('State paths must start with a variable name.');
  }
  assertSafeKey(first);
  if (path.length === 1) {
    state[first] = value;
    return;
  }

  let current: JsonValue = state[first] ?? {};
  state[first] = current;
  for (let index = 1; index < path.length - 1; index++) {
    const segment = path[index]!;
    const nextSegment = path[index + 1]!;
    if (typeof segment === 'string') {
      assertSafeKey(segment);
      if (!current || typeof current !== 'object' || Array.isArray(current)) {
        throw new TypeError('Cannot write through a non-object state value.');
      }
      current[segment] ??= typeof nextSegment === 'number' ? [] : {};
      current = current[segment]!;
    } else {
      if (!Array.isArray(current)) {
        throw new TypeError('Cannot use a numeric path on a non-array value.');
      }
      current[segment] ??= typeof nextSegment === 'number' ? [] : {};
      current = current[segment]!;
    }
  }

  const last = path[path.length - 1]!;
  if (typeof last === 'string') {
    assertSafeKey(last);
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
      throw new TypeError('Cannot write a property on a non-object value.');
    }
    current[last] = value;
  } else {
    if (!Array.isArray(current)) {
      throw new TypeError('Cannot use a numeric path on a non-array value.');
    }
    current[last] = value;
  }
}

function assertSafeKey(key: string): void {
  if (key === '__proto__' || key === 'prototype' || key === 'constructor') {
    throw new Error(`Unsafe state path segment '${key}'.`);
  }
}
