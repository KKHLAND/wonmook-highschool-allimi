import { WonmookMcpBridge } from './mcpClient.js';

export interface AssistantToolTrace {
  tool: string;
  args: Record<string, unknown>;
  durationMs: number;
  summary: string;
}

export interface AssistantReference {
  type: 'disclosure' | 'attachment' | 'schedule' | 'meal';
  id: string;
  label: string;
  sublabel?: string;
}

export interface AssistantResponse {
  mode: 'mcp-router' | 'gemini-mcp';
  answer: string;
  traces: AssistantToolTrace[];
  references: AssistantReference[];
}

function extractYear(q: string): string | undefined {
  const m = q.match(/20(24|25|26|27)/);
  return m ? m[0] : undefined;
}

function extractDate(q: string): string | undefined {
  const full = q.match(/(20\d{2})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})/);
  if (full) {
    return `${full[1]}-${full[2].padStart(2, '0')}-${full[3].padStart(2, '0')}`;
  }
  const md = q.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (md) {
    return `2026-${md[1].padStart(2, '0')}-${md[2].padStart(2, '0')}`;
  }
  return undefined;
}

function extractMonth(q: string): string | undefined {
  const ym = q.match(/(20\d{2})[-./년\s]+(\d{1,2})\s*월?/);
  if (ym) return `${ym[1]}-${ym[2].padStart(2, '0')}`;
  const m = q.match(/(\d{1,2})\s*월/);
  if (m) return m[1].padStart(2, '0');
  return undefined;
}

function extractKeywords(q: string): string {
  const stopWords = [
    '원묵고',
    '원묵고등학교',
    '원묵',
    '알려줘',
    '알려주세요',
    '보여줘',
    '보여주세요',
    '찾아줘',
    '찾아주세요',
    '검색해줘',
    '궁금해',
    '뭐야',
    '무엇인가요',
    '어떻게',
    '되나요',
    '있나요',
    '해줘',
    '해주세요',
    '정리해줘',
    '비교해줘',
    '관련',
    '대해',
    '대한',
    '에서',
    '의',
    '은',
    '는',
    '이',
    '가',
    '을',
    '를',
  ];
  let cleaned = q.replace(/[?!.,~]/g, ' ');
  for (const w of stopWords) {
    cleaned = cleaned.replace(new RegExp(`(^|\\s)${w}(?=\\s|$)`, 'g'), ' ');
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

function parseAttachmentRefsFromMarkdown(md: string): AssistantReference[] {
  const refs: AssistantReference[] = [];
  const seen = new Set<string>();
  const regex = /첨부파일 ID\*\*:\s*`([^`]+)`/g;
  const titleRegex = /## \d+\.\s*\[첨부문서\]\s*(.+)/g;
  const titles: string[] = [];
  let tm: RegExpExecArray | null;
  while ((tm = titleRegex.exec(md)) !== null) {
    titles.push(tm[1].trim());
  }
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = regex.exec(md)) !== null) {
    const id = m[1];
    if (!seen.has(id)) {
      seen.add(id);
      refs.push({
        type: 'attachment',
        id,
        label: titles[idx] || id,
        sublabel: `첨부 ID: ${id}`,
      });
    }
    idx++;
  }
  const tableRegex = /\|\s*`([^`]+)`\s*\|\s*([^|]+)\|\s*\[([^\]]+)\]\s*([^|]+)\|\s*([^|]+)\|/g;
  while ((m = tableRegex.exec(md)) !== null) {
    const id = m[1].trim();
    if (!seen.has(id)) {
      seen.add(id);
      refs.push({
        type: 'attachment',
        id,
        label: m[5].trim(),
        sublabel: `[${m[3].trim()}] ${m[2].trim()}`,
      });
    }
  }
  return refs.slice(0, 8);
}

function parseDisclosureRefsFromMarkdown(md: string): AssistantReference[] {
  const refs: AssistantReference[] = [];
  const seen = new Set<string>();
  const regex = /\[공시항목\]\s*\[([^\]]+)\]\s*([^\n]+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(md)) !== null) {
    const itemNo = m[1].trim();
    const itemNm = m[2].trim();
    if (!seen.has(itemNo)) {
      seen.add(itemNo);
      refs.push({
        type: 'disclosure',
        id: itemNo,
        label: `[${itemNo}] ${itemNm}`,
        sublabel: '공시항목 상세 보기',
      });
    }
  }
  return refs.slice(0, 6);
}

async function runGeminiMcpLoop(
  bridge: WonmookMcpBridge,
  question: string,
  apiKey: string,
): Promise<AssistantResponse> {
  const status = await bridge.getStatus();
  const functionDeclarations = status.tools
    .filter((t) => t.name !== 'sync_schoolinfo')
    .map((t) => {
      const schema = t.inputSchema as {
        properties?: Record<string, { type?: string; description?: string; enum?: string[] }>;
        required?: string[];
      };
      const cleanProps: Record<string, Record<string, unknown>> = {};
      for (const [k, v] of Object.entries(schema.properties ?? {})) {
        const typeMap: Record<string, string> = {
          string: 'STRING',
          number: 'NUMBER',
          integer: 'INTEGER',
          boolean: 'BOOLEAN',
          array: 'ARRAY',
        };
        const prop: Record<string, unknown> = {
          type: typeMap[v.type ?? 'string'] ?? 'STRING',
          description: v.description ?? k,
        };
        if (v.enum) prop.enum = v.enum;
        if (v.type === 'array') prop.items = { type: 'STRING' };
        cleanProps[k] = prop;
      }
      return {
        name: t.name,
        description: t.description ?? t.title ?? t.name,
        parameters: {
          type: 'OBJECT',
          properties: cleanProps,
          required: schema.required ?? [],
        },
      };
    });

  const traces: AssistantToolTrace[] = [];
  const references: AssistantReference[] = [];
  const contents: Array<Record<string, unknown>> = [
    {
      role: 'user',
      parts: [{ text: question }],
    },
  ];

  const systemInstruction = {
    parts: [
      {
        text: '당신은 원묵고등학교 학교알리미 MCP 포털의 전문 안내 어시스턴트입니다. 반드시 제공된 MCP 도구를 호출해 원묵고등학교의 실제 공시 수치, 첨부문서 원문, 학사일정, 급식 데이터를 근거로 정확하고 간결한 한국어 마크다운으로 답변하세요. 출처(공시항목 번호나 첨부파일명)를 명시하세요.',
      },
    ],
  };

  for (let turn = 0; turn < 5; turn++) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction,
          contents,
          tools: [{ functionDeclarations }],
        }),
      },
    );

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Gemini API 호출 실패 (${resp.status}): ${errText.slice(0, 240)}`);
    }

    const json = (await resp.json()) as {
      candidates?: Array<{
        content?: {
          role: string;
          parts: Array<{
            text?: string;
            functionCall?: { name: string; args?: Record<string, unknown> };
          }>;
        };
      }>;
    };

    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const calls = parts.filter((p) => p.functionCall);
    if (calls.length === 0) {
      const answerText = parts
        .map((p) => p.text ?? '')
        .join('\n')
        .trim();
      return {
        mode: 'gemini-mcp',
        answer: answerText || '응답을 생성하지 못했습니다.',
        traces,
        references,
      };
    }

    contents.push({ role: 'model', parts });
    const responseParts: Array<Record<string, unknown>> = [];

    for (const part of calls) {
      const fc = part.functionCall!;
      const toolArgs = fc.args ?? {};
      const res = await bridge.callTool(fc.name, toolArgs);
      traces.push({
        tool: fc.name,
        args: toolArgs,
        durationMs: res.durationMs,
        summary: `${res.text.length.toLocaleString()}자 응답`,
      });
      references.push(
        ...parseDisclosureRefsFromMarkdown(res.text),
        ...parseAttachmentRefsFromMarkdown(res.text),
      );
      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: {
            result: res.text.slice(0, 18000),
          },
        },
      });
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    mode: 'gemini-mcp',
    answer: '도구 호출 한도에 도달했습니다. 질문을 조금 더 구체적으로 입력해 주세요.',
    traces,
    references,
  };
}

export async function runSmartAssistant(
  bridge: WonmookMcpBridge,
  question: string,
  geminiApiKey?: string,
): Promise<AssistantResponse> {
  const effectiveKey = geminiApiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (effectiveKey) {
    return runGeminiMcpLoop(bridge, question, effectiveKey);
  }

  const q = question.trim();
  const year = extractYear(q);
  const traces: AssistantToolTrace[] = [];
  const references: AssistantReference[] = [];

  // 1. Meal queries
  if (/급식|식단|중식|석식|점심|저녁|메뉴|칼로리|밥|돈까스|떡볶이|치킨|비빔밥/.test(q)) {
    const exactDate = extractDate(q);
    const args: Record<string, unknown> = { limit: 10 };
    if (exactDate) {
      args.date = exactDate;
    } else if (/오늘/.test(q)) {
      const now = new Date();
      const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      args.from_date = ymd;
      args.to_date = ymd;
    } else {
      const foodKw = extractKeywords(q).replace(/급식|식단|중식|석식|점심|저녁|메뉴|칼로리|언제|나오는|날/g, '').trim();
      if (foodKw) {
        args.keyword = foodKw;
      } else {
        const month = extractMonth(q);
        if (month && month.length === 2) {
          args.from_date = `${year ?? '2026'}-${month}-01`;
          args.to_date = `${year ?? '2026'}-${month}-31`;
        } else {
          args.limit = 6;
        }
      }
    }

    const res = await bridge.callTool('get_school_meals', args);
    traces.push({
      tool: 'get_school_meals',
      args,
      durationMs: res.durationMs,
      summary: '급식 식단 MCP 조회',
    });
    references.push({
      type: 'meal',
      id: exactDate || 'meals',
      label: '급식 식단 플래너에서 전체 보기',
      sublabel: '영양정보 · 알레르기 · 원산지 상세',
    });

    return {
      mode: 'mcp-router',
      answer: res.text,
      traces,
      references,
    };
  }

  // 2. Academic Schedule queries
  if (/학사일정|중간고사|기말고사|지필평가\s*일정|시험\s*일정|방학|개학|입학식|졸업식|수능|개교기념|체험학습|축제|묵향제|일정/.test(q)) {
    const month = extractMonth(q);
    const args: Record<string, unknown> = { year: year ?? '2026' };
    if (month) args.month = month;

    const eventKeywords = ['중간', '기말', '고사', '방학', '개학', '입학', '졸업', '수능', '체험', '축제', '개교', '평가', '모의'];
    const matchedKw = eventKeywords.find((k) => q.includes(k));
    if (matchedKw) args.keyword = matchedKw;

    const res = await bridge.callTool('get_academic_schedule', args);
    traces.push({
      tool: 'get_academic_schedule',
      args,
      durationMs: res.durationMs,
      summary: '학사일정 MCP 조회',
    });
    references.push({
      type: 'schedule',
      id: `${args.year}-${args.month ?? ''}`,
      label: `${args.year}년 학사일정 캘린더 열기`,
      sublabel: '월별 행사 및 학년별 대상 필터',
    });
    return { mode: 'mcp-router', answer: res.text, traces, references };
  }

  // 3. Subject evaluation plan (4-가)
  if (/수행평가|지필평가|평가계획|평가\s*비율|성취수준|반영비율/.test(q)) {
    const subjects = [
      '수학', '국어', '영어', '통합과학', '물리', '화학', '생명과학', '지구과학',
      '통합사회', '한국사', '정보', '인공지능', '체육', '음악', '미술', '중국어', '일본어', '윤리', '경제', '지리',
    ];
    const matchedSubject = subjects.find((s) => q.includes(s));
    const listArgs: Record<string, unknown> = {
      item: '4-가',
      year: year ?? '2026',
      ...(matchedSubject ? { keyword: matchedSubject } : {}),
      limit: 12,
    };
    const attRes = await bridge.callTool('list_attachments', listArgs);
    traces.push({
      tool: 'list_attachments',
      args: listArgs,
      durationMs: attRes.durationMs,
      summary: `교과별 평가계획 첨부파일 조회${matchedSubject ? ` (${matchedSubject})` : ''}`,
    });

    const attRefs = parseAttachmentRefsFromMarkdown(attRes.text);
    references.push(...attRefs);
    references.push({
      type: 'disclosure',
      id: '4-가',
      label: '[4-가] 교과별(학년별) 교수·학습 및 평가계획',
      sublabel: '공시항목 상세 보기',
    });

    let answer = attRes.text;
    if (attRefs.length > 0 && matchedSubject) {
      const firstId = attRefs[0].id;
      const contentArgs = { attachment_id: firstId, offset: 0, limit: 2400 };
      const docRes = await bridge.callTool('get_attachment_content', contentArgs);
      traces.push({
        tool: 'get_attachment_content',
        args: contentArgs,
        durationMs: docRes.durationMs,
        summary: `${attRefs[0].label} 원문 발췌`,
      });
      answer += `\n\n---\n\n### 대표 문서 원문 미리보기\n\n${docRes.text}`;
    }

    return { mode: 'mcp-router', answer, traces, references };
  }

  // 4. Multi-year comparison queries
  if (/추이|비교|변화|3년|2024.*2026|연도별/.test(q)) {
    const itemMap: Array<[RegExp, string, string]> = [
      [/학생수|학급당|학년별/, '3-가-3', '학년별·학급별 학생수'],
      [/진로|진학|대학|졸업생/, '13-다', '졸업생의 진로 현황'],
      [/예산|결산|회계|세입|세출/, '7-가', '학교회계 예·결산서'],
      [/교원|교사|선생님/, '6-가', '직위별 교원 현황'],
      [/학업성취|성취도|평균|표준편차/, '4-나', '교과별 학업성취 사항'],
      [/학교폭력|학폭/, '11-나', '학교폭력 실태조사'],
      [/동아리/, '15-나', '동아리 활동 현황'],
      [/방과후/, '15-라', '방과후학교 운영'],
      [/도서관|장서|대출/, '15-다', '학교 도서관 현황'],
      [/장학금/, '15-가', '장학금 수혜 현황'],
      [/교복/, '15-카', '교복 구매 유형 및 단가'],
    ];
    const found = itemMap.find(([re]) => re.test(q)) ?? [/.*/, '3-가-3', '학년별·학급별 학생수'];
    const cmpArgs = { item: found[1] };
    const res = await bridge.callTool('compare_disclosure_years', cmpArgs);
    traces.push({
      tool: 'compare_disclosure_years',
      args: cmpArgs,
      durationMs: res.durationMs,
      summary: `[${found[1]}] ${found[2]} 연도별 비교`,
    });
    references.push({
      type: 'disclosure',
      id: found[1],
      label: `[${found[1]}] ${found[2]}`,
      sublabel: '연도별 추이 비교 보기',
    });
    return { mode: 'mcp-router', answer: res.text, traces, references };
  }

  // 5. Direct overview / briefing queries
  if (/기본정보|학교\s*소개|종합\s*브리핑|브리핑|주소|전화|연락처|위치|교원\s*1인당|주변\s*학교/.test(q)) {
    const ovArgs = { format: 'markdown' };
    const ovRes = await bridge.callTool('get_school_overview', ovArgs);
    traces.push({
      tool: 'get_school_overview',
      args: ovArgs,
      durationMs: ovRes.durationMs,
      summary: '원묵고등학교 기본정보 및 주요지표 조회',
    });

    if (/브리핑/.test(q)) {
      const [sRes, gRes] = await Promise.all([
        bridge.callTool('get_disclosure_item', { item: '3-가-3', year: year ?? '2026' }),
        bridge.callTool('get_disclosure_item', { item: '13-다', year: year ?? '2026' }),
      ]);
      traces.push(
        { tool: 'get_disclosure_item', args: { item: '3-가-3', year: year ?? '2026' }, durationMs: sRes.durationMs, summary: '학년별·학급별 학생수' },
        { tool: 'get_disclosure_item', args: { item: '13-다', year: year ?? '2026' }, durationMs: gRes.durationMs, summary: '졸업생 진로 현황' },
      );
      references.push(
        { type: 'disclosure', id: '3-가-3', label: '[3-가-3] 학년별·학급별 학생수' },
        { type: 'disclosure', id: '13-다', label: '[13-다] 졸업생의 진로 현황' },
      );
      return {
        mode: 'mcp-router',
        answer: `${ovRes.text}\n\n---\n\n${sRes.text}\n\n---\n\n${gRes.text}`,
        traces,
        references,
      };
    }

    return { mode: 'mcp-router', answer: ovRes.text, traces, references };
  }

  // 6. Direct disclosure item match (item code/number or common topic)
  const itemCodeMatch = q.match(/\b(\d{1,2}-[가-하](?:-\d)?)\b/);
  if (itemCodeMatch) {
    const itemNo = itemCodeMatch[1];
    const itemArgs = { item: itemNo, ...(year ? { year } : {}) };
    const res = await bridge.callTool('get_disclosure_item', itemArgs);
    traces.push({
      tool: 'get_disclosure_item',
      args: itemArgs,
      durationMs: res.durationMs,
      summary: `공시항목 [${itemNo}] 조회`,
    });
    references.push({
      type: 'disclosure',
      id: itemNo,
      label: `[${itemNo}] 공시항목 상세`,
    });
    return { mode: 'mcp-router', answer: res.text, traces, references };
  }

  // 7. General full-text search across disclosures + 216 extracted attachments
  const searchQuery = extractKeywords(q) || q;
  const searchArgs: Record<string, unknown> = {
    query: searchQuery,
    ...(year ? { year } : {}),
    include_attachments: true,
    limit: 10,
  };
  const searchRes = await bridge.callTool('search_schoolinfo', searchArgs);
  traces.push({
    tool: 'search_schoolinfo',
    args: searchArgs,
    durationMs: searchRes.durationMs,
    summary: `통합 전문 검색 ("${searchQuery}")`,
  });

  references.push(
    ...parseDisclosureRefsFromMarkdown(searchRes.text),
    ...parseAttachmentRefsFromMarkdown(searchRes.text),
  );

  return {
    mode: 'mcp-router',
    answer: searchRes.text,
    traces,
    references,
  };
}
