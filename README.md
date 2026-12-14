# 원묵고등학교 학교알리미 MCP 포털 (`wonmook-highschool-app`)

[KKHLAND/wonmook-highschool](https://github.com/KKHLAND/wonmook-highschool) MCP 서버와 실제 **Model Context Protocol**로 연동되는 원묵고등학교 통합 데이터 웹 애플리케이션입니다.  
시각 디자인 시스템은 [KKHLAND/wonmook-hs](https://github.com/KKHLAND/wonmook-hs)를 참고하여 구성했습니다.

## 실행 환경별 MCP 아키텍처 (Local + Vercel 풀스택)

- **로컬 실행 (`npm start` / `npm run dev`)**: `StdioClientTransport`로 내장 `mcp-server/dist/index.js` 자식 프로세스를 연결하며, MCP 콘솔에서 외부 MCP 서버 경로 변경·재연결 및 로컬 데이터 동기화(`sync_schoolinfo`)가 가능합니다.
- **Vercel 배포 (자동 감지)**: 서버리스 환경(`VERCEL=1`)에서는 자식 프로세스 대신 같은 Node.js 런타임 내에서 **`InMemoryTransport`**로 `createWonmookMcpServer()`와 직접 MCP 통신합니다.
- **원격 Streamable HTTP MCP 엔드포인트 (`/api/mcp`)**: 로컬과 Vercel 모두에서 `/api/mcp` 경로가 Stateless Streamable HTTP MCP 서버로 동작하므로, 배포 후 외부 MCP 클라이언트에서 원격 URL로 바로 연결할 수 있습니다.

## 주요 기능

1. **학교 현황 대시보드** (`get_school_overview`, `list_disclosure_categories`)
2. **공시 자료 탐색기** (`get_disclosure_item`, `compare_disclosure_years`, `live=true` 실시간 조회)
3. **통합 전문 검색 및 문서함** (`search_schoolinfo`, `list_attachments`, `get_attachment_content`, 원문 하이라이트 리더)
4. **학사일정 캘린더** (`wonmook://schedule`, `get_academic_schedule`)
5. **급식 식단표** (`wonmook://meals`, `get_school_meals`, 칼로리·탄단지 비율·18종 알레르기 정보)
6. **MCP 스마트 어시스턴트** (내장 MCP 라우터 + 선택적 Gemini API 키 함수 호출 + 공식 MCP 프롬프트 실행)
7. **MCP 서버 콘솔** (11개 도구 실행, 리소스/프롬프트 인스펙터, 실시간 호출 로그, 원격 `/api/mcp` 주소 복사)

## 로컬 실행 방법

```bash
# 루트에서 워크스페이스 전체 의존성 설치
npm install

# 전체 빌드 (mcp-server -> server -> client)
npm run build

# 프로덕션 단일 서버 실행 (http://localhost:3100)
npm start

# 개발 모드 실행 (API :3100 + Vite :5173)
npm run dev
```

## Vercel 배포 방법

1. 이 프로젝트를 GitHub 저장소에 푸시합니다.
2. [Vercel](https://vercel.com)에서 해당 GitHub 저장소를 Import합니다.
3. 별도 설정 변경 없이 [vercel.json](./vercel.json)이 자동 적용되어 프론트엔드(`client/dist`)와 API/MCP 함수(`api/index.ts`)가 함께 배포됩니다.
4. *(선택)* Vercel 프로젝트 환경 변수에 `GEMINI_API_KEY`를 추가하면 AI 어시스턴트에서 Gemini LLM + MCP 도구 호출 모드가 기본 활성화됩니다.
5. *(선택)* [.github/workflows/sync-schoolinfo.yml](./.github/workflows/sync-schoolinfo.yml)을 통해 매주 최신 공시 스냅샷을 자동 갱신하고 Vercel 자동 재배포로 연결할 수 있습니다.

## 원격 MCP 클라이언트 연결 예시 (배포 후)

```json
{
  "mcpServers": {
    "wonmook-highschool-remote": {
      "url": "https://<your-vercel-domain>/api/mcp"
    }
  }
}
```
