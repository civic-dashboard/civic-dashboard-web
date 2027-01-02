import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';

export const A11Y_PAGES = [
  '/',
  '/actions',
  '/councillors',
  '/how-council-works',
  '/wiki',
  '/feedback',
] as const;

export const A11Y_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const;

export const A11Y_WCAG_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22aa',
] as const;

const DEFAULT_BASE_URL = 'http://localhost:3000';
const MAX_HTML_SNIPPET_LENGTH = 160;

export type A11yViolationNode = {
  target: readonly (string | readonly string[])[];
  html: string;
};

export type A11yViolation = {
  id: string;
  impact?: string | null;
  help: string;
  nodes: readonly A11yViolationNode[];
};

export function parseBaseUrl(rawUrl?: string): string {
  const candidate = rawUrl?.trim() || DEFAULT_BASE_URL;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error(`Invalid base URL: ${candidate}`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Base URL must use http or https: ${candidate}`);
  }
  if (parsed.search || parsed.hash) {
    throw new Error(
      `Base URL must not include a query string or hash: ${candidate}`,
    );
  }
  return candidate.replace(/\/+$/, '');
}

function truncateHtml(html: string): string {
  const singleLine = html.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= MAX_HTML_SNIPPET_LENGTH) {
    return singleLine;
  }
  return `${singleLine.slice(0, MAX_HTML_SNIPPET_LENGTH - 3)}...`;
}

function formatTarget(target: readonly (string | readonly string[])[]): string {
  return target
    .map((part) => (Array.isArray(part) ? part.join(' >> ') : part))
    .join(', ');
}

export function formatViolationLines(
  pagePath: string,
  width: number,
  violations: readonly A11yViolation[],
): string[] {
  const lines: string[] = [];
  for (const violation of violations) {
    const impact = violation.impact ?? 'unknown';
    lines.push(
      `[FAIL] ${pagePath} (${width}px) | ${violation.id} (${impact}): ${violation.help}`,
    );
    for (const node of violation.nodes) {
      lines.push(`  element: ${formatTarget(node.target)}`);
      lines.push(`  html: ${truncateHtml(node.html)}`);
    }
  }
  return lines;
}

async function runA11yCheck(baseUrl: string): Promise<number> {
  console.log(
    `Running axe-core (${A11Y_WCAG_TAGS.join(', ')}) against ${baseUrl}`,
  );
  const browser = await chromium.launch({ headless: true });
  let failureCount = 0;

  try {
    for (const viewport of A11Y_VIEWPORTS) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();

      try {
        for (const pagePath of A11Y_PAGES) {
          const url = `${baseUrl}${pagePath}`;
          try {
            const response = await page.goto(url, { waitUntil: 'networkidle' });
            const status = response?.status() ?? 0;
            if (!response || status === 0 || status >= 400) {
              console.error(
                `[ERROR] ${pagePath} (${viewport.width}px) | failed to load (HTTP ${status})`,
              );
              failureCount += 1;
              continue;
            }

            const results = await new AxeBuilder({ page })
              .withTags([...A11Y_WCAG_TAGS])
              .analyze();

            if (results.violations.length === 0) {
              console.log(`[PASS] ${pagePath} (${viewport.width}px)`);
            } else {
              failureCount += results.violations.length;
              const lines = formatViolationLines(
                pagePath,
                viewport.width,
                results.violations,
              );
              for (const line of lines) {
                console.error(line);
              }
            }
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            console.error(
              `[ERROR] ${pagePath} (${viewport.width}px) | ${message}`,
            );
            failureCount += 1;
          }
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  if (failureCount > 0) {
    console.error(
      `\nAccessibility check failed with ${failureCount} issue(s).`,
    );
    return 1;
  }

  console.log('\nAccessibility check passed with 0 violations.');
  return 0;
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const rawBaseUrl = process.argv[2]?.trim() || process.env.A11Y_BASE_URL;
  Promise.resolve()
    .then(() => runA11yCheck(parseBaseUrl(rawBaseUrl)))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
