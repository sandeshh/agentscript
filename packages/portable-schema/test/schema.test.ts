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
} from '../src/index.js';

function minimalDocument(): Record<string, unknown> {
  return {
    schemaVersion: PORTABLE_AGENTJSON_VERSION,
    profile: PORTABLE_AGENTJSON_PROFILE,
    metadata: {
      id: 'support-agent',
      label: 'Support Agent',
    },
    entrypoint: 'main',
    execution: {
      strategy: 'react',
      limits: {
        maxSteps: 12,
        maxTransitions: 8,
        timeoutMs: 60_000,
      },
    },
    models: {
      default: {
        target: 'model://default',
      },
    },
    state: {
      turnCount: {
        schema: { type: 'integer', minimum: 0 },
        initial: 0,
      },
      lastStatus: {
        schema: { type: 'string' },
        initial: '',
      },
    },
    actions: {
      lookupOrder: {
        target: 'mcp://crm/lookup-order',
        description: 'Look up an order',
        inputSchema: {
          type: 'object',
          properties: { orderNumber: { type: 'string' } },
          required: ['orderNumber'],
        },
        outputSchema: {
          type: 'object',
          properties: { status: { type: 'string' } },
        },
      },
    },
    nodes: {
      main: {
        type: 'agent',
        description: 'Handles order questions',
        model: 'default',
        instructions: [
          {
            op: 'prompt',
            template: [{ type: 'text', value: 'Help the user.' }],
          },
        ],
        tools: {
          lookup_order: {
            action: 'lookupOrder',
            inputs: {
              orderNumber: { op: 'modelInput' },
            },
            after: [
              {
                op: 'set',
                target: { scope: 'state', path: ['lastStatus'] },
                value: {
                  op: 'get',
                  scope: 'actionOutput',
                  path: ['status'],
                },
              },
            ],
          },
        },
        hooks: {
          before: [],
          after: [],
        },
      },
    },
  };
}

describe('Portable AgentJSON v1 schema', () => {
  it('accepts the minimal executable document', () => {
    const result = portableAgentJsonSchema.safeParse(minimalDocument());

    expect(result.success).toBe(true);
  });

  it('rejects unknown core fields instead of stripping them', () => {
    const document = minimalDocument();
    document['plannerType'] = 'salesforce.default';

    const result = portableAgentJsonSchema.safeParse(document);

    expect(result.success).toBe(false);
  });

  it('preserves arbitrary values inside namespaced extensions', () => {
    const document = minimalDocument();
    document['extensions'] = {
      'salesforce.com/agentforce': {
        agentType: 'EinsteinServiceAgent',
        nested: { enabled: true },
      },
    };

    const result = portableAgentJsonSchema.safeParse(document);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.extensions).toEqual(document['extensions']);
    }
  });

  it('rejects extensions that are not namespace-qualified', () => {
    const document = minimalDocument();
    document['extensions'] = {
      salesforce: { enabled: true },
    };

    const result = portableAgentJsonSchema.safeParse(document);

    expect(result.success).toBe(false);
  });

  it('rejects a document whose entrypoint does not exist', () => {
    const document = minimalDocument();
    document['entrypoint'] = 'missing';

    const result = portableAgentJsonSchema.safeParse(document);

    expect(result.success).toBe(false);
  });

  it('rejects a node that references an undeclared model', () => {
    const document = minimalDocument();
    const nodes = document['nodes'] as Record<string, Record<string, unknown>>;
    nodes['main']!['model'] = 'missing';

    const result = portableAgentJsonSchema.safeParse(document);

    expect(result.success).toBe(false);
  });

  it('rejects a tool that references an undeclared action', () => {
    const document = minimalDocument();
    const nodes = document['nodes'] as Record<string, Record<string, unknown>>;
    const tools = nodes['main']!['tools'] as Record<
      string,
      Record<string, unknown>
    >;
    tools['lookup_order']!['action'] = 'missing';

    const result = portableAgentJsonSchema.safeParse(document);

    expect(result.success).toBe(false);
  });

  it('rejects malformed capability declarations and action targets', () => {
    const document = minimalDocument();
    document['requires'] = ['not-versioned'];
    const actions = document['actions'] as Record<
      string,
      Record<string, unknown>
    >;
    actions['lookupOrder']!['target'] = 'not a uri';

    const result = portableAgentJsonSchema.safeParse(document);

    expect(result.success).toBe(false);
  });
});
