# Agent Memory

이 문서는 압축된 프로젝트 인수인계 정보다. 작업 규칙은 AGENTS.md를 따르고, 변동 가능한 사실은 현재 Git, 빌드 메타데이터, GitHub Pages, 필요한 경우의 Firebase에서 다시 확인한다.

## Project identity

- Verified 2026-08-26 KST: workspace는 C:\Users\rlaal\Desktop\mtm이다.
- 저장소는 ChaserQQ/Tournament이며 기본 배포 브랜치는 main이다.
- 공개 URL은 https://chaserqq.github.io/Tournament/ 이다.
- 정적 프론트엔드와 Firebase RTDB로 구성되며 주 런타임은 src/app.js이다.

## Standing user instructions

- 사용자에게는 한국어로 설명한다.
- 사용자가 수정, 작업, 적용, 구현을 요청하기 전에는 코드를 바꾸지 않는다.
- 승인된 공개 앱 수정은 범위 내 구현, QA, 커밋, main 반영, Pages와 공개 자산 확인까지 마친다.
- Firebase 규칙과 운영 데이터 쓰기는 별도 요청이 있을 때만 수행하며 활성 대회를 보호한다.
- 2026-12-15: main에 database.rules.json 변경이 들어가면 GitHub Action(.github/workflows/deploy-database-rules.yml)이 qa:rules 후 firebase deploy --only database로 자동 게시한다. 인증은 키 없는 Workload Identity Federation(GCP 풀 github, jung86/Tournament main만 허용, 서비스 계정 firebase-adminsdk-fbsvc). main에서만 동작. Actions 탭에서 수동 실행도 가능. 사람이 콘솔에 규칙을 붙여넣을 필요 없음.
- 다른 작업의 리팩터링은 실제 diff와 현재 main의 호환성을 확인한 뒤 통합한다.
- 관련 없는 변경과 추적되지 않은 사용자 파일을 보존한다.
- 중단된 데일리 체크는 명시적으로 재개하라는 요청 전까지 유지한다.
- 모바일 컨트롤을 접근성을 이유로 일괄 확대하지 않는다. 입력 필드는 44px, 간격이 확보된 이동·라운드·도크 버튼은 40px을 기본으로 삼아 조작성과 정보 밀도를 함께 유지한다.

## Current verified state

- Verified 2026-11-19 KST: 현재 소스는 v299, BUILD v299 LIVE HEAD-TO-HEAD RECORDS이다.
- build, app, 공용 app CSS는 299, operator-mobile CSS는 285, config는 156이다.
- RTDB write protocol은 279이다.
- v299에서 `npm.cmd run qa:all`을 통과했다. 공개 기록을 불러온 운영자와 새 TV·모바일 시청 세션 간 전적 일치, 미확정 조, 동점·0점, 공개 별칭, 9강 준결 보존, 4종 화면 크기의 TV 전적 표시를 검증했다.
- v298에서 `npm.cmd run qa:all`이 통과했다. 대진 시뮬레이션 5건, 관리자·운영자 각 3개 뷰포트, 공개 화면 45건에서 실패가 없었다. TV 결과와 상대 전적의 겹침, 한글 검색 조합과 등록 초안 유지도 브라우저에서 확인했다.
- Verified 2026-08-29 KST: 사용자 승인으로 아테네월드의 현재 운영 상태를 강제 초기화했다. 활성 포인터, 만료 lease, 세션, 고아 running 비공개/공개 대회 15쌍과 해당 action log가 모두 없으며 즉시 확인과 지연 재확인에서 재생성되지 않았다. 계정 권한, 공개 경기장 등록, 완료 대회와 결과 이력은 보존됐다.
- 라이브 로비는 승인 경기장 카드만 전체 카드로 표시하고 나머지 빈 슬롯은 접힌 목록으로 축약한다. 20슬롯 계약은 data-v283-total-slots로 유지한다.
- 모바일 운영 대진표는 현재 조를 첫 위치에 펼치고 대기·완료 조를 48px 접힘 요약으로 표시한다. 390px 7개 조 fixture에서 단계 높이 715px, 가로 넘침 0을 확인했다.
- npm.cmd run qa:all이 v297에서 통과했다. 1365x900, 390x844, 320x720에서 되돌린 진출자·점수·결승의 희소 LIVE 복구와 이전 결과 보존을 검증했다. 일반·패자부활·포인트의 다음 경기에서 추첨 직후와 동일한 조원·레인, 진출 순서, 저장 복구와 공개 별칭을 확인했다. 크로우는 2차 라운드를 먼저 확정해도 9강 고정 대진의 경기 차례가 이를 따르는지 검증했다. GGP 5라운드에서 역순 결과 확정 뒤 추첨 입력·상대·레인 보존, 다음 경기 순서, 최종 준결승 시드 유지 및 복구·LIVE 반영을 검증했다. 1365x900, 390x844, 320x720에서 RTDB 빈 배열 생략 후 원격·로컬 복구, 결승 5명과 예선 보존, 공개 LIVE 표시 및 상위 3명 확정 후 다음 라운드 제외가 통과했다. GGP 예선 자동 편성, 5라운드 준결승 5개 조와 결승 5명 진출, 준결승 1~25명의 10개 인원 조합에서 선수·레인 보존 및 빈 조 확정, 26명 진출 시 기존 결과 보존, 저장 복구와 공개 DTO의 5개 조를 검증했다. TV 4개 조 표시는 1920x1080, 1365x900, 390x844, 320x720의 3/5레인 8개 조합에서 검증했다. TV 해상도에서는 4개 조가 화면 폭과 남은 높이를 채우며, 다음 페이지와 마지막 진행 조의 표시 및 4개 미만 조의 대기 칸을 확인했다. 기존 결과·대진·관리자·운영권·복구·공개 화면 회귀와 GGP 5라운드 전체 시뮬레이션, 복수 시드 9개 및 진출자 15명 편성, 전원 이탈 종료, 공개 DTO/결과 이력을 검증했다. 1365x900, 390x844, 320x720에서 각 라운드 결승·최종 결승 레인 지정, 자리 교환, 빈 레인 이동, 진출자 보존, 저장·공개 DTO 반영과 최종 결승 실제 되돌리기가 통과했고 가로 넘침이 없다. 준비/진행 상태의 실제 새로고침 복구도 통과했다. 규칙은 변경하지 않았으며 마지막 qa:rules 22개 계약 통과는 v288이다.
- 현재 소스 기준 파일은 src/app.js, src/core/build.js, src/styles/app.css, src/styles/operator-mobile.css, tools/verify-static.js와 tools 아래 QA 스크립트다.
- 보존할 추적되지 않은 항목은 .codex-remote-attachments/, DESIGN_OUTPUT.md, FIREBASE_REPORT.md, QA_REPORT.md이다.

## Validation checklist

- 문서만 바뀌면 문서 참조, git diff --check, 빌드 메타데이터 비변경을 확인한다.
- 앱 변경은 npm.cmd run verify와 npm.cmd run qa:audit을 기본으로 한다.
- 대진, 점수, 진출, 결승 변경은 qa:result, qa:match, qa:operator를 실행한다.
- 운영권, 복구, LIVE 변경은 qa:operator와 qa:surface를 실행한다.
- 관리자와 선수 DB 변경은 qa:admin을 실행한다.
- Firebase 규칙 변경은 qa:rules와 qa:all을 실행한다.
- 공개 릴리스는 최종 npm.cmd run qa:all, 변경 JS/CJS의 node --check, git diff --check를 통과해야 한다.
- 배포 후 정확한 HEAD의 Pages 성공과 캐시 우회 공개 index 및 버전 자산을 확인한다.

## Firebase and data safety

- 일상 QA는 Firebase stub과 emulator를 사용한다.
- 실제 장애 진단에 필요한 읽기 전용 점검은 최소 경로만 조회하고 결과를 요약·비식별화한다.
- 라이브 쓰기 전에는 활성 pointer, pending claim, 유효 lease를 확인하고 대상 노드를 백업한다.
- 삭제와 복구는 정확한 대회 ID, 경기장 ID, generation, fence를 기준으로 한다.
- 비밀값, 토큰, 인증 코드, 원시 내보내기, 개인 계정 정보를 메모와 보고서에 남기지 않는다.
- 공개 LIVE payload는 허용 목록 DTO이며 전체 비공개 state를 포함할 수 없다.

## Recent durable changes

- 2026-12-26 v452: 대회 종료 준비(renewExactRunningLeaseV279)는 서버 상태로 화면 상태를 덮는다. 이 화면이 서버보다 최신이면 forceLiveBroadcastSync로 먼저 저장한 뒤 덮고, 저장에 실패하면 종료를 멈춘다. 전에는 방금 누른 3위가 결승참가로 저장될 수 있었다.
- 2026-12-26 v451: 새로 올리거나 승인하는 등장 짤 GIF를 800KB 목표로 줄인다(gif-shrink.js mtmSlimGifV451, 관리자·회원 공용, 다시 줄이기 버튼도 같은 함수). 긴 변 320px 아래로는 안 줄이고 프레임을 건너뛴다. 못 줄이는 브라우저(iOS)는 원본(회원 3MB, 관리자 5MB)을 쓰고, 승인할 때 관리자 크롬에서 다시 줄인다.
- 2026-12-26 v450 (앨 규칙, v321·v441의 "승자+2명 우선"과 v417의 "아래 출발선 합류"를 대체): planPointTreeHeatsV320 = 맨 아래 3명, 맨 위 1명, 중간은 점수별 한 줄(3명 이상 줄은 2명씩). 1명 줄이면 직전 경기에서 2명, 2명 줄이면 1명이 올라간다. 최고점 동점은 항상 동점자 대결. 진 선수는 자기 점수 - 0.5 줄(lineTotal)에 따로 선다. 조 계획은 매번 다시 계산하므로, 규칙을 바꾸면 이미 진행 중인 트리타기 단계가 어긋난다.
- 2026-12-25 v449: 레인 변경을 진행 중인 현재 단계의 모든 조로 확대(renderGroupLanePanelV449, forceStageLane). 라운드 결승·결정전·결승은 선수 카드 안의 기존 버튼을 그대로 쓴다. 지난 단계와 가위바위보 조는 바꿀 수 없고, GGP 최종 준결승은 시드 선점 레인 때문에 계속 막는다.
- 2026-12-24 v448: 공개 LIVE 데이터 절약. publicLive를 통째로 쓰면 Firebase가 보는 화면마다 대회 전체(30~70KB)를 다시 보낸다. 그래서 진행 중 → 진행 중 쓰기는 바뀐 칸만 update()로 보낸다(writeFreshLiveValueV272 → publicLiveDeltaV448). 기준값은 운영 화면이 그 경로에 열어 둔 구독(mirrorLivePathV448)이고, 첫 쓰기·종료·다른 쓰기 진행 중·오래된 값·큰 변경·규칙 거절이면 예전 전체 트랜잭션을 쓴다. publicLive/{id} 전체에 set()/transaction()을 새로 추가하지 않는다. 보는 화면은 status=running 쿼리만 쓴다(끝난 대회 전체를 읽으면 약 430KB). 로비의 끝난 경기장 칸은 publicHistory로 그린다. 회원 사이트는 폴링 대신 구독.
- 2026-12-15 v426: 회원 사이트 로그인은 본명 + PIN(숫자만 쓰면 예전처럼 회원번호). 공개 색인 memberNameLogin/{sha256("mtm-name-login:"+공백 뺀 소문자 NFC 본명)}/{no} = { email } (보호자 계정만, email은 memberLogin/{no}와 같아야 함, 목록 읽기 불가). 동명이인은 번호순으로 PIN을 차례로 시도. 가입·회원추가·관리자 본명 수정(editMemberRealNameV426)·삭제·합치기가 색인을 고치고, 예전 회원은 로그인 때(ensureNameLogin)와 관리자 회원 목록이 열릴 때(syncMemberNameLoginsV426) 채워진다. 규칙 변경 있음: 앱보다 규칙을 먼저 게시.
- 2026-12-11 v367: 3레인 9강 4·5·10·11명은 조당 1명 진출로 3명 결승이 안 되므로 pickCrowGroupCountV365의 마지막 대안으로 부전승 조를 쓴다(4·5명 → 3개 조, 10·11명 → 2명 조로 5명까지 줄인 뒤 2·2·1). crow에서는 1명 조 합치기를 하지 않는다.
- 2026-12-11 v366: 9강 실제 추첨(buildCandidateGroups)이 팀·재대결 점수 때문에 조 하나를 비워(6명 → 3+3+0) 계획한 조 수보다 적게 뽑아 2·3라운드 결승이 2명이 되던 문제를 balanceCrowGroupsV366(crow만, 조 인원 차 1 이하로 맞춤)로 막았다. qa:match가 13·14·15·18명 3라운드 실제 추첨까지 검사한다.
- 2026-12-11 v365: 토너먼트(9강, crow)는 라운드 결승에 3명이 남아야 1~3위를 뽑는다. calculateGroupCountV280이 crow이고 강제 조 수가 없으면 pickCrowGroupCountV365로 기본 조 수에 가장 가까우면서 3명 결승까지 이어지는 조 수를 고른다(3레인 100명: 34→12→6→3→결승 3명). 4·5·10·11명은 조당 1명 진출로는 3명 결승이 안 돼 기본값 그대로다. qa:match가 6~150명 연쇄를 검사한다.
- 2026-12-11 v368: 가입 회원 카드(관리자) "+ 회원 추가" 창(openAddMemberV368). createMemberAccountV368가 임시 Firebase 앱(persistence NONE)으로 가입 사이트와 같은 방식(합성 이메일, mtm-{PIN}-pin, memberSeq, members/memberPrivate/memberLogin/memberAccounts)으로 새 회원 본인 계정을 만들고 앱을 지운다. 관리자 로그인 유지, 규칙 변경 없음. 비번 비우면 0000.
- 2026-12-11 v369: 준비 중 "오늘 참석 회원" 칸 아래 "검차 n/m" 줄. 회원마다 버튼(toggleInspectionV369)을 누르면 checkins/{venue}/{day}/{no}/inspected=true(다시 누르면 지움). 운영자 경기장 쓰기 권한 그대로라 규칙 변경 없음. 대회 시작을 막지는 않음. 스타일은 ensureInspectionStyleV369 주입.
- 2026-12-13 v405: 회원이 짤 보내기. 회원 사이트 내 가족의 "🎬 방송 짤"(join view zzal) → 사진·GIF 3장까지(사진 1080 JPEG, GIF 3MB)를 memberAccounts/{uid}/entranceV405/{no}={images,status:pending,at}에 쓰고 members/{no}/entranceAtV405=at 표시(기존 규칙: 본인 계정·본인 member 노드 쓰기, 규칙 변경 없음). loadFamily는 memberAccounts의 primaryNo·nos만 읽는다. 관리자 선수 등장 짤 페이지 맨 위 '회원이 보낸 짤' 목록(memberCache의 entranceAtV405)에서 승인하면 entranceMediaV401로 옮겨 그 회원 짤을 교체하고 요청은 {status:approved}만 남김, 거절은 {status:rejected,note}. 둘 다 entranceAtV405를 지움. join.js v24, join.css v13.
- 2026-12-13 v402: 등장 짤 옆 입상 경력. 오버레이가 publicHistory(최근 2000)와 seasonSettings lite를 한 번 읽어(30분마다 갱신) seasonPlayerKeyV306으로 회원을 찾고 대회마다 최고 등수(최종우승/준우승/3위)만 모아 우승·준우승·3위 개수와 최근 4개를 .ent-career-v402 패널로 띄운다(loadEntranceCareerV402, entranceCareerHtmlV402). 기록 없으면 패널 없음. &career=0 또는 방송 화면 '짤과 입상 경력: 숨기기'로 끔.
- 2026-12-13 v401: 선수별 등장 짤 페이지(#view=entrance, &no=번호; 회원관리 관리자 "🎬 짤" 버튼, 방송 화면에서 진입). 휴대폰에서 사진·GIF 업로드: Storage 버킷이 없어 seasonSettings/entranceMediaV401/{key}={data URL,type,no,at}에 저장하고 entranceV399/{no}.images에 "db:{key}"(사진은 긴 변 1080 JPEG, GIF 5MB까지, 최대 6장). 큰 데이터가 딸려 오지 않게 seasonSettings 전체 get()을 모두 readSeasonSettingsLiteV401(points/seasons/links/merges/updatedAt; 쓰기 전 확인은 strict로 오류 시 중단)로 바꾸고 join.js(v22)도 같은 방식, writeSeasonSettingsV306은 set() 대신 update(). 짤에서 뺀 파일은 entranceMediaV401에서도 지운다.
- 2026-12-13 v400: 선수 등장 짤. 회원 번호별 등장 이미지(GIF·JPG·https 주소, mp4/webm은 video)를 seasonSettings/entranceV399/{번호}={images,seconds}에 저장(공개 읽기·관리자 쓰기, 규칙 변경 없음). 기본값 ENTRANCE_DEFAULTS_V399(#1066: media/entrance/1066.gif→1066.jpg, 10초)은 DB의 {off:true}로 끔. 오버레이는 현재 조 키(overlayResultKeyV307)가 바뀌고 결과 전일 때 그 조의 slot.memberNo로 #entranceV399 레이어(body 직속, app 밖)를 띄우고, 처음 연 순간의 조는 건너뛰며 승자 이름(winnerUntil)이 끝난 뒤 시작. &intro=0으로 끔. 방송 화면(v392)에 '등장 짤' 장면(&demo=intro&introNo=)과 관리자 편집 칸. writeSeasonSettingsV306의 set()이 entranceV399를 보존하도록 함.
- 2026-12-13 v395: 회원 사이트 가입·로그인·내 가족 화면 아래 "친구에게 알려 주기" 카드(shareCard): 링크 공유(navigator.share, 없으면 클립보드), 가입 QR 오버레이(showShareQr, shareUrl=origin+pathname), 카톡 등 인앱이면 "크롬으로 열어서 앱 설치" 링크(카톡 kakaotalk://web/openExternal, 안드로이드 intent://…package=com.android.chrome). 카톡 안에서 처음 열면 세션당 한 번 자동으로 외부 브라우저로 넘김(sessionStorage mtmJoinExternalV394).
- 2026-12-13 v397: 회원 사이트 내 성적 시즌 카드에 종목별 줄(memberStats.classRanks: 그 회원이 이번 시즌 나간 클래스마다 seasonTotals를 그 클래스 기록만으로 다시 계산해 점수·순위). 줄을 누르면 전체 순위가 그 종목으로 열림(data-seasonclass). 대회 기록 줄에 클래스 표시.
- 2026-12-13 v398: 종목(raceClass) 고치기. 빠른 준비 ① 대회명 칸에 종목 버튼(renderRaceClassPickV398, CLASS_OPTIONS). 대회명에 비맥스/어드/bmax→어드&비맥스, 스톡/stock→스톡, 오픈/open→오픈을 자동 선택(autoRaceClassFromNameV398, setTournamentField name 훅; 종목을 직접 누르면 그 페이지에선 더 안 바꿈). 대시보드 대회 결과 펼친 줄(관리자)에 종목 버튼 → setRecordClassV398가 publicHistory와 privateResultLogs의 raceClass만 update.
- 2026-12-13 v399: 회원 사이트 "+ 자녀 추가" → "+ 가족 추가"(관계 입력, 비우면 자녀; members/{no}/relation 저장, 규칙 변경 없음). 가족 줄은 "보호자" 대신 관계 표시, 보호자 아닌 사람에게 "관계 바꾸기" 버튼(changeRelation). 가족 추가 칸은 내 가족 화면 맨 밑. 관리자 가입 회원 표는 "#1001의 배우자"처럼 관계로 표시. join.js v21, join.css v12.
- 2026-12-13 v403: 회원 사이트 내 성적(memberStats)이 rowKey로 비교해서, 회원 연결된 경기장 등록 선수(seasonSettings/links)와 합친 번호(merges)의 기록도 대회 기록·우승·종목 순위에 같이 나옴. 예: 261211 스톡상패전 준우승은 등록 선수 #19 야멍으로 저장돼 있어 #1003에 연결해야 보임.
- 2026-12-13 v404: 회원 "합치기"(mergeMemberV387) 입력에 닉네임도 됨(mergeTargetsV404: 회원 닉네임, 이 경기장 등록 선수 닉네임/이름, 1000 미만 번호는 등록 선수 번호). 등록 선수를 고르면 합치는 대신 saveRosterLinkV384로 그 회원에 연결(seasonSettings/links). 여러 명이면 목록을 보여 주고 번호로 다시 넣게 함.
- 2026-12-13 v406: 관리자 대시보드 대회 결과 펼친 줄에 "입상자 연결"(renderPodiumLinksV405). 회원이 아닌 우승/준우승/3위 중 선수번호 있는 사람은 "🔗 회원 연결" 버튼 → linkPodiumV405가 회원번호나 닉네임을 받아 seasonSettings/links/{venueId}__{no} 저장(비우면 끊기), 로컬 등록 선수 memberNo도 갱신. 번호 없는 입상자는 "번호 없음" 표시.
- 2026-12-13 v407: 승자 움짤. 조가 끝나 승자 이름(overlayWinnerSplashV377)이 나올 때 승자(overlayWinnerRowsV407, 최대 3명)의 memberNo에 등장 짤(entranceListV399)이 있으면 #winZzalV407 레이어에 GIF(없으면 첫 이미지)를 이름 위에 띄우고, 승자 화면을 max(winner,6)초(결과 시간 이내)로 늘린다. body.win-zzal-on-v407이 승자 카드를 아래로 내린다. &winzzal=0으로 끔, 방송 화면 설정 "승자 움짤" 켜기/끄기(OBS opts winzzal). 스튜디오 승자 장면은 &winNo=&winName= 로 짤 있는 회원을 예시 승자로 쓴다. 등장 짤 목록은 intro 또는 winzzal이 켜져 있으면 읽는다.
- 2026-12-10 v340: 가입 사이트 "내 가족"의 사람마다 "오늘 닉네임" 버튼(그 폰의 localStorage mtmTodayNick_{no}_{KST 날짜}, 오늘만)이 있고, 내 QR과 경기장 참석 칸이 그 값을 자동으로 쓴다. app.js는 바뀌지 않았다.
- 2026-12-10 v341: 홈 화면/브라우저 아이콘을 사용자가 준 "미니카 아테네 경기장" 로고로 교체(관리자 사이트는 아래에 "관리자" 띠를 붙인 admin-* 아이콘). icons/ (favicon-32, icon-192, icon-512, icon-maskable-512, apple-touch-icon 180), 루트 manifest.webmanifest와 join/manifest.webmanifest(display browser). 기존 바로가기는 지우고 다시 추가해야 새 아이콘이 보인다.
- 2026-12-10 v342: 두 manifest를 display standalone(+id)로 바꿔 크롬 "앱 설치"가 뜨게 함. install.js가 beforeinstallprompt 때 오른쪽 아래 "앱 설치" 버튼을 띄움. 서비스 워커·APK 없음(크롬은 더 이상 설치에 서비스 워커를 요구하지 않음).
- 2026-12-10 v343: 가입 완료 화면에 "앱으로 설치하기" 카드(설치 가능하면 버튼, 카카오톡 등 인앱이면 크롬으로 열기 링크, 아이폰은 공유→홈 화면 안내). install.js가 window.mtmInstallV342와 mtm-install-change 이벤트를 제공. 무설치 자동 설치는 브라우저가 막아 불가.
- 2026-12-10 v344: 운영자 빠른 준비 순서를 ① 대회명 → ② 방식 → ③ 참가자로 바꿈(app 344).
- 2026-12-10 v345: 대시보드 맨 위 "대회 결과"에 버튼 두 개 🏆상패전/일반(dashboardResultsKindV345, 기본 상패전). 한 줄에 날짜·대회명·🥇우승자, 줄을 누르면 준우승·3위가 펼쳐짐, 10개+더 보기. 아래 통계는 전체 기록 그대로. 상패전은 대회 만들 때 "🏆 상패전" 체크(state.tournament.trophy → 기록 trophy:true, 공개 기록에도), 옛 기록은 trophy 값이 없고 대회명에 "상패"가 있으면 상패전. 관리자는 펼친 줄에서 상패전↔일반 바꾸기(trophy 자식만 set)와 일반 기록 삭제(확인 후, deleteAdminTournamentRecord 재사용)를 할 수 있고 상패전 줄은 삭제 버튼이 없다. 규칙(레인·회피·조 편성·결승 진출자 제외, renderRuleControlsV345)은 준비 중에 빠른 준비 맨 아래 "④ 규칙"에 있고(대회명→방식→참가자→규칙→시작), 설정 화면의 "규칙" 칸은 준비 중엔 안내 한 줄, 시작 뒤엔 컨트롤이다. qa-operator의 조 편성 입력 검사는 준비 중이면 match 섹션에서 찾는다. 스타일은 ensureDashboardResultsStyleV345 주입(CSS 자산 그대로). 규칙 변경 없음.
- 2026-12-10 v346: 시즌 랭킹에 전체/🏆상패전/일반 버튼(seasonViewV306.kind, isTrophyRecordV345로 거름)으로 누적 포인트를 따로 본다. 순위표는 표 대신 한 줄 목록(순위·이름·#번호·점수, 아래 작게 우승·대회 수, 1~3위 메달). 합산 기준(회원번호, 대회당 최고 결과 하나)은 그대로.
- 2026-12-10 v350: 왕중왕전. 대회 종류를 일반/🏆상패전/👑왕중왕전 세 버튼으로 고른다(setTournamentKindV350 → state.tournament.trophy, grand). 왕중왕전은 상패전의 한 종류(기록 trophy:true + grand:true, 옛 기록은 대회명에 "왕중왕"이면). 대회 결과 버튼은 🏆상패전(왕중왕전 포함, 👑 표시)/👑왕중왕전/일반, 시즌 랭킹은 전체/🏆상패전/👑왕중왕전/일반. 관리자는 펼친 줄에서 종류 바꾸기(setRecordKindV350이 trophy·grand를 update). 버튼 줄은 좁으면 두 줄로 넘어간다.
- 2026-12-10 v351: 가입 회원 표(관리자)에 "팀 수정" 버튼(editMemberTeamV345): prompt로 members/{no}/team을 set, 비우면 null로 지움. 규칙 변경 없음(관리자는 이미 members/$no 쓰기 가능).
- 2026-12-10 v339: "내 QR"에서 오늘 닉네임을 넣으면 QR이 join/#m={no}&n={닉네임}이 된다. 운영자가 찍으면 그 닉네임으로 참석하고, 이미 참석했으면 참석 닉네임과 준비 중 참가자 줄의 이름을 바꾼다. 인쇄 카드(n 없음)는 원래 닉네임이다.
- 2026-12-10 v338: 가입 사이트 "내 가족"의 사람마다 "내 QR"(회원증, 인쇄 가능, 내용은 join/#m={회원번호})이 있다. 운영 화면 참석 패널의 "QR 찍어 참석"이 카메라로 그 QR을 읽어(BarcodeDetector, 없으면 jsqr@1.4.0) checkins/{venueId}/{날짜}/{no}에 by:"operator"로 쓴다. 경기장 QR로 선수가 스스로 참석하는 방식도 그대로 있다. 규칙 변경 없음.
- 2026-12-10 v336: 참석 화면에서 사람마다 "오늘 닉네임"을 쓸 수 있다(checkins/.../{no}.nickname, 비우면 원래 닉네임). 운영 화면의 자동 추가, 참석 칩, "#1024"만 쓴 줄은 오늘 닉네임을 쓰고, 시즌 랭킹은 회원번호로 합쳐진다.
- 2026-12-10 v335: 참석한 회원은 준비 중인 대회의 참가자 목록에 자동으로 들어간다(autoAddCheckedInMembersV335, 경기장·날짜별로 한 번만 localStorage mini4wdAutoCheckinV335_*, 운영자가 뺀 회원은 다시 안 넣고 참석 패널의 + 칩으로 다시 넣는다). ② 참가자의 이름 입력은 아래쪽 "손님 추가"로 줄였다. 선수 명단 화면은 그대로다.
- 2026-12-10 v334: 가입 비밀번호는 0000 같은 쉬운 4자리도 허용한다. 가입·자녀 추가에 팀명(선택, members/{no}.team, 20자)을 받고 가족 화면에서 바꿀 수 있다. "#1024"로 넣으면 회원 팀명이 붙어 같은 팀 분리에 쓰인다. 가족(보호자와 자녀, parentNo 기준)은 팀 설정과 상관없이 같은 조에 안 붙게 familyScoreV334가 조 점수에 벌점을 주고, 가족이 있으면 편성 시도를 300번 이상 한다. 규칙 변경 없음(members .validate는 추가 필드를 막지 않는다).
- 2026-12-09 v333: 선수 회원가입 사이트 join/ (별도 주소, 이름 붙은 Firebase 앱 "members"라 운영 사이트 로그인과 안 섞임). 본명·닉네임·숫자 4자리로 가입하면 공통 회원번호(1001부터, memberSeq는 +1씩만)가 나온다. 로그인은 회원번호+PIN, 내부 이메일은 무작위 p…@members.mtm-join.invalid, 비밀번호는 `mtm-{PIN}-pin`. 자녀는 같은 계정에서 추가하고 번호는 따로(members/{no}.parentNo, 부모 children). 본명은 memberPrivate(관리자와 본인만). 참석은 경기장 QR(join/#v=venueId&k=key&n=이름, 키는 venueCheckin/{venueId}, 운영 화면 "참석 QR")로만 checkins/{venueId}/{KST 날짜}/{no}에 쓴다. 운영 화면은 members와 오늘 checkins를 구독(ensureMemberSyncV331)하고, "#1024"는 회원으로 연결(id m1024)되며 오늘 참석 안 한 회원이 있으면 대회 시작과 진행 중 추가를 막는다. 회원은 venue players에 복사하지 않는다. 시즌 랭킹은 회원번호로 경기장 상관없이 합산(공개 행 회원:true). 비번 분실은 관리자 "비번 초기화"가 8자리 코드(memberResets, 하루)를 만들고 가입 사이트에서 새 계정으로 번호와 자녀를 옮긴다. 규칙 변경 있음(rulesChanged).
- 2026-12-09 v330: 관리자 선수 등록은 등록 폼의 경기장 선택(#dbAdminVenue, id||이름)으로 넣을 경기장을 고르고 그 경기장의 다음 번호를 받는다. 마지막으로 고른 경기장을 기억한다. 관리자 삭제는 v329 삭제 버튼 그대로(venues/{id}/players/{id} 개별 삭제).
- 2026-12-09 v329: 선수 번호. 명부 선수마다 경기장별 번호(player.no, #1부터)를 준다. assignPlayerNumbersV329가 saveRoster와 클라우드 명부 로드에서 번호 없는 선수와 같은 경기장 안 중복 번호를 등록순(createdAt)으로 채운다. 지운 번호는 다시 쓰지 않으며 최고 번호는 venues/{venueId}/playerSeq(transaction, 규칙 변경 없음)와 localStorage mini4wdPlayerSeq_{venueId}에 둔다. 다른 경기장으로 옮긴 선수는 새 번호를 받는다. 참가자 입력은 "#12", "#12 오늘닉네임", 숫자만 있는 줄로 명부 선수에 연결한다(카톡 목록 "1. 이름", "12 이름"은 예전처럼 번호를 지운다). 결과 행에 선수번호를 넣고 공개 기록에도 숫자만 넣는다. 시즌 랭킹은 선수번호가 있으면 venueId+번호로 합산하고 최근 닉네임과 예전 닉네임을 같이 보여 준다. 번호 없는 옛 기록은 닉네임+팀 합산 그대로다. 명부 삭제는 각 줄의 삭제 버튼과 "선택 N명 삭제"로 하며 지난 기록은 남는다. 선수 본인/부모 계정 가입은 다음 단계 후보다.
- 2026-12-09 v328: 미니카 레이싱 테마. 예전 핑크 accent(색상 hue 약 310~345°)를 파랑(#1853be 계열)으로 일괄 바꿨고 빨강 계열은 danger 전용으로 남겼다. app.css 끝의 "v328: mini 4WD racing theme" 레이어가 제목 칸(빨강·파랑 띠, 흰 줄, 체커기 줄, 흰 별 장식)과 첫 화면 메뉴를 꾸민다. 타미야 로고(빨강·파랑 네모 안 흰 별 두 개 나란히)나 상표는 쓰지 않는다. 운영 헤더는 qa-operator의 높이 82px 이하, 테두리 1px 이상, radius 8 계약을 지켜야 한다.
- 2026-12-04 v308: 휴식 규칙. 직전 단계(또는 다음 라운드 시작 시 이전 라운드 마지막 단계)의 마지막 조 선수는 새 단계 1조에 넣지 않는다. 진출 순서 정렬 뒤, 해당 선수가 없는 첫 조를 맨 앞으로 옮기는 것만 하며 조 구성·레인은 바꾸지 않는다. 모든 조에 걸리면 그대로 둔다. qa-match 기대 순서도 이 규칙을 반영한다.
- 2026-12-05 v310: 경기장 이름 고정. 가입 신청·권한 부여·관리자 해제·중지 해제는 chooseVenueV310으로 기존 경기장 번호를 고르거나, 공백/대소문자/기호를 뺀 이름(compactVenueKeyV310)이 같으면 기존 venueId를 그대로 쓴다. 새 이름은 확인을 받는다. 관리자 대회 폼은 datalist + snapTournamentVenueV310. 오버레이 venue 필터도 compact 비교. 결승 2위·3위는 finalRace 그룹의 placeIds{"2","3"}에 저장하고 결과 행은 "준우승"/"3위". 시즌 포인트 기본값 10/7/5/3/1 (champion/runnerUp/third/finalist/participant), 예전 10/5/1 저장값은 새 기본값으로 읽는다. 규칙 변경 없음.
- 2026-12-05 v311: 재추첨(redrawCurrentStageV311)은 현재 단계 조 편성만 다시 뽑고 이전 단계·다른 라운드 기록은 유지한다(예전엔 라운드 전체 재시작). 확정 라운드·트리타기는 거부. 포인트전 결정전 컷 동점으로 레인 수를 넘으면(예: 3레인 11·11·8·8) 동점자만 "동점자 결정전"(type pointCutoffTie)을 먼저 치르고, 승자가 확정 선수와 결정전에 합류한다. 전원 동점이면 예전 방식. qa-match에 두 경우와 2·3위 기록/시즌 10·7·5 검증 추가.
- 2026-12-06 v312: 랩 센서. hardware/lap-sensor (ESP32 펌웨어 + 부품/배선 README, 실기 미검증). 장치는 센서 전용 경기장 계정으로 로그인해 timingEvents/{venueId}/{deviceId}/events 에 {lane, ms, seq, at} 를 POST, status 에 heartbeat. 규칙에 timingEvents 노드 추가(관리자 또는 해당 경기장 운영 계정 읽기/쓰기) → 규칙 재게시 필요. 사이트: 기타 → 랩 센서 설정(state.settings.timing: enabled, laps, coSeconds, laneChange, laneOrder "1>2>3", deviceId). 조 카드 "센서 기록 시작" → computeHeatTimingV312 가 레인 순서로 통과를 차에 배정(같은 레인 후보가 여럿이면 평균 랩타임에 가까운 차), coSeconds 동안 통과 없으면 이탈. "결과 적용"은 일반=1위 진출, 포인트=순위별 점수(이탈 최저점), 결승=우승·2·3위, 동점자 결정전=spots명, 크라우/GGP 라운드 결승=3명 순서. group.timing 에 요약 저장, 결과 행/공개 기록에 기록 필드. "가짜 신호로 시험"은 같은 경로로 sim 이벤트를 씀. qa-match 에 계산·적용·시뮬레이터 검증 추가.
- 2026-12-06 v313: 메뉴 개선. 로그인(첫) 화면은 방문자 우선: 오늘의 경기 + LIVE 배너(publicLive 최신 running), 라이브/시즌 랭킹/대회 기록 큰 카드, 운영자 로그인은 아래. 뒤로가기·홈 제거. 운영 화면 모바일 상단 탭은 data-ic 아이콘(::before)으로 라벨 텍스트 유지, PC 네비도 아이콘. 개요에 진행 단계 줄(renderOperatorStepsV313). 스타일은 ensureMenuStyleV313가 #app 접두로 주입(app.css 버전 그대로). qa-operator compact 규칙은 op-tab-v313 높이 64까지 허용.
- 2026-12-06 v314: 개요에 "지금 할 일" 큰 버튼(renderOperatorNextTaskV314, getOperatorPrimaryActionV224 와 같은 동작 + 이유). 준비 중에는 3단계 빠른 입력(대회명, 참가자 붙여넣기 textarea → applyQuickPlayersV314 가 중복 이름 제거 후 state.inputText 설정, 선수 명단에서 고르기). qa-operator: op-next-v314 는 compact 높이 규칙(96px)과 legacy primary 탐색에서 제외.
- 2026-12-14 v417: 앨 규칙. 동점자 대결 조는 선수마다 완주/이탈을 순서대로 누른다(setTieMarkV417 → group.tieFinishIds/tieOutIds, advanceIds는 예전처럼 낮은 순위부터 = 이탈 순 + 완주 역순). 위칸 인원(tieHeatUpCountV417): 모두 완주 1명, 1~2명 완주 완주자 전원, 모두 이탈 마지막 이탈자 1명. 아래칸은 pointTreeRanking 항목의 lineTotal을 바로 아래 출발선 값(없으면 점수-0.5)으로 받아 그 출발선에 합류하고, planPointTreeHeatsV320은 total 대신 lineTotal로 묶는다(3명 채우기는 유지, 묶음이 맞지 않으면 순위대로 나눔). 공개 DTO도 lineTotal을 유지한다.
- 2026-12-14 v416: 트리타기 동점자 순위 결정전에서 한 점수의 동점자가 레인 수(최대 3)를 넘으면 splitTieHeatsV416이 고르게 나눈다(4→2·2, 5→3·2). 조가 여럿이면 resolvePointTreeTieBreak가 {ranking, winners}를 돌려주고, 각 조 1위끼리 "동점자 승자전"(같은 pointTieBreak 타입)을 한 번 더 만든다. 진 선수는 모든 조 1위 아래(조 2위가 3위보다 위). 새 저장 필드 없음.
- 2026-12-10 v352: 재경기. 모든 경기 방식(GGP 포함)의 진행 중 현재 단계 각 조와 최종 결승·준결 조(roundIndex -1) 아래 "재경기" 버튼(renderGroupRerunV352, 확정 라운드 제외). GGP는 ggpResultConfirmed도 풀린다. rerunGroupV352는 같은 선수·레인을 유지한 채 그 조의 advanceIds·points·timing·placeIds·confirmationOrder와 stage.resultEntryIds의 해당 선수만 지우고 group.rerunCount를 올리며 진행 기록에 "재경기"를 남긴다. 버튼 스타일은 인라인(app.css 버전 그대로).
- 2026-12-10 v353: 기록(대시보드)·시즌 랭킹 맨 위 메뉴는 accountBadge(context)가 그리는 한 줄(뒤로 · 홈 · 🏅 시즌 랭킹/📋 대회 기록 · ⚙ 관리자, 남색 띠+체크무늬)이다. "전체 경기장"·"새로고침" 버튼은 없앴고 계정·로그아웃은 맨 아래 renderDashboardAccountFootV353. 조건 칸은 기간 버튼(전체/이번달/30일) → 경기장·클래스 → 시작·종료일 → 검색 순서이고 중복 db-stat-grid는 없다. 기록이 0건이면 renderDashboardEmptyV353 안내만 보인다. 스타일은 ensureDashboardMenuStyleV353(JS 주입), 옛 dashboard-*-v207/v212 행 CSS는 지웠다. 0건이 나온 건 버그가 아니라 publicHistory가 실제로 비어 있었기 때문이다.
- 2026-12-11 v359: 가입 회원 표(관리자)에 "닉네임 수정" 버튼(editMemberNickV359): prompt로 members/{no}/nickname set(1~20자, 빈 값 거절). 그날 이미 참석한 기록(checkins)의 닉네임은 그대로. 규칙 변경 없음.
- 2026-12-10 v347: 휴식 규칙(v308)을 라운드 전환에도 적용. activateNextRoundAfterFinalist가 다음 라운드를 다시 뽑거나(결승 진출자 제외) 미리 뽑아 둔 첫 단계를 보여 줄 때, 결과가 없으면 직전 라운드 마지막 조 선수가 없는 조를 1조로 올리고 조 이름을 다시 매긴다. 예전엔 startQualifierRound에서만 적용돼 실제 '다음 라운드' 흐름에서 빠져 있었다.
- 2026-12-10 v337: 포인트전 5회(트리타기)는 라운드 하나("포인트전 5회 트리타기")만 만든다. 트리타기 최종전 승자를 확정하면 패자부활처럼 바로 우승자(최종우승)이고 2·3라운드와 최종 결승이 없다. isSingleRoundChampionModeV337(revival 또는 points5Tree)이 우승 확정 라벨, 대회 종료 버튼, 결과 준비, 방송 결승 표시를 함께 정한다.
- 2026-12-09 v321: 사용자 결정으로 트리타기 조는 무조건 3명(첫 조 3명, 이후 승자+2명). 인원이 짝이 안 맞아 2명 조가 하나 생기면, planPointTreeHeatsV320이 그 자리를 동점 그룹이 가장 적게 갈리는 곳(같으면 가장 아래)으로 고른다. 출발선 단위 편성(v320)보다 3명 채우기가 우선이며, 갈린 동점 그룹만 동점자 순위 결정전을 한다.
- 2026-12-09 v320: 포인트전 5회 트리타기는 한 조 3명(레인 2개면 예전 2명). planPointTreeHeatsV320이 점수 그룹(출발선) 기준으로 조를 나눈다: 첫 조는 최하위 점수(최대 3명, 1명이면 바로 위 점수에 붙임), 이후 조는 직전 승자 + 다음 출발선 최대 2명. 한 출발선이 한 조에 다 못 들어가면 위에서 2명씩 남기고 나머지만 아래 조로 내리며, 이때만 그 동점자들이 동점자 순위 결정전을 한다(getPointTreeSplitTieGroupsV320). 조 계획은 pointTreeRanking의 total로 매번 다시 계산하므로 새 저장 필드가 없다.
- 2026-12-04 v306–v307: `#view=season` 공개 시즌 랭킹(publicHistory 기반, 대회당 최고 결과 1개: 우승/결승 진출/참가 점수, seasonSettings는 관리자 쓰기·공개 읽기 규칙). 방송 오버레이는 조가 끝나면 결과 카드(진출자 또는 포인트전 점수)를 result=초(기본 10, 0이면 끔) 동안 보여 준 뒤 다음 조로 넘어간다. 오버레이를 연 시점에 이미 끝난 조는 다시 띄우지 않는다.
- 2026-12-04 v301: `#view=overlay` 방송 오버레이를 추가했다. 공개 LIVE만 읽는 투명 하단 자막으로 현재 조의 레인·선수·팀을 표시하며, `venue=`는 해당 경기장의 최신 running LIVE를 계속 따라가고 `t=`는 특정 대회를 고정한다. 옵션은 pos=top|bottom, scale, title=0, team=0, debug=1. normalizeKey("")는 "default"를 반환하므로 빈 값은 정규화하지 않는다.
- 2026-12-04 v300: 조 편성에 재대결 회피(없음·낮음·보통·높음, 기본 보통)를 추가했다. 같은 대회의 모든 라운드·단계·결승에서 이미 같은 조였던 선수 쌍에 벌점을 주며, 만난 횟수의 제곱으로 가중한다. 같은 팀 회피와 점수를 합산한다. 미진행 라운드 재편성 시 기존 단계를 먼저 비운다.
- 2026-11-19 v299: 운영자가 최근 3개월의 공개 결과를 직접 조회한다. 날짜가 겹치는 로컬·서버 기록과 현재 대회를 중복 집계하지 않는다. 상대 전적은 완료된 조에서 두 선수의 점수·순위·진출 결과로 승패가 구분될 때만 반영한다. 대시보드의 승수 기준은 독립적이다.
- LIVE 송출은 해당 스냅샷으로 전적과 레인 승률을 계산하며, 시청 화면은 상대의 공개 ID로 집계값을 연결한다. 이전 형식은 이름이 유일할 때 읽는다. 크로우 최종 결승도 완료된 9강 준결을 결과 이력에 보존한다.

- 2026-11-19 v298: TV 일반 경기와 최종 준결은 네 조 단위로 표시한다. 단일 최종 결승은 전용 레인 표를 사용하며, 패자부활 결승도 라운드에서 확정한 우승자를 표시한다. 공개 결과 문구는 모바일과 TV가 공유하고 GGP 확정 여부를 따른다. 점수를 모두 입력한 조는 즉시 완료로 전환된다.
- 선수 명단과 대시보드의 필터 갱신은 검색 입력 노드와 등록 폼을 보존한다. 늦게 도착한 명단 응답은 요청한 계정과 저장 경로를 확인한 뒤 반영한다.

- 2026-11-19 v297: 현재 프로토콜의 전체 LIVE 스냅샷 복구에서 RTDB가 생략한 빈 진출 목록·점수·라운드 단계 및 결승을 과거 값으로 채우지 않는다. 조와 단계는 ID로 매칭하고 결승 인스턴스가 달라지면 현재 결승 형태를 사용한다. 크로우 9강 준결에서 단일 결승으로 넘어가는 복구와, 전원 미진출인 GGP 최종 준결승에서 빈 5개 조의 자동 확정도 검증한다.

- 2026-11-19 v296: 추첨 후 조 진행 순서는 대회 공통 규칙이다. 일반·크로우·부활전은 진출 선택 순서를 기록하며 선택 해제 후 재선택은 새 순번이다. 부활전 합류 시 본선 직행자 순서 뒤에 부활 진출 순서를 붙인다. 포인트전은 직전 경기에서 점수를 처음 입력한 순서로 다음 조의 차례를 정한다. 점수 정정, 컷오프, 동점 경기 구성과 트리 순위는 보존한다. 크로우 9강은 실제 라운드 확정 순서와 그 라운드 순위를 기준으로 고정 대진의 경기 차례만 정한다. 순번이 없는 기존 결과는 저장된 조·선택 순서로 처리한다. 공개 LIVE의 선수 순서는 공개 별칭만 사용하고 복구 시 비공개 ID로 되돌린다.

- 2026-11-19 v295: GGP 다음 경기의 조 순서는 상대와 레인 추첨이 끝난 뒤 정한다. 라운드 준결승은 예선 조의 결과 확정 순서와 조 내 순위, 최종 준결승은 진출 라운드와 라운드 결승 순위를 사용해 각 조의 가장 이른 진출자를 비교한다. 최종 준결승의 월간 시드는 지정 조 번호·레인을 유지한 채 조 진행 차례만 바뀐다. 확정 순서가 저장되지 않은 기존 예선 결과는 기존 조 순서를 쓰고, 진출자가 없는 조는 마지막에 추첨 순서를 유지한다.

- 2026-10-10 v294: Firebase RTDB가 빈 배열을 생략해 GGP 미진행 라운드의 `stages`가 사라진 상태로 복구되면 `getRoundStatus`에서 화면 전체가 오류로 바뀌었다. 공통 `normalizeImportedState`에서 라운드 계획·경기·진출자 및 조의 슬롯·선택 목록을 복원한다. 서버 원본은 변경하지 않고 기존 경기 결과와 결과 확정 여부를 보존한다. 저장소 밖 운영 백업의 구조로 동일 오류를 재현했으며 QA는 RTDB의 빈 배열/객체/null 생략을 모사해 원격 복구, 로컬 새로고침 복구, 결승 5명과 예선 보존, 공개 LIVE 렌더, 상위 3명 확정 후 다음 라운드 제외를 검증한다. 운영 데이터 직접 복구 뒤에는 저장값 비교뿐 아니라 실제 앱 복구·렌더도 확인해야 한다.

- 2026-10-10 v293: 사용자 정정에 따라 GGP 예선은 인원별 자동 편성을 유지하고 각 라운드 준결승만 정확히 5개 조로 고정했다. 일반 수동 조 수 설정과 별도의 고정 조 인자를 사용해 단독 조를 합치거나 빈 조를 제거하지 않는다. 빈 조는 결과 확정 상태로 생성하며 조별 최대 1명이 라운드 결승에 진출한다. 25명을 초과하는 준결승 생성은 기존 예선 결과를 보존한 채 안내하고 중단한다. 이미 생성된 대진은 자동 재편성하지 않으며, 변경하려면 생성 전으로 되돌린 뒤 다시 생성한다.

- 2026-10-10 v292: TV LIVE는 한 번에 4개 조를 송출한다. 기존 4열 CSS와 3개 조 렌더링의 불일치를 제거하고, 페이지 이동·진행 포커스·남은 조의 대기 칸도 동일한 4개 기준으로 맞췄다. 화면 외곽 여백을 8~12px로 줄이고 대진표의 중복 좌우 패딩을 제거했다. qa-surface-check.cjs에서 1920·1365·390·320px의 3/5레인 표시와 조 전환을 확인한다.

- 2026-10-10 v291: 각 라운드 결승과 최종 결승의 수동 레인 버튼에 ‘레인 지정’과 선택 상태를 표시하고 모바일 최종 결승 버튼을 조밀한 격자로 정렬했다. 점유 레인은 서로 교환하며 빈 레인 이동도 저장·공개 DTO에 반영한다. 라운드 결승 레인 변경에도 되돌리기 스냅샷을 남기고 잘못된 레인 번호와 GGP 결과 확정 후 변경을 차단한다. 5개 라운드와 최종 결승의 실제 버튼, 저장, 자리 교환, 되돌리기를 PC·390px·320px에서 검증한다.

- 2026-10-09 v290: GGP 최종전 모드(5레인·5라운드)를 추가했다. 예선 조별 최대 2명 → 준결승 조별 1명 → 라운드 결승 상위 3명을 선발한다. 월간 시드 보유자와 라운드 진출자 모두 이후 예선에서 제외한다. 최초에는 최종 준결승만 5개 조 고정이었으며, v293 사용자 정정으로 라운드 준결승도 5개 조 고정이다. 월간 최대 9개 복수 시드는 대회 준비에서 조·레인을 선점하고 동일 선수라도 독립 출전권 ID로 보존한다. 각 조 결과를 명시적으로 확정하며 0명/부분 완주 결과를 허용한다. 최종 준결승 이력을 결승과 함께 저장하고 공개 DTO에는 비공개 시드 설정·원본 선수 ID를 노출하지 않는다. src/app.js, app.css, 빌드 자산과 qa-match-simulation.cjs를 변경했다. 공지 원문: https://naver.me/5fdxlbzN (사용자 수정 규칙 우선).

- 2026-08-29 v289: 실제 아테네 종료 장애를 읽기 전용으로 확인한 결과 비공개·공개 대회는 모두 `finished`, 공개 LIVE는 종료됐지만 비공개의 `finishSyncPending`과 `running` active pointer가 남고 lease만 해제된 상태였다. Firebase compat transaction이 기존 서버 레코드에도 최초 provisional `null`을 전달할 때 종료 pending 해제와 원격 복구 claim이 중단되는 것이 원인이었다. 서버에서 직전에 읽은 정확한 기존 레코드를 최초 후보로 쓰는 공통 guarded transaction을 적용해 일반 종료, 원격 재시도, 자동 종료, rollback과 충돌 수렴이 authoritative rerun에서 identity를 다시 검사하며 끝까지 완료되게 했다. 일반 종료와 pending 복구 양쪽의 null-first 회귀를 PC·390px·320px에서 고정했으며 Firebase 규칙과 운영 데이터는 변경하지 않았다.
- 2026-08-29 verified live Firebase reset: 사용자가 아테네월드의 현재 대회를 모두 강제 삭제하고 초기화하도록 명시적으로 승인했다. 삭제 전에 `C:\Users\rlaal\Desktop\mtm-firebase-backups\2026-08-29-athens-current-reset-20260829094028`에 대상별 55개 JSON, 전체 대회 안전 스냅샷, manifest와 삭제 patch를 저장하고 형식·필수 대상 존재를 검증했다. 완료 상태 대회를 잘못 가리키던 active pointer, 만료 lease, 세션과 고아 running 비공개 15건·공개 LIVE 15건·해당 action log 15개 범위를 정확한 48경로 원자 patch로 제거했다. 즉시 및 지연 검증에서 active/lease/session/running/action log가 모두 0이고, 승인된 계정 프로필과 공개 경기장 2경로는 동일하며 완료 비공개 대회 14건, 비공개 결과 16건, 공개 이력 17건과 active가 가리키던 finished 비공개/공개 기록이 보존됐다. 앱과 Firebase 규칙은 변경하지 않았다.
- 2026-08-29 v288: 운영권 흐름을 계정 권한, 세션 presence, 예약, 대회 fence 교체, 확정, active pointer 동기화, 해제 순서로 재점검했다. 모바일 Chrome/PWA가 일반 navigation으로 다시 열려도 이전 같은 계정 세션이 명시적 offline, presence 없음 또는 25초 이상 stale이면 안전하게 이어받고, 최근 online 세션은 중복 탭으로 보고 차단한다. 인증 운영자는 Firebase가 없을 때 lease 확인·획득과 active 등록을 로컬 성공으로 처리하지 않는다. 렌더 중복 heartbeat를 경로별 한 요청으로 병합하고, 확정 실패 pending을 즉시 정리하며, lease 해제·active 해제·stale active 정리·running tournament fence 교체가 provisional `null`에서도 서버에서 읽은 정확한 값으로 CAS를 계속하도록 수정했다. 아테네 계정의 승인·운영 권한과 당시 active/private/public/lease 연결은 읽기 전용으로 정상 일치함을 확인했으며 운영 데이터와 규칙에는 쓰지 않았다.
- 2026-08-29 v287: Firebase 운영권 예약은 성공하지만 확정 transaction updater가 서버 값을 받기 전 provisional `null`에서 `undefined`를 반환해 즉시 중단되고 `reserving` pending만 남던 문제를 수정했다. 서버에서 확인한 정확한 예약 값을 최초 후보로 사용하고 `applyLocally: false`로 authoritative rerun과 pending token 검증을 유지한다. 실패 안내는 실제 원인이 확인된 경우에만 다른 브라우저 점유를 언급하며 Firebase 규칙과 운영 데이터는 변경하지 않았다. 실제 두 단계 transaction과 초기 `null` 호출을 각각 규칙 emulator와 운영 QA로 고정했다.
- 2026-08-29 v286: Firebase compat SDK의 `.info/serverTimeOffset`을 `get()`으로 읽을 때 실제 환경에서 `Invalid token in path`가 발생해 빈 서버 lease도 다른 브라우저 점유로 잘못 안내되던 문제를 `once("value")` 리스너 조회로 수정했다. 운영권 실패 원인별 안내를 분리했고, 최종 결승 바로가기는 대회 진행 중 모든 예선 또는 크로우 라운드가 끝난 최종 결정 시점에만 나타나며 결승 생성 뒤에는 숨긴다. QA stub도 `.info`의 `get()`을 거부하도록 실제 SDK 계약을 반영했다.
- 2026-08-29 v285: 수동 운영권 가져오기는 로컬 대회 ID를 그대로 신뢰하지 않고 서버 active tournament를 먼저 확인한다. 서버에 활성 대회가 없는데 브라우저에 진행 상태가 남아 있으면 확인 후 자동 스냅샷을 성공시킨 다음 새 초안으로 전환해 빈 venue lease를 획득하며, 서버 대회는 생성하지 않는다. 모바일 대진표는 현재 조만 펼치고 나머지 조를 상태별 접힘 요약으로 바꿔 390px 7개 조 높이를 715px로 줄였다.
- 2026-08-29 v284: 모바일 입력 필드는 44px로 유지하고 이동·라운드·결승·도크 버튼은 40px로 분리했다. LIVE 상단 이동 4개는 320px에서도 한 줄로 배치하고 운영 도크 프레임은 58px로 줄였다. 320px·390px에서 버튼 높이, 한 줄 배치, 가로 넘침 없음과 12px 메타 가독성을 QA로 고정했다.
- 2026-08-29 v283: LIVE 로비의 20슬롯 데이터 계약은 유지하되 승인 경기장이 없는 슬롯은 접힌 축약 목록으로 옮겼다. 뒤로가기·홈·기록·새로고침 이동을 추가하고 모바일 핵심 터치 영역을 확장했다. 320px 요약 문구와 12px 카드 메타 가독성을 QA로 고정했다.
- 2026-08-28 v282: 승인된 venue 계정은 초안 운영 화면 진입 시 비어 있는 서버 lease를 자동 획득한다. 서버 상태를 운영권 보유·획득 중·없음으로 정확히 표시하고 비동기 획득 뒤 가져오기·해제 버튼을 즉시 동기화한다. 관리자 계정, 대회 종료, 명시적 해제 뒤에는 자동 재획득하지 않는다.
- 2026-08-28 verified live Firebase cleanup: `activeTournaments/아테네월드`가 없고 pending claim과 유효 lease가 없음을 확인한 뒤, 2026-08-21에 만료된 레거시 `operationLocks/leases/아테네월드`만 저장소 밖에 원본 백업하고 제거했다. 아테네월드 계정 프로필과 공개 경기장 디렉터리는 변경하지 않았고 앱·규칙 버전도 그대로다.
- 2026-08-26 instruction refresh: AGENTS.md를 영구 규칙의 기준으로 신설하고, 프로젝트 메모·작업 큐·구현 개요·UI 계약에서 버전 중복과 과거 역할 지침을 제거했다. 배포 실행 번호를 기록하기 위한 사후 커밋도 중단한다.
- 2026-08-26 v281: 인증 운영자는 Firebase 서버 lease만 쓰기 권한으로 사용한다. 복원된 레거시 operationLock은 자동 폐기되며 서버 lease 소유자를 차단하지 않는다. 중복 운영권 UI를 한 패널로 합쳤다.
- 2026-08-26 v280: 실제 그룹 수에 맞는 단계 계획, 모든 조의 진출자 선택, 포인트 점수 완결성, 동점 플레이오프 수렴, 크로우 준결승 조별 1명 진출을 보장했다. 3/5레인 174개 계획 조합을 QA한다.
- 2026-08-22 v279: RTDB write protocol 279와 규칙이 venue, generation, fence, sequence, lease, active registry, 공개·비공개 기록 연결을 강제한다. 서버 시간 기준 lease와 21개 규칙 허용·거부 계약을 검증했다.
- 2026-08-22 v278: 대회 시작, 진행 중 mutation WAL, 종료·자동 종료, 되돌리기, snapshot, 원격 복구가 정확한 대회 인스턴스와 fence를 사용한다. 공개 LIVE는 명시적 DTO로 비식별화된다.
- 2026-07 v274-v276: 새로고침 시 참가자 순서를 보존하고, 진출자가 없는 라운드를 정상 종료로 허용하며, 수동 조 편성은 실제 첫 생성 단계에만 적용한다.
- v236-v266: 운영 화면 중복 구조를 줄이고 설정·기타를 정적 영역으로 정리했으며 모바일 도크를 네 열로 통일하고 한 단계 되돌리기를 추가했다.

## Known traps

- saveLiveState의 로컬 저장은 debounce된다. UI 변경 직후 localStorage를 바로 비교하지 말고 해당 상태가 실제 저장될 때까지 기다려 검증한다.

- GGP의 코스아웃은 해당 경기에서 미선택 후 결과 확정으로 처리한다. 참가자 조정의 영구 제외 기능으로 처리하면 다음 라운드 재참가까지 막힌다. 월간 시드 선수도 전체 참가 명단에 넣고 별도 시드 조·레인을 지정해야 한다. 같은 선수의 복수 시드는 sourcePlayerId만 같고 출전권 ID는 달라야 한다. 확정 라운드 수정은 되돌리기를 사용하며 라운드를 미리 일괄 편성하면 상위 3명 제외가 깨진다.

- 커밋 SHA, Pages 실행, 공개 자산, Firebase 활성 상태는 변동 정보다. 문서 값보다 현재 상태를 우선한다.
- src/app.js의 높은 버전 접미 함수도 활성 호환 코드일 수 있으므로 이름만 보고 제거하지 않는다.
- src/styles/operator-mobile.css는 src/styles/app.css 뒤에 로드된다.
- 모바일 버튼을 모두 같은 높이로 확대하면 입력·보조 이동·핵심 실행의 위계가 사라지고 헤더와 도크가 과도하게 커진다. 입력 44px과 조밀한 버튼 40px 계약을 실제 320px·390px 행 수와 함께 검사한다.
- LIVE 로비의 20슬롯 계약과 렌더링된 전체 카드 수는 같지 않다. 승인 경기장 카드는 전체 카드, 빈 슬롯은 접힌 data-v283-empty-slot 목록으로 검사한다.
- 인증 운영자의 권한은 서버 lease 하나다. 레거시 operationLock을 다시 쓰기 차단 조건으로 사용하면 안 된다.
- Firebase Realtime Database의 `.info` 의사 경로는 일반 `get()` REST 조회가 아니라 `on("value")` 또는 compat `once("value")` 리스너로 읽는다. QA stub도 `.info/serverTimeOffset`의 `get()`을 성공시키면 안 된다.
- Firebase transaction updater는 서버에 기존 값이 있어도 최초 로컬 호출에서 `null`을 받을 수 있다. 정확한 서버 예약을 이미 확인한 2단계 CAS는 그 예약을 최초 후보로 사용하고 `applyLocally: false`로 authoritative 값에서 다시 토큰·fence를 검사해야 하며, provisional `null`에서 바로 `undefined`를 반환하면 예약만 남고 확정이 중단된다.
- 서버에서 값을 먼저 읽은 guarded transaction은 lease뿐 아니라 active pointer 정리와 tournament fence 교체에서도 그 값을 provisional `null`의 최초 후보로 사용하고 `applyLocally: false`로 실행해야 한다. 실제 서버 값이 바뀌면 Firebase의 authoritative rerun에서 정확한 identity 비교가 다시 실패해야 한다.
- 모바일 Chrome/PWA 재진입은 navigation type이 항상 `reload`가 아니다. 같은 계정의 이전 lease를 자동 복구할 때는 정확한 session presence가 offline, 없음 또는 25초 이상 stale인지 확인하고, 최근 online 세션은 중복 탭 보호를 위해 자동으로 빼앗지 않는다.
- 로그인한 승인 운영자에게 Firebase가 준비되지 않은 상태를 로컬 성공으로 간주하면 lease와 active registry 없이 로컬 running 상태가 생긴다. 인증 운영자의 claim, ownership verify, active claim은 연결 부재 시 fail-closed여야 한다.
- 운영권 예약 이후 fence 또는 finalize 단계가 실패하면 자신의 정확한 pending token을 즉시 CAS 정리해야 하며 TTL 만료만 기다리면 재시도가 계속 막힐 수 있다.
- 로컬에 남은 running 상태의 tournament ID를 수동 운영권 claim의 exact identity로 바로 넘기면 서버에 활성 대회가 없는 경우 fence 검증이 실패한다. 먼저 서버 active pointer를 확인하고, 없으면 로컬 진행 상태를 스냅샷한 뒤 초안으로 전환해 빈 venue lease를 요청한다.
- 운영권 판정과 LIVE 쓰기는 정확한 venue, tournament, generation, fence와 sequence를 함께 확인해야 한다.
- 수동 조 수는 첫 생성 단계 제약이며 단계 이름이 예선인지로 판단하면 안 된다.
- no-finalist는 유효한 결과이므로 최소 한 명의 진출자를 전역 조건으로 강제하면 안 된다.
- 새로고침 복구는 안정화된 참가자 텍스트와 순서를 유지해야 한다.
- 지연된 LIVE 쓰기는 최신 진행 상태를 되돌릴 수 없으며 viewer route는 운영자 상태를 게시할 수 없다.
- 같은 경기장의 승인 운영자 신뢰 범위는 RTDB만으로 완전히 좁히기 어렵다. 서버 측 writer 또는 신뢰 가능한 content hash가 후속 보강 대상이다.
- 레거시 승인 경기장 프로필은 명시적 venueId를 유지해야 한다.
- GitHub 레거시 Pages가 main 푸시 실행을 만들지 않으면 상태 확인 후 수동 build 요청이 한 번 필요할 수 있다.

## Next cleanup targets

- terminal 결과 게시를 서버 측 writer 또는 신뢰 가능한 content hash로 강화한다.
- 새로 발견되는 레거시 승인 프로필의 venueId를 지속 검증한다.
- 남은 모든 쓰기 경로의 정확한 lease fence 검증과 route/auth listener 정리를 이어간다.
- src/app.js는 책임 경계가 안정된 영역부터 단계적으로 분리하며 광범위 재작성은 피한다.
- 버전별 CSS 누적층을 화면 단위로 소유 규칙에 통합한다.
- inline onclick과 onchange를 중앙 이벤트 바인딩으로 점진적으로 교체한다.

## v315 PASTE CHECK
- Quick paste (operator draft ② 참가자): parseQuickLineV315 strips numbering/bullets and reads 이름/팀, 이름(팀), 이름 - 팀, 이름,팀, "이름 X팀". Duplicates are judged on name+team (compact key), so same-name players on other teams stay.
- renderQuickReportV315 shows count, roster known/new, chips, and a "명단 이름으로 바꾸기" hint for near-matches (edit distance ≤1 or same compact name with another team). fixQuickNameV315 rewrites the line.
- applyQuickPlayersV314 writes canonical lines and keeps quickUndoV315 (in memory) for the ↩ 되돌리기 button.
- parseParticipants only reuses a roster id when the team fits (equal or either empty) and never twice in one list. emergencyAddParticipant dedupes by name+team.
- QA: qa-match-simulation algorithmChecks.quickPasteV315.

## v316 ARENA
- Broadcast overlay theme `#view=overlay&style=arena` (renderArenaOverlayV316): stone plate, bronze/gold, laurel SVGs, CSS torches, gate-opening entrance and fighters rising (only when the group key changes: arenaLastKeyV316), Roman lane numerals, VS between fighters, winners gold with laurel crown. Result card reuses overlayResultShowV307 with a "승리"/"챔피언" stamp. `&board=1` shows every group of the stage with winners glowing.
- Loads Cinzel/Noto Serif KR from Google Fonts only in arena mode; falls back to serif.
- Fixed: `result` param missing gave resultSeconds 0 (Number(null)), so the v307 result card never showed by default. Now default 10.
- Operator settings show a second overlay URL with &style=arena.

## v317 RACE TOWER
- Broadcast overlay `#view=overlay&style=race` (renderRaceOverlayV317): left-side timing tower (red header, lane color bars, P1.., total time then +gap, OUT with lap and time for course-outs, 진출/WIN chips) and a purple FASTEST LAP footer for the stage. No times → STARTING GRID by lane. Result card = CLASSIFICATION. `&board=1` = whole stage bracket with times and the fastest lap chip.
- makePublicStatePayload now copies group.timing (laps, rows with public ids, place, totalMs, co, coAtMs, lapMs) into publicLive. publicLive rules have no nested schema, so no rules change.
- Live lap-by-lap is not shown: timingEvents need auth, only applied results reach publicLive.
- Operator settings list race and arena overlay URLs (hints moved to input titles: mobile clutter test counts hint text).

## v318 LIVE LAPS
- Operator (while a heat is armed) publishes a small live summary to `publicTiming/{venueId}` (throttled 1 s, resend every 4 s when unchanged) from refreshTimingPanelsV312 → publishLiveTimingV318; removed on cancel/apply. Rows carry name, lane, laps, lastLapMs, bestMs, totalMs, co, coAtMs, finished, place, lastAtMs.
- Race overlay watches publicTiming (venueId from payload tournament.venueId or the venue param) and shows a LIVE tower (LAP x/N, last lap, fastest lap purple, OUT, CHEQUERED FLAG) while the data is <15 s old; otherwise the v317 tower.
- computeHeatTimingV312 takes `assign` {eventKey: playerId | "ignore"}; rows keep `passes` with keys. renderTimingCheckV318 lists unmatched passes and the latest 6 with a racer picker; setTimingAssignV318 stores it on timingArmedV312.assign. Panel refresh skips while a select inside has focus.
- v458: `outs` {playerId: server time} on timingArmedV312 holds hand-called course-outs (이탈 buttons, toggleTimingOutV458). Passes up to that moment count, later ones do not match the car. The panel is redrawn only when its HTML changed, so do not put a ticking clock in it.
- v461: automatic course-out starts counting only once any car has a lap (cars with 0 laps count from that first lap). All lanes within 8 ms = loose wire, dropped. v462: cars start behind the gate, so a car's first hit in its own starting lane (within 2 s of the heat's first hit) is the start crossing, not a lap; placing cars past the gate would lose their first lap. A hit within 0.8 s after a counted pass on that lane is the same car. v463: a car seen two lanes on after ~2 laps was missed once: both laps count, the missed one is put halfway (`estimated` pass; a missed finish gives an `estimated` total shown as 약). Course-out waits at least 2.4 usual laps. Finished cars keep absorbing their cool-down hits. v464: a car timed out with one lap to go, or due home before the last seen finisher, is `unsure`: places behind it are null and 결과 적용 is refused until the operator taps 완주 (estimated total) or 이탈 (timingArmedV312.finishes).
- v465: rows carry `cleanMs` (laps with both gate passes seen; no start stretch, missed or hand-given pass). raceFastestLapV465 names the tournament's fastest lap from cleanMs only (3+ laps, not under 75% of the median); lapMs must not be used for it. On the race tower the operator's winner/points beat the sensor's DNF and order, and the live rows step back once the heat is decided.
- v460: a fresh lane-0 press arms the current heat by itself (autoStartTimingV460, only in the browser holding the lease, press under 15 s old). Presses within 1.5 s are one press; a press before the first counted lap restarts the clock, later ones are ignored; 2+ lanes within 20 ms of it = loose wire, not a start. An armed heat blocks others only while isTimingBusyV460 (undecided and in the current stage).
- database.rules.json: new publicTiming/$venueId (read: public, write: admin or that venue's operator). Needs publishing with the timingEvents rules.
