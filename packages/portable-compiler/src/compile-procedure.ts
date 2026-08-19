/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import {
  IfStatement,
  RunStatement,
  SetClause,
  Template,
  TemplateInterpolation,
  TemplateText,
  ToClause,
  TransitionStatement,
} from '@agentscript/language';
import type { Statement } from '@agentscript/language';
import type {
  PortableOperation,
  PortableTemplateSegment,
} from '@agentscript/portable-schema';
import {
  compileExpression,
  decomposePortableReference,
} from './compile-expression.js';
import type { PortableCompilerContext } from './context.js';

export interface ProcedureCompileOptions {
  nodeName: string;
}

export function compileProcedure(
  statements: Statement[],
  options: ProcedureCompileOptions,
  ctx: PortableCompilerContext
): PortableOperation[] {
  const operations: PortableOperation[] = [];
  for (const statement of statements) {
    const operation = compileStatement(statement, options, ctx);
    if (operation) operations.push(operation);
  }
  return operations;
}

function compileStatement(
  statement: Statement,
  options: ProcedureCompileOptions,
  ctx: PortableCompilerContext
): PortableOperation | undefined {
  if (statement instanceof Template) {
    const template: PortableTemplateSegment[] = statement.parts.map(part => {
      if (part instanceof TemplateText) {
        return { type: 'text' as const, value: part.value };
      }
      if (part instanceof TemplateInterpolation) {
        return {
          type: 'expression' as const,
          value: compileExpression(part.expression, ctx),
        };
      }
      return { type: 'text' as const, value: '' };
    });
    return { op: 'prompt', template };
  }

  if (statement instanceof SetClause) {
    const target = decomposePortableReference(statement.target);
    if (!target || target.namespace !== 'variables') {
      ctx.error(
        'Portable set targets must reference @variables.',
        'portable-set-target'
      );
      return undefined;
    }
    return {
      op: 'set',
      target: { scope: 'state', path: target.path },
      value: compileExpression(statement.value, ctx),
    };
  }

  if (statement instanceof IfStatement) {
    return {
      op: 'if',
      condition: compileExpression(statement.condition, ctx),
      then: compileProcedure(statement.body, options, ctx),
      else:
        statement.orelse.length > 0
          ? compileProcedure(statement.orelse, options, ctx)
          : undefined,
    };
  }

  if (statement instanceof RunStatement) {
    const action = decomposePortableReference(statement.target);
    if (!action || action.namespace !== 'actions' || action.path.length !== 1) {
      ctx.error(
        'Portable run targets must reference a local @actions entry.',
        'portable-run-target'
      );
      return undefined;
    }
    return {
      op: 'run',
      action: `${options.nodeName}.${action.path[0]}`,
      after: compileProcedure(statement.body, options, ctx),
    };
  }

  if (statement instanceof TransitionStatement) {
    const to = statement.clauses.find(
      (clause): clause is ToClause => clause instanceof ToClause
    );
    const target = to ? decomposePortableReference(to.target) : null;
    if (!target || !['subagent', 'start_agent'].includes(target.namespace)) {
      ctx.error(
        'Portable transitions must target a declared subagent.',
        'portable-transition-target'
      );
      return undefined;
    }
    return { op: 'transition', target: target.path[0] ?? '' };
  }

  ctx.error(
    `Unsupported statement '${statement.__kind}'.`,
    'portable-statement-unsupported'
  );
  return undefined;
}
