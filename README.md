<p align="center">
  <img src="web/public/icon-192.png" alt="Ankhora's gold pyramid app logo" width="96" height="96">
</p>

# Ankhora

Ankhora, called **GEM Quest** in the app, is a bilingual museum adventure inspired by the Grand Egyptian Museum. Plan a route, scan QR markers to uncover exhibit stories, and solve challenges in Arabic or English.

[Windows quick start](#windows-quick-start) · [Demo marker PDF](web/public/markers.pdf) · [Development](#development)

## App preview

![The Discover screen showing the Treasures of Tutankhamun quest and four themed adventures](docs/screenshots/discover.webp)

## What you can do

- **Plan a visit.** Choose a theme, duration, and difficulty to build an exhibit route.
- **Explore 32 demo markers.** Scan printed cards, display them on a second screen, or open the exhibit stories without a camera.
- **Play 120 challenges.** Earn XP and badges as you answer questions and complete quests.
- **Ask the guide.** Get answers with historical sources in either language. OpenRouter can assist with replies when configured.

## تشغيل سريع على ويندوز

1. فكّ ضغط الملف كاملًا لو بتبدأ من نسخة ZIP، وافتح **Start GEM Quest.cmd**. لازم يكون Conda موجود. أول تشغيل على جهاز جديد بيحتاج إنترنت لتنزيل المكتبات.
2. افتح العنوان اللي بيظهر في النافذة، عادةً [127.0.0.1:8787](http://127.0.0.1:8787/). اضغط على علامة الكرة الأرضية لاختيار العربية.
3. اختار **تخصيص**، حدّد الموضوع والوقت والصعوبة، وبعدها **تخطيط ذكي** لمعاينة المحطات أو **ابدأ المغامرة** للدخول مباشرة.
4. اختار **استكشف بدون كاميرا** أو امسح رمز المحطة من [ورقة التجربة](web/public/markers.pdf). الرموز دي خاصة بالتجربة. اتّبع تعليمات التصوير في المتحف.
5. استخدم **المرشد الذكي** للأسئلة، و**مغامراتي** لمتابعة النقاط والمكافآت. لإنهاء السيرفر اللي شغلته في نافذة الأوامر اضغط Ctrl+C.

في **رموز التجربة** من **استكشف** أو **مسح** هتلاقي ٤ مجموعات، كل واحدة فيها ٨ بطاقات. اختار المجموعة واضغط **العب هذه الصفحة** ثم **ابدأ الصفحة** للمشي بترتيب الورقة. في مغامرة شغالة، استخدم **امسح أي رمز** لو حابب تستكشف بطاقة خارج الترتيب. تقدر تفتح [عارض الرموز](web/public/markers.html) على جهاز تاني وتدور بالاسم أو برقم البطاقة، مثلًا ٢٥ لعين حورس.

لو بتستخدم نسخة ZIP، انسخ `.env.example` لملف اسمه `.env` داخل مجلد المشروع وحط مفتاح OpenRouter في `GEM_LLM_KEY`. لو سيبته فاضي، هتقدر تستخدم التخطيط والإجابات المحلية. متشاركش ملف المفتاح ولا مجلد البيانات مع حد.

## Windows quick start

Double-click **Start GEM Quest.cmd** in the extracted project. It finds Conda, creates the `gem-quest` environment on first use if missing, and starts the site on [localhost](http://127.0.0.1:8787/). Use the actual address printed if port 8787 is busy. The launcher reuses a matching running server. Keep its console open while playing. Press Ctrl+C in that console to stop it. Reload the page after web changes. Stop and restart the server after Python, content or configuration changes.

The packaged build needs no Node install. The first setup needs internet access to install dependencies. The core visit and the local guide work without internet while the server is running. Closing the browser does not erase progress. Keep the same site address and browser profile for guest access. Register before clearing cookies to retain access to a guest journey. Signing in to an existing account replaces the guest session.

## A short demo

- **Discover → Customize** lets you choose one of five themes, 15–120 minutes, and three starting difficulties. **Plan with AI** shows an editable route preview. **Start quest** also works directly with the local planner.
- **Profile** sets the display name, age group, interests, default duration and difficulty. Use the globe to switch between Arabic and English, including during a mission.
- **Scan marker** reads a code from [the 32 demo cards](web/public/markers.pdf). Print them or open the [standalone viewer](web/public/markers.html) on another screen. Search by name or number in either language. The default quest starts at the mask, card 04. Tap Story, Details or Clue on the camera overlay. **Explore without camera** opens the same educational content. A manual check-in is recorded separately from a scan.
- **Discover or Scan → Demo markers** has four sheets of eight cards each. Select **Play this sheet** to follow the printed order. Cards 01–08 keep their original codes. Cards 09–16 cover Tutankhamun’s treasures, 17–24 the stairs and galleries, and 25–32 virtual symbol lessons. During a quest, use **Scan any marker** to explore another card without changing your route.
- **AI guide** accepts English and Arabic. Try “Who was Tutankhamun?” and then “Who found his tomb?” Expand Sources to check the answer. The Listen control uses browser speech synthesis when a suitable voice is available.
- **My quests** shows your XP, level, seven possible badges, visited objects and completed routes. A correct answer earns 25 XP plus 5 for a first attempt. Finishing adds 20 XP or 25 for a daily challenge. Daily challenges use Cairo time. Starting one pauses an ordinary quest. Choose Resume to return. A new ordinary quest replaces any unfinished route, preserving earned XP.
- **Discover → View all → Saved** lists bookmarks on this browser. The guest history and profile live on the server. Guest cookies expire after 30 days.

## Optional OpenRouter connection

Use the private `.env` next to this README. The ZIP contains only the blank template. To set up a separate installation, copy `.env.example` once, set `GEM_LLM_KEY` to your own [OpenRouter key](https://openrouter.ai/settings/keys) and restart. Keep keys out of client code and Git. The preset uses [Meta Muse Ember 1.1 Free](https://openrouter.ai/meta/muse-ember-1.1:free). Only explicit `:free` models are accepted at the OpenRouter endpoint. The server sets zero price ceilings, disables paid fallback, and returns local results on provider errors or rate limits.

The local planner ranks 32 curated stops by theme, duration, interests, age and previous answers. For optional AI planning it proposes up to three valid routes, then sends their public descriptions, theme, interest categories, difficulty and minutes for selection. No visitor name, email or past answers are sent. Children and routes with a single possible selection stay local. The backend validates the route again before starting.

The guide retrieves passages from 32 exhibit entries and 43 additional topics. The model can select approved passages to answer eligible questions. The server rejects invalid choices. The app labels local and model-assisted results. See [guide behavior and data handling](docs/guide.md). The server does not store chat history. Avoid entering personal information into questions.

## Scope and limitations

- This is a mobile web prototype. There is no native App Store or Play Store binary, live museum deployment or official museum partnership.
- The codes are project markers. The camera decodes them on the device, then positions an annotation over the feed. It does not identify arbitrary objects or translate arbitrary inscriptions. Ten signs have lessons, including the ankh, the scarab and the eight cards in the virtual Symbol studio.
- The artwork includes AI-generated illustrations and typeset hieroglyphs. Use the linked historical sources for evidence. Gallery directions and the [visitor map](https://www.gem-pulse.com/gemdc/GEM_Visitor_Guide_English.pdf#page=10) provide orientation. Check [museum rules](https://tickets.gem.eg/?hl=en-US) and posted signs before using a camera. Duration is a target, not a walk-time guarantee.
- Group quests, live indoor positioning, a public leaderboard, and cloud synchronization across separate server installations are outside this build. Installing a home-screen shortcut still requires access to the server.
- Use the Windows launcher for this PC. A phone needs the app hosted on a reachable HTTPS origin, or a localhost tunnel for development. A phone’s own 127.0.0.1 points to the phone. Use HTTPS for shared installations. Do not expose the development server directly to the internet.

## Development

Use an existing `gem-quest` Conda environment or create it from the project root once.

```powershell
conda env create -f environment.yml
conda activate gem-quest
python start.py --no-browser
```

With the server on port 8787, API schemas are at [/docs](http://127.0.0.1:8787/docs). SQLite defaults to `data/gem-quest.db`. Preserve the data folder during upgrades. An optional PostgreSQL connection can be set with `GEM_DATABASE_URL`. No database or credentials are included in the distributable ZIP. Treat the application as a demo before hosting real visitor accounts. It lacks password recovery, production data lifecycle controls and multi-instance rate limiting.

| Path | Purpose |
| --- | --- |
| `server/content.json` | 32 bilingual exhibit and lesson records with source links, directions, clues and 120 challenges |
| `server/marker_sheets.json` | Ordered card groups shared by the quests, printable PDF and offline viewer |
| `server/guide_topics.json` and `server/guide.py` | Historical references, contextual retrieval and validated provider integration |
| `server/planner.py` and `server/journey.py` | Route selection, adaptive questions, matching puzzles, progress and rewards |
| `server/main.py`, `database.py`, `security.py` | REST endpoints, SQLAlchemy persistence, salted scrypt passwords and HTTP-only sessions |
| `web/src` and `web/public` | React, TypeScript, jsQR, local illustrations, icons and printable markers |
| `web/dist` | Compiled client served by FastAPI |
| `tests` and `tools` | Automated checks and optional PDF generator |
| `docs/licenses` | Third-party notices for the client and fonts |

Rebuild after frontend edits with Node 24 and npm. Vite proxies local API requests to port 8787 during development.

```powershell
cd web
npm ci
npm run build
# Optional live client development
npm run dev
```

From the project root with Conda active, run the backend tests. For the optional browser check, install Playwright Core and use Chrome. The test uses a temporary SQLite database and does not make provider requests.

```powershell
python -m pytest -q
npm install --prefix tools --no-save --no-package-lock playwright-core@1.66.0
node tools/smoke.mjs
```

To regenerate the QR PDF and its standalone on-screen viewer, install the optional dependencies with `python -m pip install -r tools/requirements.txt`, run `python tools/markers.py` and rebuild the frontend. The included Dockerfile uses the compiled client and a Conda environment. Persist the container's `/app/data` volume and pass secrets at runtime only. The optional GitHub workflow builds and tests on push or pull request. It does not deploy or publish anything.
