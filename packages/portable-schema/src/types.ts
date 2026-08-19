/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import type {
  PORTABLE_AGENTJSON_PROFILE,
  PORTABLE_AGENTJSON_VERSION,
} from './constants.js';

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

export type PortableScope =
  | 'state'
  | 'system'
  | 'input'
  | 'actionOutput'
  | 'context';

export interface LiteralExpression {
  op: 'literal';
  value: JsonValue;
}

export interface GetExpression {
  op: 'get';
  scope: PortableScope;
  path: Array<string | number>;
}

export interface UnaryExpression {
  op: 'unary';
  operator: 'not' | 'negative' | 'positive';
  operand: PortableExpression;
}

export interface BinaryExpression {
  op: 'binary';
  operator:
    | 'add'
    | 'subtract'
    | 'multiply'
    | 'divide'
    | 'modulo'
    | 'and'
    | 'or';
  left: PortableExpression;
  right: PortableExpression;
}

export interface CompareExpression {
  op: 'compare';
  operator:
    | 'eq'
    | 'ne'
    | 'lt'
    | 'lte'
    | 'gt'
    | 'gte'
    | 'is'
    | 'isNot'
    | 'in'
    | 'notIn';
  left: PortableExpression;
  right: PortableExpression;
}

export interface ListExpression {
  op: 'list';
  items: PortableExpression[];
}

export interface ObjectExpression {
  op: 'object';
  entries: Record<string, PortableExpression>;
}

export interface CallExpression {
  op: 'call';
  function: string;
  arguments: PortableExpression[];
}

export interface ConditionalExpression {
  op: 'conditional';
  condition: PortableExpression;
  whenTrue: PortableExpression;
  whenFalse: PortableExpression;
}

export type PortableExpression =
  | LiteralExpression
  | GetExpression
  | UnaryExpression
  | BinaryExpression
  | CompareExpression
  | ListExpression
  | ObjectExpression
  | CallExpression
  | ConditionalExpression;

export interface TextTemplateSegment {
  type: 'text';
  value: string;
}

export interface ExpressionTemplateSegment {
  type: 'expression';
  value: PortableExpression;
}

export type PortableTemplateSegment =
  | TextTemplateSegment
  | ExpressionTemplateSegment;

export interface StateTarget {
  scope: 'state';
  path: Array<string | number>;
}

export interface PromptOperation {
  op: 'prompt';
  template: PortableTemplateSegment[];
}

export interface SetOperation {
  op: 'set';
  target: StateTarget;
  value: PortableExpression;
}

export interface IfOperation {
  op: 'if';
  condition: PortableExpression;
  then: PortableOperation[];
  else?: PortableOperation[];
}

export interface RunOperation {
  op: 'run';
  action: string;
  inputs?: Record<string, PortableExpression>;
  after?: PortableOperation[];
}

export interface TransitionOperation {
  op: 'transition';
  target: string;
}

export interface EscalateOperation {
  op: 'escalate';
  reason?: PortableExpression;
}

export interface EndSessionOperation {
  op: 'endSession';
}

export type PortableOperation =
  | PromptOperation
  | SetOperation
  | IfOperation
  | RunOperation
  | TransitionOperation
  | EscalateOperation
  | EndSessionOperation;

export interface ModelInputBinding {
  op: 'modelInput';
}

export type PortableInputBinding = PortableExpression | ModelInputBinding;

export interface PortableModel {
  target: string;
  configuration?: Record<string, JsonValue>;
}

export interface PortableStateDeclaration {
  schema: Record<string, JsonValue>;
  initial?: JsonValue;
}

export interface PortableAction {
  target: string;
  description?: string;
  inputSchema?: Record<string, JsonValue>;
  outputSchema?: Record<string, JsonValue>;
  requiresConfirmation?: boolean;
}

export interface PortableTool {
  action: string;
  description?: string;
  availableWhen?: PortableExpression;
  inputs?: Record<string, PortableInputBinding>;
  after?: PortableOperation[];
}

export interface PortableAgentNode {
  type: 'agent';
  label?: string;
  description: string;
  model?: string;
  system?: string;
  instructions: PortableOperation[];
  tools?: Record<string, PortableTool>;
  hooks?: {
    before?: PortableOperation[];
    after?: PortableOperation[];
  };
}

export interface PortableAgentJson {
  schemaVersion: typeof PORTABLE_AGENTJSON_VERSION;
  profile: typeof PORTABLE_AGENTJSON_PROFILE;
  requires?: string[];
  metadata: {
    id: string;
    label?: string;
    description?: string;
  };
  entrypoint: string;
  execution: {
    strategy: 'react';
    limits: {
      maxSteps: number;
      maxTransitions: number;
      timeoutMs: number;
    };
  };
  models?: Record<string, PortableModel>;
  state?: Record<string, PortableStateDeclaration>;
  actions?: Record<string, PortableAction>;
  nodes: Record<string, PortableAgentNode>;
  extensions?: Record<string, JsonValue>;
}
