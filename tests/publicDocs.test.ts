import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');

function readRoot(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const PUBLIC_DOCS = [
  'README.md',
  'CHANGELOG.md',
  'RELEASE_NOTES.md',
  'LICENSE',
  'SECURITY.md',
  'THIRD_PARTY_LICENSES.md',
  'docs/PARA_DESENVOLVEDORES.md',
  'docs/GUIA_DO_NOVO_CLIENTE.md',
  'docs/COMO_PUBLICAR_UMA_VERSAO.md',
  'docs/COMO_LIGAR_WHATSAPP_API.md',
  'docs/ASSINATURA_DIGITAL_WINDOWS.md',
  'docs/TERMOS_DE_USO.md',
  'docs/POLITICA_DE_PRIVACIDADE.md',
  '.github/workflows/build.yml',
];

describe('Documentação pública — Tarefa 11', () => {
  it('garante que todos os documentos públicos existem e não estão vazios', () => {
    for (const rel of PUBLIC_DOCS) {
      const content = readRoot(rel);
      expect(content.trim().length, rel).toBeGreaterThan(0);
    }
  });

  it('mantém README.md completo, sem garantia e sem links para docs internos', () => {
    const readme = readRoot('README.md');
    expect(readme.toLowerCase()).toContain('sem garantia');
    for (const expectedLink of [
      'LICENSE',
      'THIRD_PARTY_LICENSES.md',
      'docs/TERMOS_DE_USO.md',
      'docs/POLITICA_DE_PRIVACIDADE.md',
      'SECURITY.md',
      'docs/GUIA_DO_NOVO_CLIENTE.md',
      'docs/PARA_DESENVOLVEDORES.md',
      'docs/COMO_PUBLICAR_UMA_VERSAO.md',
    ]) {
      expect(readme, expectedLink).toContain(expectedLink);
    }

    for (const internalFile of [
      'Guia_Mestre',
      'RELATORIO_DE_SEGURANCA.md',
      'DOSSIE_TECNICO.md',
      'MEMORIA_DO_PROJETO.md',
      'ROTEIRO_REVISAO_PROFISSIONAL.md',
      'prompts-correcao-',
    ]) {
      expect(readme, internalFile).not.toContain(internalFile);
    }
  });

  it('documenta instalação, aviso do Windows, SHA-256 e backup no guia do cliente', () => {
    const guide = readRoot('docs/GUIA_DO_NOVO_CLIENTE.md');
    expect(guide.toLowerCase()).toContain('editor desconhecido');
    expect(guide).toContain('SHA-256');
    expect(guide).toContain('SHA256SUMS.txt');
    expect(guide.toLowerCase()).toContain('backup');
    expect(guide.toLowerCase()).toContain('restaurar');
  });

  it('inclui geração e publicação de SHA256SUMS.txt no guia e no workflow', () => {
    expect(readRoot('docs/COMO_PUBLICAR_UMA_VERSAO.md')).toContain('SHA256SUMS.txt');
    expect(readRoot('.github/workflows/build.yml')).toContain('SHA256SUMS.txt');
  });

  it('não aumenta a versão do package.json nesta tarefa', () => {
    const pkg = JSON.parse(readRoot('package.json')) as { version: string };
    expect(pkg.version).toBe('1.30.8');
  });
});
