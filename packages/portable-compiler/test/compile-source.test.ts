/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import { describe, expect, it } from 'vitest';
import { portableAgentJsonSchema } from '@agentscript/portable-schema';
import { compilePortableSource } from '../src/index.js';

const source = `
variables:
    order_number: mutable string = ""
        description: "Order number supplied by the user"
    status: mutable string = ""

start_agent main:
    description: "Handle order questions"
    actions:
        Lookup_Order:
            description: "Look up an order"
            inputs:
                order_number: string
                    description: "Order number"
                    is_required: True
            outputs:
                status: string
                    description: "Order status"
            target: "mcp://crm/lookup-order"
    reasoning:
        instructions: ->
            | Help with order {!@variables.order_number}.
        actions:
            lookup_order: @actions.Lookup_Order
                with order_number=...
                set @variables.status = @outputs.status
`;

describe('compilePortableSource', () => {
  it('compiles a portable AgentScript subset into schema-valid AgentJSON', () => {
    const result = compilePortableSource(source, {
      id: 'order-support',
      defaultModel: {
        name: 'default',
        target: 'model://default',
      },
    });

    expect(result.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
    expect(portableAgentJsonSchema.safeParse(result.output).success).toBe(true);
    expect(result.output).toMatchObject({
      schemaVersion: '1.0',
      profile: 'agentscript.portable',
      metadata: { id: 'order-support' },
      entrypoint: 'main',
      models: { default: { target: 'model://default' } },
      state: {
        order_number: {
          schema: { type: 'string' },
          initial: '',
        },
        status: {
          schema: { type: 'string' },
          initial: '',
        },
      },
      actions: {
        'main.Lookup_Order': {
          target: 'mcp://crm/lookup-order',
          description: 'Look up an order',
          inputSchema: {
            type: 'object',
            required: ['order_number'],
          },
          outputSchema: { type: 'object' },
        },
      },
      nodes: {
        main: {
          type: 'agent',
          description: 'Handle order questions',
          model: 'default',
          tools: {
            lookup_order: {
              action: 'main.Lookup_Order',
              inputs: { order_number: { op: 'modelInput' } },
              after: [
                {
                  op: 'set',
                  target: { scope: 'state', path: ['status'] },
                  value: {
                    op: 'get',
                    scope: 'actionOutput',
                    path: ['status'],
                  },
                },
              ],
            },
          },
        },
      },
    });

    expect(result.output.nodes.main?.instructions).toEqual([
      {
        op: 'prompt',
        template: [
          { type: 'text', value: 'Help with order ' },
          {
            type: 'expression',
            value: { op: 'get', scope: 'state', path: ['order_number'] },
          },
          { type: 'text', value: '.' },
        ],
      },
    ]);
  });

  it('reports a missing entrypoint instead of silently producing runnable JSON', () => {
    const result = compilePortableSource(
      `
variables:
    count: mutable number = 0
`,
      { id: 'invalid-agent' }
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'error',
          code: 'portable-entrypoint',
        }),
      ])
    );
    expect(portableAgentJsonSchema.safeParse(result.output).success).toBe(
      false
    );
  });

  it('reports unsupported procedure statements with a stable diagnostic code', () => {
    const result = compilePortableSource(
      `
variables:
    email: mutable string = ""

start_agent main:
    description: "Collect information"
    reasoning:
        instructions: ->
            collect @variables.email
                message: "What is your email?"
`,
      { id: 'unsupported-agent' }
    );

    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: 'error',
          code: 'portable-statement-unsupported',
        }),
      ])
    );
  });
});
