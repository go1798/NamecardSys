import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildYearDateRange } from '../services/gift.service.js';
import { chunkArray } from '../services/card.service.js';
import { generateProfileSlug } from '../services/profile.service.js';

describe('Phase 1 Performance Helpers (Indexes, Sargable Ranges, Batch Chunking)', () => {
  it('buildYearDateRange converts 4-digit years into sargable [start, end) ISO date bounds', () => {
    assert.deepEqual(buildYearDateRange('2026'), {
      start: '2026-01-01',
      end: '2027-01-01',
    });
    assert.deepEqual(buildYearDateRange('1999'), {
      start: '1999-01-01',
      end: '2000-01-01',
    });
    assert.equal(buildYearDateRange('26'), null);
    assert.equal(buildYearDateRange('abcd'), null);
    assert.equal(buildYearDateRange('1800'), null);
  });

  it('chunkArray splits large batch payloads evenly without losing or duplicating elements', () => {
    const items = Array.from({ length: 450 }, (_, idx) => idx + 1);
    const chunks = chunkArray(items, 200);
    assert.equal(chunks.length, 3);
    assert.equal(chunks[0].length, 200);
    assert.equal(chunks[1].length, 200);
    assert.equal(chunks[2].length, 50);
    assert.deepEqual(chunks.flat(), items);
    assert.deepEqual(chunkArray([], 200), []);
  });

  it('generateProfileSlug produces URL-safe unique slugs with hex suffix', () => {
    const slugA = generateProfileSlug({ english_name: 'Mike Lin', identity_label: '總經理' });
    const slugB = generateProfileSlug({ english_name: 'Mike Lin', identity_label: '總經理' });
    assert.match(slugA, /^mike-lin-[0-9a-f]{6}$/);
    assert.notEqual(slugA, slugB);

    const zhOnly = generateProfileSlug({ english_name: null, identity_label: '主身份' });
    assert.match(zhOnly, /^card-[0-9a-f]{6}$/);
  });
});
