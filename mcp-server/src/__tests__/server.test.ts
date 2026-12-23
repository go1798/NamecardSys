import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NcsAssistantClient } from '../client.js';
import { MCP_TOOLS, NcsMcpServer } from '../server.js';

describe('NCS Read-Only MCP Server (JSON-RPC 2.0)', () => {
  it('initialize 與 tools/list 符合 MCP 協定且只暴露 4 支精簡工具', async () => {
    const client = new NcsAssistantClient({
      apiBaseUrl: 'https://example.test/api',
      apiKey: 'ncs_ro_test_key_1234567890123456',
    });
    const server = new NcsMcpServer(client);

    const init = await server.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    });
    assert.equal(init?.id, 1);
    assert.equal((init?.result as { protocolVersion: string }).protocolVersion, '2025-03-26');

    const notif = await server.handleMessage({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    assert.equal(notif, null);

    const list = await server.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
    });
    const tools = (list?.result as { tools: typeof MCP_TOOLS }).tools;
    assert.equal(tools.length, 4);
    assert.deepEqual(
      tools.map((t) => t.name),
      ['search_contacts', 'get_contact', 'list_reminders', 'search_gifts']
    );
  });

  it('search_contacts 回傳超省 Token 純文字並啟用 30 秒快取避免重複打後端', async () => {
    let fetchCalls = 0;
    const mockFetch: typeof fetch = async (input) => {
      fetchCalls += 1;
      const url = String(input);
      assert.ok(url.includes('/assistant/search?q='));
      return new Response(
        JSON.stringify({
          total: 1,
          shown: 1,
          items: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              name: '陳冠豪',
              en: 'James Chen',
              company: '芯測科技股份有限公司',
              title: '董事長',
              phone: '03-5601667',
              email: 'james.chen@istart-tek.com',
              tax_id: '25089282',
              starred: true,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const client = new NcsAssistantClient({
      apiBaseUrl: 'https://example.test/api',
      apiKey: 'ncs_ro_test_key_1234567890123456',
      fetchImpl: mockFetch,
    });
    const server = new NcsMcpServer(client);

    const res1 = await server.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'search_contacts', arguments: { q: '芯測' } },
    });
    const text1 = (res1?.result as { content: Array<{ text: string }> }).content[0].text;
    assert.match(text1, /★陳冠豪\(James Chen\)/);
    assert.match(text1, /芯測科技股份有限公司·董事長/);
    assert.match(text1, /統編:25089282/);

    // 相同查詢 30 秒內命中快取，不再重打遠端 API
    await server.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'search_contacts', arguments: { q: '芯測' } },
    });
    assert.equal(fetchCalls, 1);
  });

  it('get_contact 拒絕非 UUID 並格式化完整檔案（不含禮品金額時不顯示 NT$）', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          id: '11111111-1111-4111-8111-111111111111',
          name: '陳冠豪',
          company: '芯測科技股份有限公司',
          titles: ['董事長'],
          phones: ['03-5601667'],
          company_gov: {
            name: '芯測科技股份有限公司',
            status: '核准設立',
            rep: '陳冠豪',
            capital: '2.5億元',
          },
          recent_gifts: [
            { date: '2026-09-15', dir: '送出', occasion: '中秋', item: '微熱山丘鳳梨酥' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const client = new NcsAssistantClient({
      apiBaseUrl: 'https://example.test/api',
      apiKey: 'ncs_ro_test_key_1234567890123456',
      fetchImpl: mockFetch,
    });
    const server = new NcsMcpServer(client);

    const bad = await server.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'get_contact', arguments: { id: 'not-a-uuid' } },
    });
    assert.equal((bad?.result as { isError?: boolean }).isError, true);

    const good = await server.handleMessage({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'get_contact',
        arguments: { id: '11111111-1111-4111-8111-111111111111' },
      },
    });
    const text = (good?.result as { content: Array<{ text: string }> }).content[0].text;
    assert.match(text, /商工情報: 芯測科技股份有限公司 \| 核准設立/);
    assert.match(text, /微熱山丘鳳梨酥/);
    assert.equal(text.includes('NT$'), false);
  });
});
