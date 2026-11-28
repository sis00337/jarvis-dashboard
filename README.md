# 자비스 대시보드 (Jarvis Dashboard)

민수님의 하루를 폰 한 화면에 모은 개인용 PWA 대시보드입니다.
외부 AI API를 쓰지 않고, **`data/dashboard.json` 한 파일만 갱신하면 화면 전체가 따라오는** 구조라 유지비가 0원입니다.

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 골격, PWA 메타태그 |
| `styles.css` | 다크 테마(시안/블루 포인트), 모바일 레이아웃 |
| `app.js` | JSON 렌더링, D-day 계산, 메모(localStorage), PIN 잠금, 하단 내비 |
| `manifest.webmanifest` | 홈 화면 추가(standalone 실행) |
| `sw.js` | 정적 자산 캐시 + `data/dashboard.json` 네트워크 우선 |
| `data/dashboard.json` | **매일 갱신하는 유일한 데이터 파일** |
| `icons/` | 앱 아이콘 |

## 데이터 갱신 방법

`data/dashboard.json`의 값만 바꾸면 됩니다. 앱은 열 때마다 이 파일을 새로 받아옵니다.
캐시가 남아 보이면 헤더 오른쪽 새로고침(↻) 버튼을 누르세요.

```jsonc
{
  "updatedAt": "2026-11-28 15:35 KST",   // 화면 상단·하단에 표시
  "weather":   { "temperature": 7, "feelsLike": -1, "high": 10, "low": 2, ... },
  "briefing":  { "headline": "…", "lines": ["…"] },
  "schedule":  [ { "date": "2026-11-30", "time": "08:00", "title": "…", "tag": "발표", "type": "cheongyak" } ],
  "cheongyak": { "summary": {…}, "waiting": […], "upcoming": […] },
  "portfolio": { "asOf": "…", "hold": […], "dropped": […] },
  "links":     [ { "name": "…", "url": "…", "icon": "home" } ]
}
```

- `date`는 `YYYY-MM-DD` 형식이면 D-day(오늘 / D-3 / D+1)가 자동 계산됩니다.
- `type`에 따라 일정 태그 색이 바뀝니다: `cheongyak` `education` `career` `health` `personal`.
- 청약딱 공고 수는 `cheongyak.summary.activeCount` / `regionCount`에 넣습니다.
- 빠른 메모는 서버가 아니라 **그 기기의 localStorage**에만 저장됩니다.

## 화면 잠금 (PIN)

- 처음 열면 4자리 PIN 화면이 뜨고, 맞히면 대시보드가 나옵니다.
- PIN은 코드에 평문으로 두지 않고 **SHA-256 해시**만 저장합니다 (`app.js`의 `PIN_HASH`).
- 한 번 풀면 그 기기에서 7일 동안 유지됩니다(`localStorage`의 `jarvis.unlock.v1`).
- 헤더 오른쪽 자물쇠 버튼(🔒)을 누르면 바로 다시 잠깁니다.

## 개인정보 원칙

- 이 저장소는 GitHub Pages 무료 배포를 위해 **Public**이며, 주소는 https://sis00337.github.io/jarvis-dashboard/ 입니다.
- 전화번호, 주민등록번호, 계좌번호, 예치금·잔액 같은 민감한 값은 JSON에도 코드에도 넣지 않습니다.
  (일정·공고명·종목 신호처럼 화면에 보여 줄 요약만 담습니다.)
- PIN 잠금은 화면을 가리는 용도입니다. `data/dashboard.json`은 공개 주소로 직접 열 수 있으니,
  민감한 값을 여기에 넣지 않는 것이 실제 보호선입니다.

## 로컬에서 보기

```bash
python3 -m http.server 8765
# http://localhost:8765
```

## 폰에 설치

iOS Safari에서 주소를 연 뒤 **공유 → 홈 화면에 추가**.
Android Chrome은 **메뉴 → 앱 설치**.

> 날씨 데이터: Apple Weather (기상청 데이터 포함) · 미세먼지: AirKorea
