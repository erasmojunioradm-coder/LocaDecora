import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteDatabaseManager } from '../electron/sqliteBridge';
import {
  buildBackupZipBytes,
  decodeAndVerifyBackupEnvelope,
  encodeBackupEnvelope,
} from '../src/modules/backup/backupCryptoAndZip';
import { APP_SCHEMA_VERSION, PRODUCT_VERSION } from '../src/version';

const ROOT = path.resolve(__dirname, '..');
const tempDirs: string[] = [];

function makeTempDir(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ld-final-${label}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Tarefa 13 — Verificação final de lançamento (sem alterar código de produção)', () => {
  it('instalação nova: abre vazia, cria admin/empresa/locação, fecha, reabre e preserva tudo', () => {
    const userDataDir = makeTempDir('fresh');
    const dbPath = path.join(userDataDir, 'locadecora.sqlite');

    const firstSession = new SqliteDatabaseManager(dbPath);
    firstSession.init();
    expect(firstSession.list('clientes')).toHaveLength(0);
    expect(firstSession.list('locacoes')).toHaveLength(0);

    const adminCfg = firstSession.create('configuracoes', {
      criado_por: 'admin-ana',
      dados: {
        chave: 'empresa',
        nomeFantasia: 'Festas da Ana',
        adminEmail: 'ana@example.com',
      },
    });
    const cliente = firstSession.create('clientes', {
      criado_por: 'admin-ana',
      prefixoNumero: 'CLI',
      dados: { nome: 'Maria Fictícia', telefone: '(11) 90000-1111' },
    });
    const locacao = firstSession.create('locacoes', {
      criado_por: 'admin-ana',
      prefixoNumero: 'LOC',
      dados: {
        clienteId: cliente.id,
        clienteNome: 'Maria Fictícia',
        dataEvento: '2027-02-15',
        totalCents: 185000,
        status: 'confirmada',
      },
    });
    firstSession.close();

    // Reabre a mesma instalação do zero
    const secondSession = new SqliteDatabaseManager(dbPath);
    secondSession.init();
    try {
      expect(secondSession.getById('configuracoes', adminCfg.id)?.dados.nomeFantasia).toBe(
        'Festas da Ana',
      );
      expect(secondSession.list('clientes')).toHaveLength(1);
      expect(secondSession.getById('clientes', cliente.id)?.dados.nome).toBe('Maria Fictícia');
      expect(secondSession.list('locacoes')).toHaveLength(1);
      expect(secondSession.getById('locacoes', locacao.id)?.dados.totalCents).toBe(185000);
    } finally {
      secondSession.close();
    }
  });

  it('duas empresas: pastas de dados diferentes não misturam nomes, clientes nem documentos', () => {
    const dirA = makeTempDir('empresa-a');
    const dirB = makeTempDir('empresa-b');

    const dbA = new SqliteDatabaseManager(path.join(dirA, 'locadecora.sqlite'));
    const dbB = new SqliteDatabaseManager(path.join(dirB, 'locadecora.sqlite'));
    dbA.init();
    dbB.init();

    dbA.create('configuracoes', {
      dados: { nomeFantasia: 'Locadora Sol' },
    });
    dbA.create('clientes', {
      prefixoNumero: 'CLI',
      dados: { nome: 'Cliente Exclusivo Sol' },
    });
    dbA.create('contratos', {
      prefixoNumero: 'CTR',
      dados: { titulo: 'Contrato Sol 001' },
    });

    dbB.create('configuracoes', {
      dados: { nomeFantasia: 'Locadora Lua' },
    });
    dbB.create('clientes', {
      prefixoNumero: 'CLI',
      dados: { nome: 'Cliente Exclusivo Lua' },
    });
    dbB.create('contratos', {
      prefixoNumero: 'CTR',
      dados: { titulo: 'Contrato Lua 001' },
    });

    dbA.close();
    dbB.close();

    const reopenA = new SqliteDatabaseManager(path.join(dirA, 'locadecora.sqlite'));
    const reopenB = new SqliteDatabaseManager(path.join(dirB, 'locadecora.sqlite'));
    try {
      expect(reopenA.list('clientes').map((c) => c.dados.nome)).toEqual(['Cliente Exclusivo Sol']);
      expect(reopenA.list('contratos').map((c) => c.dados.titulo)).toEqual(['Contrato Sol 001']);
      expect(reopenB.list('clientes').map((c) => c.dados.nome)).toEqual(['Cliente Exclusivo Lua']);
      expect(reopenB.list('contratos').map((c) => c.dados.titulo)).toEqual(['Contrato Lua 001']);
      expect(JSON.stringify(reopenA.list('configuracoes'))).not.toContain('Locadora Lua');
      expect(JSON.stringify(reopenB.list('configuracoes'))).not.toContain('Locadora Sol');
    } finally {
      reopenA.close();
      reopenB.close();
    }
  });

  it('backup/restauração entre instalações novas e limpeza de demo preservando dados reais', async () => {
    const dirOrigin = makeTempDir('origin');
    const dirTarget = makeTempDir('target');

    const origin = new SqliteDatabaseManager(path.join(dirOrigin, 'locadecora.sqlite'));
    origin.init();
    origin.create('clientes', {
      demonstracao: true,
      dados: { nome: 'Cliente Demo Fictício' },
    });
    const realClient = origin.create('clientes', {
      demonstracao: false,
      dados: { nome: 'Cliente Real da Ana' },
    });
    const realRental = origin.create('locacoes', {
      demonstracao: false,
      prefixoNumero: 'LOC',
      dados: { clienteId: realClient.id, totalCents: 99000 },
    });
    origin.saveModuleState({
      storageKey: 'ld_acesso_v1',
      moduleLabel: 'Acesso',
      payloadJson: JSON.stringify({ company: { nomeFantasia: 'Festas da Ana' } }),
      recordCount: 1,
      checksumSha256: 'chk-final-13',
      schemaVersion: APP_SCHEMA_VERSION,
      migratedFrom: 'localStorage',
    });

    // Limpeza de demonstração deve apagar somente o registro demo
    const removedDemo = origin.clearDemoRecords();
    expect(removedDemo).toBeGreaterThanOrEqual(1);
    expect(origin.list('clientes').map((c) => c.dados.nome)).toEqual(['Cliente Real da Ana']);
    expect(origin.getById('locacoes', realRental.id)?.dados.totalCents).toBe(99000);

    // Exporta backup e restaura em uma instalação nova
    const createdAtIso = new Date().toISOString();
    const exportedPayload = {
      ld_acesso_v1: origin.getModuleState('ld_acesso_v1')?.payloadJson,
      clientes: origin.list('clientes'),
      locacoes: origin.list('locacoes'),
    };
    const { envelopeJson } = await encodeBackupEnvelope({
      appVersion: PRODUCT_VERSION,
      schemaVersion: APP_SCHEMA_VERSION,
      createdAtIso,
      data: exportedPayload,
    });
    const zipBytes = buildBackupZipBytes({
      fileNameBase: 'locadecora-backup-final',
      envelopeJson,
      appVersion: PRODUCT_VERSION,
      schemaVersion: APP_SCHEMA_VERSION,
      createdAtIso,
    });
    expect(zipBytes.byteLength).toBeGreaterThan(0);

    const decoded = await decodeAndVerifyBackupEnvelope({
      envelopeJson,
      currentSchemaVersion: APP_SCHEMA_VERSION,
    });
    expect(decoded.ok).toBe(true);

    const target = new SqliteDatabaseManager(path.join(dirTarget, 'locadecora.sqlite'));
    target.init();
    try {
      const restoredClientes = (decoded.data?.clientes as Array<{ dados: Record<string, unknown> }>) ?? [];
      const restoredLocacoes = (decoded.data?.locacoes as Array<{ dados: Record<string, unknown> }>) ?? [];
      for (const c of restoredClientes) target.create('clientes', { dados: c.dados });
      for (const l of restoredLocacoes) target.create('locacoes', { dados: l.dados });
      expect(target.list('clientes').map((c) => c.dados.nome)).toEqual(['Cliente Real da Ana']);
      expect(target.list('locacoes').map((l) => l.dados.totalCents)).toEqual([99000]);
    } finally {
      origin.close();
      target.close();
    }
  });

  it('valida regras do instalador LocaDecora-Setup e presença de licenças na raiz', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      build: {
        files: string[];
        win: { artifactName: string };
      };
    };
    const yml = fs.readFileSync(path.join(ROOT, 'electron-builder.yml'), 'utf8');

    expect(pkg.build.win.artifactName).toBe('LocaDecora-Setup-${version}.${ext}');
    expect(yml).toContain('artifactName: "LocaDecora-Setup-${version}.${ext}"');

    for (const excluded of ['!tests/**', '!docs/**', '!.github/**', '!.env*']) {
      expect(pkg.build.files).toContain(excluded);
      expect(yml).toContain(excluded);
    }

    // Não inclui .aistudio, docs internos nem testes na lista positiva
    expect(pkg.build.files.some((f) => f === '.aistudio/**' || f === 'tests/**' || f === 'docs/**')).toBe(
      false,
    );

    // Licenças existem no projeto (inclusão em build.files será reportada ao usuário)
    expect(fs.existsSync(path.join(ROOT, 'LICENSE'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'THIRD_PARTY_LICENSES.md'))).toBe(true);
  });
});
