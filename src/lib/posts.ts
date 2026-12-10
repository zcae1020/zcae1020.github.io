import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'posts'>;

/** 글 전체를 최신순으로 */
export async function getPosts(): Promise<Post[]> {
	const posts = await getCollection('posts');
	return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** 머리말에 제목이 없으면 파일 이름을 제목으로 쓴다 */
export function postTitle(post: Post): string {
	if (post.data.title) return post.data.title;
	const name = post.filePath?.split('/').pop() ?? post.id;
	return name.replace(/\.md$/, '');
}

/** 2026.12.09 */
export function formatDate(d: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
}
