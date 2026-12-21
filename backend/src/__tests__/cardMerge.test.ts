import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeMultilineText,
  mergePhonesUnique,
  mergeSocialLinks,
  mergeStringsUnique,
} from '../services/card.service.js';

describe('Multi-Identity Card Merge Helpers', () => {
  it('mergePhonesUnique deduplicates numbers ignoring punctuation while preserving distinct extensions', () => {
    const merged = mergePhonesUnique(
      [
        { type: 'mobile', number: '0912-345-678', ext: null },
        { type: 'office', number: '02-2720-8899', ext: '101' },
      ],
      [
        { type: 'mobile', number: '0912345678', ext: null },
        { type: 'office', number: '02-2720-8899', ext: '202' },
        { type: 'office', number: '02-8789-0000', ext: null },
      ]
    );

    assert.equal(merged.length, 4);
    assert.deepEqual(merged[0], { type: 'mobile', number: '0912-345-678', ext: null });
    assert.deepEqual(merged[1], { type: 'office', number: '02-2720-8899', ext: '101' });
    assert.deepEqual(merged[2], { type: 'office', number: '02-2720-8899', ext: '202' });
    assert.deepEqual(merged[3], { type: 'office', number: '02-8789-0000', ext: null });
  });

  it('mergeStringsUnique deduplicates emails case-insensitively and trims whitespace', () => {
    const merged = mergeStringsUnique(
      ['Alice@Example.com', '  '],
      ['alice@example.com', 'alice@second-co.tw']
    );
    assert.deepEqual(merged, ['Alice@Example.com', 'alice@second-co.tw']);
  });

  it('mergeSocialLinks keeps primary values and fills missing platforms from secondary', () => {
    const merged = mergeSocialLinks(
      { line: 'mike_line', linkedin: null, wechat: null, instagram: 'mike_ig' },
      {
        line: 'other_line',
        linkedin: 'https://linkedin.com/in/mike',
        wechat: 'mike_wx',
        facebook: 'mike.fb',
        whatsapp: '+886912345678',
      }
    );
    assert.deepEqual(merged, {
      line: 'mike_line',
      linkedin: 'https://linkedin.com/in/mike',
      wechat: 'mike_wx',
      facebook: 'mike.fb',
      instagram: 'mike_ig',
      whatsapp: '+886912345678',
    });
  });

  it('mergeMultilineText avoids duplicating identical snippets', () => {
    assert.equal(mergeMultilineText('愛喝烏龍茶', '愛喝烏龍茶'), '愛喝烏龍茶');
    assert.equal(mergeMultilineText('愛喝烏龍茶', '不吃牛肉'), '愛喝烏龍茶\n---\n不吃牛肉');
    assert.equal(mergeMultilineText(null, '新備註'), '新備註');
  });
});
