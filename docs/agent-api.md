# 에이전트용 읽기 전용 API

외부 에이전트(예: 헤르메스 CORE)가 코어 세일즈의 리드·딜 현황을 **읽기만** 하는 창구입니다. 쓰기는 지원하지 않습니다(POST 등은 405).

- 주소: `https://core-sales-intranet.vercel.app`
- 인증: 모든 요청에 `Authorization: Bearer <AGENT_API_TOKEN>` (Vercel 환경변수 `AGENT_API_TOKEN`과 같은 값). 틀리면 401, 서버에 토큰이 없으면 503.
- 호출 제한: IP당 분당 60회(429).
- 개인정보: 전화번호·이메일은 내보내지 않습니다. 리드 `id`도 전화번호가 들어 있는 원래 id가 아니라 해시값입니다.
- 데이터 출처: 구글 시트(문의 시트). 최대 10초 정도 지연될 수 있습니다(`fetchedAt` 참고).

## GET /api/agent/leads

| 쿼리 | 설명 |
|---|---|
| `owner` | 담당자 이름 일부. 예: `Connor`, `김세현`, `미배정` |
| `stage` | `리드` `상담` `제안` `계약` (영문 lead·discovery·proposal·won도 가능) |
| `q` | 상호명 일부(공백 무시) |
| `since` | `YYYY-MM-DD` 이후 최초 문의 건 |
| `closed` | 기본 `no`(종료 제외). `yes`=종료만, `all`=전부 |
| `limit` | 기본 50, 최대 200 |

응답: `{ fetchedAt, matched, returned, leads: [ { id, company, owner, stage, sheetStage, closed, services, channel, receivedAt, lastActivityAt, nextAction, probability, contractAmount, memo } ] }` (최근 문의순)

- `stage`는 칸반의 4단계, `sheetStage`는 시트 '단계' 칸의 세부 값(딜 (제안중)·제안서 전달·견적서 전달·계약서 전달·부재중 등)입니다.
- `contractAmount`는 원 단위 숫자(없으면 null), `memo`는 500자까지입니다.

## GET /api/agent/summary

종료를 뺀 `total`, 종료 `closed`, 단계별 `byStage`, 담당자별 `byOwner`(건수·계약 건수·계약 금액), 전체 `contract`(건수·금액), `unassigned`(미배정 수).

## 예시

```bash
curl -s -H "Authorization: Bearer $AGENT_API_TOKEN" \
  "https://core-sales-intranet.vercel.app/api/agent/leads?owner=Connor&stage=상담&limit=20"
curl -s -H "Authorization: Bearer $AGENT_API_TOKEN" \
  "https://core-sales-intranet.vercel.app/api/agent/summary"
```

## POST /api/agent/actions — 리드 1건 고치기 (쓰기)

읽기 토큰과 **다른** 토큰을 씁니다: `Authorization: Bearer <AGENT_WRITE_TOKEN>` (읽기 토큰으로는 401). 분당 20회.

허용 동작은 3가지뿐이고, 한 번에 리드 1건만 바꿉니다(일괄 변경 없음).

| action | 필드 | 효과 |
|---|---|---|
| `assign` | `owner`(영업 담당자 이름 또는 `미배정`) | 시트 담당자 칸 |
| `memo` | `text`(300자 이하) | 메모 칸에 `[CORE 12.02 요청자] 내용` 줄 추가(같은 내용은 중복 추가 안 함) |
| `stage` | `stage`(리드·부재중·연락됨·딜 (제안중)·제안서 전달·견적서 전달·계약서 전달 등) | 시트 단계 칸. **성사·계약·종료로는 바꿀 수 없음**(계약 전환은 금액·성사 이유를 받는 인트라넷 화면에서만) |

공통 필드: `id`(조회 API가 준 id), `requestedBy`(요청한 사람 이름, 필수).

### 2단계 확인
1. `confirm` 없이 보내면 **저장하지 않고** `{ executed:false, preview, confirm, expiresInSeconds }` 를 돌려줍니다.
2. 요청한 사람에게 `preview`를 보여 주고 동의를 받은 뒤, **같은 본문에 `confirm` 값을 붙여** 다시 보내야 실행됩니다.
3. `confirm`은 내용에 묶인 서명이라 내용이 바뀌면 400이고, 10분 뒤 만료됩니다.

실행 결과는 #core-sales-dev 에 `CORE 요청(요청자) 실행: …`으로 남습니다.
