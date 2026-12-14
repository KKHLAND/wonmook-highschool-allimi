import assert from 'node:assert/strict';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { PROJECT_ROOT } from '../constants.js';

function getText(result: Awaited<ReturnType<Client['callTool']>>): string {
  const content = (result.content ?? []) as Array<{ type: string; text?: string }>;
  return content
    .filter((c) => c.type === 'text')
    .map((c) => c.text ?? '')
    .join('\n');
}

async function main() {
  const serverPath = path.join(PROJECT_ROOT, 'dist', 'index.js');
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    stderr: 'pipe',
  });

  const client = new Client({ name: 'wonmook-mcp-verifier', version: '1.0.0' });
  await client.connect(transport);

  try {
    // 1. Capabilities discovery
    const toolsRes = await client.listTools();
    console.log(`[PASS] listTools: ${toolsRes.tools.length} tools registered`);
    assert.equal(toolsRes.tools.length, 11);

    const resourcesRes = await client.listResources();
    console.log(`[PASS] listResources: ${resourcesRes.resources.length} concrete resources listed`);
    assert.ok(resourcesRes.resources.length >= 50);

    const templatesRes = await client.listResourceTemplates();
    console.log(`[PASS] listResourceTemplates: ${templatesRes.resourceTemplates.length} templates`);
    assert.equal(templatesRes.resourceTemplates.length, 2);

    const promptsRes = await client.listPrompts();
    console.log(`[PASS] listPrompts: ${promptsRes.prompts.length} prompts`);
    assert.equal(promptsRes.prompts.length, 2);

    // 2. get_school_overview
    const overview = await client.callTool({ name: 'get_school_overview', arguments: {} });
    const overviewText = getText(overview);
    assert.ok(overviewText.includes('원묵고등학교'), 'Overview must include school name');
    assert.ok(overviewText.includes('47개 항목'), 'Overview must include 47 items stat');
    console.log('[PASS] get_school_overview');

    // 3. list_disclosure_categories
    const catalog = await client.callTool({ name: 'list_disclosure_categories', arguments: {} });
    const catalogText = getText(catalog);
    assert.ok(catalogText.includes('총 47개 항목'), 'Catalog must list 47 items');
    assert.ok(catalogText.includes('교육활동') && catalogText.includes('학업성취사항'));
    console.log('[PASS] list_disclosure_categories');

    // 4. get_disclosure_item (tabular + multi-year)
    const students = await client.callTool({
      name: 'get_disclosure_item',
      arguments: { item: '3-가-3', year: '2026' },
    });
    const studentsText = getText(students);
    assert.ok(studentsText.includes('학년별·학급별 학생수'));
    assert.ok(studentsText.includes('1학년 > 전체학생'));
    console.log('[PASS] get_disclosure_item (3-가-3)');

    // 5. compare_disclosure_years
    const cmp = await client.callTool({
      name: 'compare_disclosure_years',
      arguments: { item: '13-다' },
    });
    const cmpText = getText(cmp);
    assert.ok(cmpText.includes('졸업생의 진로 현황'));
    assert.ok(cmpText.includes('2026') && cmpText.includes('2025') && cmpText.includes('2024'));
    console.log('[PASS] compare_disclosure_years (13-다)');

    // 6. get_category_disclosures
    const budgetCat = await client.callTool({
      name: 'get_category_disclosures',
      arguments: { category: '예결산현황', year: '2026' },
    });
    const budgetText = getText(budgetCat);
    assert.ok(budgetText.includes('학교회계 예·결산서') && budgetText.includes('학교발전기금'));
    console.log('[PASS] get_category_disclosures (예결산현황)');

    // 7. search_schoolinfo (across disclosures + extracted HWP/HWPX/PDF text)
    const search = await client.callTool({
      name: 'search_schoolinfo',
      arguments: { query: '수행평가', year: '2026', limit: 10 },
    });
    const searchText = getText(search);
    assert.ok(searchText.includes('[첨부문서]'));
    console.log('[PASS] search_schoolinfo ("수행평가")');

    // 8. list_attachments & get_attachment_content (HWP + PDF)
    const atts = await client.callTool({
      name: 'list_attachments',
      arguments: { item: '2-가', year: '2026' },
    });
    const attsText = getText(atts);
    assert.ok(attsText.includes('14_2026_1_0'));
    console.log('[PASS] list_attachments (2-가 PDFs)');

    const pdfDoc = await client.callTool({
      name: 'get_attachment_content',
      arguments: { attachment_id: '14_2026_1_0', limit: 1500 },
    });
    const pdfText = getText(pdfDoc);
    assert.ok(!pdfDoc.isError && pdfText.includes('원묵'), 'PDF text must be extracted cleanly');
    console.log(`[PASS] get_attachment_content (PDF 14_2026_1_0, ${pdfText.length} chars preview)`);

    const hwpDoc = await client.callTool({
      name: 'get_attachment_content',
      arguments: { attachment_id: '12_2026_1_1', limit: 1500 },
    });
    const hwpText = getText(hwpDoc);
    assert.ok(!hwpDoc.isError && hwpText.includes('원묵고등학교'), 'HWP text must be extracted cleanly');
    console.log(`[PASS] get_attachment_content (HWP 12_2026_1_1, ${hwpText.length} chars preview)`);

    // 9. get_academic_schedule
    const sched = await client.callTool({
      name: 'get_academic_schedule',
      arguments: { year: '2026' },
    });
    const schedText = getText(sched);
    assert.ok(schedText.includes('학사일정') && schedText.includes('2026-'));
    console.log('[PASS] get_academic_schedule (2026)');

    // 10. get_school_meals
    const meals = await client.callTool({
      name: 'get_school_meals',
      arguments: { from_date: '2026-05-01', to_date: '2026-05-15' },
    });
    const mealsText = getText(meals);
    assert.ok(mealsText.includes('급식 식단') && mealsText.includes('2026-05-'));
    console.log('[PASS] get_school_meals (2026-05)');

    // 11. Resource read checks
    const resOverview = await client.readResource({ uri: 'wonmook://overview' });
    assert.ok(resOverview.contents.length === 1);
    const resDisclosure = await client.readResource({ uri: 'wonmook://disclosure/03' });
    assert.ok(resDisclosure.contents.length === 1);
    const resAtt = await client.readResource({ uri: 'wonmook://attachment/12_2026_1_1' });
    assert.ok(resAtt.contents.length === 1);
    console.log('[PASS] readResource (overview, disclosure/03, attachment/12_2026_1_1)');

    console.log('\nALL MCP VERIFICATION CHECKS PASSED!');
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
