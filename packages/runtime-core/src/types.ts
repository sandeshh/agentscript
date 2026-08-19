/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import type { JsonValue } from '@agentscript/portable-schema';

export type SessionStatus = 'active' | 'escalated' | 'ended';

export interface SessionState {
  id: string;
  currentNode: string;
  variables: Record<string, JsonValue>;
  status: SessionStatus;
  turn: number;
}

export interface EvaluationContext {
  state: Record<string, JsonValue>;
  system?: Record<string, JsonValue>;
  input?: Record<string, JsonValue>;
  actionOutput?: JsonValue;
  context?: Record<string, JsonValue>;
}

export type ExecutionSignal =
  | { type: 'continue' }
  | { type: 'transition'; target: string }
  | { type: 'escalate'; reason?: JsonValue }
  | { type: 'endSession' };

export interface OperationExecutionResult {
  prompts: string[];
  signal: ExecutionSignal;
}

export interface OperationExecutionContext {
  session: SessionState;
  system?: Record<string, JsonValue>;
  input?: Record<string, JsonValue>;
  context?: Record<string, JsonValue>;
  invokeAction: (
    action: string,
    inputs: Record<string, JsonValue | undefined>
  ) => Promise<JsonValue>;
}
