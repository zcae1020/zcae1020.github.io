import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// 블로그 글. 이 폴더가 곧 옵시디언 볼트이고, 파일 이름이 주소(/posts/<파일 이름>/)가 된다.
// 옵시디언에서 바로 쓰도록 날짜만 필수로 두고 나머지는 비워도 된다.
const posts = defineCollection({
	loader: glob({ base: './src/content/posts', pattern: '*.md' }),
	schema: z.object({
		date: z.coerce.date(),
		title: z.string().nullish(),
		// 옵시디언은 태그 하나를 문자열로 쓰기도 해서 둘 다 받아 배열로 맞춘다.
		// 속성 칸만 만들고 비워 두면 null이 들어오므로 null도 받는다
		tags: z
			.union([z.string(), z.array(z.string())])
			.nullish()
			.transform((v) => (v == null ? [] : Array.isArray(v) ? v : [v])),
		description: z.string().nullish(),
	}),
});

export const collections = { posts };
