# repo-scribe

GitHub 저장소의 커밋을 읽고 하루 단위 개발로그를 남기는 로컬 웹 서비스.
이 PC에서만 돌며, 모델은 Claude·OpenAI·로컬 모델 중 고른 것을 쓴다.

지금은 저장소를 추적해 매일 정한 시각에 새 커밋으로 로그를 쓰고, 발급한 토큰을 가진 곳에 API로 저장소와 로그를 내준다.

## 실행

Node.js, Docker, 직접 만든 GitHub App이 필요하다.

```sh
cp .env.example .env.local
docker compose up -d
npm install
npm start
```

- `npm start`는 웹과 워커를 한 터미널에서 함께 띄운다. 줄마다 `[web]`, `[worker]`가 붙는다.
- 웹은 http://localhost:3300 에서 열린다. 따로 띄우려면 `npm run dev`, `npm run worker`를 쓴다.
- 웹은 작업을 큐에 넣기만 하고, GitHub 조회와 모델 호출은 워커가 한다.
- 코드를 바꾸면 웹은 바로 반영되지만 워커는 다시 켜야 한다.

## GitHub 연동

repo-scribe는 직접 만든 GitHub App을 거쳐 GitHub에 접근한다.

1. GitHub 설정 → Developer settings → GitHub Apps에서 앱을 만들고 Enable Device Flow를 켠다.
2. Repository permissions에서 Contents, Metadata, Pull requests를 읽기 전용으로 준다.
3. 앱을 설치하고 기록할 저장소를 Repository access에 넣는다.
4. 웹 사이드바의 "GitHub로 로그인"을 누르고 표시된 코드를 GitHub에 입력한다.

로그인하면 이 앱을 통해 사용자 권한을 위임받은 토큰이 생긴다. 이 토큰으로 볼 수 있는 저장소는 로그인한 사용자가 접근할 수 있으면서 앱의 Repository access에 들어 있는 저장소뿐이다. 워커가 사람 없이 매일 확인하므로 토큰은 암호화해 DB에 둔다.

Repository access를 바꾸면 사이드바의 새로고침 버튼으로 반영한다. 접근할 수 없게 된 저장소는 "권한 없음"으로 표시하고 매일 확인에서 건너뛴다.

## 처음 설정

1. GitHub로 로그인한다.
2. 설정 → 사용할 모델에서 연결을 추가한다. 여러 개를 켜 두면 위에서부터 쓰고, 실패하면 다음 연결로 넘어간다.
3. 설정 → 매일 확인에서 시각을 정한다. 기본은 23:30(한국 시간)이다.
4. 사이드바 +로 추적할 저장소를 고른다.

## 기능

- 저장소 추적, 매일 정한 시각에 새 커밋 확인, 꺼져 있던 날은 다음에 켤 때 이어서 확인
- 커밋 diff를 짧은 모델이 메모로 정리하고, 로그 모델이 메모·커밋 메시지·PR·계획 메모로 로그 작성
- 비용 추정(무료), 미리보기(저장하지 않음), 기록
- force push로 사라진 커밋 표시와 남은 커밋부터 이어 쓰기
- 모델 연결: Claude, OpenAI, 로컬 모델(OpenAI 호환 서버), 우선순위와 실패 시 다음 연결
- GitHub App 권한 변경 감지와 새로고침
- 연동 토큰 발급, 읽기 API, 로그 기록 push(서명·재시도)
- 라이트·다크 테마, 좁은 화면에서 서랍형 사이드바

| 실행 종류 | 비용                                               | 저장                      |
| --------- | -------------------------------------------------- | ------------------------- |
| 비용 추정 | 무료. Claude는 count_tokens로 정확히, 그 외는 근사 | 실행 기록만               |
| 미리보기  | 모델 사용량만큼. 로컬 모델은 무료                  | 저장하지 않음             |
| 기록      | 모델 사용량만큼. 로컬 모델은 무료                  | 로그 저장, 기준 커밋 이동 |

## 연동 API

설정 → 연동에서 이름과 권한을 골라 토큰(`rsk_…`)을 발급한다. 토큰은 발급 직후 한 번만 보이고, DB에는 확인용 해시와 서명용 암호문만 남는다.

모든 요청에 `Authorization: Bearer rsk_…`를 붙인다. 토큰이 없거나 틀리면 401, 권한이 모자라면 403을 돌려준다.

| 경로                                        | 권한          | 내용                                     |
| ------------------------------------------- | ------------- | ---------------------------------------- |
| `GET /api/v1/me`                            | -             | 연동 이름과 권한                         |
| `GET /api/v1/repos`                         | `repos:read`  | 추적 중인 저장소                         |
| `GET /api/v1/repos/{id}`                    | `repos:read`  | 저장소 하나                              |
| `GET /api/v1/repos/{id}/logs?since=&limit=` | `logs:read`   | `since` 이후 로그, 오래된 순, 최대 100개 |
| `GET /api/v1/logs/{id}`                     | `logs:read`   | 로그 본문과 커밋                         |
| `GET /api/v1/repos/{id}/plan`               | `plans:read`  | 계획 본문과 `revision`                   |
| `PATCH /api/v1/repos/{id}/plan`             | `plans:write` | 계획 수정                                |
| `GET·PUT·DELETE /api/v1/me/webhook`         | -             | 자기 받을 주소와 이벤트 조회·등록·해제   |

### 계획 수정

`PATCH`는 `{ planText, baseRevision, note? }`를 받는다. `note`는 로그에 남길 수정 방식이다. 계획이 바뀔 때마다 바뀐 줄을 로그 목록에 남기며, 이 항목은 로그 API에 나오지 않는다. `baseRevision`은 `GET`으로 읽은 `revision`이고, 그사이 계획이 바뀌었으면 409와 현재 계획을 돌려준다. 계획은 최대 3800자다. 계획을 만들거나 지우는 API는 없다.

### push

받을 주소와 이벤트를 정하면, 로그가 기록·수정되거나 계획이 바뀔 때 그 주소로 `POST` 한다. 계획을 바꾼 연동 자신에게는 보내지 않는다. 주소는 연동 설정에서 직접 넣거나, 받는 쪽이 켜질 때 토큰으로 `PUT /api/v1/me/webhook`을 불러 스스로 등록한다. 받을 쪽 토큰에 `log.created`와 `log.updated`는 `logs:read`, `plan.updated`는 `plans:read` 권한이 있어야 한다.

| 헤더                 | 내용                                                               |
| -------------------- | ------------------------------------------------------------------ |
| `X-Scribe-Event`     | `log.created`, `log.updated`, `plan.updated`, 테스트 전송은 `ping` |
| `X-Scribe-Delivery`  | 전달 ID. 같은 ID가 다시 오면 중복이다                              |
| `X-Scribe-Timestamp` | 보낸 시각(초)                                                      |
| `X-Scribe-Signature` | `sha256=` + 토큰으로 만든 HMAC(`시각.본문`)                        |

본문은 `{ event, deliveryId, createdAt, data }`이고, `log.created`의 `data`에는 저장소와 로그(커밋 포함)가(`log.updated`도 같다), `plan.updated`의 `data`에는 저장소와 계획이 들어 있다. 2xx가 아니면 1분·5분·30분·2시간·6시간·12시간·24시간 뒤에 다시 보내고, 그래도 실패하면 멈춘다. 최근 전달 결과와 다시 보내기는 연동 설정에서 볼 수 있다.

받는 쪽 예제는 `examples/receiver.mjs`에 있다.

```sh
SCRIBE_TOKEN=rsk_… SCRIBE_API=http://localhost:3300 node examples/receiver.mjs
```

`SCRIBE_API`를 주면 켜질 때 자기 주소를 등록한다.

아직 없는 것: 제안 관리.

## 구조

```
src/
  app/                웹 화면, 서버 액션, /api/v1 라우트
  components/         화면 부품
  server/lib/         DB, 암호화, GitHub, 모델 호출(Claude, OpenAI 호환)
  server/modules/     계정, 저장소, 로그 엔진, 모델 연결, 설정, 연동, API 인증, 매일 확인, 실행 큐
  worker/             큐 처리와 매일 확인
prompts/dev-log/      로그 작성 프롬프트
examples/             push를 받는 쪽 예제
db/                   스키마와 변경 기록
```

외부 아이콘의 라이선스는 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있다.
