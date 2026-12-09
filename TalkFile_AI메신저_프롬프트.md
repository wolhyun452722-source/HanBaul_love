# AI 캐릭터 메신저 만들기 — 구현 지시서

너(Claude)는 지금부터 나와 함께 **내 AI 캐릭터와 메신저처럼 대화하는 개인 웹앱**을 만든다.
이 문서 하나에 필요한 구조·데이터 형식·완성 코드·화면 명세·설치 순서가 다 들어 있다.
**[4. 완성 코드]의 세 파일은 고치지 말고 그대로 쓰고**, 화면(index.html · app.js · style.css)만 [5. 화면 명세]대로 새로 만든다.

---

## 0. 내가 채워 넣는 칸 (Claude는 여기부터 확인)

> 비어 있거나 `?`인 칸이 있으면 **만들기 전에 나한테 한 번에 모아서 물어봐.** 기본값이 적힌 칸은 비어 있으면 기본값으로 진행.

```
[내 환경]
- 쓰는 Claude: ?            (Claude Code / claude.ai 채팅 / 모름)
- GitHub 아이디: ?
- 만들 저장소 이름: ?        (예: talk  → 주소가 https://아이디.github.io/talk/ 가 됨)
- 주로 쓸 기기: ?            (아이폰 / 안드로이드 / PC)
- 시간대: Asia/Seoul        (해외에 살면 바꾸기. 예: America/New_York)

[캐릭터]
- AI 이름: ?
- AI가 나를 부를 이름: ?
- 캐릭터 프롬프트: (여기 안 적어도 됨. 다 만든 뒤 앱의 설정 → 프롬프트 칸에 직접 붙여 넣음)

[말풍선 · 기능]
- 답장 한 번에 말풍선 최대: 4개
- 말풍선 하나에 한 문장씩 끊기: 아니오
- 편지 기능(하루 한 통, 버튼 눌러 받기): 예
- 사진 보내기(AI가 사진을 보고 답함): 예
- AI가 가끔 사진 보내는 척 (사진: 설명) 카드: 예
- OOC 지시(*OOC: …*): 예

[화면]
- 느낌: 카톡 같은 메신저    (카톡풍 / 아이메시지풍 / 원하는 색·분위기 적기)
- 다크 모드: 기기 설정 따라감
- 글꼴: 기본               (원하는 구글 폰트 이름이 있으면)
```

---

## 1. 만들 것 (한눈에)

- **채팅방**: 내가 메시지를 보내면, 마지막으로 보낸 뒤 4초 기다렸다가 AI가 말풍선 여러 개로 한 번에 답장.
  사진 보내기, 말풍선 꾹 눌러 하트·수정·복사·삭제, 하트 모아 보기, 검색, `*OOC: 지시*`(대화창엔 안 보이고 AI만 따름).
- **편지**: 버튼을 누르면 그날 대화를 바탕으로 AI가 편지 한 통. 편지에 답장하면 AI가 답글.
- **기억**: 메시지가 일정 개수 쌓일 때마다(기본 40개)와 편지 쓸 때 AI가 "기억"을 짧게 다시 정리. 설정에서 보고 직접 고칠 수 있음. 예전 기억은 기록으로 남음.
- **AI 설정 화면**: 프로필(이름·프사), 프롬프트 칸들, 모델·생각 단계·한도 같은 AI 옵션, 기억, 이 기기 설정.
- **보관**: 대화는 90일 동안 채팅창에 남고, 지난달까지의 대화는 `data/archive/chat-YYYY-MM.json`에 월별로 계속 보관.

**만들지 않는 것 (넣지 마):** 정해진 시간에 AI가 먼저 보내는 선톡·예약 실행(cron/schedule), 푸시 알림, 날씨·운세·캘린더 연동, 전화 기능,
다른 웹사이트 가입이 필요한 모든 것. 필요한 계정은 **GitHub 계정**과 **구글 계정(Gemini API 키)** 두 개뿐이어야 한다.

## 2. 어떻게 돌아가나 (구조)

```
[폰/PC 브라우저]  ──(GitHub 토큰으로 파일 읽기·쓰기)──▶  [GitHub 저장소 (공개)]
   index.html                                              data/*.json  ← 전부 암호화된 한 줄 글자
   app.js, core.js                                         .github/workflows/ai.yml
        │                                                  .github/scripts/ai.py
        └──(메시지 저장 뒤 "AI 실행" 요청)──▶ [GitHub Actions] ──▶ Gemini API ──▶ 답을 data/chat.json 에 커밋
                                                     │
        ◀──────── 실행이 끝나면 화면이 다시 읽어 옴 ──┘
```

- 사이트는 **GitHub Pages**(무료)로 연다. 공개 저장소여야 무료라서, `data/` 아래 모든 파일은 **AES-256-GCM으로 암호화**해서 올린다.
  열쇠(VAULT_KEY)는 ① 저장소 Secret ② 쓰는 기기의 브라우저에만 있다. 남이 저장소를 봐도 내용은 못 읽는다.
- **Gemini API 키는 GitHub Secret에만** 있다. 사이트 코드·브라우저에는 절대 넣지 않는다.
- 답장은 GitHub Actions가 만들기 때문에 **보통 20초~1분** 걸린다. 그동안 화면엔 "입력 중…" 표시.
- 공개 저장소의 Actions 기록(로그)은 누구나 볼 수 있으므로, **스크립트는 대화 내용을 절대 print 하지 않는다** (완성 코드는 이미 그렇게 되어 있음).

### 저장소 파일

```
index.html            화면 (새로 만듦)
app.js                화면 동작 (새로 만듦)
style.css             꾸밈 (새로 만듦)
manifest.webmanifest  홈 화면에 추가용 (새로 만듦, 선택)
core.js               ← [4-3] 그대로
.github/workflows/ai.yml   ← [4-1] 그대로
.github/scripts/ai.py      ← [4-2] 그대로
data/config.json      AI 설정 (앱 설정 화면에서 처음 저장할 때 생김)
data/chat.json        대화·편지·기억 (처음 메시지 보낼 때 생김)
data/images/chat/*.enc     보낸 사진 (암호화)
data/images/profile/*.enc  AI 프로필 사진 (암호화)
data/archive/chat-YYYY-MM.json  월별 보관 (자동)
```

## 3. 데이터 형식

암호화 전 모습이다. 파일 내용은 실제로는 `ENC1.` + base64(iv 12바이트 + 암호문) 한 줄.
읽고 쓰는 건 항상 `Core.readJSON` / `Core.modifyJSON`으로만 한다 (직접 fetch 금지).

### data/config.json — 설정 화면이 읽고 쓴다, ai.py는 읽기만

```json
{
  "ai_name": "AI 이름",
  "user_name": "AI가 나를 부르는 이름",
  "ai_photo": "data/images/profile/1790000000000_ab12c.enc",
  "timezone": "Asia/Seoul",
  "prompt": {
    "character": "캐릭터 프롬프트 통째로 (성격·관계·말투·배경 등 전부)",
    "user": "나에 대한 정보 (선택)",
    "examples": "말투 예시 (선택)",
    "rules": "절대 규칙 (선택)",
    "chat": "메시지 답장 쓰는 법 (비우면: 짧은 말풍선 1~3개. 메신저처럼 자연스럽게.)",
    "letter": "편지 쓰는 법 (비우면: 손편지. 500~900자. 오늘 나눈 이야기를 떠올리며.)",
    "reply": "편지 답글 쓰는 법 (비우면: 짧은 추신. 2~5문장.)",
    "photo": "AI 사진 규칙 (비우면 기본 규칙. 사진을 아예 안 보내게 하려면 '사진은 보내지 마.')"
  },
  "models": {
    "main":  ["편지용 모델 이름 (한 줄에 하나, 위에서부터 시도)"],
    "light": ["메시지·답글·기억용 모델 이름"]
  },
  "think": { "chat": "high", "letter": "high" },
  "temperature": 0.95,
  "max_bubbles": 4,
  "one_sentence": false,
  "max_chat_replies_per_day": 60,
  "max_letter_replies": 5,
  "memory_every": 40,
  "memory_chars": 600,
  "history": 30,
  "history_days": 3
}
```

- 프롬프트 칸 어디서든 `{ai}`, `{user}`라고 쓰면 이름으로 바뀐다. `{user}이(가)`처럼 쓰면 받침에 맞게 조사도 바뀐다.
- `think`: `off` · `low` · `medium` · `high`. 모델이 생각 단계를 모르면 스크립트가 알아서 빼고 다시 부른다.
- 모델 이름이 틀렸거나(404) 한도가 차면(429) 다음 줄 모델 / 다음 키로 넘어간다.

### data/chat.json — 화면은 내 메시지·하트·수정·삭제·편지 답장·기억 수정만, AI 답은 ai.py가

```json
{
  "chat": [
    { "id": "m18f3a2b1c0d", "from": "me", "text": "오늘 뭐 했어?", "at": "2026-11-28T20:00:05+09:00" },
    { "id": "m18f3a2b1c0e", "from": "me", "text": "", "img": "data/images/chat/1790000000000_x1y2z.enc", "land": true, "at": "..." },
    { "id": "a18f3a2b9f01", "from": "ai", "text": "방금 일 끝났어", "at": "2026-11-28T20:00:40+09:00", "model": "..." },
    { "id": "a18f3a2b9f02", "from": "ai", "text": "(사진: 창밖 노을)", "at": "2026-11-28T20:00:40+09:00", "fav": true }
  ],
  "letters": {
    "2026-11-28": { "date": "2026-11-28", "body": "편지 본문", "at": "...", "model": "...",
                    "replies": [ { "id": "r…", "from": "me", "text": "답장", "at": "..." }, { "id": "r…", "from": "ai", "text": "답글", "at": "..." } ] }
  },
  "memory": { "summary": "짧은 기억 목록", "upto": "이 시각까지의 대화를 정리함", "at": "...", "edited": true },
  "memory_log": [ { "summary": "예전 기억", "upto": "...", "at": "..." } ],
  "answered_upto": "AI가 여기까지의 내 메시지에 답했음 (ai.py가 관리, 화면은 건드리지 않음)",
  "updated_at": "마지막으로 AI가 저장한 시각"
}
```

- `at`은 **반드시 아래 함수로** 만든다. ai.py와 시각 글자 모양(오프셋 포함)이 같아야 순서 비교가 맞는다. 기기 시간대와 설정의 `timezone`은 같아야 한다.

```js
function stamp(d = new Date()) {   // 2026-11-28T20:00:05+09:00
  const p = n => String(Math.abs(n)).padStart(2, '0'), o = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
       + `${o >= 0 ? '+' : '-'}${p(Math.trunc(o / 60))}:${p(o % 60)}`;
}
const uid = pre => pre + Date.now().toString(16) + Math.random().toString(16).slice(2, 6);
```

- 같은 시각(`at`)에 붙은 AI 말풍선들 = 답장 한 번.
- 메시지 `text` 안의 `*OOC: …*` 부분은 저장은 그대로 하되 화면에선 숨긴다 (아래 화면 명세).
- AI 말풍선이 통째로 `(사진: 설명)`이면 사진 카드로 그린다.

---

## 4. 완성 코드 (그대로 쓰기 · 고치지 말 것)

테스트 완료: 브라우저(core.js)와 Actions(ai.py)의 암호화가 서로 읽힘, 저장 충돌 시 다시 받아서 저장, OOC 반영, 사진 첨부, 말풍선 나누기, 월별 보관.

### 4-1. `.github/workflows/ai.yml`

```yaml
# AI 캐릭터 답장 · 편지 · 답글 · 기억 정리 — 사이트에서 버튼/메시지 보낼 때 실행됨
# 필요한 Secret (저장소 Settings → Secrets and variables → Actions → New repository secret)
#   GEMINI_API_KEY      : Google AI Studio 에서 받은 키
#   GEMINI_API_KEY_2~_4 : (있으면) 한도 찼을 때 차례로 쓰는 서브 키
#   VAULT_KEY           : 사이트 설정 화면에서 만든 열쇠 (데이터 암호화)
name: ai

on:
  workflow_dispatch:
    inputs:
      mode:
        description: 'chat = 답장 · letter = 오늘 편지 · reply = 편지 답글 · memory = 기억 다시 정리'
        required: true
        default: chat
        type: choice
        options: [chat, letter, reply, memory]
      date:
        description: '편지 날짜 YYYY-MM-DD (비우면 오늘)'
        required: false
        default: ''
        type: string
      force:
        description: '이미 있는 편지도 다시 쓰기'
        required: false
        default: false
        type: boolean

permissions:
  contents: write

# 한 번에 하나씩 (메시지 여러 번 보내도 차례로)
concurrency:
  group: ai
  cancel-in-progress: false

jobs:
  run:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    env:
      GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
      GEMINI_API_KEY_2: ${{ secrets.GEMINI_API_KEY_2 }}
      GEMINI_API_KEY_3: ${{ secrets.GEMINI_API_KEY_3 }}
      GEMINI_API_KEY_4: ${{ secrets.GEMINI_API_KEY_4 }}
      VAULT_KEY: ${{ secrets.VAULT_KEY }}
      MODE: ${{ inputs.mode }}
      DAY: ${{ inputs.date }}
      FORCE: ${{ inputs.force }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.12'
      - run: pip install -q cryptography

      - name: 만들기
        run: |
          args=("$MODE" --out "$RUNNER_TEMP/patch.json")
          [ -n "$DAY" ] && args+=(--date "$DAY")
          [ "$FORCE" = "true" ] && args+=(--force)
          python .github/scripts/ai.py "${args[@]}"

      - name: 저장
        run: |
          [ -f "$RUNNER_TEMP/patch.json" ] || { echo '저장할 것 없음'; exit 0; }
          git config user.name 'ai-bot'
          git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
          # 그 사이 사이트에서 메시지를 또 보냈어도 겹치지 않게: 최신본을 받고 결과만 덧붙여서 올림
          for i in 1 2 3 4 5; do
            git fetch -q origin "$GITHUB_REF_NAME"
            git reset -q --hard FETCH_HEAD
            python .github/scripts/ai.py apply "$RUNNER_TEMP/patch.json"
            git add data
            git diff --cached --quiet && { echo '바뀐 것 없음'; exit 0; }
            git commit -q -m "AI: $MODE"
            git push -q origin "HEAD:$GITHUB_REF_NAME" && exit 0
            sleep $((i * 3))
          done
          exit 1
```

### 4-2. `.github/scripts/ai.py`

```python
"""AI 캐릭터 메시지 · 편지 · 답글 · 기억 만들기 (GitHub Actions에서 실행)

  python ai.py chat   --out p.json                 # 내가 보낸 메시지에 답장
  python ai.py letter [--date D] [--force] --out p.json   # 오늘의 편지 (하루 한 통)
  python ai.py reply  --date D --out p.json        # 편지에 단 내 답장에 답글
  python ai.py memory --out p.json                 # 기억 지금 바로 다시 정리
  python ai.py apply  p.json                       # 만든 결과를 최신 data/chat.json 에 덧붙임 (두 번 해도 같음)

필요한 Secret: GEMINI_API_KEY (서브 키 GEMINI_API_KEY_2 ~ _4 는 있으면 한도 찰 때 차례로), VAULT_KEY
공개 저장소의 Actions 기록은 누구나 볼 수 있으니 대화 내용은 절대 print 하지 않음.
"""
import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
STORE = 'data/chat.json'
CONFIG = 'data/config.json'
ARCHIVE = 'data/archive/'
KEEP_DAYS = 90
TXT = 'ENC1.'

# ---------------------------------------------------------------- 암호화 (core.js 와 같은 방식)
#   파일 내용 = "ENC1." + base64( iv 12바이트 + AES-256-GCM 암호문 )


def _aes():
    k = ''.join((os.environ.get('VAULT_KEY') or '').split())
    if not k:
        sys.exit('VAULT_KEY 가 없어요. 저장소 Settings → Secrets and variables → Actions 에 넣어 주세요.')
    raw = base64.b64decode(k + '=' * (-len(k) % 4))
    if len(raw) != 32:
        sys.exit('VAULT_KEY 모양이 틀려요 (설정 화면에서 만든 열쇠를 그대로 넣어 주세요).')
    return AESGCM(raw)


def seal(data: bytes) -> str:
    iv = os.urandom(12)
    return TXT + base64.b64encode(iv + _aes().encrypt(iv, data, None)).decode()


def unseal(text: str) -> bytes:
    text = text.strip()
    if not text.startswith(TXT):
        return text.encode()          # 아직 안 잠긴 파일 (처음 한 번)
    raw = base64.b64decode(text[len(TXT):])
    return _aes().decrypt(raw[:12], raw[12:], None)


def path(p):
    return os.path.join(ROOT, p)


def load(p, fallback):
    try:
        with open(path(p), encoding='utf-8') as f:
            return json.loads(unseal(f.read()).decode('utf-8'))
    except FileNotFoundError:
        return fallback


def write(p, data):
    os.makedirs(os.path.dirname(path(p)), exist_ok=True)
    with open(path(p), 'w', encoding='utf-8') as f:
        f.write(seal(json.dumps(data, ensure_ascii=False, indent=1).encode('utf-8')))


def write_plain(p, data):        # 패치 파일 (러너 임시 폴더, 저장소에 안 올라감)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)


# ---------------------------------------------------------------- 시간
TZ = ZoneInfo('Asia/Seoul')
WEEK = '월화수목금토일'


def now():
    return datetime.now(TZ)


def stamp(t=None):
    return (t or now()).isoformat(timespec='seconds')


def new_id(prefix):
    return prefix + format(int(time.time() * 1000), 'x') + os.urandom(2).hex()


def letter_day(t=None):
    """새벽 5시 전은 아직 '어제' 밤"""
    return ((t or now()) - timedelta(hours=5)).strftime('%Y-%m-%d')


def date_label(day):
    d = datetime.strptime(day, '%Y-%m-%d')
    return f'{d.year}년 {d.month}월 {d.day}일 {WEEK[d.weekday()]}요일'


def clip(s, n):
    s = (s or '').strip()
    return s if len(s) <= n else s[:n] + '…'


# ---------------------------------------------------------------- 설정 (data/config.json — 설정 화면에서 고침)
DEFAULTS = {
    'ai_name': 'AI', 'user_name': '나', 'timezone': 'Asia/Seoul',
    'prompt': {},
    'models': {'main': [], 'light': []},
    'think': {'chat': 'high', 'letter': 'high'},
    'temperature': 0.95,
    'max_bubbles': 4,
    'one_sentence': False,
    'max_chat_replies_per_day': 60,
    'max_letter_replies': 5,
    'memory_every': 40,
    'memory_chars': 600,
    'history': 30,
    'history_days': 3,
}


def C(cfg, k):
    v = cfg.get(k)
    return DEFAULTS[k] if v in (None, '', []) else v


def P(cfg, k, d=''):
    return str((cfg.get('prompt') or {}).get(k) or d).strip()


def models(cfg, kind):
    m = (cfg.get('models') or {})
    out = [x.strip() for x in (m.get(kind) or []) + (m.get('light') if kind == 'main' else m.get('main') or []) if x and x.strip()]
    out = list(dict.fromkeys(out))
    if not out:
        sys.exit('설정 → AI 에 모델 이름을 한 줄 이상 넣어 주세요.')
    return out


def think(cfg, kind):
    v = str((cfg.get('think') or {}).get(kind) or 'high').lower()
    return v if v in ('off', 'low', 'medium', 'high') else 'high'


OOC = []
OOC_RE = re.compile(r'\*\s*OOC\s*[:：]\s*([\s\S]*?)\s*\*', re.I)

PROMPT_PARTS = [('character', ''), ('user', '{user}에 대해'), ('examples', '말투 예시'), ('rules', '절대 규칙')]


JOSA = [('이(가)', '이', '가'), ('은(는)', '은', '는'), ('을(를)', '을', '를'), ('와(과)', '과', '와'), ('아(야)', '아', '야')]


def fix_josa(s):
    """하루이(가) → 하루가, 지민이(가) → 지민이 (받침 따라)"""
    for pat, yes, no in JOSA:
        s = re.sub(r'([가-힣])' + re.escape(pat),
                   lambda m: m.group(1) + (yes if (ord(m.group(1)) - 0xAC00) % 28 else no), s)
    return s


def names(cfg, s):
    return fix_josa(s.replace('{ai}', C(cfg, 'ai_name')).replace('{user}', C(cfg, 'user_name')))


def system_prompt(cfg):
    parts = []
    for k, title in PROMPT_PARTS:
        v = P(cfg, k)
        if v:
            parts.append((names(cfg, title) + '\n' if title else '') + names(cfg, v))
    parts.append(names(cfg, '형식 규칙\n- 지금은 {ai}이(가) {user}와(과) 휴대폰 메신저로 대화하는 상황이야.\n'
                       '- 행동 묘사(*…*, (웃음) 같은 괄호)는 쓰지 말고, 실제로 보낼 말만 써.\n'
                       '- 아래 [대화] 안의 [시각] 표시는 참고용이야. 답에는 시각을 붙이지 마.'))
    if OOC:
        parts.append(names(cfg, '{user}의 지시 (OOC · 대화 밖에서 남긴 지시. 여기에 대답하거나 언급하지 말고, 모든 답에 그대로 따를 것. 서로 겹치면 나중 것 우선)\n')
                     + '\n'.join(f'- {t}' for t in OOC))
    return '\n\n'.join(parts)


# ---------------------------------------------------------------- Gemini 호출 (모델 차례로 · 키 차례로)
KEY_NAMES = ['GEMINI_API_KEY', 'GEMINI_API_KEY_2', 'GEMINI_API_KEY_3', 'GEMINI_API_KEY_4']
SAFETY = [{'category': c, 'threshold': 'BLOCK_ONLY_HIGH'} for c in (
    'HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_DANGEROUS_CONTENT', 'HARM_CATEGORY_SEXUALLY_EXPLICIT')]
SPENT = set()
NO_THINK = set()


def api_keys():
    out = []
    for n in KEY_NAMES:
        k = os.environ.get(n, '').strip()
        if k and k not in [x for _, x in out]:
            out.append((n, k))
    if not out:
        sys.exit('GEMINI_API_KEY 가 없어요. 저장소 Settings → Secrets and variables → Actions 에 넣어 주세요.')
    return out


def gemini(model_list, system, prompt, max_tokens=4096, temperature=0.95, think_level='high', images=None):
    """위 모델부터 써 봄. 한도(429)면 다음 키, 모델 이름이 틀렸거나(404) 막히면 다음 모델"""
    if os.environ.get('AI_MOCK'):       # 테스트용: 실제 호출 없이
        return os.environ['AI_MOCK'], 'mock'
    keys = api_keys()
    body = {
        'systemInstruction': {'parts': [{'text': system}]},
        'contents': [{'role': 'user', 'parts': [{'text': prompt}] + [{'inlineData': {'mimeType': m, 'data': d}} for m, d in images or []]}],
        'generationConfig': {'temperature': temperature, 'maxOutputTokens': max_tokens},
        'safetySettings': SAFETY,
    }
    errors = []
    for model in model_list:
        skip = False
        body['generationConfig'].pop('thinkingConfig', None)
        if think_level != 'off' and model not in NO_THINK:
            body['generationConfig']['thinkingConfig'] = {'thinkingLevel': think_level}
        for name, key in keys:
            if skip:
                break
            if (name, model) in SPENT:
                continue
            for attempt in range(3):
                req = urllib.request.Request(
                    f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
                    data=json.dumps(body).encode(), method='POST',
                    headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
                try:
                    with urllib.request.urlopen(req, timeout=180) as r:
                        data = json.load(r)
                    cand = (data.get('candidates') or [{}])[0]
                    text = ''.join(p.get('text', '') for p in (cand.get('content') or {}).get('parts') or [] if not p.get('thought')).strip()
                    if text:
                        print(f'[모델] {model} · {name}')
                        return text, model
                    errors.append(f'{model} · {name}: 빈 응답 ({cand.get("finishReason") or data.get("promptFeedback")})')
                    skip = True
                    break
                except urllib.error.HTTPError as e:
                    msg = e.read().decode(errors='replace')[:300]
                    errors.append(f'{model} · {name}: HTTP {e.code} {msg}')
                    if e.code == 400 and 'thinkingConfig' in body['generationConfig'] and 'think' in msg.lower():
                        del body['generationConfig']['thinkingConfig']      # 이 모델은 thinkingLevel 을 모름 → 빼고 다시
                        NO_THINK.add(model)
                        continue
                    if e.code == 400 and 'api key' in msg.lower():
                        SPENT.add((name, model))
                        break
                    if e.code in (400, 404):
                        skip = True
                        break
                    if e.code == 429:
                        if attempt == 0 and 'per day' not in msg.lower() and 'PerDay' not in msg:
                            time.sleep(20)          # 분당 한도 → 잠깐 쉬고 한 번 더
                            continue
                        SPENT.add((name, model))
                        print(f'[한도] {name} · {model} → 다음 키')
                        break
                    if e.code in (500, 503) and attempt == 0:
                        time.sleep(8)
                        continue
                    if e.code in (500, 503):
                        skip = True
                        break
                    if e.code in (401, 403):
                        SPENT.add((name, model))
                    break
                except Exception as e:
                    errors.append(f'{model} · {name}: {type(e).__name__}')
                    break
    sys.exit('AI 호출 실패\n' + '\n'.join(errors))


# ---------------------------------------------------------------- 저장소 읽기
def load_store():
    s = load(STORE, {}) or {}
    s.setdefault('chat', [])
    s.setdefault('letters', {})
    s.setdefault('memory', {'summary': '', 'upto': ''})
    OOC[:] = [m.strip() for r in s['chat'] if r.get('from') == 'me'
              for m in OOC_RE.findall(str(r.get('text') or '')) if m.strip()]
    view = []                       # AI 에게 보여 줄 땐 OOC 를 뺀 대화 (지시만 있던 메시지는 없는 걸로)
    for r in s['chat']:
        t = re.sub(r'[ \t]{2,}', ' ', OOC_RE.sub(' ', str(r.get('text') or ''))).strip()
        if r.get('from') == 'me' and not t and not r.get('img'):
            continue
        view.append(dict(r, text=t))
    s['view'] = view
    return s


def who(cfg, r):
    return C(cfg, 'ai_name') if r['from'] == 'ai' else C(cfg, 'user_name')


def history(store, cfg, n=None, days=None):
    n = n or int(C(cfg, 'history'))
    days = days if days is not None else float(C(cfg, 'history_days'))
    cut = (now() - timedelta(days=days)).isoformat()
    rows = [r for r in store['view'] if r['at'] >= cut][-n:]
    if not rows:                    # 며칠 쉬었다 와도 마지막 몇 마디는 보이게
        rows = store['view'][-6:]

    def line(r):
        t = f"[{r['at'][5:16].replace('T', ' ')}] {who(cfg, r)}: "
        if r.get('img'):
            return t + f"(사진을 보냄{' — 아래 첨부' if r.get('_new') else ''}) {r.get('text') or ''}".rstrip()
        return t + r['text']
    return '\n'.join(line(r) for r in rows)


def memory(store):
    return store['memory'].get('summary') or '(아직 없음)'


# ---------------------------------------------------------------- 답을 말풍선으로
PHOTO = re.compile(r'\(\s*사진\s*[:：]\s*([^()]+?)\s*\)')
PHOTO_RULE = ('- 아주 가끔(대화 여러 번에 한 번 정도), 상황에 어울릴 때만 사진을 보낼 수 있어. '
              '그때는 말풍선 하나를 통째로 (사진: 무엇을 찍은 사진인지 짧은 설명) 형식으로 써. 괄호는 사진에만 써.')
SENT_END = re.compile(r'(?<=[.!?…~])\s+(?=\S)')


def clean(text):
    text = re.sub(r'\*[^*\n]+\*', '', text)
    lines = []
    for l in text.split('\n'):
        t = l.strip()
        if re.fullmatch(r'\([^()]*\)', t) and not PHOTO.fullmatch(t):
            continue
        t = re.sub(r'^\[[0-9: \-]+\]\s*', '', t)                      # [11-28 14:30] 같은 시각 표시
        lines.append(t)
    return '\n'.join(lines).strip()


def bubbles(cfg, text):
    limit = int(C(cfg, 'max_bubbles'))
    name = re.escape(C(cfg, 'ai_name'))
    text = PHOTO.sub(lambda m: f'\n(사진: {m.group(1).strip()})\n', clean(text))
    parts = []
    for p in re.split(r'\n+', text):
        p = re.sub(rf'^{name}\s*[:：]\s*', '', p.strip()).strip().strip('"“”').strip()
        if p:
            parts.append(p)
    if C(cfg, 'one_sentence'):      # 말풍선 하나에 한 문장
        out = []
        for p in parts:
            out += [p] if PHOTO.fullmatch(p) else [x.strip() for x in SENT_END.split(p) if x.strip()]
        parts = out
    while len(parts) > limit:       # 넘치면 뒤에서부터 옆 말풍선과 합침 (말이 잘리지 않게, 사진은 따로)
        i = next((i for i in range(len(parts) - 1, 0, -1)
                  if not PHOTO.fullmatch(parts[i]) and not PHOTO.fullmatch(parts[i - 1])), None)
        if i is None:
            parts = parts[:limit]
            break
        parts[i - 1:i + 1] = [parts[i - 1] + ' ' + parts[i]]
    return parts or ['…']


# ---------------------------------------------------------------- 내 메시지에 답장
def new_photos(store, pending):
    out = []
    for r in store['view']:
        if r.get('img') and r['id'] in pending:
            r['_new'] = True
            try:
                with open(path(r['img']), encoding='utf-8') as f:
                    out.append(('image/jpeg', base64.b64encode(unseal(f.read())).decode()))
            except OSError:
                print('[사진 못 읽음]')
    return out[-3:]


def make_chat(store, cfg):
    upto = store.get('answered_upto') or ''
    pending = [r for r in store['view'] if r['from'] == 'me' and r['at'] > upto]
    if not pending:
        print('답할 메시지가 없어요.')
        return None
    t = now()
    day = t.strftime('%Y-%m-%d')
    today = len({r['at'] for r in store['chat'] if r['from'] == 'ai' and r['at'][:10] == day})
    if today >= int(C(cfg, 'max_chat_replies_per_day')):
        print('오늘 답장 한도를 넘었어요.')
        return None
    imgs = new_photos(store, {r['id'] for r in pending})
    u = C(cfg, 'user_name')
    prompt = (fix_josa(f"지금은 {date_label(day)} {t.strftime('%H:%M')}. {u}이(가) 메시지를 보냈어. 이어서 답장해.\n\n") +
              f"# 기억 (지금까지 알게 된 것)\n{memory(store)}\n\n"
              f"# 최근 편지\n{clip((store['letters'].get(max(store['letters'] or [''])) or {}).get('body'), 400) or '(없음)'}\n\n"
              f"# 대화 (마지막이 방금 온 메시지)\n{history(store, cfg)}\n\n"
              f"# 쓰는 법\n{names(cfg, P(cfg, 'chat', '짧은 말풍선 1~3개. 메신저처럼 자연스럽게.'))}\n"
              f"- 말풍선마다 줄을 바꿔. 메시지 본문만, 최대 {C(cfg, 'max_bubbles')}줄.\n"
              f"{names(cfg, P(cfg, 'photo', PHOTO_RULE))}")
    if imgs:
        prompt += fix_josa(f'\n- {u}이(가) 사진을 보냈어 (첨부). 사진을 직접 보고 그 내용에 맞게 반응해.')
    text, model = gemini(models(cfg, 'light'), system_prompt(cfg), prompt, temperature=float(C(cfg, 'temperature')),
                         think_level=think(cfg, 'chat'), images=imgs)
    at = stamp()
    patch = {'chat': [{'id': new_id('a'), 'from': 'ai', 'text': b, 'at': at, 'model': model} for b in bubbles(cfg, text)],
             'answered_upto': max(r['at'] for r in pending)}
    mem = make_memory(store, cfg, extra_chat=patch['chat'])
    if mem:
        patch['memory'] = mem
    return patch


# ---------------------------------------------------------------- 편지 · 답글
def make_letter(store, cfg, day, force):
    if day in store['letters'] and not force:
        print('오늘 편지는 이미 있어요.')
        return None
    u = C(cfg, 'user_name')
    prev = sorted(k for k in store['letters'] if k < day)[-1:]
    prompt = (f"오늘은 {date_label(day)}. 하루를 마무리하며 {u}에게 오늘의 편지를 써 줘.\n\n"
              f"# 기억\n{memory(store)}\n\n"
              f"# 지난 편지 (같은 말 되풀이하지 않기)\n{''.join(clip(store['letters'][k]['body'], 500) for k in prev) or '(없음)'}\n\n"
              f"# 오늘 주고받은 메시지\n{history(store, cfg, n=40, days=1) or '(없음)'}\n\n"
              f"# 쓰는 법\n{names(cfg, P(cfg, 'letter', '손편지. 500~900자. 오늘 나눈 이야기를 떠올리며.'))}\n- 편지 본문만 출력.")
    body, model = gemini(models(cfg, 'main'), system_prompt(cfg), prompt, max_tokens=8192,
                         temperature=float(C(cfg, 'temperature')), think_level=think(cfg, 'letter'))
    body = re.sub(r'\*[^*\n]+\*', '', body).strip()
    patch = {'letter': {'date': day, 'body': body, 'at': stamp(), 'model': model, 'replies': []}, 'force': force}
    mem = make_memory(store, cfg, letter=(day, body))
    if mem:
        patch['memory'] = mem
    return patch


def make_reply(store, cfg, day):
    lt = store['letters'].get(day)
    if not lt:
        sys.exit('그 날 편지가 없어요.')
    reps = lt.get('replies') or []
    if not reps or reps[-1]['from'] != 'me':
        print('답할 답장이 없어요.')
        return None
    if sum(1 for r in reps if r['from'] == 'ai') >= int(C(cfg, 'max_letter_replies')):
        print('이 편지에는 답글을 더 달지 않아요.')
        return None
    thread = '\n'.join(f"{who(cfg, r)}: {r['text']}" for r in reps)
    prompt = (fix_josa(f"{date_label(day)}에 네가 쓴 편지와, {C(cfg, 'user_name')}이(가) 거기에 단 답장이야. 마지막 답장에 답글을 써.\n\n") +
              f"# 네 편지\n{lt['body']}\n\n# 답장\n{thread}\n\n"
              f"# 쓰는 법\n{names(cfg, P(cfg, 'reply', '짧은 추신. 2~5문장.'))}\n- 본문만.")
    text, model = gemini(models(cfg, 'light'), system_prompt(cfg), prompt,
                         temperature=float(C(cfg, 'temperature')), think_level=think(cfg, 'letter'))
    text = re.sub(r'\*[^*\n]+\*', '', text).strip()
    return {'reply': {'date': day, 'item': {'id': new_id('r'), 'from': 'ai', 'text': text, 'at': stamp(), 'model': model}}}


# ---------------------------------------------------------------- 기억 (메시지 N개마다 · 편지 쓸 때 · 버튼)
def make_memory(store, cfg, extra_chat=(), letter=None, force=False):
    m = store['memory']
    upto = m.get('upto') or ''
    rows = [r for r in store['view'] if r['at'] > upto] + list(extra_chat)
    if not force and len(rows) < int(C(cfg, 'memory_every')) and not letter:
        return None
    if not rows and not letter:
        return None
    convo = '\n'.join(f"[{r['at'][5:16].replace('T', ' ')}] {who(cfg, r)}: {r.get('text') or '(사진)'}" for r in rows[-200:])
    lt = f"\n\n# 오늘 쓴 편지\n{letter[1]}" if letter else ''
    u, a = C(cfg, 'user_name'), C(cfg, 'ai_name')
    prompt = (fix_josa(f"아래는 기존 기억과 그 뒤로 나눈 대화야. {a}이(가) {u}와(과) 대화할 때 참고할 기억을 ") +
              f"{C(cfg, 'memory_chars')}자 안쪽으로 다시 정리해 줘.\n"
              f"- {u}에 대해 새로 알게 된 사실, 요즘 상태, 약속·앞으로 있을 일(날짜 포함), 둘 사이에 있었던 중요한 일 위주.\n"
              "- 오래되고 덜 중요한 건 과감히 빼. 기존 기억에 사람이 직접 고친 내용은 존중해.\n"
              "- 짧은 문장 목록으로, 대화에 실제로 나온 것만. 지어내지 마.\n\n"
              f"# 기존 기억\n{m.get('summary') or '(없음)'}\n\n# 새 대화\n{convo or '(없음)'}{lt}")
    try:
        summary, _ = gemini(models(cfg, 'light'), '너는 대화 기록을 간결하게 정리하는 비서야.', prompt, temperature=0.3, think_level='low')
    except SystemExit:
        print('[기억 정리 건너뜀]')
        return None
    last = max([r['at'] for r in rows] or [upto])
    return {'summary': summary.strip(), 'upto': last, 'at': stamp()}


# ---------------------------------------------------------------- 결과 덧붙이기
def archive(chat):
    month = now().strftime('%Y-%m')
    by = {}
    for r in chat:
        if r['at'][:7] < month:
            by.setdefault(r['at'][:7], []).append(r)
    for mth, rows in by.items():
        f = f'{ARCHIVE}chat-{mth}.json'
        old = load(f, None) or {'month': mth, 'chat': []}
        have = {x.get('id'): x for x in old['chat']}
        changed = not os.path.exists(path(f))
        for r in rows:
            if have.get(r['id']) != r:
                have[r['id']] = r
                changed = True
        if changed:
            write(f, {'month': mth, 'chat': sorted(have.values(), key=lambda x: x.get('at', ''))})


def apply(store, patch):
    store.pop('view', None)
    ids = {r.get('id') for r in store['chat']}
    for r in patch.get('chat') or []:
        if r['id'] not in ids:
            store['chat'].append(r)
    if patch.get('answered_upto') and patch['answered_upto'] > (store.get('answered_upto') or ''):
        store['answered_upto'] = patch['answered_upto']
    lt = patch.get('letter')
    if lt and (lt['date'] not in store['letters'] or patch.get('force')):
        store['letters'][lt['date']] = lt
    rp = patch.get('reply')
    if rp and rp['date'] in store['letters']:
        reps = store['letters'][rp['date']].setdefault('replies', [])
        if rp['item']['id'] not in {x.get('id') for x in reps}:
            reps.append(rp['item'])
    if patch.get('memory'):
        old = store.get('memory') or {}
        if old.get('summary'):
            log = store.setdefault('memory_log', [])
            if not any(x.get('summary') == old['summary'] for x in log):
                log.append(old)
            store['memory_log'] = log[-40:]
        store['memory'] = patch['memory']
    archive(store['chat'])                       # 지난달까지 대화는 월별 기록으로 (지워지기 전에)
    cut = (now() - timedelta(days=KEEP_DAYS)).strftime('%Y-%m-%d')
    store['chat'] = sorted((r for r in store['chat'] if r['at'][:10] >= cut), key=lambda r: r['at'])
    store['updated_at'] = stamp()
    return store


def main():
    global TZ
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['chat', 'letter', 'reply', 'memory', 'apply'])
    ap.add_argument('patch', nargs='?')
    ap.add_argument('--date', default='')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--out')
    a = ap.parse_args()
    cfg = load(CONFIG, None) or {}
    try:
        TZ = ZoneInfo(C(cfg, 'timezone'))
    except Exception:
        pass
    if a.mode == 'apply':
        try:
            with open(a.patch, encoding='utf-8') as f:
                patch = json.load(f)
        except (OSError, TypeError):
            print('덧붙일 결과가 없어요.')
            return
        write(STORE, apply(load_store(), patch))
        print('저장했어요.')
        return
    if not cfg:
        sys.exit(f'{CONFIG} 를 읽지 못했어요. 사이트 설정에서 먼저 저장해 주세요.')
    store = load_store()
    if a.mode == 'chat':
        patch = make_chat(store, cfg)
    elif a.mode == 'letter':
        patch = make_letter(store, cfg, a.date or letter_day(), a.force)
    elif a.mode == 'reply':
        patch = make_reply(store, cfg, a.date or letter_day())
    else:
        mem = make_memory(store, cfg, force=True)
        patch = {'memory': mem} if mem else None
    if patch and a.out:
        write_plain(a.out, patch)
        print('만들었어요.')


if __name__ == '__main__':
    main()
```

### 4-3. `core.js`

`OWNER`·`REPO` 기본값은 `아이디.github.io/저장소/` 주소로 열면 자동으로 잡히니 안 바꿔도 된다.

```js
/* ==========================================================================
   core.js — GitHub 저장소를 저장소(DB)처럼 쓰기 + 암호화 + AI(GitHub Actions) 실행
   - 데이터: data/config.json (설정), data/chat.json (대화·편지·기억), data/images/*.enc (사진)
   - 모든 data/ 파일은 "ENC1." + base64(iv 12바이트 + AES-256-GCM 암호문) 한 줄 글자
     (.github/scripts/ai.py 와 같은 방식 — 둘 중 하나만 바꾸면 안 됨)
   - 이 기기에 저장: GitHub 토큰(localStorage 'gh_token'), 열쇠(localStorage 'vault_key')
   ========================================================================== */
(function (g) {
    'use strict';
    // ---------------------------------------------------------------- 저장소 위치
    //   <계정>.github.io/<저장소>/ 로 열면 알아서 찾음. 아니면 아래 기본값
    var OWNER = 'YOUR_GITHUB_ID', REPO = 'YOUR_REPO', BRANCH = 'main', WORKFLOW = 'ai.yml';
    if (g.location) {
        var m = /^([a-z0-9-]+)\.github\.io$/i.exec(g.location.hostname);
        if (m) {
            OWNER = m[1];
            var first = g.location.pathname.split('/').filter(Boolean)[0];
            REPO = first && !/\.html?$/i.test(first) ? first : m[1] + '.github.io';
        }
    }
    var API = 'https://api.github.com/repos/';
    var TXT = 'ENC1.';
    var te = new TextEncoder(), td = new TextDecoder();

    // ---------------------------------------------------------------- 기기에 저장하는 값
    function ls(k, v) {
        try {
            if (v === undefined) return localStorage.getItem(k) || '';
            if (v) localStorage.setItem(k, v); else localStorage.removeItem(k);
        } catch (e) { return ''; }
    }
    var token = function (v) { return ls('gh_token', v); };
    var keyText = function (v) { return ls('vault_key', v); };

    // ---------------------------------------------------------------- base64
    function b64(u8) {
        var s = '';
        for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return btoa(s);
    }
    function unb64(s) {
        s = String(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
        s += '='.repeat((4 - s.length % 4) % 4);
        var bin = atob(s), u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return u8;
    }

    // ---------------------------------------------------------------- 암호화
    var aesKey = null, aesFor = '';
    function newKey() { return b64(g.crypto.getRandomValues(new Uint8Array(32))); }   // 처음 한 번: 열쇠 만들기
    async function key() {
        var k = keyText().replace(/\s+/g, '');
        if (!k) throw Object.assign(new Error('이 기기에 열쇠가 없어요. 설정에서 열쇠를 넣어 주세요.'), { code: 'nokey' });
        if (aesKey && aesFor === k) return aesKey;
        var raw = unb64(k);
        if (raw.length !== 32) throw Object.assign(new Error('열쇠 모양이 틀려요.'), { code: 'badkey' });
        aesKey = await g.crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
        aesFor = k;
        return aesKey;
    }
    async function seal(bytes) {
        var iv = g.crypto.getRandomValues(new Uint8Array(12));
        var ct = new Uint8Array(await g.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await key(), bytes));
        var out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
        return TXT + b64(out);
    }
    async function unseal(text) {
        text = String(text).trim();
        if (text.indexOf(TXT) !== 0) return te.encode(text);           // 아직 안 잠긴 파일
        var raw = unb64(text.slice(TXT.length));
        try {
            return new Uint8Array(await g.crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, await key(), raw.subarray(12)));
        } catch (e) {
            if (e.code) throw e;
            throw Object.assign(new Error('열쇠가 맞지 않아요.'), { code: 'badkey' });
        }
    }

    // ---------------------------------------------------------------- GitHub API
    async function api(p, opts) {
        opts = opts || {};
        if (!token()) throw Object.assign(new Error('GitHub 토큰을 먼저 넣어 주세요.'), { code: 'notoken' });
        var res = await fetch(API + OWNER + '/' + REPO + p, {
            method: opts.method || 'GET', cache: 'no-store',
            headers: Object.assign({ Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28' }, opts.body ? { 'Content-Type': 'application/json' } : {}, opts.headers || {}),
            body: opts.body ? JSON.stringify(opts.body) : undefined
        });
        if (opts.raw) return res;
        if (!res.ok) {
            var msg = ''; try { msg = (await res.json()).message || ''; } catch (e) {}
            throw Object.assign(new Error('GitHub ' + res.status + ' ' + msg), { status: res.status });
        }
        return res.status === 204 ? null : res.json();
    }
    var enc = function (p) { return p.split('/').map(encodeURIComponent).join('/'); };

    // 파일 읽기 → { text, sha } (없으면 null)
    async function readText(p) {
        var res = await api('/contents/' + enc(p) + '?ref=' + BRANCH + '&t=' + Date.now(), { raw: true });
        if (res.status === 404) return null;
        if (!res.ok) throw Object.assign(new Error('GitHub ' + res.status), { status: res.status });
        var j = await res.json();
        if (j.encoding === 'base64' && j.content) return { text: td.decode(unb64(j.content)), sha: j.sha };
        // 1MB 넘는 파일은 내용이 안 옴 → raw 로 다시
        var r2 = await api('/contents/' + enc(p) + '?ref=' + BRANCH + '&t=' + Date.now(), { raw: true, headers: { Accept: 'application/vnd.github.raw' } });
        return { text: await r2.text(), sha: j.sha };
    }
    async function readJSON(p, fallback) {
        var f = await readText(p);
        if (!f) return { data: fallback, sha: null };
        return { data: JSON.parse(td.decode(await unseal(f.text))), sha: f.sha };
    }
    async function putText(p, text, sha, message) {
        return api('/contents/' + enc(p), { method: 'PUT', body: Object.assign({ message: message || ('저장: ' + p), content: btoa(text), branch: BRANCH }, sha ? { sha: sha } : {}) });
    }

    // 고치기: 최신본을 받아서 mutate(data) 로 바꾸고 저장. 그 사이 AI가 먼저 저장했으면(409) 다시 받아서 한 번 더
    var queue = Promise.resolve();
    function modifyJSON(p, fallback, mutate, message) {
        var job = queue.then(async function () {
            for (var i = 0; i < 5; i++) {
                var cur = await readJSON(p, JSON.parse(JSON.stringify(fallback)));
                var next = mutate(cur.data) || cur.data;
                try {
                    await putText(p, await seal(te.encode(JSON.stringify(next, null, 1))), cur.sha, message);
                    return next;
                } catch (e) {
                    if (e.status !== 409 && e.status !== 422) throw e;
                    await new Promise(function (r) { setTimeout(r, 800 * (i + 1)); });
                }
            }
            throw new Error('저장이 계속 겹쳐요. 잠시 뒤 다시 해 주세요.');
        });
        queue = job.catch(function () {});
        return job;
    }

    // ---------------------------------------------------------------- 사진
    // 줄여서(긴 변 1280) JPEG → 암호화 → data/images/<이름>.enc
    async function uploadImage(file, folder) {
        var bmp = await createImageBitmap(file);
        var s = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
        var c = document.createElement('canvas');
        c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        var blob = await new Promise(function (r) { c.toBlob(r, 'image/jpeg', 0.85); });
        var bytes = new Uint8Array(await blob.arrayBuffer());
        var p = 'data/images/' + (folder || 'chat') + '/' + Date.now() + '_' + Math.random().toString(36).slice(2, 7) + '.enc';
        await putText(p, await seal(bytes), null, '사진');
        imgCache[p] = URL.createObjectURL(blob);
        return { path: p, land: c.width > c.height, url: imgCache[p] };
    }
    var imgCache = {};
    async function imageURL(p) {         // 암호화된 사진 → 화면에 띄울 주소
        if (imgCache[p]) return imgCache[p];
        var f = await readText(p);
        if (!f) return '';
        imgCache[p] = URL.createObjectURL(new Blob([await unseal(f.text)], { type: 'image/jpeg' }));
        return imgCache[p];
    }

    // ---------------------------------------------------------------- AI 실행 (GitHub Actions)
    // mode: chat | letter | reply | memory. 끝날 때까지 기다림 → 'success' | 'failure' | 'timeout'
    async function runAI(mode, inputs) {
        var wf = '/actions/workflows/' + WORKFLOW;
        var before = {};
        try { ((await api(wf + '/runs?per_page=10')).workflow_runs || []).forEach(function (r) { before[r.id] = 1; }); } catch (e) {}
        await api(wf + '/dispatches', { method: 'POST', body: { ref: BRANCH, inputs: Object.assign({ mode: mode }, inputs || {}) } });
        for (var i = 0; i < 40; i++) {                         // 최대 약 6분
            await new Promise(function (r) { setTimeout(r, i < 3 ? 5000 : 9000); });
            var run = null;
            try { run = ((await api(wf + '/runs?event=workflow_dispatch&per_page=10')).workflow_runs || []).filter(function (r) { return !before[r.id]; }).pop(); } catch (e) {}
            if (!run || run.status !== 'completed') continue;
            return run.conclusion === 'success' ? 'success' : 'failure';
        }
        return 'timeout';
    }

    // AI가 저장한 뒤 바로 읽으면 옛 파일이 올 때가 있음 → updated_at 이 바뀔 때까지 몇 번 더
    async function reloadUntilChanged(p, fallback, oldStamp, tries) {
        var cur;
        for (var i = 0; i < (tries || 6); i++) {
            cur = await readJSON(p, fallback);
            if ((cur.data && cur.data.updated_at) !== oldStamp) return cur.data;
            await new Promise(function (r) { setTimeout(r, 2500); });
        }
        return cur.data;
    }

    g.Core = {
        repo: function () { return OWNER + '/' + REPO; },
        token: token, keyText: keyText, newKey: newKey,
        seal: seal, unseal: unseal, b64: b64, unb64: unb64,
        api: api, readJSON: readJSON, modifyJSON: modifyJSON,
        uploadImage: uploadImage, imageURL: imageURL,
        runAI: runAI, reloadUntilChanged: reloadUntilChanged
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

`Core` 사용법 요약:

| 함수 | 하는 일 |
| --- | --- |
| `Core.token(v?)` / `Core.keyText(v?)` | 이 기기의 GitHub 토큰 / 열쇠 읽기·저장 (빈 문자열 넣으면 지움) |
| `Core.newKey()` | 새 열쇠 만들기 (처음 설치할 때 딱 한 번) |
| `Core.readJSON(path, fallback)` | `{ data, sha }` — 없으면 `data = fallback` |
| `Core.modifyJSON(path, fallback, mutate, message)` | 최신본 받아서 `mutate(data)` 적용 후 저장 (충돌 나면 자동으로 다시). 바뀐 data 반환 |
| `Core.uploadImage(file, folder)` | 줄이고 암호화해서 올림 → `{ path, land, url }` |
| `Core.imageURL(path)` | 암호화된 사진 → `<img src>`에 넣을 주소 |
| `Core.runAI(mode, inputs)` | Actions 실행하고 끝날 때까지 기다림 → `'success' \| 'failure' \| 'timeout'`. inputs 값은 **모두 문자열** (`{ date: '2026-11-28', force: 'true' }`) |
| `Core.reloadUntilChanged(path, fallback, oldUpdatedAt)` | AI 저장 뒤 새 파일이 보일 때까지 몇 번 다시 읽음 |

에러에는 `code`가 붙는다: `notoken`(토큰 없음) · `nokey`(열쇠 없음) · `badkey`(열쇠 틀림) → 각각 설정의 해당 칸으로 안내. `status 401/403/404` → "토큰 권한(Contents·Actions 읽기/쓰기)을 확인해 주세요".

---

## 5. 화면 명세 (index.html · app.js · style.css — 네가 만든다)

전체: 라이브러리 없이 순수 HTML/CSS/JS 한 페이지. `<script src="core.js">` 다음에 `app.js`. 폰 세로 화면 기준(최대 폭 480px, PC에선 가운데), 다크 모드 지원,
안전 영역(`env(safe-area-inset-*)`) 고려, 입력창이 키보드에 가려지지 않게(`100dvh`). 탭 3개: **채팅 · 편지 · 설정**. [0]의 [화면] 칸 느낌을 따른다.

### 5-1. 처음 열었을 때 (설치 마법사)

이 기기에 토큰이나 열쇠가 없으면 채팅 대신 이 화면:
1. **GitHub 토큰** 입력칸 (+ 만드는 법 한 줄 안내, 6장 참고). 저장 전에 `Core.api('')`로 저장소 접근 확인.
2. **열쇠**: `data/config.json`이 아직 없으면 "새 열쇠 만들기" 버튼 → `Core.newKey()` 결과를 크게 보여 주고 복사 버튼 +
   "이 열쇠를 저장소 Settings → Secrets and variables → Actions → New repository secret, 이름 `VAULT_KEY`로 넣고, 메모장 등에 따로 보관하세요. 잃어버리면 대화를 못 엽니다." 안내.
   `data/config.json`이 이미 있으면(다른 기기) "열쇠 붙여넣기" 칸 → `readJSON('data/config.json')`로 맞는지 확인 (`badkey`면 다시).
3. 끝나면 설정 → 프로필로 보내서 이름·프롬프트·모델부터 저장하게 한다.

### 5-2. 채팅 탭

- **위 막대**: AI 프사(없으면 이름 첫 글자 동그라미)와 이름, 오른쪽에 🔍 검색 · ♡ 하트 모아 보기 · ↻ 새로 고침.
- **말풍선**: 내 것 오른쪽, AI 것 왼쪽. AI 연속 말풍선은 첫 번째에만 프사·이름. 같은 사람이 같은 분(minute)에 보낸 묶음의 **마지막 말풍선 옆에만** 시각(오후 8:01).
  날짜가 바뀌면 가운데 날짜 줄(2026년 11월 28일 토요일). 줄바꿈 유지, 링크 클릭 가능, HTML은 반드시 이스케이프.
- **사진**: 내가 보낸 사진(`img`)은 `Core.imageURL`로 불러와 둥근 사각형(가로 `land:true`면 4:3, 아니면 3:4), 누르면 크게 보기.
  AI의 `(사진: 설명)` 말풍선은 사진 대신 같은 비율의 카드(연한 그라데이션 + 가운데 작은 📷 + 설명 글자)로.
- **OOC**: `text`에서 `/\*\s*OOC\s*[:：][\s\S]*?\*/gi`를 지우고 보여 준다. 지우고 나서 빈 메시지(OOC만 있던 것)는 말풍선 대신 작은 회색 "OOC" 칩. 칩을 두 번 누르면 수정 창에서 원문이 보인다.
  OOC만 있는 메시지를 보내면 **저장만 하고 AI는 실행하지 않음** + "다음 답부터 반영돼요" 토스트.
- **보내기**: 입력창(여러 줄, 자동 높이) + 보내기 버튼 + 왼쪽 `+`(사진). PC에선 Enter=보내기·Shift+Enter=줄바꿈, 폰에선 Enter=줄바꿈.
  1. 화면에 바로 내 말풍선 추가 → `Core.modifyJSON('data/chat.json', {chat:[],letters:{},memory:{summary:'',upto:''}}, d => { if (!d.chat.some(x => x.id === m.id)) d.chat.push(m); }, '메시지')`.
  2. **마지막으로 보낸 뒤 4초** 동안 더 안 보내면 `runAI('chat')` 한 번 (여러 개 이어 보내면 한 번에 답장). 저장 중이면 저장이 끝난 뒤 실행.
  3. 실행 중에 또 보내면, 지금 실행이 끝난 뒤 한 번 더 실행 (`again` 표시).
  4. 실행 중엔 AI 쪽에 "…" 입력 중 말풍선. 끝나면 `reloadUntilChanged`로 다시 읽고 새 말풍선 표시, 맨 아래로 스크롤.
  5. 실패/시간 초과: 토스트 "답장을 못 받았어요. GitHub → Actions → ai 기록을 확인해 주세요" + 내 말풍선 옆에 ↻(다시 요청) 버튼.
  6. 저장 실패면 내 말풍선을 빼고 입력창에 글을 돌려놓는다.
- **꾹 누르기**(500ms, PC는 오른쪽 클릭) 메뉴: ♡ 하트(토글 `fav`) · 수정(내 것·AI 것 모두, `text` 바꿈) · 복사 · 삭제(확인 후). 모두 `modifyJSON`으로 그 `id`만 바꾼다.
- **하트 모아 보기**: `fav`인 말풍선만 날짜와 함께 목록, 누르면 그 위치로 스크롤.
- **검색**: 글자로 찾기, 결과 목록 → 누르면 그 위치로 이동하며 잠깐 강조.
- 열 때·창으로 돌아올 때(`visibilitychange`) 다시 읽기. 처음엔 최근 200개만 그리고 위로 올리면 더 그림.

### 5-3. 편지 탭

- 날짜별 편지 목록(최신 위). 맨 위에 "오늘 편지 받기" 버튼 — 오늘 편지가 이미 있으면 숨김.
  오늘 = 새벽 5시 전이면 어제 날짜 (ai.py `letter_day`와 같은 규칙). 누르면 `runAI('letter')` → 기다리는 동안 "편지 쓰는 중…" (1~2분).
- 편지 열기: 편지지 느낌(여백 넉넉, 줄 간격 넓게)으로 본문, 아래에 답장 스레드. 답장 입력 → `letters[날짜].replies`에 내 답장 추가 저장 → `runAI('reply', { date: 날짜 })`.
  AI 답글이 `max_letter_replies`에 닿으면 입력칸 대신 안내 한 줄.
- 편지 꾹 누르기: "다시 쓰기"(확인 후 `runAI('letter', { date, force: 'true' })`) · 복사 · 삭제.

### 5-4. 설정 탭 (AI 설정)

`data/config.json`을 읽어 칸을 채우고, 고친 칸만 반영해 `modifyJSON('data/config.json', {}, ...)`로 저장. 아래 **저장 / 되돌리기** 막대는 고친 게 있을 때만.

1. **프로필**: AI 이름, 나를 부를 이름, AI 프사(사진 고르기 → `Core.uploadImage(file, 'profile')` → `ai_photo`), 시간대.
2. **프롬프트**: 칸마다 제목 + 한 줄 설명 + 큰 글상자(자동 높이) + 글자 수.
   캐릭터 프롬프트(크게) · 나에 대해 · 말투 예시 · 절대 규칙 · 메시지 쓰는 법 · 편지 쓰는 법 · 답글 쓰는 법 · 사진 규칙.
   비어 있는 칸엔 기본 문장을 placeholder로. 맨 위 안내: "`{ai}` `{user}`는 이름으로 바뀌어요".
3. **AI**:
   - 모델: "편지용" · "메시지용" 글상자 각각 (한 줄에 하나, 위에서부터 시도) + 안내 "Google AI Studio의 모델 목록에서 이름을 복사해 넣으세요".
   - 생각 단계: 메시지 / 편지 각각 (끄기·낮음·보통·높음, "높을수록 깊지만 느리고 무료 한도를 빨리 써요").
   - 창의성(temperature 0~2, 기본 0.95), 말풍선 최대 개수(1~8), 한 문장씩 끊기(켜기/끄기),
     하루 답장 한도, 편지 답글 한도, 기억 정리 주기(메시지 N개마다), 기억 길이(자), 읽을 대화(최근 N개 · N일).
4. **기억**: `chat.json`의 `memory.summary`를 글상자로 보여 주고 고쳐서 저장(`edited: true`). "다음 정리까지 메시지 N개" 표시.
   "지금 다시 정리" 버튼 → `runAI('memory')`. 아래에 **지난 기억**(`memory_log`, 최신 위) 접어서 보기.
5. **보관함**: `data/archive/`의 월 목록(`Core.api('/contents/data/archive')`) → 고르면 그 달 대화를 읽기 전용으로.
6. **이 기기**: 토큰 바꾸기/지우기, 열쇠 보기(가림 → 누르면 보임)·복사·바꾸기, 저장소 이름 표시, "Actions 기록 열기" 링크(`https://github.com/아이디/저장소/actions`).

### 5-5. 그 밖

- 토스트(아래 가운데 2초), 확인 창은 직접 만든 작은 모달(브라우저 `confirm` 대신).
- `manifest.webmanifest`(이름·아이콘·`display: standalone`·테마 색)와 `apple-touch-icon` → 홈 화면에 추가하면 앱처럼. **서비스 워커·푸시 알림은 넣지 않는다.**
- 콘솔에 대화 내용·토큰·열쇠를 찍지 않는다.

---

## 6. 설치 순서 (나에게 이대로 안내해 줘)

1. **GitHub**에서 새 저장소 만들기: 이름 = [0]의 저장소 이름, **Public**, "Add a README" 체크.
2. 파일 올리기
   - Claude Code면: 네가 직접 저장소에 파일을 만들고 커밋·푸시.
   - claude.ai 채팅이면: 파일을 **하나씩 전체 코드로** 주고, 저장소에서 **Add file → Create new file** → 파일 이름 칸에 경로를 그대로 입력
     (`.github/workflows/ai.yml`처럼 `/`를 치면 폴더가 생김) → 코드 붙여넣기 → Commit changes. 점(.)으로 시작하는 폴더는 끌어다 놓기로 안 올라갈 수 있으니 이 방법으로.
3. **GitHub Pages 켜기**: 저장소 Settings → Pages → Source: Deploy from a branch → Branch: `main` / `(root)` → Save. 1~2분 뒤 `https://아이디.github.io/저장소/`.
4. **Gemini API 키**: https://aistudio.google.com 에 구글 계정으로 로그인 → Get API key → Create API key → 복사.
   저장소 Settings → Secrets and variables → Actions → New repository secret → 이름 `GEMINI_API_KEY`, 값 = 키.
   (선택) 다른 Google Cloud 프로젝트에서 만든 키를 `GEMINI_API_KEY_2` ~ `_4`로 더 넣으면 한도가 찼을 때 차례로 씀.
5. **GitHub 토큰**: GitHub 오른쪽 위 프사 → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
   - Expiration: 길게(만료되면 새로 만들어 앱에 다시 넣기) · Repository access: **Only select repositories** → 이 저장소만
   - Permissions → Repository permissions: **Contents: Read and write**, **Actions: Read and write** → Generate → 복사 (다시 안 보여 줌)
6. 사이트 열기 → 설치 마법사에서 토큰 넣기 → **새 열쇠 만들기** → 복사해서 Secret `VAULT_KEY`로 저장 + 따로 보관.
7. 설정 → 프로필·프롬프트(캐릭터 프롬프트 붙여넣기)·AI(모델 이름) 저장.
8. 채팅에서 "안녕" 보내 보기 → 1분 안에 답이 오면 성공. 안 오면 저장소 **Actions** 탭 → ai → 빨간 실행 → 로그 맨 아래 메시지 확인
   (`GEMINI_API_KEY가 없어요` / `VAULT_KEY…` / `AI 호출 실패 … HTTP 404`(모델 이름 틀림) / `HTTP 429`(한도) 등).
9. 다른 기기: 사이트 열고 토큰 + **같은 열쇠** 넣기.

## 7. 다 만들고 확인할 것

- [ ] 메시지 3개를 이어 보내면 답장은 한 번만 온다
- [ ] 답장이 오는 동안 "…" 표시, 끝나면 새 말풍선이 뜬다
- [ ] 사진을 보내면 AI가 사진 내용을 보고 답한다
- [ ] `*OOC: 존댓말로만 대답해*`만 보내면 칩만 생기고 답장은 안 오며, 다음 답장부터 존댓말
- [ ] 하트·수정·복사·삭제가 새로 고침 뒤에도 남아 있다
- [ ] 편지 받기 → 편지 → 답장 → 답글
- [ ] 설정 저장 뒤 새로 고침해도 그대로, 기억 수정·다시 정리 동작
- [ ] GitHub에서 `data/chat.json`을 열면 `ENC1.`로 시작하는 알아볼 수 없는 글자만 보인다
- [ ] 폰에서 키보드가 올라와도 입력창이 보이고, 가로 스크롤이 없다

## 8. 작업 방식

- 먼저 [0]을 확인하고 빈 칸을 한 번에 물어본 뒤 시작.
- [4]의 코드는 그대로. 화면은 [5]대로. 명세에 없는 기능(특히 [1]의 "만들지 않는 것")은 추가하지 않는다.
- 파일을 줄 때는 생략 없이 **전체**를 준다 ("나머지는 동일" 금지).
- 다 만들면 [6]을 내 상황에 맞게 한 단계씩 안내하고, [7]을 같이 확인한다.
