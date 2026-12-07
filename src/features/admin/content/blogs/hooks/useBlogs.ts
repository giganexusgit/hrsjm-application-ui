import { useCallback, useEffect, useState } from 'react';
import type {
  BlogListItem,
  BlogStatsSummary,
  BlogFilterState,
  BlogsUiState,
  CreateBlogFormState,
  BlogStatus,
} from '../types/blog.types';
import {
  getBlogsList,
  createBlogApi,
  updateBlogApi,
  deleteBlogApi,
} from '../services/blogs.service';

const EMPTY_BLOG_STATS: BlogStatsSummary = {
  total: 0,
  published: 0,
  drafts: 0,
  archived: 0,
};

export interface UseBlogsResult {
  blogs: BlogListItem[];
  stats: BlogStatsSummary;
  state: BlogsUiState;
  errorMessage: string | null;
  refresh: () => Promise<void>;
  createBlog: (form: CreateBlogFormState) => Promise<BlogListItem>;
  updateBlog: (
    id: string,
    form: Partial<CreateBlogFormState> & { status?: BlogStatus },
  ) => Promise<BlogListItem>;
  deleteBlog: (id: string) => Promise<void>;
}

export const useBlogs = (filters?: BlogFilterState & { search?: string }): UseBlogsResult => {
  const [blogs, setBlogs] = useState<BlogListItem[]>([]);
  const [stats, setStats] = useState<BlogStatsSummary>(EMPTY_BLOG_STATS);
  const [state, setState] = useState<BlogsUiState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchBlogs = useCallback(async () => {
    setState('loading');
    setErrorMessage(null);
    try {
      const data = await getBlogsList({
        status: filters?.status,
        category: filters?.category || undefined,
        dateRange: filters?.dateRange,
        search: filters?.search || undefined,
      });
      setBlogs(data.blogs);
      setStats(data.stats);
      setState('success');
    } catch (err: any) {
      console.warn('Backend Blogs fetch failed:', err?.message || err);
      setBlogs([]);
      setStats(EMPTY_BLOG_STATS);
      setErrorMessage(err?.message || 'Failed to load blogs');
      setState('error');
    }
  }, [filters?.status, filters?.category, filters?.dateRange, filters?.search]);

  useEffect(() => {
    fetchBlogs();
  }, [fetchBlogs]);

  const createBlog = async (form: CreateBlogFormState): Promise<BlogListItem> => {
    const created = await createBlogApi(form);
    await fetchBlogs();
    return created;
  };

  const updateBlog = async (
    id: string,
    form: Partial<CreateBlogFormState> & { status?: BlogStatus },
  ): Promise<BlogListItem> => {
    const updated = await updateBlogApi(id, form);
    await fetchBlogs();
    return updated;
  };

  const deleteBlog = async (id: string): Promise<void> => {
    await deleteBlogApi(id);
    await fetchBlogs();
  };

  return {
    blogs,
    stats,
    state,
    errorMessage,
    refresh: fetchBlogs,
    createBlog,
    updateBlog,
    deleteBlog,
  };
};
