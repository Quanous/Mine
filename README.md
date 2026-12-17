# HD — D-Day

바탕화면에 두고 쓰는 디데이 앱이에요. 설치 없이 `HD.exe` 하나만 있으면 돼요.

## 받는 법 (바탕화면으로 바로 받기)

PowerShell(윈도우 키 → `powershell` 검색)에 아래 한 줄을 붙여넣고 엔터:

```powershell
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $ProgressPreference='SilentlyContinue'; iwr https://github.com/Quanous/Mine/releases/latest/download/HD.exe -OutFile (Join-Path ([Environment]::GetFolderPath('Desktop')) 'HD.exe')
```

바탕화면에 `HD.exe`(아이콘 포함)가 생겨요. 더블클릭하면 실행돼요.
(브라우저로 받고 싶으면 [Releases](https://github.com/Quanous/Mine/releases/latest) 페이지에서 `HD.exe`를 받으세요.)

## 사용법

| 동작 | 방법 |
| --- | --- |
| 디데이 추가 | 빈 곳 우클릭 → **디데이 추가** (또는 오른쪽 위 `+`, `Ctrl+N`) |
| 수정 | 항목 우클릭 → **수정** (또는 더블클릭) |
| 사진 넣기/바꾸기 | 추가·수정 창에서 동그란 사진 칸 클릭 (파일을 끌어다 놓아도 돼요) / 항목 우클릭 → **사진 변경** |
| 삭제 | 항목 우클릭 → **삭제** |
| 항상 위에 표시 | 오른쪽 위 핀 아이콘 |
| 창 이동·크기 조절 | 제목줄 드래그 / 가장자리 드래그 |
| 최소화·닫기 | 오른쪽 위 `—`, `×` |

- 가장 가까운 디데이가 맨 위 큰 카드에 나와요. 사진을 안 넣으면 기본 아트가 배경이에요.
- 날짜 칸에서 마우스 휠이나 ↑↓ 키로 숫자를 바꿀 수 있어요.
- 데이터는 `%APPDATA%\HD` 에 저장돼요 (`data.json`, `images`). HD를 켰을 때만 창이 떠 있어요.

## 개발

- .NET Framework 4.8 + WPF (Windows 10/11 에 기본 내장이라 별도 설치 불필요)
- 고해상도(DPI) 대응 매니페스트, 사진은 고품질로 축소/회전 보정 후 저장
- `main` 에 푸시하면 GitHub Actions 가 `HD.exe` 를 빌드해서 Releases 에 올려요
- `HD.exe --demo --shots <폴더>` : 화면을 PNG 로 저장 (CI 에서 UI 확인용)

---

# 평형 관리국 (`equilibrium/index.html`)

하버-보슈 공정(N₂ + 3H₂ ⇌ 2NH₃)을 주제로 한 브라우저 시설 관리 게임. `equilibrium/index.html`을 브라우저로 열면 바로 실행된다.

- 반응기 클릭 → 작업 선택 → 직원 선택 (직원을 먼저 고르고 작업 버튼을 눌러도 된다)
- `Space` 일시정지(정지 중에도 배정 가능), `1` `2` `3` 진행 속도, `Esc`/우클릭 취소, 지도 드래그·휠 확대, 더블클릭으로 화면 맞춤
- BGM: 상단 **BGM 불러오기**로 고른 파일은 브라우저에 저장되어 다음부터 자동 반복 재생된다. `index.html`과 같은 폴더에 `bgm.mp3`를 두어도 자동으로 재생된다 (`bgm.mp3`는 `.gitignore`에 포함).
