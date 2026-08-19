/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  PORTABLE_AGENTJSON_PROFILE,
  PORTABLE_AGENTJSON_VERSION,
  portableAgentJsonSchema,
  portableOperationSchema,
} from '../src/index.js';

function documentWithInstruction(
  instruction: unknown
): Record<string, unknown> {
  return {
    schemaVersion: PORTABLE_AGENTJSON_VERSION,
    profile: PORTABLE_AGENTJSON_PROFILE,
    metadata: { id: 'reference-test' },
    entrypoint: 'main',
    execution: {
      strategy: 'react',
      limits: { maxSteps: 8, maxTransitions: 4, timeoutMs: 30_000 },
    },
    state: {
      count: { schema: { type: 'integer' }, initial: 0 },
    },
    actions: {
      increment: { target: 'mock://counter/increment' },
    },
    nodes: {
      main: {
        type: 'agent',
        description: 'Reference validation test',
        instructions: [instruction],
      },
      done: {
        type: 'agent',
        description: 'Terminal node',
        instructions: [],
      },
    },
  };
}

describe('portable expression and procedure IR', () => {
  it('accepts nested structured operations', () => {
    const result = portableOperationSchema.safeParse({
      op: 'if',
      condition: {
        op: 'compare',
        operator: 'lt',
        left: { op: 'get', scope: 'state', path: ['count'] },
        right: { op: 'literal', value: 3 },
      },
      then: [
        {
          op: 'run',
          action: 'increment',
          inputs: {
            value: { op: 'get', scope: 'state', path: ['count'] },
          },
          after: [
            {
              op: 'set',
              target: { scope: 'state', path: ['count'] },
              value: {
                op: 'get',
                scope: 'actionOutput',
                path: ['value'],
              },
            },
          ],
        },
      ],
      else: [{ op: 'transition', target: 'done' }],
    });

    expect(result.success).toBe(true);
  });

  it('rejects expression strings and unknown operations', () => {
    expect(
      portableOperationSchema.safeParse({
        op: 'set',
        target: { scope: 'state', path: ['count'] },
        value: 'state.count + 1',
      }).success
    ).toBe(false);

    expect(
      portableOperationSchema.safeParse({ op: 'eval', source: 'unsafe()' })
        .success
    ).toBe(false);
  });

  it('rejects nested transitions to undeclared nodes', () => {
    const document = documentWithInstruction({
      op: 'if',
      condition: { op: 'literal', value: true },
      then: [{ op: 'transition', target: 'missing' }],
    });

    expect(portableAgentJsonSchema.safeParse(document).success).toBe(false);
  });

  it('rejects deterministic runs of undeclared actions', () => {
    const document = documentWithInstruction({
      op: 'run',
      action: 'missing',
    });

    expect(portableAgentJsonSchema.safeParse(document).success).toBe(false);
  });

  it('rejects reads and writes of undeclared state', () => {
    const writeDocument = documentWithInstruction({
      op: 'set',
      target: { scope: 'state', path: ['missing'] },
      value: { op: 'literal', value: 1 },
    });
    const readDocument = documentWithInstruction({
      op: 'prompt',
      template: [
        {
          type: 'expression',
          value: { op: 'get', scope: 'state', path: ['missing'] },
        },
      ],
    });

    expect(portableAgentJsonSchema.safeParse(writeDocument).success).toBe(
      false
    );
    expect(portableAgentJsonSchema.safeParse(readDocument).success).toBe(false);
  });
});
