import assert from 'node:assert/strict';
import test from 'node:test';

import axios, { type AxiosRequestConfig } from 'axios';

import { fetchPage } from './fetch-page.js';

void test('fetchPage returns HTML content and avoids the site cache', async () => {
  const originalGet = axios.get;
  let requestedUrl = '';
  let requestedConfig: AxiosRequestConfig | undefined;

  axios.get = (async (url, config) => {
    requestedUrl = String(url);
    requestedConfig = config;
    return { data: '<html>content</html>' } as const;
  }) as typeof axios.get;

  try {
    const html = await fetchPage('https://example.com');

    assert.equal(requestedUrl, 'https://example.com');
    assert.ok(requestedConfig?.params.nocache);
    assert.equal(html, '<html>content</html>');
  } finally {
    axios.get = originalGet;
  }
});
