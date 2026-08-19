/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import { agentscriptDialect } from '@agentscript/agentscript-dialect';
import type { ParsedDocument } from '@agentscript/agentscript-dialect';
import { parseAndLint } from '@agentscript/language';
import { parse } from '@agentscript/parser';
import { compilePortable } from './compile.js';
import type {
  PortableCompileOptions,
  PortableCompileResult,
  PortableCompilerDiagnostic,
} from './types.js';

export function compilePortableSource(
  source: string,
  options: PortableCompileOptions
): PortableCompileResult {
  const tree = parse(source);
  const parsed = parseAndLint(tree.rootNode, agentscriptDialect);
  const result = compilePortable(parsed.ast as ParsedDocument, options);
  return {
    ...result,
    diagnostics: [
      ...parsed.diagnostics.map(toPortableDiagnostic),
      ...result.diagnostics,
    ],
  };
}

function toPortableDiagnostic(diagnostic: {
  severity: number;
  message: string;
  code?: string | number;
}): PortableCompilerDiagnostic {
  return {
    severity:
      diagnostic.severity === 1
        ? 'error'
        : diagnostic.severity === 2
          ? 'warning'
          : 'info',
    code: String(diagnostic.code ?? 'agentscript-diagnostic'),
    message: diagnostic.message,
  };
}
