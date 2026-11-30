/** /blog-posts.json — every post in one light list, in the design's posts.json shape, for the blog page's search, year chips and "load more". */
import { getAllPosts } from '@/lib/posts';

export const revalidate = 300;

export async function GET() {
  const rows = (await getAllPosts()).map((p) => [p.slug, p.title, p.excerpt, p.date, p.minutes || 0, 0, p.imageSmall || '', 1000, 808, '']);
  return Response.json({ base: '', posts: rows });
}
