# PDF Glide for Paseo

[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文（台灣）](README.zh-TW.md) | [한국어](README.ko.md) | [Tiếng Việt](README.vi.md)

[Paseo](https://github.com/getpaseo/paseo)의 PDF 전용 파일 패널입니다. 에이전트의 작업 공간에서 PDF를 직접 읽을 수 있으며, 문서 전체 검색, 연속 스크롤, 앱 내 전체 화면 읽기 모드를 지원합니다.

![전체 검색](docs/desktop-preview.png)

| 형광펜 | 목차와 미리보기 |
| --- | --- |
| ![형광펜](docs/mobile-preview.png) | ![목차와 미리보기](docs/navigation.png) |

## 기능

- PDF의 모든 페이지를 대소문자 구분 없이 검색하며, 공백이나 줄바꿈을 포함한 구문도 검색할 수 있습니다. 일치 항목 수, 강조 표시, 페이지 번호와 발췌문을 확인하고 일치 항목 사이를 이동합니다.
- 페이지 사이의 연속 세로 스크롤, 페이지 이동, 너비에 맞추기, 확대/축소(50–200%), 확대 시 모든 페이지에서 공유하는 가로 스크롤 막대.
- 문서 목차(PDF 북마크), 페이지 미리 보기, 선택하거나 복사할 수 있는 페이지 텍스트를 필요할 때 불러옵니다.
- 페이지 전체 보기, 90° 단위 회전, 다시 불러올 때 읽던 위치, 확대 비율, 회전 각도와 가로 위치 복원.
- 버튼 하나로 Paseo 앱 내 전체 화면을 켜고 끌 수 있습니다. 데스크톱과 웹에서는 Esc 키로, Android에서는 뒤로 가기 동작으로 종료할 수 있습니다.
- 보이는 페이지를 우선 렌더링하고 인접 페이지를 미리 불러옵니다. 렌더링한 이미지를 용량 제한이 있는 메모리 캐시에 보관하며 PDF가 변경되면 다시 불러옵니다.
- 데스크톱, 웹, iPhone, Android용 반응형 React Native 인터페이스. Office 변환 도구나 외부 PDF 명령은 필요하지 않습니다.

## 설치

Paseo 0.13.0 이상과 데몬 호스트의 Node.js 22 이상 및 npm이 필요합니다. Paseo, 데몬, 모바일 클라이언트를 최신 상태로 유지하는 것을 권장합니다. 처음 설치할 때는 인터넷 연결이 필요합니다.

Paseo Settings → Plugins에서 플러그인을 활성화하고 **Plugin source**에 다음 URL을 붙여 넣은 다음 **Install plugin**을 선택합니다.

`https://github.com/akikuno/pdf-glide.git`

또는 데몬 호스트에서 다음 명령을 실행합니다.

```sh
paseo plugin install https://github.com/akikuno/pdf-glide.git
```

Paseo가 버전이 고정된 의존성을 자동으로 설치합니다. 기존 설치를 업데이트하려면 다음 명령을 실행합니다.

```sh
paseo plugin update paseo-pdf-reader
```

호환성을 위해 내부 ID는 `paseo-pdf-reader`로 유지됩니다. 버전 번호는 플러그인 설명의 맨 앞에 표시됩니다. Git에서 직접 설치한 경우 Version 필드에는 정확한 Git 커밋이 표시됩니다. 사용자 정의 PNG 아이콘은 레지스트리 목록용이며, 현재 레지스트리에 등록되지 않은 Git 설치는 Paseo 헤더에 첫 글자를 표시합니다.

### Windows 로컬 설치(선택 사항, PowerShell)

1. ZIP 파일의 압축을 풀고 고정된 폴더에 저장합니다.
2. PowerShell에서 해당 폴더로 이동한 뒤 다음 명령을 실행합니다.

```powershell
cd "C:\Users\<username>\Documents\pdf-glide"
npm ci --omit=dev --ignore-scripts
paseo plugin install (Get-Location).Path
paseo plugin ls
```

Settings → Plugins에서 플러그인을 활성화해야 합니다. 설치 후에도 소스 폴더를 보관하고, 업데이트한 뒤에는 다시 설치하거나 Reload를 사용합니다. `paseo` 명령을 사용할 수 없는 경우 npm으로 설치한 CLI를 사용하거나 위와 같이 의존성을 설치한 다음 Plugin source에 폴더의 절대 경로를 입력하고 Install plugin을 선택합니다.

## 사용 방법

Files에서 PDF를 엽니다. 여러 플러그인이 PDF를 처리한다면 Open with → PDF Glide를 선택합니다. Settings → Files에서 기본 뷰어로 설정할 수 있습니다.

iPhone과 Android에는 플러그인을 따로 설치할 필요가 없습니다. 모바일 앱에서 PDF Glide가 설치된 데몬 호스트에 연결한 뒤 Files에서 PDF를 엽니다.

| 조작 | 기능 |
| --- | --- |
| Find / Search | 검색어를 입력하고 문서 전체를 검색합니다. 검색이 진행되면 일치 항목 수가 늘어납니다. |
| ‹ / › | 이전 / 다음 일치 항목 |
| 🖨 / Ctrl+P / Cmd+P | 데스크톱과 웹에서 원본 PDF를 인쇄합니다. 좁은 화면에서는 ⋯ 메뉴를 사용하세요. 인쇄 창이 열리지 않으면 Save PDF를 선택하세요. 뷰어의 강조 표시는 제외됩니다. |
| Go | 입력한 페이지로 이동 |
| Fit | 페이지 너비에 맞추기 |
| − / + | 확대/축소. 확대 시 하단의 공용 가로 스크롤 막대를 사용합니다. |
| ↻ | 읽던 위치를 유지하며 다시 불러오기 |
| ⛶ / Exit | 앱 내 전체 화면 켜기 / 끄기 |
| ⋯ | Contents(목차), Pages(미리 보기), Text(선택/복사), Fit page(페이지 전체 보기), Rotate ↻(회전) |

전체 화면 모드는 Paseo 앱 안에서만 작동하며 운영체제 작업 표시줄이나 브라우저 테두리까지 숨기지는 않습니다.

## 버전 기록

- v0.6.3: PDFium 래퍼를 3.0.1로 업데이트하고 PDFium 및 내장 구성 요소의 제3자 라이선스 문서를 포함했습니다. 상위 프로젝트 paseo-file-viewer(DBHQ Consulting Ltd)와 jpeg-js의 저작권 및 라이선스 표시를 보완했습니다. 읽기 기능과 UI는 변경되지 않았습니다.
- v0.6.2: 좁은 화면에서 전체 화면 및 종료 버튼을 도구 모음 오른쪽 끝에 통일하고, 조작 그룹이 다음 줄로 넘어갈 때도 종료 버튼의 오른쪽 정렬을 유지합니다. 데스크톱 배치 및 Android 상태 표시줄 대응은 그대로 유지됩니다.
- v0.6.1: Android 전체 화면에서 상태 표시줄과 겹치지 않도록 상단 여백을 추가하고, 좁은 화면의 Exit를 두 번째 줄로 이동했습니다.
- v0.6.0: 앱 내 전체 화면을 추가했습니다. 전환 시 검색 결과, 확대 비율, 읽던 위치와 기존 페이지 캐시를 유지합니다.
- v0.5.0: 무손실 PNG 인코딩 속도를 높이고 중간 이미지 메모리 할당을 줄였습니다. JPEG 품질, 렌더링 해상도 및 PNG 압축 방식은 변경되지 않았습니다.
- v0.4.0: 스크롤, 캐시, 변경된 PDF 다시 불러오기, 검색 결과로의 가로 이동, 페이지 번호, 강조 표시 좌표 및 도구 모음 잘림 문제를 개선했습니다. 내장되지 않은 일본어 글꼴에 대한 대체 처리를 추가했습니다.

## 개발 및 검증

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
```

테스트는 PDFium으로 합성 PDF를 렌더링하며 PNG/JPEG 출력, 텍스트, 검색 좌표, 캐시, 회전 및 잘라내기 후 크기, 라이선스 문서를 확인합니다. Paseo 설정이나 사용자 작업 공간 파일은 수정하지 않습니다. [검증 결과](docs/VERIFICATION.md)(영어)를 참조하세요. Windows, iPhone, Android 실기기에서의 최종 테스트는 아직 완료되지 않았으므로 사용 환경에서 확인해 주세요.

## 보안 및 제한 사항

- PDF는 데몬 내부의 PDFium WebAssembly 워커에서 처리되며 외부 변환 서비스로 전송되지 않습니다. 페이지 이미지와 검색 결과는 Paseo의 기존 연결을 통해 클라이언트로 전달됩니다.
- npm 의존성은 잠금 파일로 버전을 고정하고 설치 시 npm 생명 주기 스크립트를 비활성화합니다.
- 작업 공간 안의 PDF에만 접근합니다. realpath 검사로 작업 공간 외부를 가리키는 경로와 심볼릭 링크를 거부합니다. Paseo 플러그인은 신뢰할 수 있는 코드로 간주되어 데몬 권한으로 실행됩니다.
- PDF당 최대 64 MiB, 3,000페이지입니다. 렌더링 크기와 동시 요청 수에 제한이 있으며 극단적인 페이지 크기는 지원하지 않습니다.
- 검색은 PDF의 텍스트 레이어를 대상으로 하며 OCR은 지원하지 않습니다. 이미지로만 구성된 스캔 PDF는 검색할 수 없고, 암호화되었거나 비밀번호로 보호된 PDF는 열 수 없습니다.
- 검색할 때마다 모든 페이지를 탐색하고 일치 항목 전체를 집계하지만, 처음 3,000개만 표시, 이동 및 강조 표시할 수 있습니다. PDF 내부의 텍스트 순서와 문자 매핑에 따라 검색 결과가 달라질 수 있으며, 일부 특수한 PDF에서는 강조 표시 위치가 어긋날 수 있습니다.
- 일본어 글꼴이 내장되지 않은 일부 PDF에서는 데몬 호스트에 설치된 기존 글꼴(MS Gothic, Yu Gothic, Meiryo, Noto Sans CJK 등)을 사용합니다. 글꼴을 별도로 다운로드하지 않으며, 글꼴이 없거나 글꼴 정보가 압축된 객체 안에만 있으면 텍스트가 표시되지 않을 수 있습니다.
- 목차는 내장 PDF 북마크가 있어야 표시됩니다. 길게 누른 뒤 같은 페이지에서 좌우 또는 여러 줄에 걸쳐 드래그하고 양쪽 핸들로 범위를 조절하면 복사하거나 강조 표시할 수 있습니다. 링크 조작, OCR, 주석 편집은 지원하지 않습니다. Text 패널에서 현재 페이지의 텍스트를 선택하고 복사할 수 있습니다. 읽던 위치는 클라이언트 및 Paseo 탭 상태에 저장되며 PDF 자체는 변경되지 않습니다.
- 이미지가 많은 페이지는 전송량을 줄이기 위해 JPEG를 사용할 수 있으며 일부 세부 화질이 저하될 수 있습니다. 두 손가락을 벌리거나 오므려 확대하거나 축소할 수 있습니다.

## 라이선스

PDF Glide는 MIT 라이선스로 제공됩니다. PDFium 워커와 작업 공간 경로 확인 로직의 일부는 [nkwib/paseo-doc-viewer](https://github.com/nkwib/paseo-doc-viewer)(MIT)를 기반으로 합니다. 경로 확인 로직의 상위 코드에는 [DBHQ paseo-file-viewer](https://github.com/dbhq-uk/paseo-file-viewer)(MIT)도 포함됩니다.

[LICENSE](LICENSE), [NOTICE](NOTICE) 및 [제3자 라이선스](third-party-licenses/)를 참조하세요. PDFium과 내장 구성 요소, jpeg-js, pngjs에는 각각의 라이선스가 적용됩니다. 컴파일하거나 번들로 묶은 사본을 배포할 때는 해당 저작권 표시 및 라이선스 문서를 함께 제공하세요.
