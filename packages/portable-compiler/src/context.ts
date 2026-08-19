/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import type { PortableCompilerDiagnostic } from './types.js';

export class PortableCompilerContext {
  readonly diagnostics: PortableCompilerDiagnostic[] = [];

  error(message: string, code = 'portable-unsupported'): void {
    this.diagnostics.push({ severity: 'error', code, message });
  }
}
