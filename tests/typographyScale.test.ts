import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const INDEX_CSS_PATH = path.join(SRC_DIR, 'index.css');

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function unescapeCssSize(escaped: string): string {
  return escaped.replace(/\\\./g, '.');
}

describe('Escala tipográfica protegida contra regressões', () => {
  const css = fs.readFileSync(INDEX_CSS_PATH, 'utf8');

  it('mantém o piso global do html em >= 14.5px com clamp responsivo e impressão compacta em 13.5px', () => {
    const htmlClampMatch = css.match(/html\s*\{[\s\S]*?font-size:\s*clamp\(\s*([0-9.]+)px,/);
    expect(htmlClampMatch, 'html clamp(...) não encontrado em src/index.css').not.toBeNull();
    expect(Number(htmlClampMatch![1])).toBeGreaterThanOrEqual(14.5);

    const printBlockStart = css.indexOf('@media print');
    expect(printBlockStart).toBeGreaterThan(-1);
    const printBlock = css.slice(printBlockStart);
    expect(printBlock).toMatch(/html\s*\{[\s\S]*?font-size:\s*13\.5px\s*!important;/);
  });

  it('cobre todas as classes text-[0.xxrem] abaixo de 0.89rem usadas em src/ dentro de @media screen', () => {
    const tailwindImportPos = css.indexOf('@import "tailwindcss";');
    const screenBlockMatch = css.match(/@media screen\s*\{([\s\S]*?)\n\}/);
    expect(tailwindImportPos).toBeGreaterThan(-1);
    expect(screenBlockMatch, 'bloco @media screen não encontrado em src/index.css').not.toBeNull();
    expect(css.indexOf('@media screen')).toBeGreaterThan(tailwindImportPos);

    const coveredSizes = new Map<string, number>();
    for (const m of screenBlockMatch![1].matchAll(
      /\.text-\\\[([0-9]+(?:\\.[0-9]+)?rem)\\\]\s*\{\s*font-size:\s*([0-9.]+)rem;\s*\}/g
    )) {
      const rawKey = unescapeCssSize(m[1]);
      const targetVal = Number(m[2]);
      coveredSizes.set(rawKey, targetVal);
      // Cada override em tela deve ser estritamente maior que o tamanho original da classe
      expect(
        targetVal,
        `override de text-[${rawKey}] deve ser maior que o valor original`
      ).toBeGreaterThan(Number.parseFloat(rawKey));
    }

    const uncovered = new Set<string>();
    for (const file of walkSourceFiles(SRC_DIR)) {
      const content = fs.readFileSync(file, 'utf8');
      for (const m of content.matchAll(/text-\[(0\.[0-9]+rem)\]/g)) {
        const sizeKey = m[1];
        if (Number.parseFloat(sizeKey) < 0.89 && !coveredSizes.has(sizeKey)) {
          uncovered.add(sizeKey);
        }
      }
    }

    expect([...uncovered].sort()).toEqual([]);
  });
});
