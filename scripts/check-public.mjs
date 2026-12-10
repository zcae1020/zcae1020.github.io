// 공개해도 되는 상태인지 검사한다.
// - 빌드 결과(dist/)와 저장소에 올라가는 소스 파일에 공개 금지어가 없는지
// - 홈에 연락처와 사례 링크 3개가 있고, 링크한 사례 페이지가 실제로 있는지
// - 앱 광고 인증 파일(app-ads.txt)이 처음 올린 원본과 똑같은지
//
// 금지어 목록은 그 자체가 유출이라 저장소에 두지 않는다.
// 로컬은 .forbidden-words.txt(git 제외), CI는 저장소 시크릿 FORBIDDEN_WORDS에서 읽는다.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = 'dist';
const WORDS_FILE = '.forbidden-words.txt';
// 2026-07-06에 처음 올린 app-ads.txt의 SHA-256 (앱 광고 인증용, 바뀌면 인증이 깨진다)
const APP_ADS_SHA256 = 'ad587f421e4755040e5b1761bbb182549cbba5dbdf5230cadb8078b2186e9120';
const REQUIRED_ON_ABOUT = ["경력", "zcae1020@gmail.com", "https://github.com/zcae1020"];

const failures = [];

/** 금지어 한 줄을 판정 함수로 바꾼다. '='로 시작하면 대소문자 구분 + 단어 경계 */
function toMatcher(line) {
	if (line.startsWith('=')) {
		const word = line.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		const re = new RegExp(`(?<![A-Za-z0-9])${word}(?![A-Za-z0-9])`);
		return { label: line, test: (text) => re.test(text) };
	}
	const lower = line.toLowerCase();
	return { label: line, test: (text) => text.toLowerCase().includes(lower) };
}

function loadForbidden() {
	const raw = process.env.FORBIDDEN_WORDS ?? (existsSync(WORDS_FILE) ? readFileSync(WORDS_FILE, 'utf8') : null);
	if (!raw) return null;
	return raw
		.split('\n')
		.map((l) => l.trim())
		.filter((l) => l && !l.startsWith('#'))
		.map(toMatcher);
}

function htmlFiles(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return htmlFiles(path);
		return path.endsWith('.html') ? [path] : [];
	});
}

function scan(files, matchers, label) {
	for (const file of files) {
		const text = readFileSync(file, 'utf8');
		for (const m of matchers) {
			if (m.test(text)) failures.push(`${label(file)}에 금지어 "${m.label}"`);
		}
	}
}

if (!existsSync(DIST)) {
	console.error('dist/가 없습니다. 먼저 npm run build를 실행하세요.');
	process.exit(1);
}

// 1. 금지어: 빌드 결과 HTML 전체(title·meta 포함)와 저장소에 올라가는 텍스트 소스
const matchers = loadForbidden();
if (!matchers) {
	failures.push(`금지어 목록이 없습니다(${WORDS_FILE} 또는 FORBIDDEN_WORDS)`);
} else {
	scan(htmlFiles(DIST), matchers, (f) => relative(DIST, f));
	const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
		.split('\n')
		.filter((f) => f && /\.(astro|md|mjs|js|ts|json|css|yml|txt)$/.test(f));
	// lockfile은 무결성 해시 문자열에 금지어가 우연히 섞이므로 단어 대신 내려받는 주소만 본다
	scan(tracked.filter((f) => f !== 'package-lock.json'), matchers, (f) => `소스 ${f}`);
}

// 1-1. 의존성은 공개 npm 저장소에서만 받는다 (사내 저장소 주소는 유출이고, CI가 닿지 못해 설치가 멈춘다)
if (existsSync('package-lock.json')) {
	const hosts = new Set(
		[...readFileSync('package-lock.json', 'utf8').matchAll(/"resolved": "(https?:\/\/[^/"]+)/g)].map((m) => m[1]),
	);
	for (const host of hosts) {
		if (host !== 'https://registry.npmjs.org') failures.push(`package-lock.json이 공개 저장소가 아닌 ${host}에서 받습니다`);
	}
}

// 2. app-ads.txt가 처음 올린 원본과 같은지
const builtAds = join(DIST, 'app-ads.txt');
if (!existsSync(builtAds)) failures.push('dist/app-ads.txt가 없습니다');
else if (createHash('sha256').update(readFileSync(builtAds)).digest('hex') !== APP_ADS_SHA256) {
	failures.push('dist/app-ads.txt 내용이 원본과 다릅니다');
}

// 3. 소개 페이지에 경력과 연락처 (연락처는 모든 페이지 아래에도 있다)
const homePath = join(DIST, "index.html");
const home = existsSync(homePath) ? readFileSync(homePath, "utf8") : "";
const aboutPath = join(DIST, "about", "index.html");
const about = existsSync(aboutPath) ? readFileSync(aboutPath, "utf8") : "";
for (const value of REQUIRED_ON_ABOUT) {
	if (!about.includes(value)) failures.push(`소개 페이지에 "${value}"가 없습니다`);
}

// 4. 블로그 글: 글 파일마다 페이지가 있고, 옵시디언 링크가 남아 있지 않은지
const POSTS_SRC = 'src/content/posts';
const postFiles = existsSync(POSTS_SRC) ? readdirSync(POSTS_SRC).filter((f) => f.endsWith('.md')) : [];
if (postFiles.length === 0) failures.push(`${POSTS_SRC}에 글이 없습니다`);
const postPages = existsSync(join(DIST, 'posts'))
	? readdirSync(join(DIST, 'posts')).filter((d) => existsSync(join(DIST, 'posts', d, 'index.html')))
	: [];
if (postPages.length !== postFiles.length) {
	failures.push(`글 파일 ${postFiles.length}개인데 글 페이지는 ${postPages.length}개입니다`);
}
/** 코드 블록과 인라인 코드를 뺀 본문 (bash의 [[ ]] 같은 코드는 검사하지 않는다) */
function withoutCode(text) {
	return text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, "").replace(/`[^`\n]*`/g, "");
}
// 공개 페이지에서 깨지거나, 옵시디언에서는 숨지만 HTML에는 그대로 남는 것들
const POST_RULES = [
	{ re: /\[\[/, why: "옵시디언 링크([[)가 남아 있습니다" },
	{ re: /%%/, why: "옵시디언 주석(%%)은 공개 페이지에 그대로 보입니다" },
	{ re: /<!--/, why: "HTML 주석(<!--)은 페이지 소스에 그대로 남습니다" },
	{ re: /\]\([^)\s]*\.md(#[^)]*)?\)/, why: "다른 글을 .md 파일로 링크하면 깨집니다(/posts/<주소>/로 링크)" },
];
for (const file of postFiles) {
	const body = withoutCode(readFileSync(join(POSTS_SRC, file), "utf8"));
	for (const rule of POST_RULES) {
		if (rule.re.test(body)) failures.push(`${rule.why}: ${file}`);
	}
}

// 4-0. 글 폴더(옵시디언 볼트)에는 글과 이미지만 둔다. 캔버스 등은 금지어 검사를 받지 않은 채 공개된다
const postFolderFiles = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", POSTS_SRC], { encoding: "utf8" })
	.split("\n")
	.filter(Boolean);
for (const f of postFolderFiles) {
	if (!/\.(md|png|jpe?g|gif|webp|svg)$/i.test(f)) failures.push(`글 폴더에 글·이미지가 아닌 파일이 있습니다: ${f}`);
}

// 4-1. 홈 글 목록: 글마다 링크가 있고, 링크한 페이지가 실제로 있다
const homeLinks = [...new Set([...home.matchAll(/href="\/posts\/([^"/]+)\/"/g)].map((m) => decodeURIComponent(m[1])))];
if (homeLinks.length !== postFiles.length) {
	failures.push(`홈 글 목록 링크가 ${homeLinks.length}개입니다(글 ${postFiles.length}개)`);
}
for (const id of homeLinks) {
	if (!existsSync(join(DIST, "posts", id, "index.html"))) failures.push(`홈이 가리키는 글 /posts/${id}/가 없습니다`);
}

// 4-2. 옵시디언 설정 폴더는 올리지 않는다 (작업 공간 정보·플러그인 설정이 섞여 있다)
const obsidianTracked = execFileSync("git", ["ls-files", "--cached"], { encoding: "utf8" })
	.split("\n")
	.filter((f) => f.split("/").includes(".obsidian"));
if (obsidianTracked.length > 0) failures.push(`옵시디언 설정 파일이 저장소에 올라가 있습니다: ${obsidianTracked[0]}`);

// 5. 옛 사례 주소는 새 글로 넘어간다
for (const slug of ['llm-summary', 'monolith', 'kafka']) {
	const oldPage = join(DIST, 'cases', slug, 'index.html');
	const html = existsSync(oldPage) ? readFileSync(oldPage, 'utf8') : '';
	if (!/http-equiv="refresh"/.test(html) || !html.includes(`/posts/${slug}`)) {
		failures.push(`옛 주소 /cases/${slug}/가 /posts/${slug}/로 넘어가지 않습니다`);
	}
	if (!existsSync(join(DIST, "posts", slug, "index.html"))) {
		failures.push(`옛 주소 /cases/${slug}/가 넘어갈 글 /posts/${slug}/가 없습니다`);
	}
}
for (const m of about.matchAll(/href="\/posts\/([^"/]+)\/"/g)) {
	const id = decodeURIComponent(m[1]);
	if (!existsSync(join(DIST, "posts", id, "index.html"))) failures.push(`소개 페이지가 가리키는 글 /posts/${id}/가 없습니다`);
}

if (failures.length > 0) {
	console.error(`공개 검사 실패 ${failures.length}건`);
	for (const f of failures) console.error(`- ${f}`);
	process.exit(1);
}
console.log(`공개 검사 통과 (HTML ${htmlFiles(DIST).length}개, 글 ${postFiles.length}개, 금지어 ${matchers.length}개)`);
