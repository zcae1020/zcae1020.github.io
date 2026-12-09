import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// 포트폴리오 사례. 파일 이름이 주소(/cases/<파일 이름>/)가 된다
const cases = defineCollection({
	loader: glob({ base: './src/content/cases', pattern: '*.md' }),
	schema: z.object({
		title: z.string(),
		summary: z.string(),
		period: z.string(),
		stack: z.string(),
		order: z.number(),
	}),
});

export const collections = { cases };
