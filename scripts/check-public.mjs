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
const REQUIRED_ON_HOME = ['zcae1020@gmail.com', 'https://github.com/zcae1020'];
const EXPECTED_CASE_COUNT = 3;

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

// 3. 홈의 연락처와 사례 링크
const homePath = join(DIST, 'index.html');
const home = existsSync(homePath) ? readFileSync(homePath, 'utf8') : '';
for (const value of REQUIRED_ON_HOME) {
	if (!home.includes(value)) failures.push(`홈에 "${value}"가 없습니다`);
}
const caseSlugs = [...new Set([...home.matchAll(/href="\/cases\/([a-z0-9-]+)\/"/g)].map((m) => m[1]))];
if (caseSlugs.length !== EXPECTED_CASE_COUNT) {
	failures.push(`홈의 사례 링크가 ${caseSlugs.length}개입니다(기대 ${EXPECTED_CASE_COUNT}개)`);
}
for (const slug of caseSlugs) {
	if (!existsSync(join(DIST, 'cases', slug, 'index.html'))) failures.push(`사례 페이지 /cases/${slug}/가 없습니다`);
}

if (failures.length > 0) {
	console.error(`공개 검사 실패 ${failures.length}건`);
	for (const f of failures) console.error(`- ${f}`);
	process.exit(1);
}
console.log(`공개 검사 통과 (HTML ${htmlFiles(DIST).length}개, 사례 ${caseSlugs.length}개, 금지어 ${matchers.length}개)`);
