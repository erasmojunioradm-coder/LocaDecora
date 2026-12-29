import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SqliteDatabaseManager } from '../electron/sqliteBridge';
import { useAccountantStore } from '../src/modules/financeiro/accountantStore';
import { generateQrMatrix } from '../src/modules/vitrine/qrSvg';
import {
  ASSET_QR_PREFIX,
  generateAssetQrPayload,
  parseAssetQrPayload,
} from '../src/shared/utils/codes';
import { buildPixBrCodeResult } from '../src/shared/utils/pix';

describe('Tarefa 12B — comportamentos alterados na limpeza', () => {
  it('(a) gera e lê de volta a mesma entidade e código no QR de etiquetas', () => {
    const entities = ['produto', 'unidade', 'kit', 'locacao'] as const;
    for (const entity of entities) {
      const payload = generateAssetQrPayload(entity, `  cad-001:${entity}  `);
      expect(payload.startsWith(`${ASSET_QR_PREFIX}:`)).toBe(true);
      const parsed = parseAssetQrPayload(payload);
      expect(parsed).toEqual({
        entity,
        code: `CAD-001:${entity.toUpperCase()}`,
      });
    }
    expect(parseAssetQrPayload('INVALIDO:UNIDADE:1')).toBeNull();
    expect(parseAssetQrPayload(`${ASSET_QR_PREFIX}:DESCONHECIDO:1`)).toBeNull();
  });

  it('(b) cria, lista, restaura e limpa snapshots SQLite com prefixo locadecora-', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-snap-test-'));
    const dbPath = path.join(tmpDir, 'locadecora.sqlite');
    const mgr = new SqliteDatabaseManager(dbPath);
    try {
      mgr.init();
      const created = await mgr.createSafetySnapshotFile('antes-teste');
      expect(created.ok).toBe(true);
      expect(created.filePath).toBeTruthy();

      const snapName = path.basename(created.filePath!);
      expect(snapName).toMatch(/^locadecora-antes-teste-.*\.sqlite$/);

      const dir = mgr.getSafetyBackupsDir();
      const listed = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite'));
      expect(listed).toContain(snapName);

      const restored = mgr.restoreSafetySnapshotFile(created.filePath!);
      expect(restored.ok).toBe(true);

      fs.unlinkSync(created.filePath!);
      const afterCleanup = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite'));
      expect(afterCleanup).not.toContain(snapName);
    } finally {
      mgr.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('(c) mantém referência Pix padrão do PDV alfanumérica e válida no EMV', () => {
    const pdvSource = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/pdv/modals/PdvPaymentModal.tsx'),
      'utf8',
    );
    const match = pdvSource.match(/ref:\s*'([^']+)'/);
    expect(match).not.toBeNull();
    const ref = match![1];
    expect(ref).toMatch(/^[A-Za-z0-9]+$/);
    expect(ref.length).toBeGreaterThanOrEqual(1);
    expect(ref.length).toBeLessThanOrEqual(25);

    const res = buildPixBrCodeResult({
      chavePix: 'pix@example.com',
      valorCents: 12500,
      ref,
      merchantName: 'Empresa Teste',
      merchantCity: 'Sao Paulo',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload).toContain(ref);
    }
  });

  it('(d) gera matriz QR sem erro quando o texto está vazio (sem URL de fallback)', () => {
    const emptyMatrix = generateQrMatrix('');
    expect(Array.isArray(emptyMatrix)).toBe(true);
    expect(emptyMatrix.length).toBeGreaterThan(0);

    const qrSource = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/vitrine/qrSvg.ts'),
      'utf8',
    );
    expect(qrSource).not.toMatch(/text\s*\|\|\s*['"`]https?:\/\//);
  });

  it('(e) importa plano de contas CSV ignorando cabeçalho Categoria sem regex legado', () => {
    const firstEntry = useAccountantStore.getState().chartOfAccounts[0];
    expect(firstEntry).toBeDefined();
    const csv = [
      'Categoria;Codigo;Conta',
      `${firstEntry.appCategory};9.9.99;Conta Importada Teste`,
    ].join('\n');

    const res = useAccountantStore.getState().importChartFromCsv(csv);
    expect(res.updated).toBe(1);
    const updated = useAccountantStore
      .getState()
      .chartOfAccounts.find((c) => c.appCategory === firstEntry.appCategory);
    expect(updated?.accountCode).toBe('9.9.99');
    expect(updated?.accountName).toBe('Conta Importada Teste');
  });
});
