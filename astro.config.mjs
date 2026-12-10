// @ts-check
import { defineConfig } from 'astro/config';

// 저장소 이름이 <username>.github.io라 base는 두지 않는다
export default defineConfig({
	site: 'https://zcae1020.github.io',
	// 포트폴리오 시절 사례 주소를 블로그 글로 넘긴다
	redirects: {
		'/cases/llm-summary': '/posts/llm-summary',
		'/cases/monolith': '/posts/monolith',
		'/cases/kafka': '/posts/kafka',
	},
});
