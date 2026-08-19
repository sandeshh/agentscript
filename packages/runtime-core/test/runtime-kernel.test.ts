/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import { describe, expect, it, vi } from 'vitest';
import type {
  PortableAgentJson,
  PortableExpression,
  PortableOperation,
} from '@agentscript/portable-schema';
import {
  createSessionState,
  evaluateExpression,
  executeOperations,
} from '../src/index.js';

function document(): PortableAgentJson {
  return {
    schemaVersion: '1.0',
    profile: 'agentscript.portable',
    metadata: { id: 'runtime-test' },
    entrypoint: 'main',
    execution: {
      strategy: 'react',
      limits: { maxSteps: 8, maxTransitions: 4, timeoutMs: 30_000 },
    },
    state: {
      count: { schema: { type: 'integer' }, initial: 0 },
      verified: { schema: { type: 'boolean' }, initial: true },
      profile: {
        schema: { type: 'object' },
        initial: { tags: ['new'] },
      },
    },
    actions: {
      increment: { target: 'mock://counter/increment' },
    },
    nodes: {
      main: {
        type: 'agent',
        description: 'Runtime test',
        instructions: [],
      },
      done: {
        type: 'agent',
        description: 'Done',
        instructions: [],
      },
    },
  };
}

describe('runtime kernel', () => {
  it('evaluates structured expressions without evaluating source strings', () => {
    const expression: PortableExpression = {
      op: 'binary',
      operator: 'and',
      left: {
        op: 'compare',
        operator: 'gte',
        left: {
          op: 'binary',
          operator: 'add',
          left: { op: 'get', scope: 'state', path: ['count'] },
          right: { op: 'literal', value: 2 },
        },
        right: { op: 'literal', value: 2 },
      },
      right: { op: 'get', scope: 'state', path: ['verified'] },
    };

    expect(
      evaluateExpression(expression, {
        state: { count: 0, verified: true },
      })
    ).toBe(true);
  });

  it('creates isolated sessions by cloning declared initial state', () => {
    const definition = document();
    const first = createSessionState('first', definition);
    const second = createSessionState('second', definition);

    const firstProfile = first.variables['profile'] as { tags: string[] };
    firstProfile.tags.push('changed');

    expect(second.variables['profile']).toEqual({ tags: ['new'] });
    expect(definition.state?.profile?.initial).toEqual({ tags: ['new'] });
    expect(first.currentNode).toBe('main');
    expect(first.status).toBe('active');
  });

  it('executes conditionals, state updates, and prompt templates in order', async () => {
    const session = createSessionState('session', document());
    const operations: PortableOperation[] = [
      {
        op: 'if',
        condition: { op: 'get', scope: 'state', path: ['verified'] },
        then: [
          {
            op: 'set',
            target: { scope: 'state', path: ['count'] },
            value: {
              op: 'binary',
              operator: 'add',
              left: { op: 'get', scope: 'state', path: ['count'] },
              right: { op: 'literal', value: 1 },
            },
          },
        ],
      },
      {
        op: 'prompt',
        template: [
          { type: 'text', value: 'Count: ' },
          {
            type: 'expression',
            value: { op: 'get', scope: 'state', path: ['count'] },
          },
        ],
      },
    ];

    const result = await executeOperations(operations, {
      session,
      invokeAction: vi.fn(),
    });

    expect(session.variables['count']).toBe(1);
    expect(result.prompts).toEqual(['Count: 1']);
    expect(result.signal).toEqual({ type: 'continue' });
  });

  it('scopes action output to callbacks and short-circuits after transition', async () => {
    const session = createSessionState('session', document());
    const invokeAction = vi.fn().mockResolvedValue({ next: 7 });
    const operations: PortableOperation[] = [
      {
        op: 'run',
        action: 'increment',
        inputs: {
          current: { op: 'get', scope: 'state', path: ['count'] },
        },
        after: [
          {
            op: 'set',
            target: { scope: 'state', path: ['count'] },
            value: {
              op: 'get',
              scope: 'actionOutput',
              path: ['next'],
            },
          },
          { op: 'transition', target: 'done' },
          {
            op: 'set',
            target: { scope: 'state', path: ['count'] },
            value: { op: 'literal', value: 999 },
          },
        ],
      },
    ];

    const result = await executeOperations(operations, {
      session,
      invokeAction,
    });

    expect(invokeAction).toHaveBeenCalledWith('increment', { current: 0 });
    expect(session.variables['count']).toBe(7);
    expect(result.signal).toEqual({ type: 'transition', target: 'done' });
  });
});
