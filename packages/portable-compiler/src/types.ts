/*
 * Copyright (c) 2026, Salesforce, Inc.
 * All rights reserved.
 * SPDX-License-Identifier: Apache-2.0
 * For full license text, see the LICENSE file in the repo root or https://www.apache.org/licenses/LICENSE-2.0
 */

import type { PortableAgentJson } from '@agentscript/portable-schema';

export interface PortableCompilerDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

export interface PortableCompileOptions {
  id: string;
  label?: string;
  description?: string;
  defaultModel?: {
    name: string;
    target: string;
  };
  limits?: {
    maxSteps?: number;
    maxTransitions?: number;
    timeoutMs?: number;
  };
}

export interface PortableCompileResult {
  output: PortableAgentJson;
  diagnostics: PortableCompilerDiagnostic[];
}
