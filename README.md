# zcae1020.github.io

임학범 블로그 (Astro, GitHub Pages)

- `npm run dev` 로컬 실행
- `npm run build && npm run check` 빌드 후 공개 검사
- `main`에 push하면 GitHub Actions가 검사 후 배포한다

## 글 쓰기 (옵시디언)

1. 옵시디언에서 "다른 볼트 열기 → 폴더를 볼트로 열기"로 `src/content/posts/`를 연다.
2. 설정 → 파일 및 링크
   - "[[위키링크]] 사용"을 끈다 (위키링크가 남으면 공개 검사가 배포를 막는다)
   - "새 첨부 파일의 기본 위치"를 "아래 지정된 폴더"로, 폴더는 `images`
3. 새 글은 파일 하나. 파일 이름이 주소(`/posts/<파일 이름>/`)가 되고, 제목을 안 적으면 파일 이름이 제목이 된다.

```markdown
---
date: 2026-12-10        # 필수
title: 글 제목           # 선택
tags: [회고, Kafka]      # 선택 (하나면 tags: 회고)
description: 한 줄 요약  # 선택
---

본문
```

4. 다 쓰면 commit하고 push한다.

- 이 저장소는 공개라서 push한 글은 초안이어도 누구나 볼 수 있다. 쓰는 중인 글은 push하지 않는다.
- 회사 내부 이름·동료 이름은 쓰지 않는다. 공개 금지어 검사가 걸리면 배포가 멈춘다.
