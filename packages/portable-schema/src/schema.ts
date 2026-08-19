/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import { z } from 'zod';
import {
  PORTABLE_AGENTJSON_PROFILE,
  PORTABLE_AGENTJSON_VERSION,
} from './constants.js';
import type {
  JsonValue,
  PortableAgentJson,
  PortableExpression,
  PortableInputBinding,
  PortableOperation,
  PortableTemplateSegment,
} from './types.js';

type ValidationPath = Array<string | number>;

const identifierSchema = z
  .string()
  .min(1)
  .regex(/^[A-Za-z][A-Za-z0-9_.-]*$/);

const targetUriSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9+.-]*:\/\/\S+$/);

const capabilitySchema = z
  .string()
  .regex(/^[a-z][a-z0-9.-]*@[1-9][0-9]*(?:\.[0-9]+)*$/);

const extensionNameSchema = z
  .string()
  .regex(
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:\/[A-Za-z0-9._-]+)?$/
  );

export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
);

const jsonObjectSchema = z.record(z.string(), jsonValueSchema);

export const portableExpressionSchema: z.ZodType<PortableExpression> = z.lazy(
  () =>
    z.discriminatedUnion('op', [
      z
        .object({
          op: z.literal('literal'),
          value: jsonValueSchema,
        })
        .strict(),
      z
        .object({
          op: z.literal('get'),
          scope: z.enum([
            'state',
            'system',
            'input',
            'actionOutput',
            'context',
          ]),
          path: z.array(z.union([z.string(), z.int()])).min(1),
        })
        .strict(),
      z
        .object({
          op: z.literal('unary'),
          operator: z.enum(['not', 'negative', 'positive']),
          operand: portableExpressionSchema,
        })
        .strict(),
      z
        .object({
          op: z.literal('binary'),
          operator: z.enum([
            'add',
            'subtract',
            'multiply',
            'divide',
            'modulo',
            'and',
            'or',
          ]),
          left: portableExpressionSchema,
          right: portableExpressionSchema,
        })
        .strict(),
      z
        .object({
          op: z.literal('compare'),
          operator: z.enum([
            'eq',
            'ne',
            'lt',
            'lte',
            'gt',
            'gte',
            'is',
            'isNot',
            'in',
            'notIn',
          ]),
          left: portableExpressionSchema,
          right: portableExpressionSchema,
        })
        .strict(),
      z
        .object({
          op: z.literal('list'),
          items: z.array(portableExpressionSchema),
        })
        .strict(),
      z
        .object({
          op: z.literal('object'),
          entries: z.record(z.string(), portableExpressionSchema),
        })
        .strict(),
      z
        .object({
          op: z.literal('call'),
          function: identifierSchema,
          arguments: z.array(portableExpressionSchema),
        })
        .strict(),
      z
        .object({
          op: z.literal('conditional'),
          condition: portableExpressionSchema,
          whenTrue: portableExpressionSchema,
          whenFalse: portableExpressionSchema,
        })
        .strict(),
    ])
);

export const portableTemplateSegmentSchema: z.ZodType<PortableTemplateSegment> =
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), value: z.string() }).strict(),
    z
      .object({
        type: z.literal('expression'),
        value: portableExpressionSchema,
      })
      .strict(),
  ]);

const stateTargetSchema = z
  .object({
    scope: z.literal('state'),
    path: z.array(z.union([z.string(), z.int()])).min(1),
  })
  .strict();

export const portableOperationSchema: z.ZodType<PortableOperation> = z.lazy(
  () =>
    z.discriminatedUnion('op', [
      z
        .object({
          op: z.literal('prompt'),
          template: z.array(portableTemplateSegmentSchema),
        })
        .strict(),
      z
        .object({
          op: z.literal('set'),
          target: stateTargetSchema,
          value: portableExpressionSchema,
        })
        .strict(),
      z
        .object({
          op: z.literal('if'),
          condition: portableExpressionSchema,
          then: z.array(portableOperationSchema),
          else: z.array(portableOperationSchema).optional(),
        })
        .strict(),
      z
        .object({
          op: z.literal('run'),
          action: identifierSchema,
          inputs: z.record(z.string(), portableExpressionSchema).optional(),
          after: z.array(portableOperationSchema).optional(),
        })
        .strict(),
      z
        .object({
          op: z.literal('transition'),
          target: identifierSchema,
        })
        .strict(),
      z
        .object({
          op: z.literal('escalate'),
          reason: portableExpressionSchema.optional(),
        })
        .strict(),
      z.object({ op: z.literal('endSession') }).strict(),
    ])
);

export const portableInputBindingSchema: z.ZodType<PortableInputBinding> =
  z.union([
    portableExpressionSchema,
    z.object({ op: z.literal('modelInput') }).strict(),
  ]);

const modelSchema = z
  .object({
    target: targetUriSchema,
    configuration: jsonObjectSchema.optional(),
  })
  .strict();

const stateDeclarationSchema = z
  .object({
    schema: jsonObjectSchema,
    initial: jsonValueSchema.optional(),
  })
  .strict();

const actionSchema = z
  .object({
    target: targetUriSchema,
    description: z.string().optional(),
    inputSchema: jsonObjectSchema.optional(),
    outputSchema: jsonObjectSchema.optional(),
    requiresConfirmation: z.boolean().optional(),
  })
  .strict();

const toolSchema = z
  .object({
    action: identifierSchema,
    description: z.string().optional(),
    availableWhen: portableExpressionSchema.optional(),
    inputs: z.record(z.string(), portableInputBindingSchema).optional(),
    after: z.array(portableOperationSchema).optional(),
  })
  .strict();

const nodeSchema = z
  .object({
    type: z.literal('agent'),
    label: z.string().optional(),
    description: z.string(),
    model: identifierSchema.optional(),
    system: z.string().optional(),
    instructions: z.array(portableOperationSchema),
    tools: z.record(identifierSchema, toolSchema).optional(),
    hooks: z
      .object({
        before: z.array(portableOperationSchema).optional(),
        after: z.array(portableOperationSchema).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const portableAgentJsonBaseSchema = z
  .object({
    schemaVersion: z.literal(PORTABLE_AGENTJSON_VERSION),
    profile: z.literal(PORTABLE_AGENTJSON_PROFILE),
    requires: z.array(capabilitySchema).optional(),
    metadata: z
      .object({
        id: identifierSchema,
        label: z.string().optional(),
        description: z.string().optional(),
      })
      .strict(),
    entrypoint: identifierSchema,
    execution: z
      .object({
        strategy: z.literal('react'),
        limits: z
          .object({
            maxSteps: z.int().positive(),
            maxTransitions: z.int().nonnegative(),
            timeoutMs: z.int().positive(),
          })
          .strict(),
      })
      .strict(),
    models: z.record(identifierSchema, modelSchema).optional(),
    state: z.record(identifierSchema, stateDeclarationSchema).optional(),
    actions: z.record(identifierSchema, actionSchema).optional(),
    nodes: z.record(identifierSchema, nodeSchema),
    extensions: z.record(extensionNameSchema, jsonValueSchema).optional(),
  })
  .strict();

function addReferenceIssue(
  ctx: z.RefinementCtx,
  path: ValidationPath,
  message: string
): void {
  ctx.addIssue({ code: 'custom', path, message });
}

function validateExpressionReferences(
  expression: PortableExpression,
  document: PortableAgentJson,
  ctx: z.RefinementCtx,
  path: ValidationPath
): void {
  switch (expression.op) {
    case 'literal':
      return;
    case 'get': {
      if (expression.scope === 'state') {
        const stateName = expression.path[0];
        if (
          typeof stateName !== 'string' ||
          !(stateName in (document.state ?? {}))
        ) {
          addReferenceIssue(
            ctx,
            [...path, 'path', 0],
            `State '${String(stateName)}' is not declared.`
          );
        }
      }
      return;
    }
    case 'unary':
      validateExpressionReferences(expression.operand, document, ctx, [
        ...path,
        'operand',
      ]);
      return;
    case 'binary':
    case 'compare':
      validateExpressionReferences(expression.left, document, ctx, [
        ...path,
        'left',
      ]);
      validateExpressionReferences(expression.right, document, ctx, [
        ...path,
        'right',
      ]);
      return;
    case 'list':
      expression.items.forEach((item, index) =>
        validateExpressionReferences(item, document, ctx, [
          ...path,
          'items',
          index,
        ])
      );
      return;
    case 'object':
      for (const [key, value] of Object.entries(expression.entries)) {
        validateExpressionReferences(value, document, ctx, [
          ...path,
          'entries',
          key,
        ]);
      }
      return;
    case 'call':
      expression.arguments.forEach((argument, index) =>
        validateExpressionReferences(argument, document, ctx, [
          ...path,
          'arguments',
          index,
        ])
      );
      return;
    case 'conditional':
      validateExpressionReferences(expression.condition, document, ctx, [
        ...path,
        'condition',
      ]);
      validateExpressionReferences(expression.whenTrue, document, ctx, [
        ...path,
        'whenTrue',
      ]);
      validateExpressionReferences(expression.whenFalse, document, ctx, [
        ...path,
        'whenFalse',
      ]);
  }
}

function validateOperationReferences(
  operations: PortableOperation[],
  document: PortableAgentJson,
  ctx: z.RefinementCtx,
  path: ValidationPath
): void {
  operations.forEach((operation, index) => {
    const operationPath = [...path, index];
    switch (operation.op) {
      case 'prompt':
        operation.template.forEach((segment, segmentIndex) => {
          if (segment.type === 'expression') {
            validateExpressionReferences(segment.value, document, ctx, [
              ...operationPath,
              'template',
              segmentIndex,
              'value',
            ]);
          }
        });
        return;
      case 'set': {
        const stateName = operation.target.path[0];
        if (
          typeof stateName !== 'string' ||
          !(stateName in (document.state ?? {}))
        ) {
          addReferenceIssue(
            ctx,
            [...operationPath, 'target', 'path', 0],
            `State '${String(stateName)}' is not declared.`
          );
        }
        validateExpressionReferences(operation.value, document, ctx, [
          ...operationPath,
          'value',
        ]);
        return;
      }
      case 'if':
        validateExpressionReferences(operation.condition, document, ctx, [
          ...operationPath,
          'condition',
        ]);
        validateOperationReferences(operation.then, document, ctx, [
          ...operationPath,
          'then',
        ]);
        validateOperationReferences(operation.else ?? [], document, ctx, [
          ...operationPath,
          'else',
        ]);
        return;
      case 'run':
        if (!(operation.action in (document.actions ?? {}))) {
          addReferenceIssue(
            ctx,
            [...operationPath, 'action'],
            `Action '${operation.action}' is not declared.`
          );
        }
        for (const [inputName, input] of Object.entries(
          operation.inputs ?? {}
        )) {
          validateExpressionReferences(input, document, ctx, [
            ...operationPath,
            'inputs',
            inputName,
          ]);
        }
        validateOperationReferences(operation.after ?? [], document, ctx, [
          ...operationPath,
          'after',
        ]);
        return;
      case 'transition':
        if (!(operation.target in document.nodes)) {
          addReferenceIssue(
            ctx,
            [...operationPath, 'target'],
            `Node '${operation.target}' is not declared.`
          );
        }
        return;
      case 'escalate':
        if (operation.reason) {
          validateExpressionReferences(operation.reason, document, ctx, [
            ...operationPath,
            'reason',
          ]);
        }
        return;
      case 'endSession':
        return;
    }
  });
}

export const portableAgentJsonSchema: z.ZodType<PortableAgentJson> =
  portableAgentJsonBaseSchema.superRefine((document, ctx) => {
    if (!(document.entrypoint in document.nodes)) {
      ctx.addIssue({
        code: 'custom',
        path: ['entrypoint'],
        message: `Entrypoint '${document.entrypoint}' does not reference a declared node.`,
      });
    }

    for (const [nodeName, node] of Object.entries(document.nodes)) {
      if (node.model && !(node.model in (document.models ?? {}))) {
        ctx.addIssue({
          code: 'custom',
          path: ['nodes', nodeName, 'model'],
          message: `Model '${node.model}' is not declared.`,
        });
      }

      for (const [toolName, tool] of Object.entries(node.tools ?? {})) {
        if (!(tool.action in (document.actions ?? {}))) {
          ctx.addIssue({
            code: 'custom',
            path: ['nodes', nodeName, 'tools', toolName, 'action'],
            message: `Action '${tool.action}' is not declared.`,
          });
        }

        if (tool.availableWhen) {
          validateExpressionReferences(tool.availableWhen, document, ctx, [
            'nodes',
            nodeName,
            'tools',
            toolName,
            'availableWhen',
          ]);
        }
        for (const [inputName, input] of Object.entries(tool.inputs ?? {})) {
          if (input.op !== 'modelInput') {
            validateExpressionReferences(input, document, ctx, [
              'nodes',
              nodeName,
              'tools',
              toolName,
              'inputs',
              inputName,
            ]);
          }
        }
        validateOperationReferences(tool.after ?? [], document, ctx, [
          'nodes',
          nodeName,
          'tools',
          toolName,
          'after',
        ]);
      }

      validateOperationReferences(node.instructions, document, ctx, [
        'nodes',
        nodeName,
        'instructions',
      ]);
      validateOperationReferences(node.hooks?.before ?? [], document, ctx, [
        'nodes',
        nodeName,
        'hooks',
        'before',
      ]);
      validateOperationReferences(node.hooks?.after ?? [], document, ctx, [
        'nodes',
        nodeName,
        'hooks',
        'after',
      ]);
    }
  });
