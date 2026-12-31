import { env } from '../config/env';

export interface TavilySearchParams {
  query: string;
  search_depth?: 'basic' | 'advanced';
  time_range?: 'day' | 'week' | 'month' | 'year';
  include_domains?: string[];
}

export async function searchTavily(params: TavilySearchParams) {
  if (!env.tavilyApiKey) {
    throw new Error('TAVILY_API_KEY is not configured on the backend.');
  }

  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: env.tavilyApiKey,
      query: params.query,
      search_depth: params.search_depth || 'basic',
      time_range: params.time_range || 'month',
      include_answer: true,
      max_results: 6,
      ...(params.include_domains?.length ? { include_domains: params.include_domains } : {}),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Tavily API error (${res.status}): ${errText}`);
  }

  return res.json();
}
