import { describe, expect, it } from 'vitest';
import {
  formatViolationLines,
  parseBaseUrl,
  type A11yViolation,
} from '@/scripts/checkA11y';

describe('parseBaseUrl', () => {
  it('defaults to http://localhost:3000 when omitted or blank', () => {
    expect(parseBaseUrl()).toBe('http://localhost:3000');
    expect(parseBaseUrl('')).toBe('http://localhost:3000');
    expect(parseBaseUrl('   ')).toBe('http://localhost:3000');
  });

  it('strips trailing slashes from valid http and https URLs', () => {
    expect(parseBaseUrl('https://civicdashboard.ca/')).toBe(
      'https://civicdashboard.ca',
    );
    expect(parseBaseUrl('http://localhost:3001///')).toBe(
      'http://localhost:3001',
    );
  });

  it('rejects invalid URLs, non-http(s) protocols, and query/hash strings', () => {
    expect(() => parseBaseUrl('not-a-url')).toThrow('Invalid base URL');
    expect(() => parseBaseUrl('file:///tmp/index.html')).toThrow(
      'Base URL must use http or https',
    );
    expect(() => parseBaseUrl('https://example.com/?a=1')).toThrow(
      'query string or hash',
    );
    expect(() => parseBaseUrl('https://example.com/#section')).toThrow(
      'query string or hash',
    );
  });
});

describe('formatViolationLines', () => {
  it('prints page, width, rule, and element details for each violation', () => {
    const violations: A11yViolation[] = [
      {
        id: 'label',
        impact: 'critical',
        help: 'Form elements must have labels',
        nodes: [
          {
            target: ['#filter-input'],
            html: '<input id="filter-input"\n  type="text" />',
          },
        ],
      },
    ];

    expect(formatViolationLines('/actions', 390, violations)).toEqual([
      '[FAIL] /actions (390px) | label (critical): Form elements must have labels',
      '  element: #filter-input',
      '  html: <input id="filter-input" type="text" />',
    ]);
  });

  it('truncates long HTML snippets and handles frame targets', () => {
    const longHtml = `<div class="${'a'.repeat(200)}"></div>`;
    const violations: A11yViolation[] = [
      {
        id: 'aria-required-parent',
        help: 'Certain ARIA roles must be contained by particular parents',
        nodes: [
          {
            target: [['iframe', '.tab']],
            html: longHtml,
          },
        ],
      },
    ];

    const lines = formatViolationLines('/actions', 1280, violations);
    expect(lines[0]).toBe(
      '[FAIL] /actions (1280px) | aria-required-parent (unknown): Certain ARIA roles must be contained by particular parents',
    );
    expect(lines[1]).toBe('  element: iframe >> .tab');
    expect(lines[2].startsWith('  html: ')).toBe(true);
    expect(lines[2].endsWith('...')).toBe(true);
    expect(lines[2].length).toBeLessThanOrEqual('  html: '.length + 160);
  });
});
