/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import type {
  JsonValue,
  PortableAgentJson,
} from '@agentscript/portable-schema';
import type { SessionState } from './types.js';

export function createSessionState(
  id: string,
  document: PortableAgentJson
): SessionState {
  const variables: Record<string, JsonValue> = {};
  for (const [name, declaration] of Object.entries(document.state ?? {})) {
    if (declaration.initial !== undefined) {
      variables[name] = cloneJson(declaration.initial);
    } else {
      variables[name] = null;
    }
  }
  return {
    id,
    currentNode: document.entrypoint,
    variables,
    status: 'active',
    turn: 0,
  };
}

function cloneJson(value: JsonValue): JsonValue {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cloneJson);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, cloneJson(item)])
  );
}
