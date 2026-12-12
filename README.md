# repo-scribe

GitHub 저장소의 커밋을 읽고 하루 단위 개발로그를 남기는 로컬 서비스입니다.

- 커밋 diff는 Haiku가 커밋마다 짧은 메모로 정리하고, Sonnet이 메모·커밋 메시지·PR·계획 메모로 로그를 씁니다.
- 매일 정해진 시각(기본 KST 23:30)에 추적 중인 저장소를 확인합니다. 새 커밋이 없으면 GitHub 확인만 하고 끝납니다.
- force push로 기록한 커밋이 사라지면 브랜치와 비교해 사라진 커밋을 표시하고, 남은 커밋부터 이어서 기록합니다.

## 실행

```bash
cp .env.example .env.local   # 값 채우기
docker compose up -d         # MySQL 127.0.0.1:3308
npm install
npm run dev                  # 웹 http://localhost:3300
npm run worker               # 작업 처리와 매일 확인 (별도 터미널)
```

웹은 작업을 큐(`runs`)에 넣기만 하고, 실제 GitHub 조회와 모델 호출은 워커가 합니다.

## 실행 종류

| 종류      | 비용                | 저장                 |
| --------- | ------------------- | -------------------- |
| 비용 추정 | 무료 (count_tokens) | 실행 기록만          |
| 미리보기  | 유료                | 저장하지 않음        |
| 기록      | 유료                | 로그 저장, 커서 이동 |

## 구성

- `src/app` 웹 화면과 서버 액션
- `src/server/lib` DB, 암호화, GitHub, Claude 호출
- `src/server/modules` GitHub 계정, 저장소, 로그 엔진, 실행 큐
- `src/worker` 큐 처리와 매일 확인
- `prompts/dev-log` 로그 작성 프롬프트
