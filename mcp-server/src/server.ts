import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { WONMOOK_DEFAULT_SHL_IDF_CD, WONMOOK_SCHOOL_NAME } from './constants.js';
import { SchoolinfoClient } from './scraper/client.js';
import { syncAllSchoolinfoData } from './scraper/sync.js';
import { WonmookDataStore } from './store/data-store.js';

export function createWonmookMcpServer(store = new WonmookDataStore()): McpServer {
  const server = new McpServer({
    name: 'wonmook-highschool-schoolinfo',
    version: '1.0.0',
  });

  const client = new SchoolinfoClient();

  // =========================================================================
  // TOOLS (11 comprehensive tools covering every piece of Schoolinfo data)
  // =========================================================================

  server.registerTool(
    'get_school_overview',
    {
      title: '원묵고등학교 기본정보 및 요약 조회',
      description:
        '학교알리미에 공시된 원묵고등학교의 기본정보(설립구분/일자, 주소, 연락처, 홈페이지, 학생수/교원수, 좌표), 주요정보 지표(교원1인당 학생수, 학급당 학생수, 방과후학교, 도서관 이용 현황, 성별 학생수), 주변학교, 수집된 공시 통계를 조회합니다.',
      inputSchema: {
        format: z
          .enum(['markdown', 'json'])
          .optional()
          .default('markdown')
          .describe('출력 형식 (markdown 또는 json)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ format }) => {
      const overview = await store.getOverview();
      if (!overview) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: '로컬 공시 데이터가 아직 수집되지 않았습니다. sync_schoolinfo 도구를 실행하거나 `npm run sync`를 실행해 주세요.',
            },
          ],
        };
      }

      if (format === 'json') {
        return {
          content: [{ type: 'text', text: JSON.stringify(overview, null, 2) }],
        };
      }

      const b = overview.basicInfo;
      const lines = [
        `# ${b.schoolName} 학교알리미 기본정보`,
        `- **학교코드**: ${b.hgCd} (표준학교코드: ${b.sdSchulCode}, 시도교육청코드: ${b.atptOfcdcScCode})`,
        `- **관할교육청**: ${b.educationOffice ?? '-'}`,
        `- **설립구분 / 유형 / 특성**: ${b.establishmentType ?? '-'} / ${b.establishmentForm ?? '-'} / ${b.schoolCharacteristic ?? '-'}`,
        `- **설립일자**: ${b.foundedDate ?? '-'}`,
        `- **주소**: ${b.address ?? '-'}${b.latitude && b.longitude ? ` (위도 ${b.latitude}, 경도 ${b.longitude})` : ''}`,
        `- **연락처**: 대표 ${b.phone ?? '-'} | 교무실 ${b.teachersOfficePhone ?? '-'} | 행정실 ${b.adminOfficePhone ?? '-'} | 팩스 ${b.fax ?? '-'}`,
        `- **홈페이지**: ${b.homepage ?? '-'}`,
        `- **학생수**: ${b.studentCountSummary ?? '-'}`,
        `- **교원수**: ${b.teacherCountSummary ?? '-'}`,
        `- **체육집회공간**: ${b.gymSpace ?? '-'}`,
        `- **학교알리미 URL**: ${b.sourceUrl}`,
        '',
        '## 주요정보 요약',
        ...overview.keyInfoCards.map((c) => `- **${c.title}**: ${c.summaryText}`),
        '',
        '## 공시 데이터 수집 현황',
        `- **최종 동기화 시각**: ${overview.syncedAt}`,
        `- **공시 연도**: ${overview.availableYears.join(', ')}`,
        `- **분류 / 공시항목 수**: ${overview.stats.totalCategories}개 분류 / ${overview.stats.totalItems}개 항목`,
        `- **수집된 연도·차수 스냅샷**: ${overview.stats.totalRoundsCollected}건`,
        `- **수집된 첨부파일**: ${overview.stats.totalAttachments}건 (본문 텍스트 추출 완료: ${overview.stats.extractedAttachments}건)`,
      ];

      if (overview.nearbySchools.length > 0) {
        lines.push('', '## 주변학교', `- ${overview.nearbySchools.map((s) => s.name).join(', ')}`);
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
      };
    },
  );

  server.registerTool(
    'list_disclosure_categories',
    {
      title: '전체 공시 분류 및 47개 항목 카탈로그 조회',
      description:
        '원묵고등학교 학교알리미의 6개 공시 분류(교육활동, 교육여건, 학생현황, 교원현황, 예결산현황, 학업성취사항)와 47개 전체 공시항목 목록, 각 항목별 수집된 연도/차수 및 첨부파일 개수를 조회합니다.',
      inputSchema: {
        category: z
          .string()
          .optional()
          .describe('특정 분류 필터 (예: 교육활동, 교육여건, 학생현황, 교원현황, 예결산현황, 학업성취사항 또는 1~6)'),
        format: z.enum(['markdown', 'json']).optional().default('markdown'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ category, format }) => {
      const items = await store.getCatalog(category);
      const enriched = await Promise.all(
        items.map(async (item) => {
          const file = await store.getDisclosureItemFile(item.gsHangmokCd);
          const roundCount = file?.rounds.length ?? 0;
          const years = [...new Set((file?.rounds ?? []).map((r) => r.year))];
          const attachmentCount = (file?.rounds ?? []).reduce(
            (sum, r) => sum + r.attachments.length,
            0,
          );
          const latestRound = file?.rounds[0];
          return {
            ...item,
            years,
            roundCount,
            attachmentCount,
            latestRoundLabel: latestRound?.label,
            hasLatestData: latestRound?.hasData ?? false,
          };
        }),
      );

      if (format === 'json') {
        return {
          content: [{ type: 'text', text: JSON.stringify(enriched, null, 2) }],
        };
      }

      const byCat = new Map<string, typeof enriched>();
      for (const it of enriched) {
        const key = `${it.categoryId}. ${it.categoryName}`;
        if (!byCat.has(key)) byCat.set(key, []);
        byCat.get(key)!.push(it);
      }

      const lines: string[] = [
        `# ${WONMOOK_SCHOOL_NAME} 학교알리미 공시항목 카탈로그 (총 ${enriched.length}개 항목)`,
      ];
      for (const [catTitle, list] of byCat) {
        lines.push(`\n## ${catTitle} (${list.length}개)`);
        lines.push('| 항목번호 | 코드 | 항목명 | 수집연도 | 차수수 | 첨부파일 |');
        lines.push('| --- | --- | --- | --- | --- | --- |');
        for (const it of list) {
          lines.push(
            `| ${it.gsHangmokNo} | ${it.gsHangmokCd} | ${it.gsHangmokNm} | ${it.years.join(', ') || '-'} | ${it.roundCount} | ${it.attachmentCount}건 |`,
          );
        }
      }

      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );

  server.registerTool(
    'get_disclosure_item',
    {
      title: '특정 공시항목 상세 조회',
      description:
        '항목번호(예: "3-가-3", "4-가", "7-가", "1-가"), 항목코드(예: "03", "43"), 또는 항목명 일부(예: "학생수", "학업성취", "예·결산서", "교원")로 원묵고등학교의 특정 공시항목 데이터를 조회합니다. 표 데이터, 메타정보, 본문, 주석, 첨부파일 목록을 반환하며, live=true로 학교알리미 실시간 재조회도 가능합니다.',
      inputSchema: {
        item: z
          .string()
          .describe('공시항목 번호(예: "3-가-3"), 코드(예: "03"), 또는 항목명 키워드(예: "학년별", "학교규칙")'),
        year: z.string().optional().describe('조회할 공시연도 (예: "2026", "2025", "2024"). 생략 시 최신 차수 반환'),
        all_rounds: z
          .boolean()
          .optional()
          .default(false)
          .describe('true면 해당 항목(또는 연도)의 모든 차수를 함께 반환'),
        format: z.enum(['markdown', 'json']).optional().default('markdown'),
        live: z
          .boolean()
          .optional()
          .default(false)
          .describe('true면 로컬 캐시 대신 schoolinfo.go.kr에서 실시간으로 최신 데이터를 직접 가져옴'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item, year, all_rounds, format, live }) => {
      const catalogItem = await store.resolveCatalogItem(item);
      if (!catalogItem) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `"${item}"에 해당하는 공시항목을 찾지 못했습니다. list_disclosure_categories 도구로 47개 항목 목록을 확인해 주세요.`,
            },
          ],
        };
      }

      if (live) {
        const overview = await store.getOverview();
        const shlIdfCd = overview?.basicInfo.shlIdfCd ?? WONMOOK_DEFAULT_SHL_IDF_CD;
        const targetYear = year ?? overview?.availableYears[0] ?? '2026';
        const fetched = await client.fetchDisclosureRound(shlIdfCd, catalogItem, {
          value: targetYear,
          year: targetYear,
          chasu: '',
          label: `${targetYear}년 (실시간 조회)`,
        });
        const text =
          format === 'json' ? JSON.stringify(fetched.data, null, 2) : fetched.data.markdown;
        return { content: [{ type: 'text', text }] };
      }

      const itemFile = await store.getDisclosureItemFile(catalogItem.gsHangmokCd);
      if (!itemFile || itemFile.rounds.length === 0) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `[${catalogItem.gsHangmokNo}] ${catalogItem.gsHangmokNm}의 수집된 데이터가 없습니다. sync_schoolinfo를 실행해 주세요.`,
            },
          ],
        };
      }

      let rounds = itemFile.rounds;
      if (year) {
        rounds = rounds.filter((r) => r.year === year);
      }
      if (!all_rounds && rounds.length > 1) {
        rounds = [rounds[0]];
      }

      if (rounds.length === 0) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `[${catalogItem.gsHangmokNo}] ${catalogItem.gsHangmokNm}에 ${year}년 데이터가 없습니다. 사용 가능한 차수: ${itemFile.rounds.map((r) => `${r.year}(${r.label})`).join(', ')}`,
            },
          ],
        };
      }

      if (format === 'json') {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  item: itemFile.item,
                  availableRounds: itemFile.availableRounds,
                  rounds,
                },
                null,
                2,
              ),
            },
          ],
        };
      }

      const headerNote =
        itemFile.availableRounds.length > 1
          ? `> 사용 가능한 전체 연도/차수: ${itemFile.availableRounds.map((r) => `${r.label} [${r.value}]`).join(' | ')}\n\n`
          : '';
      const body = rounds.map((r) => r.markdown).join('\n\n---\n\n');
      return { content: [{ type: 'text', text: headerNote + body }] };
    },
  );

  server.registerTool(
    'get_category_disclosures',
    {
      title: '공시 분류별 전체 항목 일괄 조회',
      description:
        '특정 공시 분류(교육활동, 교육여건, 학생현황, 교원현황, 예결산현황, 학업성취사항)에 속한 모든 공시항목의 최신(또는 지정 연도) 데이터를 한 번에 조회합니다.',
      inputSchema: {
        category: z
          .string()
          .describe('분류명 또는 번호 (교육활동/1, 교육여건/2, 학생현황/3, 교원현황/4, 예결산현황/5, 학업성취사항/6)'),
        year: z.string().optional().describe('특정 공시연도 (예: "2026"). 생략 시 항목별 최신 차수'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ category, year }) => {
      const files = await store.getCategoryItemFiles(category);
      if (files.length === 0) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `"${category}" 분류에 해당하는 공시항목이 없습니다. 사용 가능한 분류: 교육활동, 교육여건, 학생현황, 교원현황, 예결산현황, 학업성취사항`,
            },
          ],
        };
      }

      const sections: string[] = [];
      for (const f of files) {
        const round = year
          ? f.rounds.find((r) => r.year === year)
          : f.rounds[0];
        if (round) {
          sections.push(round.markdown);
        } else {
          sections.push(
            `# [${f.item.gsHangmokNo}] ${f.item.gsHangmokNm}\n- 요청한 연도(${year}) 데이터 없음`,
          );
        }
      }

      return {
        content: [{ type: 'text', text: sections.join('\n\n---\n\n') }],
      };
    },
  );

  server.registerTool(
    'compare_disclosure_years',
    {
      title: '공시항목 연도별(2024~2026) 비교 조회',
      description:
        '특정 공시항목의 2024년, 2025년, 2026년 데이터를 연도별로 모아 추이 및 변화를 비교할 수 있도록 제공합니다.',
      inputSchema: {
        item: z.string().describe('공시항목 번호(예: "3-가-3", "13-다", "4-나", "7-가"), 코드, 또는 항목명'),
        years: z
          .array(z.string())
          .optional()
          .describe('비교할 연도 목록 (기본값: 수집된 모든 연도)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item, years }) => {
      const itemFile = await store.getDisclosureItemFile(item);
      if (!itemFile) {
        return {
          isError: true,
          content: [{ type: 'text', text: `"${item}" 공시항목을 찾지 못했습니다.` }],
        };
      }

      const targetYears =
        years && years.length > 0
          ? years
          : [...new Set(itemFile.rounds.map((r) => r.year))].sort((a, b) => Number(b) - Number(a));

      const sections: string[] = [
        `# [${itemFile.item.gsHangmokNo}] ${itemFile.item.gsHangmokNm} — 연도별 비교 (${targetYears.join(' vs ')})`,
      ];

      for (const y of targetYears) {
        const roundsForYear = itemFile.rounds.filter((r) => r.year === y);
        if (roundsForYear.length === 0) {
          sections.push(`\n## ${y}년\n- 해당 연도 공시 데이터 없음`);
          continue;
        }
        // Use the latest round for that year (or all if multiple like 1차/3차 budget)
        for (const r of roundsForYear) {
          sections.push(`\n---\n${r.markdown}`);
        }
      }

      return { content: [{ type: 'text', text: sections.join('\n') }] };
    },
  );

  server.registerTool(
    'search_schoolinfo',
    {
      title: '원묵고등학교 전체 공시 및 첨부문서 통합 전문 검색',
      description:
        '원묵고등학교의 47개 공시항목 표·본문·주석뿐만 아니라 217개 첨부파일(HWP/HWPX/PDF/XLSX — 학칙, 생활규정, 교과별 평가계획, 학업성적관리규정, 교육과정 등)에서 추출된 전문 텍스트 전체를 키워드로 검색합니다.',
      inputSchema: {
        query: z.string().min(1).describe('검색 키워드 (공백으로 구분된 복수 키워드 지원, 예: "수학 수행평가 비율", "두발 규정", "장학금")'),
        year: z.string().optional().describe('연도 필터 (예: "2026")'),
        category: z.string().optional().describe('분류 필터 (예: "교육활동", "학업성취사항")'),
        include_attachments: z
          .boolean()
          .optional()
          .default(true)
          .describe('첨부문서(HWP/HWPX/PDF/XLSX) 추출 전문 검색 포함 여부 (기본 true)'),
        limit: z.number().int().min(1).max(50).optional().default(15).describe('최대 결과 수 (기본 15)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, year, category, include_attachments, limit }) => {
      const hits = await store.search(query, {
        year,
        category,
        includeAttachments: include_attachments,
        limit,
      });

      if (hits.length === 0) {
        return {
          content: [
            {
              type: 'text',
              text: `"${query}"에 대한 검색 결과가 없습니다. 다른 키워드나 연도 필터를 조정해 보세요.`,
            },
          ],
        };
      }

      const lines = [`# 검색 결과: "${query}" (${hits.length}건)`];
      hits.forEach((h, i) => {
        if (h.sourceType === 'attachment') {
          lines.push(
            `\n## ${i + 1}. [첨부문서] ${h.fileName}`,
            `- **첨부파일 ID**: \`${h.attachmentId}\` (전문 열람: \`get_attachment_content\`)`,
            `- **공시항목**: [${h.gsHangmokNo}] ${h.gsHangmokNm} (${h.categoryName} / ${h.roundLabel})`,
            `- **발췌**: ${h.snippet}`,
          );
        } else {
          lines.push(
            `\n## ${i + 1}. [공시항목] [${h.gsHangmokNo}] ${h.gsHangmokNm}`,
            `- **분류 / 차수**: ${h.categoryName} / ${h.roundLabel} (항목코드: ${h.gsHangmokCd})`,
            `- **발췌**: ${h.snippet}`,
          );
        }
      });

      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );

  server.registerTool(
    'list_attachments',
    {
      title: '공시 첨부파일 목록 조회',
      description:
        '원묵고등학교 학교알리미에 등록된 모든 첨부파일(학칙, 학생생활규정, 학업성적관리규정, 교과별 평가계획서, 학교교육과정, 동아리/방과후/상담/안전/학교폭력 예방 계획 등)의 목록과 텍스트 추출 상태를 조회합니다.',
      inputSchema: {
        year: z.string().optional().describe('연도 필터 (예: "2026")'),
        item: z.string().optional().describe('공시항목 번호/코드/이름 필터 (예: "4-가", "1-가", "2-가")'),
        extension: z.string().optional().describe('파일 확장자 필터 (예: "hwp", "hwpx", "pdf", "xlsx")'),
        keyword: z.string().optional().describe('파일명 또는 과목/구분 키워드 필터 (예: "수학", "학칙", "영어", "교육과정")'),
        limit: z.number().int().min(1).max(300).optional().default(50),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ year, item, extension, keyword, limit }) => {
      const list = await store.listAttachments({ year, item, extension, keyword });
      const sliced = list.slice(0, limit);

      if (sliced.length === 0) {
        return {
          content: [{ type: 'text', text: '조건에 일치하는 첨부파일이 없습니다.' }],
        };
      }

      const lines = [
        `# 원묵고등학교 공시 첨부파일 목록 (표시 ${sliced.length}건 / 전체 일치 ${list.length}건)`,
        '| 첨부ID | 연도/차수 | 항목 | 파일명 | 크기 | 텍스트 추출 |',
        '| --- | --- | --- | --- | --- | --- |',
      ];

      for (const a of sliced) {
        const kb = a.sizeBytes ? `${Math.round(a.sizeBytes / 1024)}KB` : '-';
        const extStatus =
          a.extractionStatus === 'extracted'
            ? `완료 (${a.textLength?.toLocaleString() ?? 0}자)`
            : a.extractionStatus ?? '-';
        lines.push(
          `| \`${a.id}\` | ${a.roundLabel} | [${a.gsHangmokNo}] ${a.gsHangmokNm} | ${a.fileName} | ${kb} | ${extStatus} |`,
        );
      }

      lines.push('\n> 특정 문서의 본문을 보려면 `get_attachment_content` 도구에 `attachment_id`를 전달하세요.');
      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );

  server.registerTool(
    'get_attachment_content',
    {
      title: '공시 첨부파일 전문 텍스트 조회',
      description:
        '첨부파일 ID(예: "12_2026_1_1", "43_2026_3_63")로 HWP/HWPX/PDF/XLSX 등에서 추출된 원문 텍스트를 조회합니다. 긴 문서는 offset/limit으로 나누어 읽을 수 있습니다.',
      inputSchema: {
        attachment_id: z.string().describe('첨부파일 ID (list_attachments 또는 get_disclosure_item에서 확인)'),
        offset: z.number().int().min(0).optional().default(0).describe('시작 문자 위치 (기본 0)'),
        limit: z
          .number()
          .int()
          .min(500)
          .max(50000)
          .optional()
          .default(12000)
          .describe('반환할 최대 문자 수 (기본 12000)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ attachment_id, offset, limit }) => {
      const att = await store.getAttachmentById(attachment_id);
      if (!att) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `첨부파일 ID "${attachment_id}"를 찾지 못했습니다. list_attachments 도구로 ID를 확인해 주세요.`,
            },
          ],
        };
      }

      const fullText = await store.getAttachmentText(attachment_id);
      if (!fullText) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: `"${att.fileName}"의 추출 텍스트가 없습니다 (상태: ${att.extractionStatus ?? 'unknown'}${att.extractionError ? `, 사유: ${att.extractionError}` : ''}).\n원본 다운로드 URL: ${att.downloadUrl}`,
            },
          ],
        };
      }

      const slice = fullText.slice(offset, offset + limit);
      const hasMore = offset + limit < fullText.length;

      const header = [
        `# ${att.fileName}`,
        `- **첨부ID**: \`${att.id}\``,
        `- **공시항목**: [${att.gsHangmokNo}] ${att.gsHangmokNm} (${att.roundLabel})`,
        ...(att.context ? [`- **구분/맥락**: ${att.context}`] : []),
        `- **원본 다운로드 URL**: ${att.downloadUrl}`,
        `- **전체 길이**: ${fullText.length.toLocaleString()}자 (현재 범위: ${offset.toLocaleString()} ~ ${(offset + slice.length).toLocaleString()}${hasMore ? `, 다음 offset=${offset + limit}` : ', 끝'})`,
        '',
        '---',
        '',
      ].join('\n');

      return {
        content: [{ type: 'text', text: header + slice }],
      };
    },
  );

  server.registerTool(
    'get_academic_schedule',
    {
      title: '원묵고등학교 학사일정 조회',
      description:
        '학교알리미(NEIS 연계)의 원묵고등학교 학사일정을 조회합니다. 연도, 월, 시작/종료일, 키워드(예: 중간고사, 기말고사, 방학, 개교기념일, 졸업식, 수능)로 필터링할 수 있으며 live=true로 실시간 조회도 가능합니다.',
      inputSchema: {
        year: z.string().optional().describe('연도 필터 (예: "2026", "2025", "2024")'),
        month: z.string().optional().describe('월 필터 (예: "03", "11", "2026-05")'),
        from_date: z.string().optional().describe('시작일 YYYYMMDD 또는 YYYY-MM-DD'),
        to_date: z.string().optional().describe('종료일 YYYYMMDD 또는 YYYY-MM-DD'),
        keyword: z.string().optional().describe('행사명 키워드 (예: "고사", "방학", "체험학습", "축제")'),
        live: z.boolean().optional().default(false).describe('true면 학교알리미 NEIS API로 실시간 조회'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ year, month, from_date, to_date, keyword, live }) => {
      const normYmd = (s?: string) => (s ? s.replace(/-/g, '') : undefined);
      let fromYmd = normYmd(from_date);
      let toYmd = normYmd(to_date);

      if (month && /^\d{4}-\d{2}$/.test(month)) {
        const [y, m] = month.split('-');
        fromYmd = fromYmd ?? `${y}${m}01`;
        toYmd = toYmd ?? `${y}${m}31`;
      } else if (year && month && /^\d{1,2}$/.test(month)) {
        const mm = month.padStart(2, '0');
        fromYmd = fromYmd ?? `${year}${mm}01`;
        toYmd = toYmd ?? `${year}${mm}31`;
      } else if (year && !fromYmd && !toYmd) {
        fromYmd = `${year}0101`;
        toYmd = `${year}1231`;
      }

      let events;
      if (live && fromYmd && toYmd) {
        const overview = await store.getOverview();
        events = await client.fetchAcademicSchedule(
          fromYmd,
          toYmd,
          overview?.basicInfo.atptOfcdcScCode,
          overview?.basicInfo.sdSchulCode,
        );
      } else {
        const sched = await store.getSchedule();
        events = sched?.events ?? [];
        if (fromYmd) events = events.filter((e) => e.date >= fromYmd!);
        if (toYmd) events = events.filter((e) => e.date <= toYmd!);
        if (month && /^\d{1,2}$/.test(month) && !year) {
          const mm = month.padStart(2, '0');
          events = events.filter((e) => e.date.slice(4, 6) === mm);
        }
      }

      if (keyword) {
        const kw = keyword.toLowerCase();
        events = events.filter(
          (e) =>
            e.eventName.toLowerCase().includes(kw) ||
            (e.eventContent?.toLowerCase().includes(kw) ?? false),
        );
      }

      if (events.length === 0) {
        return {
          content: [{ type: 'text', text: '조건에 일치하는 원묵고등학교 학사일정이 없습니다.' }],
        };
      }

      const lines = [
        `# ${WONMOOK_SCHOOL_NAME} 학사일정 (${events.length}건)`,
        '| 날짜 | 행사명 | 대상학년 | 구분 |',
        '| --- | --- | --- | --- |',
      ];
      for (const e of events) {
        lines.push(
          `| ${e.dateFormatted} | ${e.eventName} | ${e.gradeTargets.join(', ') || '전체'} | ${e.dayType ?? '-'} |`,
        );
      }

      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );

  server.registerTool(
    'get_school_meals',
    {
      title: '원묵고등학교 급식 식단 조회',
      description:
        '학교알리미(NEIS 연계)의 원묵고등학교 급식 식단(메뉴, 칼로리, 원산지, 영양정보)을 날짜 또는 기간별로 조회합니다. live=true로 임의의 기간 실시간 조회도 지원합니다.',
      inputSchema: {
        date: z.string().optional().describe('특정 날짜 (YYYYMMDD 또는 YYYY-MM-DD)'),
        from_date: z.string().optional().describe('시작 날짜 (YYYYMMDD 또는 YYYY-MM-DD)'),
        to_date: z.string().optional().describe('종료 날짜 (YYYYMMDD 또는 YYYY-MM-DD)'),
        keyword: z.string().optional().describe('메뉴 키워드 검색 (예: "돈까스", "떡볶이", "비빔밥")'),
        live: z.boolean().optional().default(false).describe('true면 학교알리미 NEIS API로 실시간 조회'),
        limit: z.number().int().min(1).max(100).optional().default(30),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ date, from_date, to_date, keyword, live, limit }) => {
      const normYmd = (s?: string) => (s ? s.replace(/-/g, '') : undefined);
      const exactYmd = normYmd(date);
      const fromYmd = exactYmd ?? normYmd(from_date);
      const toYmd = exactYmd ?? normYmd(to_date);

      let meals;
      if (live && fromYmd && toYmd) {
        const overview = await store.getOverview();
        meals = await client.fetchMeals(
          fromYmd,
          toYmd,
          overview?.basicInfo.atptOfcdcScCode,
          overview?.basicInfo.sdSchulCode,
        );
      } else {
        const mealFile = await store.getMeals();
        meals = mealFile?.meals ?? [];
        if (fromYmd) meals = meals.filter((m) => m.date >= fromYmd);
        if (toYmd) meals = meals.filter((m) => m.date <= toYmd);
      }

      if (keyword) {
        const kw = keyword.toLowerCase();
        meals = meals.filter((m) => m.dishes.some((d) => d.toLowerCase().includes(kw)));
      }

      const sliced = meals.slice(0, limit);
      if (sliced.length === 0) {
        return {
          content: [
            {
              type: 'text',
              text: '조건에 일치하는 원묵고등학교 급식 식단 정보가 없습니다. (다른 기간은 from_date/to_date와 live=true로 조회해 보세요.)',
            },
          ],
        };
      }

      const lines = [
        `# ${WONMOOK_SCHOOL_NAME} 급식 식단 (표시 ${sliced.length}건 / 전체 일치 ${meals.length}건)`,
      ];
      for (const m of sliced) {
        lines.push(
          `\n## ${m.dateFormatted} (${m.mealType})${m.calories ? ` — ${m.calories}` : ''}`,
          `- **메뉴**: ${m.dishes.join(', ')}`,
          ...(m.nutritionInfo ? [`- **영양정보**: ${m.nutritionInfo}`] : []),
        );
      }

      return { content: [{ type: 'text', text: lines.join('\n') }] };
    },
  );

  server.registerTool(
    'sync_schoolinfo',
    {
      title: '원묵고등학교 학교알리미 데이터 실시간 동기화',
      description:
        '학교알리미(schoolinfo.go.kr)에서 원묵고등학교의 최신 공시 자료, 첨부파일, 학사일정, 급식 식단을 다시 수집하여 로컬 데이터 저장소를 갱신합니다. 특정 항목이나 연도만 부분 갱신할 수도 있습니다.',
      inputSchema: {
        items: z
          .array(z.string())
          .optional()
          .describe('갱신할 공시항목 번호/코드 목록 (생략 시 전체 47개 항목 갱신)'),
        years: z.array(z.string()).optional().describe('갱신할 연도 목록 (예: ["2026"])'),
        download_attachments: z
          .boolean()
          .optional()
          .default(true)
          .describe('첨부파일 다운로드 및 텍스트 추출 여부 (기본 true)'),
        force_redownload: z
          .boolean()
          .optional()
          .default(false)
          .describe('이미 캐시된 첨부파일도 강제 재다운로드 여부 (기본 false)'),
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    async ({ items, years, download_attachments, force_redownload }) => {
      const summary = await syncAllSchoolinfoData({
        itemFilter: items,
        yearFilter: years,
        downloadAttachments: download_attachments,
        forceRedownload: force_redownload,
      });
      await store.reload();

      return {
        content: [
          {
            type: 'text',
            text: `동기화가 완료되었습니다.\n\`\`\`json\n${JSON.stringify(summary, null, 2)}\n\`\`\``,
          },
        ],
      };
    },
  );

  // =========================================================================
  // RESOURCES (Static + Template URIs for direct MCP client browsing)
  // =========================================================================

  server.registerResource(
    'school-overview',
    'wonmook://overview',
    {
      title: '원묵고등학교 기본정보 및 요약',
      description: '원묵고등학교 학교알리미 기본정보, 주요정보 지표, 공시 통계 (JSON)',
      mimeType: 'application/json',
    },
    async (uri) => {
      const overview = await store.getOverview();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(overview ?? { error: 'Not synced yet' }, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'disclosure-catalog',
    'wonmook://catalog',
    {
      title: '원묵고등학교 47개 공시항목 카탈로그',
      description: '6개 분류 47개 공시항목 메타데이터 전체 목록 (JSON)',
      mimeType: 'application/json',
    },
    async (uri) => {
      const catalog = await store.getCatalog();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(catalog, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'academic-schedule',
    'wonmook://schedule',
    {
      title: '원묵고등학교 학사일정 (2024~2026)',
      description: '학교알리미 연계 원묵고등학교 전체 학사일정 데이터 (JSON)',
      mimeType: 'application/json',
    },
    async (uri) => {
      const sched = await store.getSchedule();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(sched ?? { events: [] }, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'school-meals',
    'wonmook://meals',
    {
      title: '원묵고등학교 급식 식단',
      description: '학교알리미 연계 원묵고등학교 급식 식단 데이터 (JSON)',
      mimeType: 'application/json',
    },
    async (uri) => {
      const meals = await store.getMeals();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(meals ?? { meals: [] }, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'disclosure-item',
    new ResourceTemplate('wonmook://disclosure/{itemCode}', {
      list: async () => {
        const catalog = await store.getCatalog();
        return {
          resources: catalog.map((c) => ({
            uri: `wonmook://disclosure/${c.gsHangmokCd}`,
            name: `[${c.gsHangmokNo}] ${c.gsHangmokNm}`,
            description: `${c.categoryName} > ${c.gsHangmokNm}`,
            mimeType: 'text/markdown',
          })),
        };
      },
    }),
    {
      title: '원묵고등학교 개별 공시항목 (최신 차수)',
      description: '항목코드(예: 03, 12, 39, 43) 또는 항목번호(예: 3-가-3)로 공시항목 마크다운 조회',
      mimeType: 'text/markdown',
    },
    async (uri, variables) => {
      const code = String(variables.itemCode ?? '');
      const itemFile = await store.getDisclosureItemFile(code);
      const latest = itemFile?.rounds[0];
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/markdown',
            text: latest?.markdown ?? `공시항목 "${code}" 데이터를 찾을 수 없습니다.`,
          },
        ],
      };
    },
  );

  server.registerResource(
    'attachment-text',
    new ResourceTemplate('wonmook://attachment/{attachmentId}', {
      list: async () => {
        const atts = await store.listAttachments({ extractedOnly: true });
        return {
          resources: atts.map((a) => ({
            uri: `wonmook://attachment/${a.id}`,
            name: `${a.fileName} (${a.roundLabel})`,
            description: `[${a.gsHangmokNo}] ${a.gsHangmokNm}`,
            mimeType: 'text/plain',
          })),
        };
      },
    }),
    {
      title: '원묵고등학교 공시 첨부파일 전문 텍스트',
      description: 'HWP/HWPX/PDF/XLSX 등에서 추출된 공시 첨부파일 전문 텍스트',
      mimeType: 'text/plain',
    },
    async (uri, variables) => {
      const id = String(variables.attachmentId ?? '');
      const text = await store.getAttachmentText(id);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'text/plain',
            text: text ?? `첨부파일 "${id}"의 추출 텍스트를 찾을 수 없습니다.`,
          },
        ],
      };
    },
  );

  // =========================================================================
  // PROMPTS (Reusable workflows for Wonmook High School analysis)
  // =========================================================================

  server.registerPrompt(
    'school_profile_briefing',
    {
      title: '원묵고등학교 종합 브리핑 작성',
      description:
        '학교알리미 공시 데이터를 바탕으로 원묵고등학교의 종합 학교 현황 리포트를 작성합니다.',
      argsSchema: {
        year: z.string().optional().describe('기준 공시연도 (기본 2026)'),
      },
    },
    ({ year }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `원묵고등학교의 ${year ?? '2026'}년 학교알리미 공시 자료를 바탕으로 종합 브리핑 리포트를 작성해 주세요. 다음 도구들을 호출하여 실제 수치를 인용해 주세요:\n1. get_school_overview (기본정보 및 주요지표)\n2. get_disclosure_item (3-가-3 학년별·학급별 학생수, 6-가 직위별 교원 현황, 13-다 졸업생의 진로 현황, 4-나 교과별 학업성취 사항, 7-가 학교회계 예·결산서)\n3. compare_disclosure_years로 최근 3년(2024~2026) 학생수 및 진로 추이 비교`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'analyze_subject_evaluation',
    {
      title: '교과별 평가계획(지필·수행평가) 분석',
      description:
        '특정 과목/학년의 원묵고등학교 교수·학습 및 평가계획 첨부파일을 찾아 지필평가·수행평가 비율과 평가 기준을 정리합니다.',
      argsSchema: {
        subject: z.string().describe('과목명 (예: 수학, 국어, 영어, 통합과학, 한국사)'),
        year: z.string().optional().describe('공시연도 (기본 2026)'),
      },
    },
    ({ subject, year }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `원묵고등학교 ${year ?? '2026'}학년도 "${subject}" 교과의 교수·학습 및 평가계획을 분석해 주세요.\n1. list_attachments(item="4-가", year="${year ?? '2026'}", keyword="${subject}")로 해당 평가계획 첨부파일을 찾고,\n2. get_attachment_content로 전문을 읽은 뒤 지필평가/수행평가 반영비율, 영역별 평가요소, 성취수준 기준, 유의사항을 표로 정리해 주세요.`,
          },
        },
      ],
    }),
  );

  return server;
}
