/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import {
  Ellipsis,
  NamedMap,
  SetClause,
  WithClause,
} from '@agentscript/language';
import type {
  ParameterDeclarationNode,
  VariableDeclarationNode,
} from '@agentscript/language';
import type {
  ParsedAction,
  ParsedDocument,
  ParsedReasoningAction,
  ParsedStartAgent,
  ParsedSubagent,
} from '@agentscript/agentscript-dialect';
import {
  PORTABLE_AGENTJSON_PROFILE,
  PORTABLE_AGENTJSON_VERSION,
  portableAgentJsonSchema,
} from '@agentscript/portable-schema';
import type {
  JsonValue,
  PortableAction,
  PortableAgentJson,
  PortableAgentNode,
  PortableInputBinding,
  PortableTool,
} from '@agentscript/portable-schema';
import {
  compileConstant,
  compileTypeSchema,
  extractBoolean,
  extractString,
} from './ast-helpers.js';
import {
  compileExpression,
  decomposePortableReference,
} from './compile-expression.js';
import { compileProcedure } from './compile-procedure.js';
import { PortableCompilerContext } from './context.js';
import type { PortableCompileOptions, PortableCompileResult } from './types.js';

type AgentBlock = ParsedStartAgent | ParsedSubagent;

export function compilePortable(
  ast: ParsedDocument,
  options: PortableCompileOptions
): PortableCompileResult {
  const ctx = new PortableCompilerContext();
  const state = compileState(ast.variables, ctx);
  const actions: Record<string, PortableAction> = {};
  const nodes: Record<string, PortableAgentNode> = {};

  const startAgents = entries(
    ast.start_agent as NamedMap<AgentBlock> | undefined
  );
  const subagents = entries(ast.subagent as NamedMap<AgentBlock> | undefined);
  const allNodes: Array<[string, AgentBlock]> = [...startAgents, ...subagents];

  if (startAgents.length !== 1) {
    ctx.error(
      `Portable agents require exactly one start_agent; found ${startAgents.length}.`,
      'portable-entrypoint'
    );
  }

  for (const [nodeName, block] of allNodes) {
    Object.assign(actions, compileActions(nodeName, block.actions, ctx));
    nodes[nodeName] = compileNode(nodeName, block, options, ctx);
  }

  const configuredDescription = extractString(ast.config?.description);
  const output: PortableAgentJson = {
    schemaVersion: PORTABLE_AGENTJSON_VERSION,
    profile: PORTABLE_AGENTJSON_PROFILE,
    requires: ['agentscript.core@1', 'agentscript.react@1'],
    metadata: {
      id: options.id,
      ...(options.label ? { label: options.label } : {}),
      ...((options.description ?? configuredDescription)
        ? { description: options.description ?? configuredDescription }
        : {}),
    },
    entrypoint: startAgents[0]?.[0] ?? 'missing',
    execution: {
      strategy: 'react',
      limits: {
        maxSteps: options.limits?.maxSteps ?? 12,
        maxTransitions: options.limits?.maxTransitions ?? 8,
        timeoutMs: options.limits?.timeoutMs ?? 60_000,
      },
    },
    ...(options.defaultModel
      ? {
          models: {
            [options.defaultModel.name]: {
              target: options.defaultModel.target,
            },
          },
        }
      : {}),
    ...(Object.keys(state).length > 0 ? { state } : {}),
    ...(Object.keys(actions).length > 0 ? { actions } : {}),
    nodes,
  };

  const validation = portableAgentJsonSchema.safeParse(output);
  if (!validation.success) {
    for (const issue of validation.error.issues) {
      ctx.error(
        `${issue.path.join('.')}: ${issue.message}`,
        'portable-schema-validation'
      );
    }
  }

  return { output, diagnostics: ctx.diagnostics };
}

function compileState(
  variables: NamedMap<VariableDeclarationNode> | undefined,
  ctx: PortableCompilerContext
): PortableAgentJson['state'] & Record<string, unknown> {
  const state: NonNullable<PortableAgentJson['state']> = {};
  for (const [name, declaration] of entries(variables)) {
    const initial = compileConstant(declaration.defaultValue, ctx);
    state[name] = {
      schema: compileTypeSchema(declaration.type),
      ...(initial !== undefined ? { initial } : {}),
    };
  }
  return state;
}

function compileNode(
  nodeName: string,
  block: AgentBlock,
  options: PortableCompileOptions,
  ctx: PortableCompilerContext
): PortableAgentNode {
  const reasoning = block.reasoning;
  const instructionStatements = reasoning?.instructions?.statements ?? [];
  return {
    type: 'agent',
    ...(extractString(block.label)
      ? { label: extractString(block.label) }
      : {}),
    description: extractString(block.description) ?? nodeName,
    ...(options.defaultModel ? { model: options.defaultModel.name } : {}),
    ...(extractString(block.system?.instructions)
      ? { system: extractString(block.system?.instructions) }
      : {}),
    instructions: compileProcedure(instructionStatements, { nodeName }, ctx),
    ...(reasoning?.actions
      ? { tools: compileTools(nodeName, reasoning.actions, ctx) }
      : {}),
    hooks: {
      before: compileProcedure(
        block.before_reasoning?.statements ?? [],
        { nodeName },
        ctx
      ),
      after: compileProcedure(
        block.after_reasoning?.statements ?? [],
        { nodeName },
        ctx
      ),
    },
  };
}

function compileActions(
  nodeName: string,
  actionMap: NamedMap<ParsedAction> | undefined,
  ctx: PortableCompilerContext
): Record<string, PortableAction> {
  const actions: Record<string, PortableAction> = {};
  for (const [actionName, action] of entries(actionMap)) {
    const target = extractString(action.target);
    if (!target) {
      ctx.error(
        `Action '${nodeName}.${actionName}' has no portable target.`,
        'portable-action-target'
      );
      continue;
    }
    actions[`${nodeName}.${actionName}`] = {
      target,
      ...(extractString(action.description)
        ? { description: extractString(action.description) }
        : {}),
      ...(action.inputs
        ? { inputSchema: compileParameterObject(action.inputs, true) }
        : {}),
      ...(action.outputs
        ? { outputSchema: compileParameterObject(action.outputs, false) }
        : {}),
    };
  }
  return actions;
}

function compileParameterObject(
  parameters: NamedMap<ParameterDeclarationNode>,
  includeRequired: boolean
): Record<string, JsonValue> {
  const properties: Record<string, JsonValue> = {};
  const required: string[] = [];
  for (const [name, declaration] of parameters) {
    const schema = compileTypeSchema(declaration.type);
    const description = extractString(declaration.properties?.['description']);
    properties[name] = description ? { ...schema, description } : schema;
    if (
      includeRequired &&
      extractBoolean(declaration.properties?.['is_required']) === true
    ) {
      required.push(name);
    }
  }
  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

function compileTools(
  nodeName: string,
  toolMap: NamedMap<ParsedReasoningAction>,
  ctx: PortableCompilerContext
): Record<string, PortableTool> {
  const tools: Record<string, PortableTool> = {};
  for (const [toolName, tool] of toolMap) {
    const target = decomposePortableReference(tool.value);
    if (!target || target.namespace !== 'actions' || target.path.length !== 1) {
      ctx.error(
        `Tool '${nodeName}.${toolName}' must reference a local action in portable v1.`,
        'portable-tool-target'
      );
      continue;
    }

    const inputs: Record<string, PortableInputBinding> = {};
    const callbacks: SetClause[] = [];
    for (const statement of tool.statements ?? []) {
      if (statement instanceof WithClause) {
        inputs[statement.param] =
          statement.value instanceof Ellipsis
            ? { op: 'modelInput' }
            : compileExpression(statement.value, ctx);
      } else if (statement instanceof SetClause) {
        callbacks.push(statement);
      }
    }

    tools[toolName] = {
      action: `${nodeName}.${target.path[0]}`,
      ...(extractString(tool.description)
        ? { description: extractString(tool.description) }
        : {}),
      ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
      ...(callbacks.length > 0
        ? {
            after: compileProcedure(callbacks, { nodeName }, ctx),
          }
        : {}),
    };
  }
  return tools;
}

function entries<T>(map: NamedMap<T> | undefined): Array<[string, T]> {
  return map ? Array.from(map.entries()) : [];
}
