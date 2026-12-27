import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND_CONFIG } from '../src/config/brand.config';
import { CONTRACT_LEGAL_WARNING, DEFAULT_CONTRACT_TEMPLATES } from '../src/modules/contratos/defaults';

const ROOT = path.resolve(__dirname, '..');

function readRoot(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('Licença, documentos legais (rascunhos) e aba Sobre', () => {
  it('mantém LICENSE MIT válida e package.json alinhado sem alterar a versão', () => {
    const license = readRoot('LICENSE');
    expect(license).toContain('MIT License');
    expect(license).toContain('2026');
    expect(license).toContain('LocaDecora Er. Jr');

    const pkg = JSON.parse(readRoot('package.json')) as { license: string; version: string };
    expect(pkg.license).toBe('MIT');
    expect(pkg.version).toBe('1.30.8');
  });

  it('marca todos os documentos legais e inventário como rascunho sem aconselhamento jurídico', () => {
    const files = [
      'THIRD_PARTY_LICENSES.md',
      'docs/TERMOS_DE_USO.md',
      'docs/POLITICA_DE_PRIVACIDADE.md',
      'SECURITY.md',
    ];
    for (const rel of files) {
      const content = readRoot(rel);
      expect(content.toLowerCase(), rel).toContain('rascunho: não é aconselhamento jurídico');
    }
  });

  it('lista conexões externas e armazenamento local na política de privacidade', () => {
    const privacy = readRoot('docs/POLITICA_DE_PRIVACIDADE.md');
    expect(privacy).toContain('userData/LocaDecora');
    expect(privacy).toContain('viacep.com.br');
    expect(privacy).toContain('api.github.com');
    expect(privacy).toContain('wa.me');
    expect(privacy).toContain('graph.facebook.com');
  });

  it('inventaria licenças de terceiros sem GPL/AGPL na tabela de resumo', () => {
    const thirdParty = readRoot('THIRD_PARTY_LICENSES.md');
    expect(thirdParty).toContain('`OFL-1.1`');
    expect(thirdParty).toContain('`MPL-2.0`');
    expect(thirdParty).toContain('`Python-2.0`');

    const summarySection = thirdParty.split('### Notas de compatibilidade')[0];
    expect(summarySection).not.toMatch(/`[^`]*(AGPL|GPL|LGPL)[^`]*`/i);
  });

  it('expõe licença no BRAND_CONFIG e renderiza aba Sobre em Configurações', () => {
    expect(BRAND_CONFIG.license).toBe('MIT');

    const settings = readRoot('src/components/views/SettingsAndDesignView.tsx');
    expect(settings).toContain("'Sobre'");
    expect(settings).toContain("activeTab === 'Sobre'");
    expect(settings).toContain('BRAND_CONFIG.license');
    expect(settings).toContain('PRODUCT_VERSION');
    expect(settings).toContain('sem garantia');
  });

  it('mantém aviso jurídico nos modelos e prévia de contratos', () => {
    expect(CONTRACT_LEGAL_WARNING).toBe('Modelo de partida. Revise com um advogado antes de usar.');
    expect(DEFAULT_CONTRACT_TEMPLATES.length).toBeGreaterThan(0);

    expect(readRoot('src/modules/contratos/ContractTemplatesManager.tsx')).toContain(
      'CONTRACT_LEGAL_WARNING',
    );
    expect(readRoot('src/modules/contratos/ContractPrintPreviewModal.tsx')).toContain(
      'CONTRACT_LEGAL_WARNING',
    );
  });
});
