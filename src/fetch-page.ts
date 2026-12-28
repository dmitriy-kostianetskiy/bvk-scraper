import axios from 'axios';

import { loadAppConfig } from './config/env.js';

export async function fetchPage(url?: string): Promise<string> {
  const targetUrl = url ?? loadAppConfig().BVK_URL;

  // The site's cache can hold one copy of this page for months. A URL it has
  // not seen yet gets the current page.
  const response = await axios.get<string>(targetUrl, {
    params: { nocache: Date.now() },
  });
  return response.data;
}
