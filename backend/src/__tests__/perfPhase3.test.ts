import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  hashPassword,
  hashPasswordAsync,
  verifyPasswordHash,
  verifyPasswordHashAsync,
} from '../services/user.service.js';
import { clearMoeaCache, MoeaGcisService } from '../services/moeaGcis.service.js';

describe('Phase 3 Async Scrypt & MOEA Two-Tier Cache / Single-Flight', () => {
  it('hashPasswordAsync and verifyPasswordHashAsync are fully interoperable with sync versions', async () => {
    const asyncHash = await hashPasswordAsync('MyStrongPass#2026');
    assert.ok(asyncHash.startsWith('scrypt:'));
    assert.equal(await verifyPasswordHashAsync('MyStrongPass#2026', asyncHash), true);
    assert.equal(await verifyPasswordHashAsync('WrongPass', asyncHash), false);
    assert.equal(verifyPasswordHash('MyStrongPass#2026', asyncHash), true);

    const syncHash = hashPassword('LegacyPass!99');
    assert.equal(await verifyPasswordHashAsync('LegacyPass!99', syncHash), true);
  });

  it('MoeaGcisService deduplicates concurrent lookups (single-flight), serves L1 cache, and honors bypassCache', async () => {
    clearMoeaCache();

    let fetchCalls = 0;
    const svc = new MoeaGcisService();

    // Stub DB lookup and external HTTP fetcher to test single-flight & cache deterministically
    const svcInternal = svc as unknown as {
      lookupFreshCompanyFromDb: (taxId: string) => Promise<null>;
      fetchGcisJson: (url: string) => Promise<Array<Record<string, unknown>>>;
      fetchCompanyBusinessItems: (taxId: string) => Promise<string[]>;
    };
    svcInternal.lookupFreshCompanyFromDb = async () => null;
    svcInternal.fetchCompanyBusinessItems = async () => ['I301010 資訊軟體服務業'];
    svcInternal.fetchGcisJson = async (url: string) => {
      fetchCalls += 1;
      await new Promise((r) => setTimeout(r, 25));
      if (url.includes('5F64D864')) {
        return [
          {
            Business_Accounting_NO: '24536806',
            Company_Name: '雲端智匯科技股份有限公司',
            Company_Status_Desc: '核准設立',
            Responsible_Name: '林志明',
            Capital_Stock_Amount: 100_000_000,
            Paid_In_Capital_Amount: 85_000_000,
            Company_Setup_Date: '1050518',
            Company_Location: '臺北市信義區松仁路100號18樓',
          },
        ];
      }
      return [];
    };

    // 3 筆併發同統編請求：只觸發 1 輪平行查（company + business = 2 fetchCalls）
    const [r1, r2, r3] = await Promise.all([
      svc.enrich({ taxId: '24536806' }),
      svc.enrich({ taxId: '24536806' }),
      svc.enrich({ taxId: '24536806' }),
    ]);
    assert.equal(r1.match_status, 'exact');
    assert.equal(r2.selected?.official_name, '雲端智匯科技股份有限公司');
    assert.equal(r3.selected?.tax_id, '24536806');
    assert.equal(fetchCalls, 2);

    // L1 快取命中：不再發起任何外部呼叫
    const cached = await svc.enrich({ taxId: '24536806' });
    assert.equal(cached.selected?.official_name, '雲端智匯科技股份有限公司');
    assert.equal(fetchCalls, 2);

    // 手動重查（bypassCache: true）：強制重新向經濟部 API 取得最新資料
    const refreshed = await svc.enrich({ taxId: '24536806', bypassCache: true });
    assert.equal(refreshed.match_status, 'exact');
    assert.equal(fetchCalls, 4);

    clearMoeaCache();
  });
});
