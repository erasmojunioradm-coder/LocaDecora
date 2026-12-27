import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { splitBannerBrandTitle } from '../src/components/brand/HeroBannerArt';

const ROOT = path.resolve(__dirname, '..');

// Único arquivo de teste que monta as palavras antigas por concatenação.
const LEGACY = ['zi', 'nc'].join('');
const LEGACY_NAME_A = ['er', 'asmo', ' ', 'lemos'].join('');
const LEGACY_REPO_A = [['er', 'asmo', 'junior', 'adm-coder'].join(''), '/', [LEGACY, '-loca-es-'].join('')].join('');
const LEGACY_REPO_B = [['er', 'asmo', 'junior'].join(''), '/', [LEGACY, '-decor-festas'].join('')].join('');
const LEGACY_PAGES = ['https://', LEGACY, '.pages.dev'].join('');
const LEGACY_BACKUP_DIR = ['Documentos/', LEGACY, ' Backups'].join('');
const LEGACY_ASSETS_DIR = 'public/assets/aistudio';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'dist-electron', '.git', '.aistudio', 'release']);
const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|yml|yaml|css|html|md|txt)$/i;

function walk(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walk(full));
    } else if (entry.isFile() && TEXT_EXT.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('Ausência total da marca, repositório e dados pessoais antigos', () => {
  it('não mantém nenhuma ocorrência da marca antiga no código, configuração, docs e testes', () => {
    const selfPath = path.resolve(__filename);
    const files = [
      ...walk(path.join(ROOT, 'src')),
      ...walk(path.join(ROOT, 'electron')),
      ...walk(path.join(ROOT, 'scripts')),
      ...walk(path.join(ROOT, 'docs')),
      ...walk(path.join(ROOT, 'tests')),
      ...walk(path.join(ROOT, '.github')),
      ...['server.ts', 'index.html', 'metadata.json', 'package.json', 'electron-builder.yml', 'README.md', 'CHANGELOG.md', 'RELEASE_NOTES.md', 'LICENSE', 'SECURITY.md', 'THIRD_PARTY_LICENSES.md']
        .map((f) => path.join(ROOT, f))
        .filter((f) => fs.existsSync(f)),
    ].filter((f) => path.resolve(f) !== selfPath);

    const legacyRegex = new RegExp(LEGACY, 'i');
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const strippedTags = content.replace(/<[^>]+>/g, '');
      if (legacyRegex.test(content) || legacyRegex.test(strippedTags)) {
        offenders.push(path.relative(ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('não mantém nome completo antigo ou repositórios antigos', () => {
    const selfPath = path.resolve(__filename);
    const targets = [
      ...walk(path.join(ROOT, 'src')),
      ...walk(path.join(ROOT, 'electron')),
      ...walk(path.join(ROOT, 'docs')),
      ...walk(path.join(ROOT, 'tests')),
      ...['package.json', 'electron-builder.yml', 'README.md', 'SECURITY.md', 'LICENSE', 'CHANGELOG.md', 'RELEASE_NOTES.md']
        .map((f) => path.join(ROOT, f))
        .filter((f) => fs.existsSync(f)),
    ].filter((f) => path.resolve(f) !== selfPath);

    const forbiddenTokens = [
      LEGACY_NAME_A,
      LEGACY_REPO_A,
      LEGACY_REPO_B,
      LEGACY_PAGES,
      LEGACY_BACKUP_DIR,
    ];

    const offenders: string[] = [];
    for (const file of targets) {
      const lower = fs.readFileSync(file, 'utf8').toLowerCase();
      for (const token of forbiddenTokens) {
        if (lower.includes(token.toLowerCase())) {
          offenders.push(`${path.relative(ROOT, file)} -> ${token}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('não mantém pastas ou documentos internos removidos na limpeza', () => {
    expect(fs.existsSync(path.join(ROOT, LEGACY_ASSETS_DIR))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, `src/assets/images/${LEGACY}_crown_emblem.png`))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'docs/RELATORIO_DE_SEGURANCA.md'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'docs/DOSSIE_TECNICO.md'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'docs/MEMORIA_DO_PROJETO.md'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'docs/ROTEIRO_REVISAO_PROFISSIONAL.md'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'docs/prompts-correcao-rodada-2_3f7e4f19.md'))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, `docs/prompts-correcao-${LEGACY}_76f4dd67.md`))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, `docs/${LEGACY}_Guia_Mestre_v2_32c0796c.md`))).toBe(false);
  });

  it('não mantém nomes antigos de arquivos em docs/ ou src/', () => {
    const allFiles = [
      ...walk(path.join(ROOT, 'src')),
      ...walk(path.join(ROOT, 'electron')),
      ...walk(path.join(ROOT, 'docs')),
      ...walk(path.join(ROOT, 'public')),
    ];
    const legacyRegex = new RegExp(LEGACY, 'i');
    const badNames = allFiles
      .map((f) => path.relative(ROOT, f))
      .filter((rel) => legacyRegex.test(rel));
    expect(badNames).toEqual([]);
  });

  it('usa o nome fantasia cadastrado da empresa no banner do dashboard e LocaDecora Er. Jr como padrão', () => {
    expect(splitBannerBrandTitle('')).toEqual({
      fullTitle: 'LocaDecora Er. Jr',
      primary: 'LocaDecora',
      secondary: 'Er. Jr',
    });
    expect(splitBannerBrandTitle('   Festas   da   Ana  ')).toEqual({
      fullTitle: 'Festas da Ana',
      primary: 'Festas',
      secondary: 'da Ana',
    });
    expect(splitBannerBrandTitle('Aquarela')).toEqual({
      fullTitle: 'Aquarela',
      primary: 'Aquarela',
      secondary: '',
    });
  });
});
